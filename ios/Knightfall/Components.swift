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

    private var mark: (icon: String, second: String?, color: Int) {
        switch grade {
        case "Brilliant": ("exclamationmark", "exclamationmark", 0x00958a)
        case "Great": ("exclamationmark", nil, 0x2371d8)
        case "Best": ("star.fill", nil, 0x509c32)
        case "Excellent": ("checkmark", "checkmark", 0x25855c)
        case "Good": ("checkmark", nil, 0x527d94)
        case "Inaccuracy": ("questionmark", "exclamationmark", 0xcb830e)
        case "Mistake": ("questionmark", nil, 0xdb681f)
        case "Miss": ("scope", nil, 0xc63e69)
        case "Blunder": ("questionmark", "questionmark", 0xcf3337)
        default: ("xmark", nil, 0xce3940)
        }
    }

    var body: some View {
        let doubleCheck = grade == "Excellent"
        HStack(spacing: doubleCheck ? -size * 0.26 : 0) {
            Image(systemName: mark.icon)
            if let second = mark.second {
                Image(systemName: second)
                    .shadow(color: doubleCheck ? Color(hex: mark.color) : .clear, radius: 0, x: -size * 0.055)
            }
        }
        .font(.system(size: size * (doubleCheck ? 0.43 : mark.second == nil ? 0.55 : 0.5),
                      weight: .heavy))
        .foregroundStyle(.white)
        .frame(width: size, height: size)
        .background(Color(hex: mark.color), in: Circle())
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
        case .ember: .orange
        case .volt: .blue
        case .orbit: .purple
        case .crown: .mint
        case .phoenix: .pink
        case .prism: .indigo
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

struct Medal: View {
    let badge: StreakBadge
    var size: CGFloat = 50
    var earned = true

    var body: some View {
        Image(systemName: badge.symbol)
            .font(.system(size: size * 0.46, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .background((earned ? badge.color : Color(uiColor: .systemGray3)).gradient, in: Circle())
            .overlay { Circle().inset(by: size * 0.08).stroke(.white.opacity(0.52), lineWidth: 1) }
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
                .font(.headline)
                .frame(maxWidth: .infinity, minHeight: 28)
        }
        .buttonStyle(.borderedProminent)
        .buttonBorderShape(.capsule)
        .controlSize(.large)
    }
}
