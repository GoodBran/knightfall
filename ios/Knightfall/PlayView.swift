import SwiftUI

struct PlayHeader: View {
    let game: Game
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let streak = game.displayedStreak
        let showGlow = !reduceMotion && streak > 0
        let next = StreakBadge.next(after: streak)
        // Closes on the solve that earns a badge, then starts toward the next one.
        let progress = game.unlockedBadge == nil ? next.map { Double(streak) / Double($0.rawValue) } ?? 1 : 1
        HStack(alignment: .center) {
            Text("Puzzle \(game.round.number)")
                .font(.largeTitle.bold())
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            if game.round.review {
                Text("Practice").font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
            } else {
                Button {
                    game.panel = .streaks
                } label: {
                    HStack(spacing: 7) {
                        let flame = Image(systemName: "flame.fill")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(streak > 0 ? Color.orange : .secondary)
                        ZStack {
                            if reduceMotion {
                                flame
                            } else {
                                flame.symbolEffect(.bounce, options: .nonRepeating.speed(1.25), value: game.streakWinID)
                            }
                            Circle().stroke(.quaternary, lineWidth: 3)
                            Circle().trim(from: 0, to: progress)
                                .stroke(.orange, style: StrokeStyle(lineWidth: 3, lineCap: .round))
                                .rotationEffect(.degrees(-90))
                                .opacity(streak > 0 ? 1 : 0)
                                .animation(reduceMotion ? nil : .spring(duration: 0.6, bounce: 0.2), value: progress)
                        }
                        .frame(width: 31, height: 31)
                        Text(streak.formatted())
                            .monospacedDigit()
                            .contentTransition(reduceMotion ? .identity : .numericText(value: Double(streak)))
                            .animation(reduceMotion ? nil : .snappy(duration: 0.36), value: game.streakWinID)
                    }
                    .font(.title3.weight(.semibold))
                    .keyframeAnimator(initialValue: 0.0, trigger: game.streakWinID) { content, glow in
                        content.background {
                            Capsule().fill(.orange.opacity(showGlow ? glow : 0))
                                .padding(.horizontal, -9).padding(.vertical, -6)
                        }
                    } keyframes: { _ in
                        CubicKeyframe(0.16, duration: 0.15)
                        CubicKeyframe(0, duration: 0.48)
                    }
                    .frame(minWidth: 44, minHeight: 44, alignment: .trailing)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Streak, \(streak) in a row")
                .accessibilityValue(next.map { "\($0.rawValue - streak) more to \($0.name)" } ?? "")
                .accessibilityHint("Shows streak badges and move grades")
                .accessibilityIdentifier("streak")
            }
        }
        .lineLimit(1).minimumScaleFactor(0.65)
        .padding(.horizontal, 2)
    }
}

private struct RewardFrame {
    var scale: CGFloat = 1
    var progress: CGFloat = 0
}

// Local to the medal, with no extra layout space or touch targets.
private struct MedalHighlight: View {
    let color: Color
    let progress: CGFloat
    let first: Bool

    var body: some View {
        let ring = min(1, progress * 1.45)
        let sweep = min(1, max(0, (progress - 0.24) / 0.72))
        ZStack {
            Circle()
                .stroke(color.opacity(0.52 * (1 - ring)), lineWidth: 2 * (1 - ring) + 0.5)
                .scaleEffect(1 + 0.46 * (1 - pow(1 - ring, 2)))
            if first {
                LinearGradient(colors: [.clear, .white.opacity(0.55), .clear],
                               startPoint: .leading, endPoint: .trailing)
                    .frame(width: 15, height: 64)
                    .rotationEffect(.degrees(22))
                    .offset(x: 76 * (sweep - 0.5))
                    .frame(width: 42, height: 42)
                    .clipShape(Circle())
                glint(at: progress, size: 12).offset(x: 19, y: -18)
                glint(at: progress - 0.13, size: 8).offset(x: -21, y: 12)
            }
        }
        .frame(width: 42, height: 42)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func glint(at time: CGFloat, size: CGFloat) -> some View {
        let amount = sin(.pi * min(1, max(0, (time - 0.14) / 0.62)))
        return Image(systemName: "sparkle")
            .font(.system(size: size, weight: .medium))
            .foregroundStyle(color)
            .scaleEffect(amount)
            .opacity(amount)
    }
}

struct PlayFooter: View {
    let game: Game
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var confirmingSkip = false

    private var revealed: Bool { game.complete && game.round.done == "revealed" }
    private var showMistake: Bool { game.mistake != nil && (game.phase == .ready || game.travel == nil) }
    private var milestone: StreakBadge? {
        guard game.complete, game.state.reward.milestone else { return nil }
        return StreakBadge.earned(at: game.state.streak)
    }

    private var title: String {
        if game.phase == .revealing || (game.round.done == "revealed" && game.busy) { return "Solution" }
        if revealed { return "Solution Shown" }
        if game.complete && game.round.done == "assisted" { return "Solved with Help" }
        if game.complete { return game.position.terminal == "Checkmate" ? "Checkmate" : "Puzzle Solved" }
        if showMistake { return "Try again" }
        if game.phase == .replying && game.travel == nil { return "Correct" }
        return game.state.side == "w" ? "White to move" : "Black to move"
    }

