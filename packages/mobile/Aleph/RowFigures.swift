import SwiftUI
import AVKit

// A row's video under its text, as the Mac draws a video's figure
// (docs/plans/media-figures.md, MD1; backlog #1771): its first frame, at the
// Mac's width, with a play mark and its length. A tap plays it full screen in
// the system's player. Nothing plays until it is tapped.

/// One video under a row: its poster, taken off the main thread at the size it
/// shows once the row comes near the screen. Until the poster is drawn, a quiet
/// ground of its shape with the play mark; a video the phone can't read yet says
/// why in one line, as a picture does.
struct VideoFigure: View {
    let path: String

    @Environment(Graph.self) private var graph
    @Environment(\.displayScale) private var scale
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var found: PictureLoader.Found?
    @State private var poster: UIImage?
    /// The size it draws at, once laid out: the size its poster is taken at.
    @State private var shown: CGSize = .zero

    var body: some View {
        if let url = graph.workspace.flatMap({ Cover.fileURL(path, in: $0) }) {
            // What a row scrolled back into view already knows, so it lays out at its size at once.
            let size = found?.size ?? PictureLoader.shared.size(of: url)
            let pixels = size.map { Picture.decodedPixels(shown: shown, scale: scale, of: $0) } ?? 0
            content(url, size: size, drawn: poster ?? PictureLoader.shared.drawn(Figure.cacheKey(url, .video))?.image)
                .task(id: graph.readAt) { await find(url) }
                .task(id: pixels) { await draw(url, pixels: pixels) }
                // Out of view, the row lets its poster go: the cache keeps it while memory allows.
                .onDisappear { poster = nil }
        }
    }

    @ViewBuilder
    private func content(_ url: URL, size: CGSize?, drawn: UIImage?) -> some View {
        if let size {
            let length = FigureLoader.shared.length(of: url).flatMap(Figure.duration)
            FigureBox(kind: .video, size: size) {
                ZStack {
                    Ink.codeGround
                    if let drawn {
                        Image(uiImage: drawn)
                            .resizable()
                            .transition(.opacity)
                    }
                    PlayMark(length: length)
                }
                // The Mac's corner on a video, with no edge: the player's own.
                .clipShape(.rect(cornerRadius: Picture.corner, style: .continuous))
            }
            .onGeometryChange(for: CGSize.self) { $0.size } action: { shown = $0 }
            .contentShape(.rect)
            .onTapGesture { VideoPlayback.play(url) }
            .accessibilityElement()
            .accessibilityLabel(length.map { "Video, \($0)" } ?? "Video")
            .accessibilityAddTraits([.isButton, .startsMediaSession])
            .accessibilityHint("Plays it full screen")
        } else if let words = PictureWords.line(for: found, kind: .video) {
            FigureNote(words: words)
        } else {
            // Its size is a moment away: a view of no size, so the tasks that find it run.
            Color.clear.frame(width: 0, height: 0)
        }
    }

    /// Its size and length, or why it has none; while iCloud downloads it, asked again each second the row is in view.
    private func find(_ url: URL) async {
        var now = await FigureLoader.shared.findVideo(url)
        while now == .downloading {
            found = now
            try? await Task.sleep(for: .seconds(1))
            if Task.isCancelled { return }
            now = await FigureLoader.shared.findVideo(url)
        }
        found = now
        if now.size != nil, FigureScreenshots.opens(path) {
            try? await Task.sleep(for: .seconds(1))
            VideoPlayback.play(url)
        }
    }

    /// Its poster at `pixels`, faded in when it had to wait for it.
    private func draw(_ url: URL, pixels: Int) async {
        guard pixels > 0 else { return }
        let loaded = await FigureLoader.shared.poster(url, pixels: pixels)
        if Task.isCancelled { return }
        // A video with no frame to show keeps its ground and its mark: it may still play.
        guard let loaded else { return }
        withAnimation(reduceMotion ? nil : .easeOut(duration: 0.15)) { poster = loaded }
    }
}

/// The mark on a video's poster: the play glyph on a dark glass disc, and its
/// length in the corner, as the system's players show a video before it plays.
private struct PlayMark: View {
    let length: String?

    @ScaledMetric(relativeTo: .body) private var disc: CGFloat = 48

    var body: some View {
        ZStack(alignment: .bottomTrailing) {
            Image(systemName: "play.fill")
                .font(.system(size: disc * 0.4, weight: .semibold))
                .foregroundStyle(.white)
                // The triangle's weight sits left of its box: a nudge centres it by eye in the disc.
                .offset(x: disc * 0.04)
                .frame(width: disc, height: disc)
                .background(.ultraThinMaterial, in: .circle)
                .environment(\.colorScheme, .dark)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            if let length {
                Text(length)
                    .font(Face.text(.caption, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(.white)
                    .shadow(color: .black.opacity(0.5), radius: 2)
                    .padding(8)
            }
        }
        .accessibilityHidden(true)
    }
}

/// A line under a row where a figure would be, saying why the phone can't draw it now.
struct FigureNote: View {
    let words: String

    var body: some View {
        Text(words)
            .font(Face.text(.footnote))
            .foregroundStyle(Ink.muted)
            .lineLimit(1)
    }
}

/// A figure's box: the size `Figure.shownSize` gives for the column it is
/// offered, so a row lays out at its height on the first pass.
struct FigureBox: Layout {
    let kind: Figure.Kind
    let size: CGSize

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let column = proposal.width ?? size.width
        return Figure.shownSize(kind, of: size, column: column.isFinite ? column : size.width)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for view in subviews { view.place(at: bounds.origin, proposal: ProposedViewSize(bounds.size)) }
    }
}

/// Plays a video full screen in the system's player, from a tap on its poster:
/// play and pause, the timeline, AirPlay and picture in picture are the
/// player's own, and a swipe down or its close button ends it.
enum VideoPlayback {
    static func play(_ url: URL) {
        guard let top = topController() else { return }
        // A video the person chose to play is heard with the ring switch on silent, as in Photos.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
        let player = AVPlayer(url: url)
        let controller = AVPlayerViewController()
        controller.player = player
        controller.delegate = PlaybackEnd.shared
        top.present(controller, animated: true) { player.play() }
    }

    /// The controller on top, which presents the player.
    private static func topController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        var top = scenes.flatMap(\.windows).first(where: \.isKeyWindow)?.rootViewController
        while let next = top?.presentedViewController { top = next }
        return top
    }
}

/// Once the player closes, the sound it took goes back to what was playing before.
private final class PlaybackEnd: NSObject, AVPlayerViewControllerDelegate {
    static let shared = PlaybackEnd()

    func playerViewController(_ controller: AVPlayerViewController, willEndFullScreenPresentationWithAnimationCoordinator coordinator: any UIViewControllerTransitionCoordinator) {
        coordinator.animate(alongsideTransition: nil) { context in
            guard !context.isCancelled else { return }
            controller.player?.pause()
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
    }
}

/// `-AlephOpenFigure <file name>` opens the figure of that file once, a second
/// after it shows, to check its full-screen view by screenshot: a video plays.
enum FigureScreenshots {
    private static var opened = false

    static func opens(_ path: String) -> Bool {
        #if DEBUG
        guard !opened, let name = UserDefaults.standard.string(forKey: "AlephOpenFigure"),
              path.split(separator: "/").last.map(String.init) == name else { return false }
        opened = true
        return true
        #else
        false
        #endif
    }
}
