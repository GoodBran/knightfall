import SwiftUI

struct GamePanel: View {
    let game: Game
    let panel: Panel

    var body: some View {
        NavigationStack {
            Group {
                switch panel {
                case .history: HistoryView(game: game)
                case .settings: SettingsView(game: game)
                case .streaks, .grades:
                    Badges(game: game, showGrades: panel == .grades,
                           grade: game.verdict?.grade ?? game.playGrade ?? "Best")
                }
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close", systemImage: "xmark") { game.panel = nil }
                }
            }
        }
        .fontDesign(.rounded)
        .foregroundStyle(Theme.text)
        .tint(Theme.accent)
        .presentationDragIndicator(.visible)
        .presentationDetents(panel == .streaks || panel == .grades ? [.height(548), .large] : [.large])
    }
}

private struct HistoryView: View {
    let game: Game

    var body: some View {
        List {
            if game.state.attempts > 0 {
                Section {
                    HStack {
                        stat("Played", game.state.attempts)
                        stat("Solved", game.state.solved)
                        stat("First try", game.state.clean)
                    }
                    .padding(.vertical, 8)
                }
                .listRowBackground(Theme.card)
            }
            Section { PuzzleRows(game: game) }.listRowBackground(Theme.card)
        }
        .onField()
        .navigationTitle("History")
    }

    private func stat(_ name: String, _ value: Int) -> some View {
        VStack(spacing: 4) {
            Text(value.formatted()).font(.title2.bold()).lineLimit(1).minimumScaleFactor(0.6)
            Text(name).font(.caption).foregroundStyle(Theme.quiet)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }
}

private struct SettingsView: View {
    @Bindable var game: Game

    var body: some View {
        Form {
            Group {
                Section {
                    Toggle("Sound Effects", isOn: $game.prefs.audio)
                    Toggle("Haptics", isOn: $game.prefs.haptics)
                }
                Section {
                    Toggle("Board Coordinates", isOn: $game.prefs.coordinates)
                    Toggle("Show Legal Moves", isOn: $game.prefs.dots)
                    Toggle("Auto-Advance", isOn: $game.prefs.autoNext)
                }
                Section {
                    NavigationLink { TransferView(game: game) } label: {
                        Label("Transfer Progress", systemImage: "arrow.left.arrow.right")
                    }
                    NavigationLink { AboutView() } label: {
                        Label("How to Play & Credits", systemImage: "info.circle")
                    }
                }
            }
            .listRowBackground(Theme.card)
        }
        .onField()
        .navigationTitle("Settings")
    }
}

private struct Badges: View {
    let game: Game
    @State var showGrades: Bool
    @State private var selectedBadge: StreakBadge?
    @State var grade: String
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var badge: StreakBadge {
        selectedBadge ?? StreakBadge.earned(at: game.state.streak) ?? StreakBadge.earned(at: game.state.best) ?? .ember
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 22) {
                Picker("Badges", selection: $showGrades) {
                    Text("Streaks").tag(false)
                    Text("Move Grades").tag(true)
                }
                .pickerStyle(.segmented)
                if showGrades {
                    grades
                } else {
                    streaks
                }
            }
            .padding(.horizontal, 18)
            .padding(.vertical, 12)
        }
        .background(Theme.field.ignoresSafeArea())
        .navigationTitle("Badges")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var columns: [GridItem] {
        Array(repeating: GridItem(.flexible(), spacing: 8), count: typeSize.isAccessibilitySize ? 2 : 3)
    }

    private var streaks: some View {
        let best = game.state.best
        let earned = best >= badge.rawValue
        return VStack(spacing: 20) {
            HStack {
                Label("\(game.state.streak) in a row", systemImage: "flame.fill")
                    .foregroundStyle(game.state.streak > 0 ? Theme.flame : Theme.quiet)
                Spacer()
                Text("Best \(best)").foregroundStyle(Theme.quiet)
            }
            .font(.headline).monospacedDigit()
            .padding(.horizontal, 5)
            LazyVGrid(columns: columns, spacing: 12) {
                ForEach(StreakBadge.allCases) { item in
                    let unlocked = best >= item.rawValue
                    Button {
                        guard badge != item else { return }
                        game.feedback.select(game.prefs)
                        selectedBadge = item
                    } label: {
                        VStack(spacing: 7) {
                            Medal(badge: item, size: 54, earned: unlocked)
                                .scaleEffect(!reduceMotion && unlocked && badge == item ? 1.07 : 1)
                            HStack(spacing: 4) {
                                if !unlocked { Image(systemName: "lock.fill").font(.caption2) }
                                Text(item.rawValue.formatted())
                            }
                            .font(.subheadline.weight(.medium))
                        }
                        .selectionFrame(item == badge)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(item.name), \(item.rawValue) in a row")
                    .accessibilityValue(unlocked ? "Earned" : "Locked")
                    .accessibilityAddTraits(item == badge ? .isSelected : [])
                }
            }
            HStack(spacing: 12) {
                Medal(badge: badge, size: 46, earned: earned)
                    .accessibilityHidden(true)
                explanation(badge.name, earned ? "Earned at \(badge.rawValue) in a row." :
                                "Solve \(badge.rawValue) in a row on your first try.")
            }
            .badgeDetail()
            .id(badge)
            .transition(.opacity)
        }
        .animation(reduceMotion ? nil : .snappy(duration: 0.26), value: badge)
    }

    private var grades: some View {
        VStack(spacing: 20) {
            LazyVGrid(columns: columns, spacing: 12) {
                ForEach(GradeMark.guide, id: \.0) { name, _ in
                    Button {
                        guard grade != name else { return }
                        game.feedback.select(game.prefs)
                        grade = name
                    } label: {
                        VStack(spacing: 8) {
                            GradeMark(grade: name, size: 37)
                                .scaleEffect(!reduceMotion && grade == name ? 1.07 : 1)
                            Text(name).font(.subheadline.weight(.medium)).minimumScaleFactor(0.85)
                        }
                        .selectionFrame(grade == name)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(name)
                    .accessibilityAddTraits(grade == name ? .isSelected : [])
                }
            }
            if let description = GradeMark.guide.first(where: { $0.0 == grade })?.1 {
                HStack(spacing: 12) {
                    GradeMark(grade: grade, size: 37)
                        .accessibilityHidden(true)
                    explanation(grade, description)
                }
                .badgeDetail()
                .id(grade)
                .transition(.opacity)
            }
        }
        .animation(reduceMotion ? nil : .snappy(duration: 0.26), value: grade)
    }

    private func explanation(_ name: String, _ detail: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(name).font(.headline)
            Text(detail).foregroundStyle(Theme.quiet).font(.subheadline)
        }
    }
}

private extension View {
    func selectionFrame(_ selected: Bool) -> some View {
        let shape = RoundedRectangle(cornerRadius: 17, style: .continuous)
        return frame(maxWidth: .infinity)
            .padding(.vertical, 10)
            .background(selected ? Theme.card : .clear, in: shape)
            .overlay { if selected { shape.strokeBorder(Color.accentColor, lineWidth: 1.5) } }
            .contentShape(Rectangle())
    }

