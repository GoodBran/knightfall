import SwiftUI

extension Color {
    init(hex: Int) {
        self.init(uiColor: UIColor(hex: hex))
    }

    init(day: Int, night: Int) {
        self.init(uiColor: UIColor { UIColor(hex: $0.userInterfaceStyle == .dark ? night : day) })
    }
}

private extension UIColor {
    convenience init(hex: Int) {
        self.init(red: CGFloat((hex >> 16) & 255) / 255, green: CGFloat((hex >> 8) & 255) / 255,
                  blue: CGFloat(hex & 255) / 255, alpha: 1)
    }
}

// Two inks from the app icon. Navy on gold by day, gold on navy by night.
enum Theme {
    static let navy = Color(hex: 0x1b2a48)
    static let gold = Color(hex: 0xf4c763)
    static let flame = Color(day: 0xe5701c, night: 0xff9a3d)
    static let coral = Color(hex: 0xe2574c)

    static let text = Color(day: 0x18243d, night: 0xf8f1e0)
    static let quiet = Color(day: 0x665c45, night: 0xb3b6bf)
    static let accent = Color(day: 0x22355a, night: 0xf4c763)
    static let card = Color(day: 0xfffcf4, night: 0x25324f)
    static let wall = Color(day: 0x22355a, night: 0x2c3b62)

    static let field = LinearGradient(colors: [Color(day: 0xfbdf9a, night: 0x24304a), Color(day: 0xfdf3da, night: 0x0b111d)],
                                      startPoint: .top, endPoint: .bottom)
    static let disc = LinearGradient(colors: [Color(hex: 0xf8d276), Color(hex: 0xe9ae40)],
                                     startPoint: .topLeading, endPoint: .bottomTrailing)
    static let feathers = LinearGradient(colors: [Color(hex: 0x22355a), Color(hex: 0x111c31)],
                                         startPoint: .topLeading, endPoint: .bottomTrailing)
}

extension View {
    // Lists and forms sit on the same field as the board.
    func onField() -> some View {
        scrollContentBackground(.hidden).background(Theme.field.ignoresSafeArea())
    }

    // iOS 26 shades the navigation bar above any scroll view, even a short sideways one.
    @ViewBuilder func withoutTopEdgeEffect() -> some View {
        if #available(iOS 26, *) { scrollEdgeEffectHidden(true, for: .top) } else { self }
    }
}

// A key with real travel. It drops onto its base under the finger.
struct KeyStyle: ButtonStyle {
    var primary = true
    @Environment(\.isEnabled) private var enabled
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    static let travel: CGFloat = 5

    func makeBody(configuration: Configuration) -> some View {
        let face = primary ? Color(day: 0x24375e, night: 0xf4c763) : Color(day: 0xfffaec, night: 0x32436a)
        let base = primary ? Color(day: 0x0e172a, night: 0xb57e22) : Color(day: 0xe3c37c, night: 0x182238)
        let ink = primary ? Color(day: 0xf8d276, night: 0x141d2f) : Color(day: 0x22355a, night: 0xf8d276)
        let shape = RoundedRectangle(cornerRadius: 19, style: .continuous)
        let drop = configuration.isPressed ? Self.travel : 0
        configuration.label
            .font(.headline)
            .foregroundStyle(ink)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(face, in: shape)
            .overlay { shape.strokeBorder(.white.opacity(primary ? 0.12 : 0.3), lineWidth: 1) }
            .offset(y: reduceMotion ? 0 : drop)
            .background { shape.fill(base).offset(y: Self.travel) }
            .padding(.bottom, Self.travel)
            .contentShape(Rectangle())
            .opacity(enabled ? 1 : 0.6)
            .animation(reduceMotion ? nil : configuration.isPressed ? .easeOut(duration: 0.04) :
                        .spring(duration: 0.22, bounce: 0.5), value: configuration.isPressed)
    }
}
