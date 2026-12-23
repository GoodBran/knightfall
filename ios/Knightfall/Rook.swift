import SwiftUI

// The bird from Artwork/Rook.svg, on the same 256-point grid.
private struct BirdShape: Shape {
    func path(in rect: CGRect) -> Path {
        let points: (CGFloat, CGFloat) -> CGPoint = { CGPoint(x: $0, y: $1) }
        var path = Path()
        // The crown follows the curve of the head, and its back edge lines up with the neck.
        path.move(to: points(66, 46))
        for x in [88, 131] as [CGFloat] {
            path.addLine(to: points(x, 46))
            path.addLine(to: points(x, 61))
            path.addQuadCurve(to: points(x + 7, 68), control: points(x, 68))
            path.addLine(to: points(x + 14, 68))
            path.addQuadCurve(to: points(x + 21, 61), control: points(x + 21, 68))
            path.addLine(to: points(x + 21, 46))
        }
        path.addLine(to: points(174, 46))
        path.addLine(to: points(174, 91))
        path.addQuadCurve(to: points(66, 91), control: points(120, 77))
        path.closeSubpath()
        path.move(to: points(66, 106))
        path.addQuadCurve(to: points(174, 106), control: points(120, 92))
        path.addCurve(to: points(232, 146), control1: points(200, 112.7), control2: points(222, 124))
        path.addCurve(to: points(182, 155), control1: points(212, 144), control2: points(194, 147))
        path.addQuadCurve(to: points(175, 171), control: points(174, 161))
        path.addCurve(to: points(206, 262), control1: points(178, 196), control2: points(202, 214))
        path.addLine(to: points(26, 262))
        path.addCurve(to: points(66, 126), control1: points(28, 204), control2: points(66, 176))
        path.closeSubpath()
        let rounded = path.union(path.strokedPath(StrokeStyle(lineWidth: 8, lineJoin: .round)))
        return rounded.applying(CGAffineTransform(translationX: rect.minX, y: rect.minY)
            .scaledBy(x: rect.width / 256, y: rect.height / 256))
    }
}

private struct EyeShape: Shape {
    let mood: RookBird.Mood

    func path(in rect: CGRect) -> Path {
        Path { path in
            switch mood {
            case .calm:
                path.addEllipse(in: rect)
            case .happy:
                path.move(to: CGPoint(x: rect.minX, y: rect.maxY))
                path.addQuadCurve(to: CGPoint(x: rect.maxX, y: rect.maxY),
                                  control: CGPoint(x: rect.midX, y: rect.minY - rect.height * 0.5))
            case .sorry:
                path.move(to: CGPoint(x: rect.minX, y: rect.minY))
                path.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
                path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
            case .resting:
                path.move(to: CGPoint(x: rect.minX, y: rect.midY))
                path.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
            }
        }
    }
}

// Keeps the player company. It blinks while they think and reacts as each piece lands.
struct RookBird: View {
    enum Mood { case calm, happy, sorry, resting }
    var mood = Mood.calm
    var size: CGFloat = 48
    // A new value plays the reaction for the current mood.
    var beat = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var blinking = false

    private struct Pose {
        var y: CGFloat = 0
        var squash: CGFloat = 1
        var turn: Double = 0
    }

    var body: some View {
        let unit = size / 256
        let eye = (mood == .calm ? 23 : 27) * unit
        let hop: CGFloat = mood == .happy ? 1 : 0
        let shake: Double = mood == .sorry ? 1 : 0
        ZStack {
            Circle().fill(Theme.disc)
            ZStack {
                BirdShape().fill(Theme.feathers)
                Group {
                    if mood == .calm {
                        EyeShape(mood: mood).fill(Theme.gold)
                    } else {
                        EyeShape(mood: mood)
                            .stroke(Theme.gold, style: StrokeStyle(lineWidth: 9.5 * unit, lineCap: .round, lineJoin: .round))
                    }
                }
                .frame(width: eye, height: mood == .happy ? eye * 0.6 : eye)
                .scaleEffect(y: blinking && mood == .calm ? 0.1 : 1)
                .position(x: 148 * unit, y: 133 * unit)
            }
            .frame(width: size, height: size)
            .keyframeAnimator(initialValue: Pose(), trigger: reduceMotion ? 0 : beat) { content, pose in
                content
                    .scaleEffect(x: 2 - pose.squash, y: pose.squash, anchor: .bottom)
                    .rotationEffect(.degrees(pose.turn), anchor: .bottom)
                    .offset(y: pose.y)
            } keyframes: { _ in
                KeyframeTrack(\.y) {
                    CubicKeyframe(0, duration: 0.05)
                    CubicKeyframe(-0.26 * size * hop, duration: 0.12)
                    CubicKeyframe(0, duration: 0.12)
                    CubicKeyframe(-0.1 * size * hop, duration: 0.09)
                    CubicKeyframe(0, duration: 0.09)
                }
                KeyframeTrack(\.squash) {
                    CubicKeyframe(1 - 0.14 * hop, duration: 0.05)
                    CubicKeyframe(1 + 0.12 * hop, duration: 0.12)
                    CubicKeyframe(1 - 0.12 * hop, duration: 0.14)
                    SpringKeyframe(1, duration: 0.3, spring: .init(duration: 0.24, bounce: 0.5))
                }
                KeyframeTrack(\.turn) {
                    CubicKeyframe(-9 * shake, duration: 0.07)
                    CubicKeyframe(8 * shake, duration: 0.09)
                    CubicKeyframe(-5 * shake, duration: 0.08)
                    CubicKeyframe(0, duration: 0.08)
                }
            }
            // The disc hides the shoulders, but the crown may jump out over the top.
            .mask {
                ZStack {
                    Circle()
                    Rectangle().frame(width: size * 1.3, height: size).offset(y: -size * 0.5)
                }
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
        .task(id: mood) {
            guard !reduceMotion, mood == .calm else { return }
            while !Task.isCancelled {
                do {
                    try await Task.sleep(for: .seconds(.random(in: 2.4...5.5)))
                    withAnimation(.easeIn(duration: 0.06)) { blinking = true }
                    try await Task.sleep(for: .milliseconds(110))
                    withAnimation(.easeOut(duration: 0.09)) { blinking = false }
                } catch { blinking = false }
            }
        }
    }
}