    func badgeDetail() -> some View {
        frame(maxWidth: .infinity, alignment: .leading)
            .padding(15)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: 18))
            .accessibilityElement(children: .combine)
    }
}

private struct MiniBoard: View {
    struct Diagram: Decodable {
        let images: [String?]
        let from, to: Int
    }

    let game: Game
    let id: String
    @Environment(\.colorScheme) private var scheme
    @State private var diagram: Diagram?

    var body: some View {
        let colors = BoardPalette(night: scheme == .dark)
        Canvas { context, size in
            guard let diagram else { return }
            let tile = size.width / 8
            for (index, image) in diagram.images.enumerated() {
                let row = index / 8, column = index % 8
                let frame = CGRect(x: CGFloat(column) * tile, y: CGFloat(row) * tile, width: tile, height: tile)
                let dark = !(row + column).isMultiple(of: 2)
                let color = colors.square(dark: dark, from: index == diagram.from, to: index == diagram.to)
                context.fill(Path(frame), with: .color(color))
                if let image { context.draw(Image(image), in: frame) }
            }
        }
        .frame(width: 64, height: 64)
        .clipShape(RoundedRectangle(cornerRadius: 6))
        .accessibilityHidden(true)
        .task(id: id) { diagram = try? game.core.read("thumbnail", [id]) }
    }
}

private struct PuzzleRows: View {
    let game: Game

    var body: some View {
        let entries: [Entry] = (try? game.core.read("history")) ?? []
        if entries.isEmpty {
            ContentUnavailableView("No results yet", systemImage: "clock",
                                   description: Text("Finish a puzzle to see it here and play it again."))
        }
        ForEach(Array(entries.enumerated()), id: \.offset) { _, entry in
            Button { game.review(id: entry.id, number: entry.number) } label: {
                HStack(spacing: 12) {
                    MiniBoard(game: game, id: entry.id)
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Puzzle \(entry.number)").font(.headline)
                        Text(entry.result.capitalized).font(.footnote).foregroundStyle(Theme.quiet)
                    }
                    Spacer()
                    Image(systemName: "chevron.forward").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
    }
}

private struct AboutView: View {
    var body: some View {
        List {
            Group {
                Section("How to play") {
                    Text("Play from the bottom. Tap a piece and its destination, or drag it. Your opponent replies automatically.")
                    Text("Hint shows the piece, then the move. Show Solution plays out the line. Analyze lets you try other moves with Stockfish.")
                    Text("Solve on your first try to grow your streak. Hints, analysis and mistakes count as assistance. Skipping, revealing or finishing with help ends your streak. Practice leaves your score unchanged.")
                }
                Section("Analysis") {
                    Text("Positive scores favor White. Negative scores favor Black. M means a forced mate. Tap Best line to play through Stockfish’s suggestion.")
                    Text("Stockfish 19 Lite runs offline on this iPhone. Move grades are estimates. Each search stops at depth 15 or 110,000 nodes.")
                }
                Section("Credits") {
                    Text("Puzzles from the Lichess open database. Chess rules by chess.js. Engine by the Stockfish and Stockfish.js contributors.")
                    Text("[Chess pieces by Cburnett](https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)")
                    Link("Stockfish.js source and build instructions", destination: URL(string: "https://github.com/nmrugg/stockfish.js/tree/6ab3d63f7fe06d609b113f1caff2eac039542843")!)
                    NavigationLink("Credits & licenses") {
                        ScrollView {
                            if let file = Bundle.main.url(forResource: "licenses", withExtension: "txt"),
                               let text = try? String(contentsOf: file, encoding: .utf8) {
                                Text(verbatim: text).font(.footnote).textSelection(.enabled).padding()
                            }
                        }
                        .navigationTitle("Credits & licenses")
                    }
                }
            }
            .listRowBackground(Theme.card)
        }
        .onField()
        .navigationTitle("Rook")
    }
}
