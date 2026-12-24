import SwiftUI

struct GradeMark: View {
    let grade: String
    var size: CGFloat = 26

    static let guide: [(String, String)] = [
        ("Brilliant", "A strong sacrifice that keeps you at least equal."),
        ("Great", "One move stands out from the alternatives."),
        ("Best", "Stockfish’s first choice or a checkmate."),
        ("Excellent", "Nearly as strong as the best move."),
        ("Good", "A sound move that gives up a small edge."),
        ("Inaccuracy", "A small slip that helps your opponent."),
        ("Mistake", "A move that hurts your winning chances."),
        ("Miss", "A winning position slipped back to equality."),
        ("Blunder", "A major loss of winning chances or a forced mate against you.")
    ]

    static func color(_ grade: String) -> Color { Color(hex: mark(grade).color) }

    // The best move wears the icon's own gold and navy.
    private static func mark(_ grade: String) -> (icon: String, second: String?, color: Int) {
        switch grade {
        case "Brilliant": ("exclamationmark", "exclamationmark", 0x00958a)
        case "Great": ("exclamationmark", nil, 0x2371d8)
        case "Best": ("star.fill", nil, 0xf0b63c)
        case "Excellent": ("checkmark", "checkmark", 0x25855c)
        case "Good": ("checkmark", nil, 0x527d94)
        case "Inaccuracy": ("questionmark", "exclamationmark", 0xcb830e)
        case "Mistake": ("questionmark", nil, 0xdb681f)
        case "Miss": ("scope", nil, 0xc63e69)
        case "Blunder": ("questionmark", "questionmark", 0xcf3337)
        // Not a grade. It marks the mated king with the # from the notation.
        case "Checkmate": ("number", nil, 0xd8362f)
        default: ("xmark", nil, 0xce3940)
        }
    }

    var body: some View {
        let doubleCheck = grade == "Excellent"
        let mark = Self.mark(grade)
        let face = Color(hex: mark.color)
        HStack(spacing: doubleCheck ? -size * 0.26 : 0) {
            Image(systemName: mark.icon)
            if let second = mark.second {
                Image(systemName: second)
                    .shadow(color: doubleCheck ? face : .clear, radius: 0, x: -size * 0.055)
            }
        }
        .font(.system(size: size * (doubleCheck ? 0.43 : mark.second == nil ? 0.55 : 0.5),
                      weight: .heavy))
        .foregroundStyle(grade == "Best" ? Theme.navy : .white)
        .frame(width: size, height: size)
        .background {
            Circle().fill(face.gradient)
                .overlay {
                    Circle().strokeBorder(LinearGradient(colors: [.white.opacity(0.75), .black.opacity(0.18)],
                                                         startPoint: .top, endPoint: .bottom), lineWidth: size * 0.055)
                }
                .padding(size * 0.03)
                .background(.white, in: Circle())
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(grade)
    }
}

enum StreakBadge: Int, CaseIterable, Identifiable {
    case ember = 3, volt = 5, orbit = 10, crown = 25, phoenix = 50, prism = 100

    var id: Int { rawValue }
    var name: String { String(describing: self).capitalized }

    var symbol: String {
        switch self {
        case .ember: "flame.fill"
        case .volt: "bolt.fill"
        case .orbit: "sparkles"
        case .crown: "crown.fill"
        case .phoenix: "bird.fill"
        case .prism: "diamond.fill"
        }
    }

    var color: Color {
        switch self {
        case .ember: Color(hex: 0xe86f2c)
        case .volt: Color(hex: 0x3f74d6)
        case .orbit: Color(hex: 0x7b5cc4)
        case .crown: Color(hex: 0xe3a52f)
        case .phoenix: Color(hex: 0xd9485f)
        case .prism: Color(hex: 0x1f8f8a)
        }
    }

    static func earned(at streak: Int) -> Self? {
        allCases.last { streak >= $0.rawValue }
    }

    static func next(after streak: Int) -> Self? {
        allCases.first { streak < $0.rawValue }
    }

    static func unlocked(at streak: Int, previousBest: Int) -> Self? {
        streak > previousBest ? Self(rawValue: streak) : nil
    }
}

// A shield with the rook's battlements along the top.
struct ShieldShape: Shape {
    var inset: CGFloat = 0

    func path(in frame: CGRect) -> Path {
        let rect = frame.insetBy(dx: inset, dy: inset)
        let w = rect.width, h = rect.height
        func at(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: rect.minX + x * w, y: rect.minY + y * h) }
        var path = Path()
        path.move(to: at(0.08, 0.05))
        for (x, y) in [(0.3, 0.05), (0.3, 0.19), (0.39, 0.19), (0.39, 0.05), (0.61, 0.05), (0.61, 0.19),
                       (0.7, 0.19), (0.7, 0.05), (0.92, 0.05), (0.92, 0.55)] as [(CGFloat, CGFloat)] {
            path.addLine(to: at(x, y))
        }
        path.addCurve(to: at(0.5, 0.98), control1: at(0.92, 0.79), control2: at(0.68, 0.91))
        path.addCurve(to: at(0.08, 0.55), control1: at(0.32, 0.91), control2: at(0.08, 0.79))
        path.closeSubpath()
        return path
    }
}

struct Medal: View {
    let badge: StreakBadge
    var size: CGFloat = 50
    var earned = true

    var body: some View {
        let line = StrokeStyle(lineWidth: size * 0.07, lineJoin: .round)
        let rim = earned ? Theme.gold : Color(uiColor: .systemGray3)
        ZStack {
            ShieldShape(inset: size * 0.035).stroke(rim, style: line)
            ShieldShape(inset: size * 0.035).fill(rim)
            ShieldShape(inset: size * 0.09)
                .fill((earned ? badge.color : Color(uiColor: .systemGray2)).gradient)
            Image(systemName: badge.symbol)
                .font(.system(size: size * 0.38, weight: .bold))
                .foregroundStyle(.white)
                .shadow(color: .black.opacity(0.2), radius: 0, y: size * 0.02)
                .offset(y: size * 0.05)
        }
            .frame(width: size, height: size)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(badge.name)
    }
}

// Keep the same bottom action and tap target across hints, solutions and practice.
struct PuzzleAction: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
        }
        .buttonStyle(KeyStyle())
    }
}
