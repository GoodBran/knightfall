import SwiftUI

// A long streak sets the board's frame alight. The steps match the Volt, Orbit and Crown badges.
enum StreakHeat: Int, Comparable {
    case cold, warm, hot, blazing

    init(streak: Int) {
        self = streak >= 25 ? .blazing : streak >= 10 ? .hot : streak >= 5 ? .warm : .cold
    }

    static func < (a: Self, b: Self) -> Bool { a.rawValue < b.rawValue }

    // From the top of the frame to the bottom.
    var wall: [Color] {
        switch self {
        case .cold: [Theme.wall, Theme.wall, Theme.wall]
        case .warm: [Color(hex: 0xf0852f), Theme.wall, Theme.wall]
        case .hot: [Color(hex: 0xf78f2c), Color(hex: 0xc9481c), Theme.wall]
        case .blazing: [Color(hex: 0xffab26), Color(hex: 0xee5f1c), Color(hex: 0xb02a1a)]
        }
    }

    var glow: Color { Color(hex: self == .blazing ? 0xffa22e : 0xf0762a) }
    var wave: Color { Color(hex: [0xf4c763, 0xffb53d, 0xff9330, 0xffd35a][rawValue]) }
    var flame: LinearGradient {
        let tones = [[0xe5701c, 0xe5701c], [0xff9a3d, 0xe5601c], [0xffc83f, 0xea4f1a], [0xffe88a, 0xff6a1a]][rawValue]
        return LinearGradient(colors: tones.map { Color(hex: $0) }, startPoint: .bottom, endPoint: .top)
    }

    var embers: Int { [0, 8, 16, 28][rawValue] }
    // How high the fire climbs above the frame.
    var reach: CGFloat { [0, 9, 16, 25][rawValue] }
}

// Stays in place from puzzle to puzzle, so the fire never restarts between them.
struct HeatWall: View {
    let heat: StreakHeat
    let streak: Int
    let side: CGFloat
    var paused = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var flares = 0
    @State private var smoke = 0

    static let border: CGFloat = 6

    var body: some View {
        let wall = RoundedRectangle(cornerRadius: side * 0.034 + Self.border, style: .continuous)
        let live = heat > .cold && !reduceMotion && !ProcessInfo.processInfo.isLowPowerModeEnabled
        ZStack {
            wall.fill(Theme.wall)
                .shadow(color: Theme.navy.opacity(0.3), radius: 10, y: 7)
            // One layer per level, so each fades into the next and the frame cools slowly at the end.
            ForEach([StreakHeat.warm, .hot, .blazing], id: \.self) { level in
                wall.fill(LinearGradient(colors: level.wall, startPoint: .top, endPoint: .bottom))
                    .shadow(color: level.glow.opacity(heat == level ? 0.24 * Double(level.rawValue) : 0), radius: 5 + 5 * CGFloat(level.rawValue))
                    .opacity(heat >= level ? 1 : 0)
            }
            .animation(reduceMotion ? nil : .easeOut(duration: heat == .cold ? 1.1 : 0.5), value: heat)
            // The frame flashes once when it catches fire.
            if !reduceMotion {
                wall.stroke(Color(hex: 0xfff1bf), lineWidth: 5)
                    .keyframeAnimator(initialValue: 0.0, trigger: flares) { content, glow in
                        content.opacity(glow).blur(radius: 3).scaleEffect(1 + 0.03 * glow)
                    } keyframes: { _ in
                        CubicKeyframe(flares > 0 ? 1 : 0, duration: 0.1)
                        CubicKeyframe(0, duration: 0.6)
                    }
            }
            if live {
                Fire(heat: heat, paused: paused).transition(.opacity.animation(.easeOut(duration: 0.4)))
            }
            if smoke > 0 && !reduceMotion {
                Expiring(after: Smoke.length) { Smoke() }.id(smoke)
            }
        }
        .padding(-Self.border)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        // Follow the streak itself. Opening analysis cools the frame but loses nothing.
        .onChange(of: StreakHeat(streak: streak)) { old, new in
            if new > old { flares += 1 } else if new == .cold { smoke += 1 }
        }
    }

    // A point on the straight part of the top edge, from 0 at the left to 1 at the right.
    static func edge(_ part: Double, width: CGFloat) -> CGFloat {
        let corner = (width - border * 2) * 0.034 + border * 2
        return corner + (width - corner * 2) * part
    }
}

private func noise(_ index: Int, _ salt: Double) -> Double {
    let value = sin(Double(index) * 12.9898 + salt * 78.233) * 43758.5453
    return value - value.rounded(.down)
}

// One soft sheet of fire rolling along the top edge, with embers drifting off it.
private struct Fire: View {
    let heat: StreakHeat
    let paused: Bool

    private static let sky: CGFloat = 64

