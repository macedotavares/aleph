import SwiftUI
import AVFoundation
import PDFKit
import Synchronization

// The files a row holds that the phone draws under its text, as the Mac draws
// its figures (docs/plans/media-figures.md, backlog #1771): a picture, a
// video as its poster, and a PDF as its first page. The bytes stay in the workspace's `assets/`; the
// snapshot names each file by its path in a `file` run.

nonisolated enum Figure {
    /// What a file under a row draws as.
    enum Kind: Sendable, Equatable {
        case picture
        case video
        case pdf

        /// The word a line about the file names it by.
        var noun: String {
            switch self {
            case .picture: "picture"
            case .video: "video"
            case .pdf: "PDF"
            }
        }
    }

    /// A file a row's text holds that draws under it.
    struct Item: Hashable, Sendable {
        let path: String
        let kind: Kind
    }

    /// The Mac's videos (`VIDEO_EXTENSIONS`, `packages/shared/src/types/assets.ts`).
    /// iOS plays MP4, M4V and QuickTime; a WebM or an Ogg video says it can't.
    static let videoExtensions: Set<String> = ["mp4", "m4v", "mov", "webm", "ogv"]

    /// The Mac's widths for a figure before it is resized (`outliner.css`, MD1): a video's and a PDF's.
    static let videoWidth: CGFloat = 480
    static let pdfWidth: CGFloat = 420

    /// The file's extension, in lower case: what follows the last dot of its name,
    /// when the name has more than a dot.
    static func fileExtension(of path: String) -> String? {
        let name = path.split(separator: "/").last ?? ""
        guard let dot = name.lastIndex(of: "."), dot != name.startIndex else { return nil }
        return name[name.index(after: dot)...].lowercased()
    }

    /// What the file draws as under its row; nil for a file that keeps its name alone.
    static func kind(of path: String) -> Kind? {
        guard let ext = fileExtension(of: path) else { return nil }
        if Picture.extensions.contains(ext) { return .picture }
        if videoExtensions.contains(ext) { return .video }
        if ext == "pdf" { return .pdf }
        return nil
    }

    /// The files a row's text holds that draw under it, in its order, each once.
    static func items(of node: SnapshotNode) -> [Item] {
        var seen = Set<String>()
        return (node.runs ?? []).compactMap { run in
            guard case .file(let path) = run.kind, let kind = kind(of: path), seen.insert(path).inserted else { return nil }
            return Item(path: path, kind: kind)
        }
    }

    /// The size a figure of `size` draws at in a column `column` points wide: a
    /// picture by `Picture.shownSize`; a video or a PDF's first page at the Mac's
    /// width, or the column's when that is narrower, its height by its proportions.
    /// Zero for a size it can't read.
    static func shownSize(_ kind: Kind, of size: CGSize, column: CGFloat) -> CGSize {
        switch kind {
        case .picture: Picture.shownSize(of: size, column: column)
        case .video: byWidth(min(videoWidth, column), of: size)
        case .pdf: byWidth(min(pdfWidth, column), of: size)
        }
    }

    /// The pixels a figure's drawing is made at, along its longer side: the size it
    /// shows on a screen of `scale` pixels a point. A picture or a video's poster
    /// never takes more than its own pixels; a PDF's page is drawn from its shapes,
    /// so it takes the screen's.
    static func drawnPixels(_ kind: Kind, shown: CGSize, scale: CGFloat, of size: CGSize) -> Int {
        switch kind {
        case .picture, .video:
            return Picture.decodedPixels(shown: shown, scale: scale, of: size)
        case .pdf:
            guard shown.width > 0, shown.height > 0 else { return 0 }
            return Int((max(shown.width, shown.height) * scale).rounded(.up))
        }
    }

    private static func byWidth(_ width: CGFloat, of size: CGSize) -> CGSize {
        guard size.width > 0, size.height > 0, width > 0 else { return .zero }
        return CGSize(width: width, height: width * size.height / size.width)
    }

    /// The key a figure's drawing is kept by in the pictures' cache: a picture's
    /// file itself, a video's poster its file with `#poster`, and a PDF's first page
    /// its file with `#page-1`, so the cache says what each drawing is and a file's
    /// own name is kept whole.
    static func cacheKey(_ url: URL, _ kind: Kind) -> URL {
        switch kind {
        case .picture: return url
        case .video: return url.withFragment("poster")
        case .pdf: return url.withFragment("page-1")
        }
    }

    /// A video's length as a player shows it: `0:12`, `4:05`, `1:02:05`. Nil for a length it can't read.
    static func duration(_ seconds: Double) -> String? {
        guard seconds.isFinite, seconds >= 0 else { return nil }
        let whole = Int(seconds.rounded())
        let (h, m, s) = (whole / 3600, whole / 60 % 60, whole % 60)
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%d:%02d", m, s)
    }
}

