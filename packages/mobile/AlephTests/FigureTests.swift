import Foundation
import Testing
@testable import Aleph

// The files a row holds that draw under it (backlog #1771): which kind each
// file is, the size each kind draws at, and the key its drawing is kept by.

private func decode(_ json: String) throws -> SnapshotNode {
    try JSONDecoder().decode(SnapshotNode.self, from: Data(json.utf8))
}

private func row(_ runs: String) throws -> SnapshotNode {
    try decode(#"{"title":"","created":0,"updated":0,"runs":["# + runs + "]}")
}

/// Two sizes the same to a thousandth of a point.
private func close(_ a: CGSize, _ b: CGSize) -> Bool {
    abs(a.width - b.width) < 0.001 && abs(a.height - b.height) < 0.001
}

@Test func theMacsVideosAreVideos() {
    for path in ["assets/a.mp4", "assets/b.M4V", "assets/c.mov", "assets/d.webm", "assets/e.ogv"] {
        #expect(Figure.kind(of: path) == .video, "\(path)")
    }
}

@Test func picturesStayPicturesAndOtherFilesDrawNothing() {
    #expect(Figure.kind(of: "assets/ridge.png") == .picture)
    #expect(Figure.kind(of: "assets/HEAD.JPG") == .picture)
    for path in ["assets/notes.txt", "assets/song.mp3", "assets/logo.svg", "assets/notes", "assets/.mov", "assets/clip.mov.zip"] {
        #expect(Figure.kind(of: path) == nil, "\(path)")
    }
}

@Test func aRowsFiguresAreItsFileRunsInOrderEachOnce() throws {
    let node = try row(#"""
    {"s":"Before ","t":"text"},{"s":"talk.mov","t":"file","path":"assets/talk.mov"},
    {"s":"notes.txt","t":"file","path":"assets/notes.txt"},{"s":"ridge.png","t":"file","path":"assets/ridge.png"},
    {"s":"talk.mov","t":"file","path":"assets/talk.mov"}
    """#)
    #expect(Figure.items(of: node) == [
        Figure.Item(path: "assets/talk.mov", kind: .video),
        Figure.Item(path: "assets/ridge.png", kind: .picture),
    ])
    #expect(Figure.items(of: try decode(#"{"title":"Plain","created":0,"updated":0}"#)).isEmpty)
}

@Test func aVideoTakesTheMacsWidthOrTheColumnsWithItsProportions() {
    // A phone's column is narrower than the Mac's 480 points: the video takes it whole.
    #expect(close(Figure.shownSize(.video, of: CGSize(width: 1920, height: 1080), column: 350), CGSize(width: 350, height: 196.875)))
    // A wider column holds it at the Mac's width.
    #expect(close(Figure.shownSize(.video, of: CGSize(width: 1920, height: 1080), column: 700), CGSize(width: 480, height: 270)))
    // A portrait video keeps its proportions, as on the Mac, which caps no video's height.
    #expect(close(Figure.shownSize(.video, of: CGSize(width: 1080, height: 1920), column: 360), CGSize(width: 360, height: 640)))
    // A small video still takes the width: the Mac sizes a video by its figure, never by its pixels.
    #expect(close(Figure.shownSize(.video, of: CGSize(width: 160, height: 90), column: 350), CGSize(width: 350, height: 196.875)))
    #expect(Figure.shownSize(.video, of: .zero, column: 350) == .zero)
}

@Test func aPicturesSizeIsStillThePicturesRule() {
    #expect(close(Figure.shownSize(.picture, of: CGSize(width: 1000, height: 4000), column: 350), Picture.shownSize(of: CGSize(width: 1000, height: 4000), column: 350)))
}

@Test func aPostersKeyIsItsFileWithAMarkAndThePictureKeepsItsOwn() throws {
    let folder = URL(filePath: "/tmp/Work space/assets", directoryHint: .isDirectory)
    let video = folder.appending(path: "clip #1 final.mov")
    let poster = Figure.cacheKey(video, .video)
    #expect(poster != video)
    #expect(poster.fragment == "poster")
    // The file's own name, spaces and number sign kept, is still the key's path.
    #expect(poster.path(percentEncoded: false) == video.path(percentEncoded: false))
    let picture = folder.appending(path: "ridge.png")
    #expect(Figure.cacheKey(picture, .picture) == picture)
}

@Test func aVideosLengthReadsAsAPlayerShowsIt() {
    #expect(Figure.duration(12) == "0:12")
    #expect(Figure.duration(11.6) == "0:12")
    #expect(Figure.duration(245) == "4:05")
    #expect(Figure.duration(3725) == "1:02:05")
    #expect(Figure.duration(.nan) == nil)
    #expect(Figure.duration(-1) == nil)
}

@Test func aVideosLinesNameItAsAVideo() {
    #expect(PictureWords.line(for: .downloading, kind: .video) == "iCloud is still downloading this video…")
    #expect(PictureWords.line(for: .missing, kind: .video) == "This video isn’t in the workspace folder.")
    #expect(PictureWords.line(for: .unreadable, kind: .video) == "Aleph on iPhone can’t play this video.")
    #expect(PictureWords.line(for: .ready(CGSize(width: 1, height: 1)), kind: .video) == nil)
    // A picture's lines are as they were.
    #expect(PictureWords.line(for: .missing) == "This picture isn’t in the workspace folder.")
}
