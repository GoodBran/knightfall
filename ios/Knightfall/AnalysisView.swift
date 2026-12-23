import SwiftUI

struct AnalysisHeader: View {
    let game: Game
    let line: Variation
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var status: String {
        if game.engineFailed { return "Stockfish unavailable" }
        if game.waiting { return "Stockfish thinking…" }
        if let reply = line.reply { return "Stockfish played \(reply)" }
        if let result = game.position.terminal { return result }
        return "Stockfish 19"
    }

    var body: some View {
        VStack(spacing: 0) {
            if line.moves.isEmpty {
                HStack {
                    Text("Puzzle \(game.round.number)").font(.headline)
                    Spacer()
                    Text("After \(game.state.setup)").foregroundStyle(Theme.quiet)
                }
                .frame(height: 44)
            } else {
                history
            }
            Spacer(minLength: 0)
            HStack {
                Text(status).font(.subheadline.weight(.medium)).foregroundStyle(Theme.quiet)
                Spacer(minLength: 3)
                if let report = game.report {
                    Text(report.value).font(.headline.monospacedDigit())
                        .accessibilityLabel("Evaluation \(report.value)")
                } else if !game.engineFailed {
                    ProgressView().controlSize(.small)
                }
            }
            .lineLimit(1).minimumScaleFactor(0.72)
            .frame(minHeight: 22)
            .padding(.bottom, 5)
            GeometryReader { geo in
                let fraction = 1 / (1 + exp(-Double(game.report?.cp ?? 0) / 280))
                Theme.navy
                    .overlay(alignment: .leading) {
                        Color(hex: 0xfffaec).frame(width: geo.size.width * fraction)
                    }
                    .clipShape(Capsule())
                    .overlay(Capsule().strokeBorder(Color(day: 0x22355a, night: 0x7583ab), lineWidth: 1.5))
                    .animation(reduceMotion ? nil : .easeInOut(duration: 0.23), value: fraction)
            }
            .frame(height: 10)
            .accessibilityHidden(true)
        }
        .padding(.bottom, 17)
    }

    private var history: some View {
        ScrollViewReader { scroll in
            ScrollView(.horizontal) {
                HStack(spacing: 2) {
                    chip("Start", index: 0)
                    ForEach(Array(game.position.history.enumerated()), id: \.offset) { i, move in
                        chip(move.notation, index: i + 1)
                    }
                }
            }
            .scrollIndicators(.hidden)
            // Moves run to the edges of the screen, and the first one lines up with the text below.
            .contentMargins(.horizontal, 6, for: .scrollContent)
            .frame(height: 43)
            // A list that touches the navigation bar tints its buttons.
            .padding(.top, 1)
            .padding(.horizontal, -18)
            .withoutTopEdgeEffect()
            .onChange(of: line.cursor, initial: true) {
                scroll.scrollTo(line.cursor, anchor: .center)
            }
        }
    }

    private func chip(_ name: String, index: Int) -> some View {
        let key = line.moves.prefix(index).joined(separator: " ")
        let selected = line.cursor == index
        return Button { game.step(index) } label: {
            HStack(spacing: 4) {
                Text(name)
                if let grade = game.verdicts[key]?.grade { GradeMark(grade: grade, size: 17) }
            }
            .font(.subheadline.weight(selected ? .semibold : .medium))
            .foregroundStyle(selected ? Theme.text : Theme.quiet)
            .padding(.horizontal, 12)
            .frame(minHeight: 34)
            .background(selected ? Color(day: 0xfffcf4, night: 0x3a4c78) : .clear, in: Capsule())
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
        .id(index)
    }
}

struct AnalysisFooter: View {
    let game: Game
    let line: Variation

    var body: some View {
        VStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 3) {
                if game.engineFailed {
                    Button("Retry Analysis") { game.retryEngine() }
                } else if let verdict = game.verdict {
                    Button { game.panel = .grades } label: {
                        HStack(spacing: 8) {
                            GradeMark(grade: verdict.grade, size: 27)
                            Text("\(verdict.san) · \(verdict.grade)").font(.headline)
                            Image(systemName: "chevron.forward").font(.caption2.bold()).foregroundStyle(.tertiary)
                            Spacer(minLength: 0)
                            Text("\(verdict.before) → \(verdict.after)").font(.caption).foregroundStyle(Theme.quiet)
                        }
                        .lineLimit(1).minimumScaleFactor(0.75)
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint("Shows move grades")
                    Text(verdict.reason).font(.subheadline).foregroundStyle(Theme.quiet)
                        .fixedSize(horizontal: false, vertical: true)
                } else {
                    Text(game.position.turn == "w" ? "White to move" : "Black to move")
                        .font(.title3.bold())
                    Text(game.prefs.autoReply
                         ? "Stockfish will reply as " + (game.position.turn == "w" ? "Black." : "White.")
                         : "Play either side to explore this position.")
                        .font(.subheadline).foregroundStyle(Theme.quiet)
                }
                if game.original != nil || game.verdict?.tryMove != nil {
                    HStack(spacing: 24) {
                        if game.original != nil {
                            Button { game.returnToLine() } label: {
                                Label("Return", systemImage: "arrow.uturn.backward").analysisAction()
                            }
                        } else if let better = game.verdict?.tryMove {
                            Button { game.compare() } label: { Text("Try \(better)").analysisAction() }
                        }
                        if line.cursor > 0 {
                            Button { game.step(line.retryAt) } label: {
                                Label("Retry", systemImage: "arrow.counterclockwise").analysisAction()
                            }
                        }
                    }
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .padding(.top, 5)

            if game.position.terminal == nil && !game.engineFailed {
                Divider()
                HStack(spacing: 12) {
                    Text("Best line").foregroundStyle(Theme.quiet).fixedSize()
                    if let result = game.report, !result.pv.isEmpty {
                        Button { game.followBestLine() } label: {
                            HStack {
                                Text(result.notation.joined(separator: "  ")).fontWeight(.medium)
                                    .foregroundStyle(.primary)
                                Spacer(minLength: 0)
                                Image(systemName: "play.fill")
                            }
                            .frame(height: 44)
                            .contentShape(Rectangle())
                        }
                        .accessibilityLabel("Play best line")
                        .accessibilityValue(result.notation.joined(separator: ", "))
                        .disabled(game.waiting)
                    } else {
                        ProgressView().controlSize(.small)
                        Spacer()
                    }
                }
                .font(.subheadline).lineLimit(1).minimumScaleFactor(0.76)
                .frame(height: 44)
            }

            HStack {
                step("chevron.backward", "Previous move", at: line.cursor - 1)
                Spacer()
                Button("Solution") { game.loadLine(solution: true) }
                    .font(.headline)
                    .buttonStyle(.bordered)
                    .controlSize(.large)
                    .buttonBorderShape(.capsule)
                Spacer()
                step("chevron.forward", "Next move", at: line.cursor + 1)
            }
            .padding(.bottom, 5)
        }
    }

    private func step(_ icon: String, _ label: String, at index: Int) -> some View {
        Button { game.step(index) } label: {
            Image(systemName: icon).font(.headline).frame(width: 50, height: 46)
                .contentShape(Rectangle())
        }
        .disabled(!(0...line.moves.count).contains(index))
        .accessibilityLabel(label)
    }
}

private extension View {
    func analysisAction() -> some View {
        frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
    }
}