extension URL {
    /// The URL with `fragment` after it, its path kept as it is.
    nonisolated func withFragment(_ fragment: String) -> URL {
        var parts = URLComponents(url: self, resolvingAgainstBaseURL: false)
        parts?.fragment = fragment
        return parts?.url ?? self
    }
}

/// Reads a row's videos and PDFs off the main thread: a video's size and length
/// from its tracks, and its poster, the first frame; a PDF's first page's size,
/// and the page drawn. Each drawing is made at the size it shows and kept in the
/// pictures' cache (`PictureLoader`), so a row scrolled back into view draws at once.
nonisolated final class FigureLoader: Sendable {
    static let shared = FigureLoader()

    private let lengths = Mutex<[URL: Double]>([:])

    /// A video's length in seconds, read before, with no wait.
    func length(of url: URL) -> Double? {
        lengths.withLock { $0[url] }
    }

    /// A video's size as it plays upright, from its video track; or why it can't
    /// be read now. A file iOS can't play, a WebM for one, is unreadable.
    @concurrent func findVideo(_ url: URL) async -> PictureLoader.Found {
        let loader = PictureLoader.shared
        if let size = loader.size(of: url) { return .ready(size) }
        if let state = PictureLoader.fileState(url) { return state }
        let asset = AVURLAsset(url: url)
        guard (try? await asset.load(.isPlayable)) == true,
              let track = try? await asset.loadTracks(withMediaType: .video).first,
              let shape = try? await track.load(.naturalSize, .preferredTransform)
        else { return .unreadable }
        // A phone's portrait video is stored on its side, with the turn that stands it up.
        let turned = shape.0.applying(shape.1)
        let size = CGSize(width: abs(turned.width), height: abs(turned.height))
        guard size.width > 0, size.height > 0 else { return .unreadable }
        if let time = try? await asset.load(.duration), time.isNumeric {
            lengths.withLock { $0[url] = time.seconds }
        }
        loader.remember(size, of: url)
        return .ready(size)
    }

    /// A video's first frame, upright, `pixels` along its longer side, as the Mac's
    /// player shows before it plays. A poster made before at that size or larger
    /// serves. Nil for a file it can't read, or when the row went out of view first.
    @concurrent func poster(_ url: URL, pixels: Int) async -> UIImage? {
        let key = Figure.cacheKey(url, .video)
        if let kept = PictureLoader.shared.drawn(key), kept.pixels >= pixels { return kept.image }
        guard !Task.isCancelled, pixels > 0 else { return nil }
        let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: pixels, height: pixels)
        guard let frame = try? await generator.image(at: .zero) else { return nil }
        let image = UIImage(cgImage: frame.image)
        PictureLoader.shared.keep(image, pixels: pixels, as: key, cost: frame.image.bytesPerRow * frame.image.height)
        return image
    }

    /// A PDF's first page's size in points, as it shows upright; or why it can't be
    /// read now. A PDF locked by a password is unreadable here.
    @concurrent func findPDF(_ url: URL) async -> PictureLoader.Found {
        let loader = PictureLoader.shared
        if let size = loader.size(of: url) { return .ready(size) }
        if let state = PictureLoader.fileState(url) { return state }
        guard let document = PDFDocument(url: url), !document.isLocked, let page = document.page(at: 0) else { return .unreadable }
        let box = page.bounds(for: .cropBox).size
        // A page turned a quarter shows with its sides swapped.
        let size = page.rotation % 180 == 0 ? box : CGSize(width: box.height, height: box.width)
        guard size.width > 0, size.height > 0 else { return .unreadable }
        loader.remember(size, of: url)
        return .ready(size)
    }

    /// A PDF's first page drawn by PDFKit, `pixels` along its longer side, on paper
    /// white, as the Mac draws it in either theme. A drawing made before at that
    /// size or larger serves. Nil for a file it can't read, or when the row went out
    /// of view first.
    @concurrent func firstPage(_ url: URL, pixels: Int) async -> UIImage? {
        let key = Figure.cacheKey(url, .pdf)
        if let kept = PictureLoader.shared.drawn(key), kept.pixels >= pixels { return kept.image }
        guard !Task.isCancelled, pixels > 0, let document = PDFDocument(url: url), let page = document.page(at: 0) else { return nil }
        let side = CGFloat(pixels)
        let thumbnail = page.thumbnail(of: CGSize(width: side, height: side), for: .cropBox)
        guard thumbnail.size.width > 0, thumbnail.size.height > 0 else { return nil }
        // The thumbnail's shape, its longer side at `pixels`, drawn once more at one pixel a point on white.
        let fit = min(side / thumbnail.size.width, side / thumbnail.size.height)
        let size = CGSize(width: (thumbnail.size.width * fit).rounded(), height: (thumbnail.size.height * fit).rounded())
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let image = UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            thumbnail.draw(in: CGRect(origin: .zero, size: size))
        }
        guard let cg = image.cgImage else { return nil }
        PictureLoader.shared.keep(image, pixels: pixels, as: key, cost: cg.bytesPerRow * cg.height)
        return image
    }
}