    private var detail: String? {
        if game.phase == .revealing { return game.position.last?.notation }
        if game.travel != nil && game.phase != .ready { return nil }
        if revealed { return "Replay to try it yourself" }
        if let tip = game.tip {
            return game.round.hint == 1 ? "Look at the \(tip.piece) on \(tip.from)." : "Try \(tip.san)."
        }
        if let missed = game.mistake { return "\(missed.san) · Find a stronger move" }
        if let milestone {
            let name = game.unlockedBadge == milestone ? "\(milestone.name) unlocked" : milestone.name
            return "\(name) · \(game.state.streak) in a row"
        }
        if game.complete {
            guard let san = game.position.last?.san else { return nil }
            if let grade = game.playGrade { return "\(san) · \(grade == "Best" ? "Best move" : grade)" }
            return san
        }
        if game.travel != nil && game.round.done != nil { return nil }
        if let verdict = game.verdict { return "\(verdict.san) · \(verdict.grade)" }
        if game.phase == .replying { return game.position.last?.san }
        if game.round.missed && !game.round.review { return "Assisted" }
        return game.round.played.isEmpty ? nil : "Keep going"
    }

    @ViewBuilder private var statusIcon: some View {
        if let milestone {
            Medal(badge: milestone, size: 42)
        } else if revealed {
            Image(systemName: "checklist").foregroundStyle(.secondary)
        } else if game.complete {
            Image(systemName: "checkmark.circle.fill").foregroundStyle(.green)
        } else if showMistake {
            Image(systemName: "arrow.counterclockwise.circle.fill").foregroundStyle(.orange)
        } else {
            Image(game.state.side + "p").resizable().frame(width: 38, height: 38)
                .background(.quaternary, in: Circle())
        }
    }

    private func status(_ frame: RewardFrame) -> some View {
        let winning = game.complete && game.round.done == "solved" && !game.round.review
        let motion = winning && !reduceMotion ? frame : RewardFrame()
        return HStack(spacing: 11) {
            statusIcon
                .font(.system(size: 36))
                .frame(width: 42, height: 42)
                .overlay {
                    if let milestone, motion.progress > 0 && motion.progress < 1 {
                        MedalHighlight(color: milestone.color, progress: motion.progress,
                                       first: game.unlockedBadge == milestone)
                    }
                }
                .scaleEffect(motion.scale)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.title2.bold()).lineLimit(1).minimumScaleFactor(0.7)
                    .contentTransition(reduceMotion ? .identity : .opacity)
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.16), value: title)
                if let detail {
                    HStack(spacing: 5) {
                        Text(detail)
                        if game.playGrade != nil || milestone != nil {
                            Image(systemName: "chevron.forward").font(.caption2.bold())
                        }
                    }
                    .foregroundStyle(.secondary)
                    .font(.subheadline)
                    .lineLimit(2)
                }
            }
        }
        .frame(minHeight: 44, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    var body: some View {
        VStack(spacing: 4) {
            HStack {
                // Keep the animator alive when Stockfish finishes and the caption becomes tappable.
                KeyframeAnimator(initialValue: RewardFrame(), trigger: game.streakWinID) { frame in
                    if game.playGrade != nil || milestone != nil {
                        Button { game.panel = milestone == nil ? .grades : .streaks } label: { status(frame) }
                            .buttonStyle(.plain)
                            .accessibilityHint(milestone == nil ? "Shows move grades" : "Shows streak badges")
                    } else {
                        status(frame)
                    }
                } keyframes: { _ in
                    KeyframeTrack(\.scale) {
                        MoveKeyframe(0.45)
                        CubicKeyframe(game.unlockedBadge == nil ? 1.16 : 1.24, duration: 0.19)
                        SpringKeyframe(1, duration: 0.4, spring: .init(duration: 0.32, bounce: 0.4))
                    }
                    KeyframeTrack(\.progress) {
                        MoveKeyframe(0)
                        LinearKeyframe(1, duration: 0.88)
                    }
                }
                Spacer(minLength: 6)
                if game.complete {
                    Button {
                        game.review(id: game.round.id, number: game.round.number)
                    } label: {
                        Image(systemName: "arrow.counterclockwise")
                            .font(.title3.weight(.medium))
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .accessibilityLabel("Replay")
                    .buttonStyle(.plain)
                } else if !game.round.review {
                    Button {
                        if game.state.streak > 0 { confirmingSkip = true } else { game.next() }
                    } label: {
                        Text("Skip").frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                    }
                    .foregroundStyle(.secondary)
                    .disabled(game.busy)
                    .confirmationDialog("Skipping ends your streak of \(game.state.streak).",
                                        isPresented: $confirmingSkip, titleVisibility: .visible) {
                        Button("Skip Puzzle", role: .destructive) { game.next() }
                        Button("Keep Playing", role: .cancel) {}
                    }
                }
            }
            .padding(.leading, 2)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .padding(.vertical, 8)

            Group {
                if game.complete {
                    PuzzleAction(title: game.round.review ? "Return to Puzzle" : "Next Puzzle") {
                        if game.round.review { game.resume() } else { game.next() }
                    }
                    .transition(reduceMotion ? .identity : .scale(scale: 0.94).combined(with: .opacity))
                } else {
                    Button(action: game.hint) {
                        Label(["Hint", "Show Move", "Show Solution"][game.round.hint],
                              systemImage: game.round.hint == 2 ? "checklist" : "lightbulb")
                            .font(.headline)
                            .frame(maxWidth: .infinity, minHeight: 28)
                    }
                    .buttonStyle(.bordered)
                    .buttonBorderShape(.capsule)
                    .controlSize(.large)
                }
                Button(action: game.analyze) {
                    Text("Analyze").font(.body.weight(.medium))
                        .frame(minWidth: 96, minHeight: 44)
                        .contentShape(Rectangle())
                }
            }
            .disabled(game.busy)
            .animation(reduceMotion ? nil : .spring(duration: 0.32, bounce: 0.3), value: game.complete)
        }
        .padding(.bottom, 7)
    }
}
