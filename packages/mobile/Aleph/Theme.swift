import SwiftUI
import UIKit
import CoreText

// The desktop's colours, light and dark, in its default theme
// (`packages/desktop/src/styles/tokens.css`), as hex from its oklch tokens.

extension Color {
    nonisolated init(light: UInt32, dark: UInt32, lightOpacity: Double = 1, darkOpacity: Double = 1) {
        func ui(_ hex: UInt32, _ alpha: Double) -> UIColor {
            UIColor(
                red: CGFloat((hex >> 16) & 0xff) / 255,
                green: CGFloat((hex >> 8) & 0xff) / 255,
                blue: CGFloat(hex & 0xff) / 255,
                alpha: alpha
            )
        }
        let l = ui(light, lightOpacity)
        let d = ui(dark, darkOpacity)
        self.init(uiColor: UIColor { $0.userInterfaceStyle == .dark ? d : l })
    }
}

nonisolated enum Ink {
    static let ink = Color(light: 0x15161e, dark: 0xe8e9f2)
    static let muted = Color(light: 0x56576a, dark: 0x9ea0b4)
    static let faint = Color(light: 0x8b8da2, dark: 0x6b6d80)
    static let ghost = Color(light: 0xb4b6c6, dark: 0x4f5061)
    static let surfaceActive = Color(light: 0xe7e8f2, dark: 0x2b2c37)
    static let ruleStrong = Color(light: 0xd2d3e0, dark: 0x3a3b48)
    static let accent = Color(light: 0x3c4ac4, dark: 0x8b94f5)
    static let accentHover = Color(light: 0x303ca6, dark: 0xa0aaf8)
    static let accentEdge = Color(light: 0xbfcbf3, dark: 0x454a8f)
    /// Inline code's and a code block's ground: the ink at 7 %.
    static let codeGround = Color(light: 0x15161e, dark: 0xe8e9f2, lightOpacity: 0.07, darkOpacity: 0.07)
    static let highlight = Color(light: 0xfce765, dark: 0xdcbc33, lightOpacity: 0.8, darkOpacity: 0.32)
}

/// A tag colour's three uses: a chip's text and ground, and a tagged row's bullet.
nonisolated struct TagPaint: Sendable {
    let text: Color
    let ground: Color
    let bullet: Color
}

nonisolated enum TagColors {
    /// By the colour's name (`TAG_COLOR_NAMES`): text, ground and bullet, each light then dark.
    private static let table: [String: (UInt32, UInt32, UInt32, UInt32, UInt32, UInt32)] = [
        "neutral": (0x525369, 0x9496ae, 0xececef, 0x2a2b34, 0xb3b5ce, 0x4e4f65),
        "purple": (0x6929c4, 0x8a3ffc, 0xeeebfb, 0x28243e, 0xc493ff, 0x6500cb),
        "cyan": (0x1192e8, 0x33b1ff, 0xebf5fe, 0x222e3d, 0x51bfff, 0x00569d),
        "teal": (0x005d5d, 0x007d79, 0xe7eeee, 0x1e282e, 0x7cc7c6, 0x00615d),
        "magenta": (0x9f1853, 0xff7eb6, 0xf8e9ec, 0x372935, 0xff83b0, 0x901257),
        "red": (0xfa4d56, 0xfa4d56, 0xffefee, 0x37252b, 0xff7578, 0xa70010),
        "maroon": (0x570408, 0xb05551, 0xefe5e4, 0x2e242a, 0xf79a91, 0x87302f),
        "green": (0x198038, 0x6fdc8c, 0xe9f2ea, 0x273331, 0x72d083, 0x00671c),
        "blue": (0x002d9c, 0x4589ff, 0xe4eaf7, 0x222a3e, 0x77b3ff, 0x0046b6),
        "pink": (0xee538b, 0xd12771, 0xffeff3, 0x33222d, 0xff79ae, 0xa0004b),
        "yellow": (0xb28600, 0xd2a106, 0xf7f3ea, 0x312d28, 0xdeb046, 0x754700),
        "aqua": (0x009d9a, 0x08bdba, 0xebf5f5, 0x223035, 0x53cdc9, 0x006564),
    ]

    /// A tag with no colour takes the accent.
    private static let accent = TagPaint(
        text: Ink.accent,
        ground: Color(light: 0x3c4ac4, dark: 0x8b94f5, lightOpacity: 0.1, darkOpacity: 0.14),
        bullet: Color(light: 0x3c4ac4, dark: 0x8b94f5, lightOpacity: 0.45, darkOpacity: 0.55)
    )

    private static let paints: [String: TagPaint] = table.mapValues { t in
        TagPaint(text: Color(light: t.0, dark: t.1), ground: Color(light: t.2, dark: t.3), bullet: Color(light: t.4, dark: t.5))
    }

    static func paint(_ name: String?) -> TagPaint {
        name.flatMap { paints[$0] } ?? accent
    }
}

/// The desktop's faces (2026-11-14): Geist for the text, Geist Mono for code,
/// bundled with the app (`Fonts/`, OFL 1.1, `Geist-OFL.txt`) and registered at
/// launch. Each takes a text style, so Dynamic Type sizes them as the
/// system's faces were; a weight picks Geist's named instance.
nonisolated enum Face {
    /// Every font file bundled with the app, registered for this process.
    static func register() {
        let urls = (Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: nil) ?? [])
            + (Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: "Fonts") ?? [])
        for url in urls {
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
    }

    static func text(_ style: Font.TextStyle, weight: Font.Weight = .regular) -> Font {
        .custom(name("Geist", weight), size: size(of: style), relativeTo: style)
    }

    static func text(size: CGFloat, weight: Font.Weight = .regular) -> Font {
        .custom(name("Geist", weight), fixedSize: size)
    }

    static func code(_ style: Font.TextStyle, weight: Font.Weight = .regular) -> Font {
        .custom(name("GeistMono", weight), size: size(of: style), relativeTo: style)
    }

    /// The UIKit font for a navigation bar's titles.
    static func uiText(_ style: UIFont.TextStyle, weight: Font.Weight) -> UIFont {
        UIFont(name: name("Geist", weight), size: UIFont.preferredFont(forTextStyle: style).pointSize)
            ?? .preferredFont(forTextStyle: style)
    }

    private static func name(_ family: String, _ weight: Font.Weight) -> String {
        switch weight {
        case .medium: "\(family)-Medium"
        case .semibold: "\(family)-SemiBold"
        case .bold: "\(family)-Bold"
        default: "\(family)-Regular"
        }
    }

    private static func size(of style: Font.TextStyle) -> CGFloat {
        let ui: UIFont.TextStyle = switch style {
        case .largeTitle: .largeTitle
        case .title: .title1
        case .title2: .title2
        case .title3: .title3
        case .headline: .headline
        case .subheadline: .subheadline
        case .callout: .callout
        case .footnote: .footnote
        case .caption: .caption1
        case .caption2: .caption2
        default: .body
        }
        // The size at the default Dynamic Type, which `relativeTo` scales.
        return UIFont.preferredFont(forTextStyle: ui, compatibleWith: UITraitCollection(preferredContentSizeCategory: .large)).pointSize
    }
}
