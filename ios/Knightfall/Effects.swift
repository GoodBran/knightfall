import SwiftUI

// Count from the first frame drawn, so a slow frame can't swallow the start of an effect.
final class EffectClock {
    private var start: Date?

    func time(at date: Date) -> Double {
        if start == nil { start = date }
        return date.timeIntervalSince(start ?? date)
    }
}

// One pass of light from the winning square to the corners of the board.
struct WinWave: View {
    let origin: String
    let whiteBelow: Bool
    let color: Color
    // A second front of fire follows the first at the highest heat.
    var echo: Color?
    @State private var clock = EffectClock()

    static let length = 1.05

    static func delay(from: String, to: String) -> Double {
        let gap = zip(from.utf8, to.utf8).map { Double($0) - Double($1) }
        return gap.count == 2 ? 0.02 + 0.045 * hypot(gap[0], gap[1]) : 0
    }

    var body: some View {
        TimelineView(.animation) { timeline in
            let time = clock.time(at: timeline.date)
            Canvas { context, size in
                let layout = BoardLayout(size.width, whiteBelow: whiteBelow)
                for (front, square) in [color, echo].enumerated().flatMap({ item in
                    item.element.map { tone in layout.squares.map { ((item.offset, tone), $0) } } ?? []
                }) {
                    let (order, color) = front
                    let phase = (time - 0.24 * Double(order) - Self.delay(from: origin, to: square)) / 0.28
                    guard phase > 0, phase < 1 else { continue }
                    let glow = sin(.pi * pow(phase, 0.62))
                    let center = layout.center(square)
                    let frame = CGRect(x: center.x, y: center.y, width: 0, height: 0)
                        .insetBy(dx: -layout.tile / 2, dy: -layout.tile / 2)
                    // Nearly solid at its peak. A thin gold turns muddy over the blue squares.
                    context.fill(Path(frame), with: .color(color.opacity(0.92 * glow)))
                }
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

// Sparks and feathers leave the winning square and fall away. The seed keeps every frame consistent.
struct Sparks: View {
    let center: CGPoint
    let tile: CGFloat
    let color: Color
    let count: Int
    @State private var clock = EffectClock()

    static let length = 1.1
    static let margin: CGFloat = 60

    var body: some View {
        TimelineView(.animation) { timeline in
            let time = clock.time(at: timeline.date)
            Canvas { context, _ in
                for index in 0..<count {
                    let random = { (salt: Double) -> Double in
                        let value = sin(Double(index) * 12.9898 + salt * 78.233) * 43758.5453
                        return value - value.rounded(.down)
                    }
                    let life = 0.55 + 0.45 * random(1)
                    let age = (time - 0.05 * random(2)) / life
                    guard age > 0, age < 1 else { continue }
                    let angle = 2 * .pi * (Double(index) + 0.7 * random(3)) / Double(count)
                    let reach = tile * (0.9 + 1.5 * random(4)) * (1 - pow(1 - age, 3))
                    let point = CGPoint(x: center.x + Self.margin + cos(angle) * reach,
                                        y: center.y + Self.margin + sin(angle) * reach + tile * 0.75 * age * age)
                    let size = tile * (0.11 + 0.09 * random(5)) * (1 - age * age)
                    var spark = context
                    spark.opacity = min(1, 2.2 * (1 - age))
                    spark.translateBy(x: point.x, y: point.y)
                    spark.rotate(by: .radians(angle + age * 3))
                    let tint = [color, .white, Theme.gold][index % 3]
                    if index % 4 == 3 {
                        // Feathers turn slowly and stay in the bird's own navy.
                        let feather = Self.feather(size * 3.1)
                        spark.rotate(by: .radians(sin(age * 7 + angle) * 0.7))
                        spark.fill(feather, with: .color(Theme.navy))
                        spark.stroke(feather, with: .color(Theme.gold), lineWidth: 0.8)
                    } else if index.isMultiple(of: 2) {
                        spark.fill(Self.star(size * 1.7), with: .color(tint))
                    } else {
                        spark.fill(Path(ellipseIn: CGRect(x: -size / 2, y: -size / 2, width: size, height: size)),
                                   with: .color(tint))
                    }
                }
            }
        }
        .padding(-Self.margin)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private static func feather(_ length: CGFloat) -> Path {
        Path { path in
            path.move(to: CGPoint(x: 0, y: -length / 2))
            path.addQuadCurve(to: CGPoint(x: 0, y: length / 2), control: CGPoint(x: length * 0.42, y: 0))
            path.addQuadCurve(to: CGPoint(x: 0, y: -length / 2), control: CGPoint(x: -length * 0.3, y: 0))
        }
    }

    private static func star(_ radius: CGFloat) -> Path {
        Path { path in
            path.move(to: CGPoint(x: 0, y: -radius))
            for turn in 1...4 {
                let angle = CGFloat(turn) * .pi / 2 - .pi / 2
                path.addQuadCurve(to: CGPoint(x: cos(angle) * radius, y: sin(angle) * radius), control: .zero)
            }
        }
    }
}

// A single outline that leaves the square as the piece lands.
struct LandingRing: View {
    let color: Color
    let tile: CGFloat
    @State private var out = false

    var body: some View {
        RoundedRectangle(cornerRadius: tile * 0.16, style: .continuous)
            .stroke(color, lineWidth: out ? 1 : tile * 0.11)
            .frame(width: tile, height: tile)
            .scaleEffect(out ? 1.55 : 0.92)
            .opacity(out ? 0 : 0.95)
            .onAppear { withAnimation(.easeOut(duration: 0.34)) { out = true } }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

// Slow beams behind a new medal.
private struct Rays: Shape {
    func path(in rect: CGRect) -> Path {
        Path { path in
            let center = CGPoint(x: rect.midX, y: rect.midY)
            for index in 0..<12 {
                let start = Angle.degrees(Double(index) * 30)
                path.move(to: center)
                path.addArc(center: center, radius: rect.width / 2, startAngle: start,
                            endAngle: start + .degrees(13), clockwise: false)
                path.closeSubpath()
            }
        }
    }
}

// Shown once, when a streak first reaches a badge. Taps pass through to the game.
struct BadgeUnlock: View {
    let badge: StreakBadge
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var visible = false
    @State private var gone = false

    static let length = 2.0

    private var rays: some View {
        Rays()
            .fill(RadialGradient(colors: [Theme.gold.opacity(0.5), Theme.gold.opacity(0)],
                                 center: .center, startRadius: 30, endRadius: 190))
            .frame(width: 400, height: 400)
            .rotationEffect(.degrees(visible && !reduceMotion ? 40 : 0))
            .animation(.linear(duration: Self.length + 0.4), value: visible)
            .scaleEffect(visible || reduceMotion ? 1 : 0.3)
            .opacity(visible ? 1 : 0)
            .offset(y: -32)
    }

    var body: some View {
        ZStack {
            RadialGradient(colors: [Color(hex: 0x111c31).opacity(0.93), Color(hex: 0x111c31).opacity(0.7)],
                           center: .center, startRadius: 20, endRadius: 240)
                .opacity(visible ? 1 : 0)
                // An overlay, so the beams never widen the board they cover.
                .overlay { rays }
            VStack(spacing: 14) {
                Medal(badge: badge, size: 112)
                    .shadow(color: badge.color.opacity(0.75), radius: 26)
                    .rotation3DEffect(.degrees(visible || reduceMotion ? 0 : -150), axis: (x: 0, y: 1, z: 0),
                                      perspective: 0.5)
                    .scaleEffect(visible || reduceMotion ? 1 : 0.25)
                VStack(spacing: 2) {
                    Text(badge.name).font(.system(.largeTitle, design: .rounded, weight: .heavy))
                        .foregroundStyle(Theme.gold)
                    Text("\(badge.rawValue) in a row").font(.headline).opacity(0.85)
                }
                .foregroundStyle(.white)
                .offset(y: visible || reduceMotion ? 0 : 14)
            }
            .opacity(visible ? 1 : 0)
        }
        .opacity(gone ? 0 : 1)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .task {
            do {
                // Let the winning move land first.
                try await Task.sleep(for: .milliseconds(280))
                withAnimation(reduceMotion ? .easeOut(duration: 0.2) : .spring(duration: 0.46, bounce: 0.42)) {
                    visible = true
                }
                try await Task.sleep(for: .seconds(Self.length - 0.28))
                withAnimation(.easeOut(duration: 0.28)) { gone = true }
            } catch {}
        }
    }
}

// Remove a frame-by-frame effect once it has played.
struct Expiring<Content: View>: View {
    let after: Double
    @ViewBuilder let content: Content
    @State private var done = false

    var body: some View {
        ZStack { if !done { content } }
            .task {
                do { try await Task.sleep(for: .seconds(after)) } catch { return }
                done = true
            }
    }
}

// The first drawing of these effects has a setup cost. Pay it at launch, not on the first win.
struct EffectWarmup: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        if !reduceMotion {
            Expiring(after: 0.6) {
                ZStack {
                    WinWave(origin: "e4", whiteBelow: true, color: Theme.gold)
                    Sparks(center: CGPoint(x: 100, y: 100), tile: 40, color: Theme.flame, count: 8)
                    GradeStamp(grade: "Best", size: 24)
                    GradeCallout(grade: "Best", tile: 40)
                }
                .frame(width: 200, height: 200)
            }
            .opacity(0.012)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }
}
