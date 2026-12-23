import SwiftUI

enum Panel: String, Identifiable {
    case history, settings, streaks, grades
    var id: String { rawValue }
}

struct Variation {
    var moves: [String]
    var cursor: Int
    var playerVerdict: Verdict?
    var reply: String?

    init(_ moves: [String], at: Int? = nil) {
        self.moves = moves
        self.cursor = at ?? moves.count
    }

    var played: [String] { Array(moves.prefix(cursor)) }
    var retryAt: Int { max(0, cursor - (reply == nil ? 1 : 2)) }
}

// What the board shows when a piece lands.
struct Impact {
    enum Kind { case quiet, correct, wrong, win }
    let id: Int
    let square: String
    let kind: Kind
    var badge: StreakBadge?
    var clean = false
    var unlocked = false
    var heat = StreakHeat.cold
    // Set only when Stockfish has already graded the move as it lands.
    var grade: String?
}

// A grade the player has earned in this puzzle. It leaves the board for the tray.
struct Token: Identifiable, Equatable {
    let id: Int
    let square: String
    let grade: String
}

// A short physical response from one piece. Each new act has a new id.
struct Act: Equatable {
    enum Kind { case settle, shake, hop }
    var id = 0
    var kind = Kind.settle
    var delay = 0.0
}

@MainActor @Observable
final class Game {
    enum Phase { case opening, ready, wrong, replying, revealing }

    let core: GameCore
    let feedback = Feedback()
    private let engine = Stockfish()
    private let file: URL
    private let defaults: UserDefaults
    private(set) var state: Snapshot
    private(set) var position: Position
    private(set) var travel: BoardMove?
    private(set) var phase = Phase.ready
    private(set) var mistake: Move?
    private(set) var boardID = 0
    private(set) var streakWinID = 0
    private(set) var impact: Impact?
    private(set) var acts: [String: Act] = [:]
    private var actID = 0
    private(set) var tray: [Token] = []
    private(set) var flying: Token?
    private var flight: Task<Void, Never>?
    private(set) var unlockedBadge: StreakBadge?
    private var streakBeforeLanding: Int?
    private(set) var line: Variation?
    private(set) var original: Variation?
    private(set) var report: Evaluation?
    private(set) var waiting = false
    private(set) var engineFailed = false
    private(set) var verdicts: [String: Verdict] = [:]
    private var landing: Task<Void, Never>?
    private var arrive: (() -> Void)?
    private var replyBadgeDeadline: ContinuousClock.Instant?
    private var lateGrade = false
    private var playback: Task<Void, Never>?
    private var evaluation: Task<Void, Never>?
    var panel: Panel?
    var flipped = false
    var message: String?
    var prefs: Preferences {
        didSet {
            defaults.set(try? JSONEncoder().encode(prefs), forKey: "preferences")
            if prefs.audio != oldValue.audio {
                if prefs.audio { feedback.play("move0", prefs) } else { feedback.stop() }
            }
            if !oldValue.haptics && prefs.haptics { feedback.select(prefs) }
            if !prefs.autoReply { waiting = false }
        }
    }

    var round: Round { state.round }
    var displayedStreak: Int { streakBeforeLanding ?? state.streak }
    // Analysis and practice don't touch the streak, so the wall stays cold there.
    var heat: StreakHeat { line == nil && !round.review ? StreakHeat(streak: displayedStreak) : .cold }
    var complete: Bool { round.done != nil && !busy }
    var busy: Bool { phase != .ready || travel != nil }
    // The position updates as a reply sets off, so the next move can start before it lands.
    var canMove: Bool {
        line == nil ? phase == .ready && round.done == nil : !waiting && position.terminal == nil
    }
    var whiteBelow: Bool { (state.side == "w") != flipped }
    var tip: Move? { line == nil && !busy ? position.tip : nil }
    var arrow: String? {
        if line != nil { return prefs.arrows && !waiting ? report?.pv.first : nil }
        return round.hint == 2 ? tip?.uci : nil
    }
    var verdict: Verdict? {
        if let line {
            if line.reply != nil { return line.playerVerdict }
            return verdicts[line.played.joined(separator: " ")]
        }
        guard mistake == nil, round.done != "revealed" else { return nil }
        // The automatic reply belongs to the opponent, not to the player's grade.
        let count = round.played.count
        let playerMoves = count > 0 && count.isMultiple(of: 2) ? round.played.dropLast() : round.played[...]
        return verdicts[playerMoves.joined(separator: " ")]
    }
    var playGrade: String? {
        guard complete, round.done != "revealed" else { return nil }
        if position.terminal == "Checkmate" { return "Best" }
        return verdict?.grade
    }