    var body: some View {
        // Thirty frames a second is plenty for a flicker and spares the battery.
        TimelineView(.animation(minimumInterval: 1 / 30, paused: paused)) { timeline in
            let time = timeline.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 10_000)
            Canvas { context, size in
                let ground = Self.sky
                var fire = context
                // The fire stands behind the edge, so the frame itself stays clean.
                fire.clip(to: Path(CGRect(x: 0, y: 0, width: size.width, height: ground + 0.5)))
                fire.addFilter(.blur(radius: 1.1))
                for (layer, look) in ([(1.0, 0xee5a1a), (0.7, 0xff9a24), (0.42, 0xffe490)] as [(Double, Int)]).enumerated() {
                    let reach = heat.reach * look.0
                    let color = Color(hex: look.1)
                    fire.fill(Self.sheet(width: size.width, ground: ground, reach: reach, time: time, salt: Double(layer)),
                              with: .linearGradient(Gradient(colors: [color, color.opacity(0.7), color.opacity(0.1)]),
                                                    startPoint: CGPoint(x: 0, y: ground), endPoint: CGPoint(x: 0, y: ground - reach)))
                }
                for index in 0..<heat.embers {
                    let life = 1.5 + 1.3 * noise(index, 1)
                    let turn = time / life + noise(index, 2)
                    let age = turn - turn.rounded(.down)
                    let pass = index + Int(turn.truncatingRemainder(dividingBy: 97)) * 31
                    let x = HeatWall.edge(noise(pass, 3), width: size.width) + 7 * sin(age * 6 + noise(pass, 5) * 6)
                    let y = ground - (24 + 30 * noise(pass, 6)) * age
                    let dot = (1.4 + 1.9 * noise(pass, 7)) * (1 - 0.6 * age)
                    var ember = context
                    ember.opacity = min(1, age * 8) * (1 - age)
                    ember.fill(Path(ellipseIn: CGRect(x: x - dot, y: y - dot, width: dot * 2, height: dot * 2)),
                               with: .color(Color(hex: index.isMultiple(of: 3) ? 0xffc247 : 0xf0702a)))
                }
            }
        }
        .padding(.top, -Self.sky)
    }

    // Smooth noise sets the height, so no two licks match and none repeat.
    private static func sheet(width: CGFloat, ground: CGFloat, reach: CGFloat, time: Double, salt: Double) -> Path {
        Path { path in
            let start = HeatWall.edge(0, width: width), end = HeatWall.edge(1, width: width)
            path.move(to: CGPoint(x: start, y: ground + 4))
            for x in stride(from: start, through: end, by: 3) {
                let slow = drift(x / 40 + time * 0.3, time * 1.2, 0)
                let quick = drift(x / 13 - time * 0.4, time * 3, salt + 4)
                let ends = min(1, min(x - start, end - x) / 26)
                let lick = 0.14 + 2 * pow(0.45 * slow + 0.55 * quick, 2.2)
                // Eases toward the limit, so tall licks keep a rounded tip.
                path.addLine(to: CGPoint(x: x, y: ground - reach * (1 - exp(-lick)) * ends))
            }
            path.addLine(to: CGPoint(x: end, y: ground + 4))
            path.closeSubpath()
        }
    }

    // Value noise over position and time, from 0 to 1.
    private static func drift(_ x: Double, _ time: Double, _ salt: Double) -> Double {
        let column = x.rounded(.down), row = time.rounded(.down)
        let across = ease(x - column), along = ease(time - row)
        func corner(_ dx: Double, _ dy: Double) -> Double {
            noise(Int(column + dx) &* 57 &+ Int(row + dy) &* 131, salt + 20)
        }
        let near = corner(0, 0) + (corner(1, 0) - corner(0, 0)) * across
        let far = corner(0, 1) + (corner(1, 1) - corner(0, 1)) * across
        return near + (far - near) * along
    }

    private static func ease(_ part: Double) -> Double { part * part * (3 - 2 * part) }
}

// The last of the fire, when a streak ends.
private struct Smoke: View {
    @State private var clock = EffectClock()

    static let length = 1.8
    private static let sky: CGFloat = 64

    var body: some View {
        TimelineView(.animation) { timeline in
            let time = clock.time(at: timeline.date)
            Canvas { context, size in
                for index in 0..<14 {
                    let age = (time - 0.3 * noise(index, 1)) / 1.4
                    guard age > 0, age < 1 else { continue }
                    let x = HeatWall.edge((Double(index) + noise(index, 11)) / 14, width: size.width)
                        + 8 * sin(age * 4 + Double(index))
                    let y = Self.sky - (28 + 30 * noise(index, 12)) * age
                    let puff = 5 + 6 * noise(index, 13) + 13 * age
                    var wisp = context
                    wisp.opacity = 0.34 * sin(.pi * pow(age, 0.6))
                    wisp.fill(Path(ellipseIn: CGRect(x: x - puff, y: y - puff, width: puff * 2, height: puff * 2)),
                              with: .color(Color(hex: 0x6d7180)))
                }
            }
            .blur(radius: 5)
        }
        .padding(.top, -Self.sky)
    }
}
