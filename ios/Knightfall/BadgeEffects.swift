import SwiftUI

// The grade drops onto the corner of the piece like a stamp: large, fast, then a hard stop.
struct GradeStamp: View {
    let grade: String
    let size: CGFloat
    var delay = 0.0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var down = false

    // When the stamp touches the board. The haptic uses the same time.
    static let contact = 0.1

    private struct Frame {
        var scale: CGFloat = 2.7
        var opacity: Double = 0
        var turn: Double = -28
        var ring: CGFloat = 0
    }

    var body: some View {
        let mark = GradeMark(grade: grade, size: size)
        let tint = GradeMark.color(grade), size = size
        if reduceMotion {
            mark
        } else {
            mark
                .keyframeAnimator(initialValue: Frame(), trigger: down) { content, frame in
                    ZStack {
                        Circle()
                            .stroke(tint, lineWidth: size * 0.2 * (1 - frame.ring))
                            .scaleEffect(1 + 1.25 * frame.ring)
                            .opacity(frame.ring > 0 ? 1 - frame.ring : 0)
                        content
                            .rotationEffect(.degrees(frame.turn))
                            .scaleEffect(frame.scale)
                            .opacity(frame.opacity)
                    }
                } keyframes: { _ in
                    KeyframeTrack(\.scale) {
                        LinearKeyframe(2.7, duration: max(0.001, delay))
                        CubicKeyframe(0.82, duration: Self.contact)
                        SpringKeyframe(1, duration: 0.34, spring: .init(duration: 0.24, bounce: 0.55))
                    }
                    KeyframeTrack(\.opacity) {
                        LinearKeyframe(0, duration: max(0.001, delay))
                        LinearKeyframe(1, duration: 0.05)
                    }
                    KeyframeTrack(\.turn) {
                        LinearKeyframe(-28, duration: max(0.001, delay))
                        CubicKeyframe(7, duration: Self.contact)
                        SpringKeyframe(0, duration: 0.34, spring: .init(duration: 0.26, bounce: 0.5))
                    }
                    KeyframeTrack(\.ring) {
                        LinearKeyframe(0, duration: max(0.001, delay))
                        LinearKeyframe(0.001, duration: Self.contact)
                        CubicKeyframe(1, duration: 0.34)
                    }
                }
                .onAppear { down = true }
        }
    }
}

// Says the grade or checkmate out loud, beside the piece. It outlives the badge, so a quick reply can't cut it short.
struct GradeCallout: View {
    let text: String
    let tile: CGFloat
    var scale: CGFloat = 0.36
    // Drifts away from the piece, so down when it sits below.
    var below = false
    @State private var up = false

    static let length = 0.95

    private struct Frame {
        var y: CGFloat = 0.3
        var scale: CGFloat = 0.4
        var opacity: Double = 0
    }

    var body: some View {
        Text(text)
            .font(.system(size: tile * scale, weight: .heavy, design: .rounded))
            .foregroundStyle(Theme.gold)
            .padding(.horizontal, tile * 0.22).padding(.vertical, tile * 0.08)
            .background(Theme.navy, in: Capsule())
            .overlay { Capsule().strokeBorder(Theme.gold, lineWidth: 1.5) }
            .fixedSize()
            .shadow(color: .black.opacity(0.25), radius: 4, y: 2)
            .keyframeAnimator(initialValue: Frame(), trigger: up) { content, frame in
                content.scaleEffect(frame.scale).opacity(frame.opacity).offset(y: frame.y * tile * (below ? -1 : 1))
            } keyframes: { _ in
                KeyframeTrack(\.y) {
                    SpringKeyframe(0, duration: 0.3, spring: .init(duration: 0.26, bounce: 0.4))
                    LinearKeyframe(-0.08, duration: 0.36)
                    CubicKeyframe(-0.4, duration: 0.2)
                }
                KeyframeTrack(\.scale) {
                    SpringKeyframe(1, duration: 0.3, spring: .init(duration: 0.24, bounce: 0.5))
                }
                KeyframeTrack(\.opacity) {
                    LinearKeyframe(1, duration: 0.08)
                    LinearKeyframe(1, duration: 0.58)
                    LinearKeyframe(0, duration: 0.2)
                }
            }
            .onAppear { up = true }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

// Where a flying badge leaves the board and where it belongs in the tray.
struct FlightEnds: PreferenceKey {
    struct Ends {
        var from: Anchor<CGRect>?
        var to: Anchor<CGRect>?
    }
    static let defaultValue = Ends()
    static func reduce(value: inout Ends, nextValue: () -> Ends) {
        let next = nextValue()
        value.from = value.from ?? next.from
        value.to = value.to ?? next.to
    }
}

// Lifts off, swings out and speeds up into the tray.
struct BadgeFlight: View {
    let grade: String
    let from: CGRect
    let to: CGRect
    @State private var away = false

    static let length = 0.4

    nonisolated private func place(_ time: CGFloat) -> CGPoint {
        let swing: CGFloat = from.midX > to.midX ? 70 : -40
        let bend = CGPoint(x: (from.midX + to.midX) / 2 + swing, y: from.midY - 24)
        let rest = 1 - time
        let a = rest * rest, b = 2 * rest * time, c = time * time
        return CGPoint(x: a * from.midX + b * bend.x + c * to.midX, y: a * from.midY + b * bend.y + c * to.midY)
    }

    nonisolated private func scale(_ time: CGFloat) -> CGFloat {
        let end = to.width / max(1, from.width)
        let swell = 0.5 * sin(.pi * min(1, time * 1.4)) * (1 - time)
        return 1 + (end - 1) * time + swell
    }

    var body: some View {
        GradeMark(grade: grade, size: from.width)
            .keyframeAnimator(initialValue: CGFloat(0), trigger: away) { content, time in
                content
                    .scaleEffect(scale(time))
                    .rotationEffect(.degrees(-360 * Double(time)))
                    .position(place(time))
            } keyframes: { _ in
                CubicKeyframe(0.12, duration: Self.length * 0.3)
                CubicKeyframe(1, duration: Self.length * 0.7)
            }
            .onAppear { away = true }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

// The grades collected in this puzzle. A slot opens first, then the badge drops in.
struct BadgeTray: View {
    let tokens: [Token]
    let flying: Token?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: -4) {
            // Long lines keep the latest badges.
            ForEach(tokens.suffix(5)) { token in
                let waiting = token == flying
                GradeMark(grade: token.grade, size: 21)
                    .scaleEffect(waiting ? 0.2 : 1)
                    .opacity(waiting ? 0 : 1)
                    .animation(reduceMotion || waiting ? nil : .spring(duration: 0.3, bounce: 0.6), value: waiting)
                    .anchorPreference(key: FlightEnds.self, value: .bounds) {
                        FlightEnds.Ends(to: waiting ? $0 : nil)
                    }
                    .transition(.scale(scale: 0.2).combined(with: .opacity))
            }
        }
        .animation(reduceMotion ? nil : .spring(duration: 0.28, bounce: 0.35), value: tokens)
    }
}