    // Every grade earned so far. The last one stays on the board as well.
    var tokens: [Token] {
        guard let playGrade, let last = position.last else { return tray }
        return tray + [Token(id: -1, square: last.to, grade: playGrade)]
    }

    var boardGrade: String? {
        guard travel == nil else { return nil }
        if let line { return line.reply == nil ? verdict?.grade : nil }
        if phase == .wrong { return "Retry" }
        if phase == .replying { return lateGrade ? nil : verdict?.grade }
        return playGrade
    }

    init(file: URL, defaults: UserDefaults = .standard) throws {
        self.file = file
        self.defaults = defaults
        prefs = defaults.data(forKey: "preferences").flatMap {
            try? JSONDecoder().decode(Preferences.self, from: $0)
        } ?? Preferences()
        let core = try GameCore()
        self.core = core
        feedback.prepare()
        if FileManager.default.fileExists(atPath: file.path) {
            try core.call("restore", [String(contentsOf: file, encoding: .utf8)])
        }
        let snapshot: Snapshot = try core.read("snapshot")
        state = snapshot
        position = try core.board(snapshot.round.played)
        startRound()
    }

    private func run(_ action: () throws -> Void) {
        do { try action() }
        catch { message = "Couldn’t load this position. Try another puzzle." }
    }

    // Save before any timed reply or animation, including the last move in
    // a revealed line. A background kill must never change the score.
    private func commit() throws {
        state = try core.read("snapshot")
        do { try core.export().write(to: file, options: .atomic) }
        catch { message = "Couldn’t save progress. Check the available storage on this iPhone." }
    }

    func restore(_ data: Data) throws {
        let text = String(decoding: data, as: UTF8.self)
        let _: ProgressPreview = try core.read("preview", [text])
        try data.write(to: file, options: .atomic)
        try core.call("restore", [text])
        state = try core.read("snapshot")
        startRound()
    }

    func next() {
        run {
            feedback.select(prefs)
            try core.call("advance")
            try commit()
            startRound()
        }
    }

    func review(id: String, number: Int) {
        run {
            try core.call("review", [id, number])
            try commit()
            startRound()
        }
    }

    func resume() {
        run {
            try core.call("resume")
            try commit()
            startRound()
        }
    }

    private func startRound() {
        playback?.cancel()
        cancelTravel()
        stopAnalysis()
        panel = nil
        mistake = nil
        unlockedBadge = nil
        streakBeforeLanding = nil
        verdicts = [:]
        impact = nil
        acts = [:]
        flight?.cancel()
        flying = nil
        tray = []
        replyBadgeDeadline = nil
        boardID += 1
        phase = .ready
        run {
            if round.played.isEmpty && !round.missed && round.hint == 0 && !UIAccessibility.isReduceMotionEnabled {
                phase = .opening
                position = try core.board([], at: -1)
                after(170) { game in
                    game.phase = .ready
                    game.present(try game.core.board([]))
                }
            } else {
                position = try core.board(round.played)
                if round.replying { scheduleReply() }
                if complete && round.done != "revealed" && playGrade == nil { evaluate(round.played) }
            }
            // Grade the line while the player is thinking, so each badge is ready when the piece lands.
            if round.done == nil { evaluate(round.played) }
        }
    }

    private func after(_ milliseconds: Int, _ action: @escaping @MainActor (Game) throws -> Void) {
        playback?.cancel()
        playback = Task { [weak self] in
            do { try await Task.sleep(for: .milliseconds(milliseconds)) } catch { return }
            guard let self, !Task.isCancelled else { return }
            run { try action(self) }
        }
    }

    private func cancelTravel() {
        landing?.cancel()
        arrive = nil
        travel = nil
    }

    // Land the opponent's piece early when the player is already moving.
    private func finishTravel() {
        landing?.cancel()
        arrive?()
    }

    // Commit the chess position immediately. Time feedback to the arrival of the piece.
    private func present(_ next: Position, dropped: Bool = false, sound: Bool = true,
                         missed: Bool = false, step: Int? = nil, reward: String? = nil, previousBest: Int = 0) {
        cancelTravel()
        let movement = BoardMove(from: position, to: next, dropped: dropped,
                                 reduced: UIAccessibility.isReduceMotionEnabled)
        travel = movement
        position = next
        func landed(_ game: Game) {
            game.arrive = nil
            game.travel = nil
            if sound {
                // The new streak decides how much fire goes with the win.
                if reward != nil { game.streakBeforeLanding = nil }
                game.feedback.move(next.last, game.prefs, missed: missed, step: step, reward: reward, heat: game.heat)
            }
            if reward != nil {
                game.streakBeforeLanding = nil
                if game.round.done == "solved" && !game.round.review {
                    game.unlockedBadge = StreakBadge.unlocked(at: game.state.streak, previousBest: previousBest)
                    game.streakWinID += 1
                }
            }
            if sound { game.react(missed: missed, correct: step != nil, won: reward != nil) }
        }
        guard let movement else { landed(self); return }
        arrive = { [weak self] in if let self { landed(self) } }
        landing = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(movement.arrival)) } catch { return }
            if !Task.isCancelled { self?.arrive?() }
        }
    }

    private func react(missed: Bool, correct: Bool, won: Bool) {
        guard let last = position.last else { return }
        actID += 1
        let clean = won && round.done == "solved" && !round.review
        impact = Impact(id: actID, square: last.to,
                        kind: missed ? .wrong : won ? .win : correct ? .correct : .quiet,
                        badge: clean ? StreakBadge.earned(at: state.streak) : nil,
                        clean: clean, unlocked: unlockedBadge != nil, heat: heat,
                        grade: (correct || won) && line == nil ? boardGrade : nil)
        if impact?.grade != nil { feedback.stamp(prefs) }
        for piece in position.pieces {
            if piece.square == last.to {
                acts[piece.id] = Act(id: actID, kind: missed ? .shake : .settle)
            } else if piece.checked && position.terminal == nil {
                acts[piece.id] = Act(id: actID, kind: .shake)
            } else if won && piece.image.prefix(1) != position.turn {
                // The winning side hops as the wave reaches each square.
                acts[piece.id] = Act(id: actID, kind: .hop,
                                     delay: WinWave.delay(from: last.to, to: piece.square))
            }
        }
    }

    func move(_ uci: String, dropped: Bool = false) {
        guard canMove, position.legal.contains(uci) else { return }
        finishTravel()
        if let line {
            explore(Variation(line.played + [uci]), reply: prefs.autoReply, sound: true, dropped: dropped)
            return
        }
        run {
            let attempted = round.played + [uci]
            let previous = state
            let correct = try core.call("attempt", [uci]).toBool()
            try commit()
            let reward = round.done == nil ? nil : state.reward.sound
            let next = try core.board(attempted)
            // Save immediately, but let the count, medal and success haptic land together.
            if reward != nil { streakBeforeLanding = previous.streak }
            present(next, dropped: dropped, missed: !correct,
                    step: correct ? attempted.count / 2 : nil, reward: reward, previousBest: previous.best)
            mistake = correct ? nil : position.last
            replyBadgeDeadline = nil
            if !correct {
                phase = .wrong
                after(560) { game in
                    game.present(try game.core.board(game.round.played), sound: false)
                    game.phase = .ready
                }
            } else if round.replying {
                scheduleReply()
            }
            evaluate(attempted)
        }
    }

    private func scheduleReply() {
        phase = .replying
        lateGrade = false
        // Avoid flashing a late grade just before the reply removes it.
        replyBadgeDeadline = .now + .milliseconds(330)
        after(500) { game in
            game.collect()
            try game.core.call("reply")
            try game.commit()
            game.present(try game.core.board(game.round.played))
            game.phase = .ready
        }
    }

    // The badge makes way for the reply and drops into the tray.
    private func collect() {
        guard let grade = verdict?.grade, let square = position.last?.to else { return }
        actID += 1
        let token = Token(id: actID, square: square, grade: grade)
        tray.append(token)
        // A grade that missed its moment goes straight to the tray.
        guard !UIAccessibility.isReduceMotionEnabled, !lateGrade else { return }
        flying = token
        flight?.cancel()
        flight = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(BadgeFlight.length)) } catch { return }
            guard let self, !Task.isCancelled else { return }
            flying = nil
            feedback.collect(prefs, count: tray.count)
        }
    }

    func hint() {
        guard !busy, !complete, line == nil else { return }
        run {
            stopAnalysis()
            mistake = nil
            feedback.play("hint", prefs)
            feedback.select(prefs)
            let at = round.played.count
            try core.call("hint")
            try commit()
            if round.done == "revealed" {
                phase = .revealing
                reveal(from: at)
            } else {
                position = try core.board(round.played)
                evaluate(round.played)
            }
        }
    }

    private func reveal(from at: Int) {
        after(at == 0 ? 220 : 620) { game in
            let moves = game.round.played
            game.present(try game.core.board(moves, at: at + 1))
            if at + 1 < moves.count { game.reveal(from: at + 1) }
            else { game.phase = .ready }
        }
    }

    func analyze() {
        guard !busy else { return }
        run {
            if !complete {
                try core.call("assist")
                try commit()
            }
            var moves = round.played
            if let mistake { moves.append(mistake.uci) }
            explore(Variation(moves, at: complete ? 0 : moves.count), reply: prefs.autoReply && mistake != nil)
        }
    }

    private func stopAnalysis() {
        evaluation?.cancel()
        waiting = false
        engineFailed = false
        report = nil
        line = nil
        original = nil
        flipped = false
    }

    func exitAnalysis() {
        cancelTravel()
        stopAnalysis()
        run {
            position = try core.board(round.played)
            if round.done == nil || (complete && round.done != "revealed" && playGrade == nil) {
                evaluate(round.played)
            }
        }
    }

    func step(_ at: Int) {
        guard let line, (0...line.moves.count).contains(at), at != line.cursor else { return }
        explore(Variation(line.moves, at: at), sound: true)
    }

    func loadLine(solution: Bool) {
        original = nil
        explore(solution ? Variation(state.solution, at: 1) : Variation([]), sound: solution)
    }

    func followBestLine() {
        guard let line, let pv = report?.pv, !pv.isEmpty, !waiting else { return }
        if original == nil { original = line }
        explore(Variation(line.played + pv, at: line.cursor + 1), sound: true)
    }

    func compare() {
        guard let line, let alternative = verdict?.alternative else { return }
        original = line
        explore(Variation(Array(line.moves.prefix(line.retryAt)) + [alternative]), sound: true)
    }

    func returnToLine() {
        if let original { explore(original) }
        original = nil
    }

    private func explore(_ next: Variation, reply: Bool = false, sound: Bool = false, dropped: Bool = false) {
        run {
            let board = try core.board(next.moves, at: next.cursor)
            line = next
            present(board, dropped: dropped, sound: sound)
            waiting = reply && position.terminal == nil
            evaluate(next.played)
        }
    }

    func retryEngine() {
        if let line { evaluate(line.played) }
    }

    private func evaluate(_ moves: [String]) {
        evaluation?.cancel()
        engineFailed = false
        report = nil
        let start = state.startFen
        evaluation = Task { [weak self, engine] in
            do {
                try Task.checkCancellation()
                let result = try await engine.evaluate(start: start, moves: moves)
                guard let self, !Task.isCancelled else { return }
                report = result
                let key = moves.joined(separator: " ")
                if let verdict = result.verdict, verdicts[key] == nil {
                    if phase == .replying, let deadline = replyBadgeDeadline { lateGrade = .now > deadline }
                    verdicts[key] = verdict
                }
                guard waiting, let move = result.bestMove, position.legal.contains(move) else {
                    waiting = false
                    if line == nil { await gradeAhead(start: start) }
                    return
                }
                try await Task.sleep(for: .milliseconds(260))
                guard !Task.isCancelled, waiting, prefs.autoReply else { return }
                var next = Variation(moves + [move])
                next.playerVerdict = verdicts[key]
                next.reply = try core.board(next.moves).last?.san
                explore(next, sound: true)
            } catch {
                guard !Task.isCancelled else { return }
                self?.engineFailed = true
                self?.waiting = false
            }
        }
    }

    // Search the rest of the puzzle line. The engine keeps these results, and nothing
    // appears until the player finds the move.
    private func gradeAhead(start: String) async {
        guard round.done == nil else { return }
        let solution = state.solution
        for count in round.played.count..<max(round.played.count, solution.count) {
            let moves = Array(solution.prefix(count + 1))
            let key = moves.joined(separator: " ")
            guard verdicts[key] == nil else { continue }
            guard let result = try? await engine.evaluate(start: start, moves: moves), !Task.isCancelled else { return }
            verdicts[key] = result.verdict
        }
    }
}
