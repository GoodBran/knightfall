import XCTest
import UIKit
@testable import Knightfall

@MainActor
final class KnightfallTests: XCTestCase {
    func testPreferencesKeepPlayOptionsAfterRemovingAppearancePickers() throws {
        let legacy = Data("""
            {"audio":false,"haptics":true,"dots":false,"coordinates":true,"autoNext":true,
             "arrows":false,"autoReply":false,"appearance":"dark","carbon":true,
             "motion":true,"showRating":true}
            """.utf8)
        let restored = try JSONDecoder().decode(Preferences.self, from: legacy)
        XCTAssertEqual(restored, Preferences(audio: false, haptics: true, dots: false, coordinates: true,
                                             autoNext: true, arrows: false, autoReply: false))
    }

    func testStreakBadgesMatchGameRewards() throws {
        let core = try GameCore()
        let puzzles: [[Any]] = (1...102).map { ["test\($0)", "4k3/P7/8/8/8/8/8/4K3 b - - 0 1", "e8f8 a7a8q", 1200, "endgame"] }
        let deck = try JSONSerialization.data(withJSONObject: puzzles)
        try core.call("load", [String(decoding: deck, as: UTF8.self)])
        for badge in StreakBadge.allCases {
            XCTAssertNotNil(UIImage(systemName: badge.symbol))
            XCTAssertEqual(StreakBadge.unlocked(at: badge.rawValue, previousBest: badge.rawValue - 1), badge)
            XCTAssertNil(StreakBadge.unlocked(at: badge.rawValue, previousBest: badge.rawValue))
            XCTAssertNil(StreakBadge.unlocked(at: badge.rawValue, previousBest: 125))
        }
        XCTAssertNil(StreakBadge.unlocked(at: 75, previousBest: 74))
        XCTAssertEqual(StreakBadge.next(after: 0), .ember)
        XCTAssertEqual(StreakBadge.next(after: 3), .volt)
        XCTAssertNil(StreakBadge.next(after: 100))
        XCTAssertNil(StreakBadge.earned(at: 2))
        for count in 1...100 {
            try core.call("attempt", ["a7a8q"])
            let state: Snapshot = try core.read("snapshot")
            XCTAssertEqual(state.streak, count)
            if let badge = StreakBadge.earned(at: count) {
                XCTAssertEqual(badge.name.lowercased(), state.reward.tier)
                if count == badge.rawValue { XCTAssertTrue(state.reward.milestone) }
            }
            try core.call("advance")
        }
        try core.call("advance")
        let skipped: Snapshot = try core.read("snapshot")
        XCTAssertEqual(skipped.streak, 0)
        XCTAssertEqual(StreakBadge.earned(at: skipped.best), .prism)
    }

    func testOfflineEngine() async throws {
        let core = try GameCore()
        let state: Snapshot = try core.read("snapshot")
        let engine = Stockfish()
        let first = try await engine.evaluate(start: state.startFen, moves: [])
        XCTAssertEqual(first.bestMove, "g4f6")
        let next = try await engine.evaluate(start: state.startFen, moves: ["g4f6"])
        XCTAssertEqual(next.bestMove, "g7f6")
        XCTAssertEqual(next.verdict?.san, "Nxf6+")
        let mate = try await engine.evaluate(start: state.startFen, moves: ["g4f6", "g7f6"])
        XCTAssertEqual(mate.bestMove, "d3h7")
        XCTAssertEqual(mate.value, "M1")
    }

    func testSaveAndRestore() throws {
        let core = try GameCore()
        XCTAssertEqual(core.catalog.count, 30_000)
        XCTAssertTrue(try core.board([]).legal.contains("g4f6"))
        XCTAssertTrue(try core.call("attempt", ["g4f6"]).toBool())
        // Bookmarks made on the web survive a round trip through the app.
        var web = try XCTUnwrap(JSONSerialization.jsonObject(with: core.export()) as? [String: Any])
        var session = try XCTUnwrap(web["session"] as? [String: Any])
        session["saved"] = [["id": "120Gk", "number": 1]]
        web["session"] = session
        let file = try JSONSerialization.data(withJSONObject: web)
        try core.call("advance")
        let second: Snapshot = try core.read("snapshot")
        XCTAssertEqual(second.round.number, 2)
        try core.call("restore", [String(decoding: file, as: UTF8.self)])
        try core.call("reply")
        XCTAssertTrue(try core.call("attempt", ["d3h7"]).toBool())
        let state: Snapshot = try core.read("snapshot")
        XCTAssertEqual(state.round.done, "solved")
        let exported = try XCTUnwrap(JSONSerialization.jsonObject(with: core.export()) as? [String: Any])
        let saved = (exported["session"] as? [String: Any])?["saved"] as? [[String: Any]]
        XCTAssertEqual(saved?.compactMap { $0["id"] as? String }, ["120Gk"])
        let history: [Entry] = try core.read("history")
        XCTAssertEqual(history.map(\.id), ["120Gk"])
        XCTAssertEqual(history.first?.result, "solved")
        XCTAssertEqual(state.streak, 1)
        XCTAssertEqual(try core.board(state.round.played).terminal, "Checkmate")
        XCTAssertThrowsError(try core.call("restore", ["{}"]))
        let unchanged: Snapshot = try core.read("snapshot")
        XCTAssertEqual(unchanged.round.done, "solved")
    }

    func testMistakeAndPracticeDoNotInflateScores() throws {
        let core = try GameCore()
        XCTAssertFalse(try core.call("attempt", ["a3a4"]).toBool())
        let missed: Snapshot = try core.read("snapshot")
        XCTAssertTrue(missed.round.missed)
        XCTAssertEqual(missed.round.played, [])
        try core.call("attempt", ["g4f6"])
        try core.call("reply")
        try core.call("attempt", ["d3h7"])
        let end: Snapshot = try core.read("snapshot")
        XCTAssertEqual(end.round.done, "assisted")
        XCTAssertEqual(end.streak, 0)
        XCTAssertEqual(end.solved, 1)

        try core.call("advance")
        let active: Snapshot = try core.read("snapshot")
        XCTAssertEqual(active.round.id, "eCKTp")
        try core.call("review", [end.round.id, end.round.number])
        for _ in 1...3 { try core.call("hint") }
        let practice: Snapshot = try core.read("snapshot")
        XCTAssertEqual(practice.round.done, "revealed")
        XCTAssertTrue(practice.round.review)
        XCTAssertEqual(practice.attempts, 1)
        let backup = String(decoding: try core.export(), as: UTF8.self)
        let preview: ProgressPreview = try core.read("preview", [backup])
        XCTAssertEqual(preview.number, 2)
        try core.call("restore", [backup])
        try core.call("resume")
        let restored: Snapshot = try core.read("snapshot")
        XCTAssertEqual(restored.round.id, active.round.id)
        XCTAssertFalse(restored.round.review)
        XCTAssertEqual(restored.attempts, 1)
    }

    func testImportedFiltersDoNotLimitFuturePuzzles() throws {
        let core = try GameCore()
        try core.call("attempt", ["g4f6"])
        try core.call("reply")
        var file = try XCTUnwrap(JSONSerialization.jsonObject(with: core.export()) as? [String: Any])
        var session = try XCTUnwrap(file["session"] as? [String: Any])
        session["filters"] = ["theme": "mateIn1", "level": 4]
        file["session"] = session
        let data = try JSONSerialization.data(withJSONObject: file)
        try core.call("restore", [String(decoding: data, as: UTF8.self)])
        let restored: Snapshot = try core.read("snapshot")
        XCTAssertEqual(restored.round.played, ["g4f6", "g7f6"])
        try core.call("attempt", ["d3h7"])
        try core.call("advance")
        let next: Snapshot = try core.read("snapshot")
        XCTAssertEqual(next.round.id, "eCKTp")
        XCTAssertEqual(next.streak, 1)
    }

    func testMotionFollowsSingleMovesOnly() throws {
        let core = try GameCore()
        let start = try core.board([])
        let first = try core.board(["g4f6"])
        let reply = try core.board(["g4f6", "g7f6"])
        let tap = try XCTUnwrap(BoardMove(from: start, to: first, dropped: false, reduced: false))
        let drag = try XCTUnwrap(BoardMove(from: start, to: first, dropped: true, reduced: false))
        let take = try XCTUnwrap(BoardMove(from: first, to: reply, dropped: false, reduced: false))
        XCTAssertEqual(tap.captured?.id, "f6")
        XCTAssertEqual(take.captured?.id, tap.movingID)
        XCTAssertLessThan(drag.duration, tap.duration)
        XCTAssertLessThan(take.duration, tap.duration)
        for move in [tap, drag, take] {
            XCTAssertLessThan(move.contact, move.arrival)
            XCTAssertLessThanOrEqual(move.arrival, move.duration)
        }
        XCTAssertEqual(tap.from, "g4")
        XCTAssertEqual(tap.step, CGVector(dx: -1, dy: 2))
        XCTAssertNil(BoardMove(from: start, to: first, dropped: false, reduced: true))
        XCTAssertNil(BoardMove(from: reply, to: start, dropped: false, reduced: false))
        let back = try XCTUnwrap(BoardMove(from: reply, to: first, dropped: false, reduced: false))
        XCTAssertEqual(back.movingID, take.movingID)
        XCTAssertEqual(back.from, "f6")
        XCTAssertEqual(back.step, CGVector(dx: 1, dy: 1))
        XCTAssertNil(back.captured)
        let other = try core.board(["a3a4"])
        XCTAssertNil(BoardMove(from: other, to: reply, dropped: false, reduced: false))
    }

    func testSpecialMovesPreserveIdentities() throws {
        let core = try GameCore()
        func load(_ fen: String, _ line: String) throws {
            let puzzle = [["sample", fen, line, 1200, "endgame"]] as [[Any]]
            let json = try JSONSerialization.data(withJSONObject: puzzle)
            try core.call("load", [String(decoding: json, as: UTF8.self)])
        }

        try load("4k3/8/8/8/8/8/8/4K2R b K - 0 1", "e8d8 e1g1")
        let castle = try core.board(["e1g1"])
        XCTAssertEqual(castle.pieces.first { $0.square == "f1" }?.id, "h1")
        XCTAssertEqual(castle.pieces.first { $0.square == "g1" }?.id, "e1")

        try load("4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1", "d7d5 e5d6")
        let capture = try core.board(["e5d6"])
        let motion = BoardMove(from: try core.board([]), to: capture, dropped: false, reduced: false)
        XCTAssertEqual(motion?.captured?.square, "d5")
        XCTAssertEqual(capture.pieces.first { $0.square == "d6" }?.id, "e5")
        XCTAssertFalse(capture.pieces.contains { $0.square == "d5" })
        XCTAssertTrue(capture.last?.capture == true)

        try load("4k3/P7/8/8/8/8/8/4K3 b - - 0 1", "e8f8 a7a8n")
        XCTAssertEqual(try core.board([]).legal.filter { $0.hasPrefix("a7a8") }.count, 4)
        let promotion = try core.board(["a7a8n"])
        let promoting = BoardMove(from: try core.board([]), to: promotion, dropped: false, reduced: false)
        XCTAssertEqual(promoting?.promotion?.image, "wp")
        XCTAssertEqual(promotion.pieces.first { $0.square == "a8" }?.image, "wn")
        XCTAssertEqual(promotion.pieces.first { $0.square == "a8" }?.id, "a7")
    }

    func testAlternateMate() throws {
        let core = try GameCore()
        try core.call("review", ["fabQC", 1])
        let start: Snapshot = try core.read("snapshot")
        XCTAssertEqual(start.solution, ["a2f7"])
        XCTAssertTrue(try core.call("attempt", ["b7f7"]).toBool())
        let end: Snapshot = try core.read("snapshot")
        XCTAssertEqual(end.round.done, "solved")
        XCTAssertEqual(end.attempts, 0)
    }

    func testNoProvisionalBadgeOrOpponentGrade() async throws {
        let file = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer {
            try? FileManager.default.removeItem(at: file)
            defaults.removePersistentDomain(forName: suite)
        }
        let game = try Game(file: file, defaults: defaults)
        game.prefs.audio = false
        try await Task.sleep(for: .milliseconds(700))
        game.move("g4f6")
        XCTAssertEqual(game.phase, .replying)
        XCTAssertNil(game.boardGrade)
        let deadline = ContinuousClock.now + .seconds(5)
        while (game.busy || game.verdict == nil) && ContinuousClock.now < deadline {
            if let mark = game.boardGrade {
                XCTAssertNil(game.travel)
                XCTAssertEqual(mark, game.verdict?.grade)
                XCTAssertEqual(game.position.last?.uci, "g4f6")
            }
            try await Task.sleep(for: .milliseconds(25))
        }
        XCTAssertNil(game.boardGrade)
        XCTAssertEqual(game.position.last?.uci, "g7f6")
        XCTAssertEqual(game.verdict?.san, "Nxf6+")
        game.move("d3h7", dropped: true)
        if game.travel != nil {
            XCTAssertNil(game.boardGrade)
            XCTAssertEqual(game.displayedStreak, 0)
            XCTAssertEqual(game.streakWinID, 0)
        }
        try await Task.sleep(for: .milliseconds(250))
        XCTAssertEqual(game.boardGrade, "Best")
        XCTAssertEqual(game.displayedStreak, 1)
        XCTAssertEqual(game.streakWinID, 1)
        let backup = try game.core.export()
        try game.restore(backup)
        XCTAssertEqual(game.displayedStreak, 1)
        XCTAssertEqual(game.streakWinID, 1)
        XCTAssertNil(game.unlockedBadge)
        game.next()
        XCTAssertNil(game.boardGrade)
        XCTAssertNil(game.verdict)
    }

    func testBoardReactsWhenPiecesLand() async throws {
        let file = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer {
            try? FileManager.default.removeItem(at: file)
            defaults.removePersistentDomain(forName: suite)
        }
        let game = try Game(file: file, defaults: defaults)
        game.prefs.audio = false
        func wait(until ready: () -> Bool) async throws {
            let deadline = ContinuousClock.now + .seconds(5)
            while !ready() && ContinuousClock.now < deadline { try await Task.sleep(for: .milliseconds(5)) }
            XCTAssertTrue(ready())
        }
        try await wait { !game.busy }
        game.move("a3a4")
        XCTAssertFalse(game.canMove)
        try await wait { game.impact?.kind == .wrong }
        XCTAssertEqual(game.acts["a3"]?.kind, .shake)
        try await wait { game.canMove }

        // A move is welcome as soon as the last one starts back.
        game.move("g4f6")
        try await wait { game.impact?.kind == .correct }
        XCTAssertEqual(game.impact?.square, "f6")
        XCTAssertEqual(game.acts["g8"]?.kind, .shake)
        try await wait { game.canMove }
        XCTAssertNotNil(game.travel)
        game.move("d3h7")
        XCTAssertEqual(game.position.terminal, "Checkmate")
        try await wait { game.impact?.kind == .win }
        XCTAssertEqual(game.impact?.square, "h7")
        XCTAssertEqual(game.impact?.clean, false)
        XCTAssertEqual(game.acts["d3"]?.kind, .settle)
        XCTAssertEqual(game.acts["g8"], Act(id: try XCTUnwrap(game.impact).id, kind: .shake))
        XCTAssertEqual(game.acts["a1"]?.kind, .hop)
        XCTAssertNotEqual(game.acts["a8"]?.kind, .hop)
        XCTAssertGreaterThan(try XCTUnwrap(game.acts["a1"]).delay, try XCTUnwrap(game.acts["g1"]).delay)
        game.next()
        XCTAssertNil(game.impact)
        XCTAssertTrue(game.acts.isEmpty)
    }

    func testCheckmateCalloutNeverCoversTheKing() {
        for whiteBelow in [true, false] {
            let layout = BoardLayout(320, whiteBelow: whiteBelow)
            for piece in layout.squares {
                for king in layout.squares where king != piece {
                    let y = layout.center(piece).y + layout.tile * CGFloat(layout.mateCalloutOffset(piece: piece, king: king))
                    XCTAssertTrue((0..<320).contains(y))
                    XCTAssertGreaterThanOrEqual(abs(y - layout.center(king).y), layout.tile - 0.01)
                    XCTAssertGreaterThanOrEqual(abs(y - layout.center(piece).y), layout.tile - 0.01)
                }
            }
        }
    }

    func testBadgesLandWithThePieceAndCollect() async throws {
        let file = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer {
            try? FileManager.default.removeItem(at: file)
            defaults.removePersistentDomain(forName: suite)
        }
        let game = try Game(file: file, defaults: defaults)
        game.prefs.audio = false
        func wait(until ready: () -> Bool) async throws {
            let deadline = ContinuousClock.now + .seconds(12)
            while !ready() && ContinuousClock.now < deadline { try await Task.sleep(for: .milliseconds(5)) }
            XCTAssertTrue(ready())
        }
        // The line is graded while the player thinks, without giving anything away.
        try await wait { game.verdicts["g4f6 g7f6 d3h7"] != nil }
        XCTAssertNil(game.verdict)
        XCTAssertTrue(game.tokens.isEmpty)
        game.move("g4f6")
        try await wait { game.impact?.kind == .correct }
        XCTAssertEqual(game.impact?.grade, game.verdicts["g4f6"]?.grade)
        XCTAssertEqual(game.boardGrade, game.impact?.grade)
        XCTAssertTrue(game.tray.isEmpty)
        try await wait { game.canMove }
        XCTAssertNil(game.boardGrade)
        XCTAssertEqual(game.tray.map(\.square), ["f6"])
        XCTAssertEqual(game.flying, game.tray.last)
        try await wait { game.flying == nil }
        game.move("d3h7")
        try await wait { game.impact?.kind == .win }
        XCTAssertEqual(game.impact?.grade, "Best")
        XCTAssertEqual(game.tokens.map(\.square), ["f6", "h7"])
        game.next()
        XCTAssertTrue(game.tokens.isEmpty)
    }

    func testStreakHeatsTheWall() throws {
        XCTAssertEqual([0, 4, 5, 9, 10, 24, 25, 300].map { StreakHeat(streak: $0) },
                       [.cold, .cold, .warm, .warm, .hot, .hot, .blazing, .blazing])
        let file = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer {
            try? FileManager.default.removeItem(at: file)
            defaults.removePersistentDomain(forName: suite)
        }
        let game = try Game(file: file, defaults: defaults)
        game.prefs.audio = false
        XCTAssertEqual(game.heat, .cold)
        var saved = try XCTUnwrap(JSONSerialization.jsonObject(with: game.core.export()) as? [String: Any])
        var session = try XCTUnwrap(saved["session"] as? [String: Any])
        for key in ["streak", "best", "clean", "solved", "attempts", "serial"] { session[key] = 10 }
        saved["session"] = session
        try game.restore(JSONSerialization.data(withJSONObject: saved))
        XCTAssertEqual(game.heat, .hot)
        game.review(id: game.round.id, number: 1)
        XCTAssertEqual(game.heat, .cold)
        game.resume()
        XCTAssertEqual(game.heat, .hot)
        game.next()
        XCTAssertEqual(game.heat, .cold)
    }

    func testMoveCuesAreBundled() {
        for name in ["step1", "step2", "step3", "collect1", "collect2", "collect3", "heat1", "heat2", "heat3"] {
            XCTAssertNotNil(Bundle.main.url(forResource: name, withExtension: "wav"))
        }
    }

    func testInterruptedPlayAndImport() async throws {
        let file = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer {
            try? FileManager.default.removeItem(at: file)
            defaults.removePersistentDomain(forName: suite)
        }
        var prefs = Preferences()
        prefs.audio = false
        defaults.set(try JSONEncoder().encode(prefs), forKey: "preferences")
        var game: Game? = try Game(file: file, defaults: defaults)
        try await Task.sleep(for: .milliseconds(650))
        game?.move("g4f6")
        XCTAssertTrue(game?.round.replying == true)
        game = nil

        let resumed = try Game(file: file, defaults: defaults)
        XCTAssertTrue(resumed.round.replying)
        try await Task.sleep(for: .milliseconds(950))
        XCTAssertEqual(resumed.round.played, ["g4f6", "g7f6"])
        let backup = try resumed.core.export()
        resumed.next()
        XCTAssertThrowsError(try resumed.restore(Data("invalid".utf8)))
        XCTAssertEqual(resumed.round.number, 2)
        try resumed.restore(backup)
        XCTAssertEqual(resumed.round.number, 1)
        XCTAssertEqual(resumed.position.last?.san, "gxf6")
        XCTAssertFalse(resumed.prefs.audio)
        resumed.move("d3h7")
        XCTAssertEqual(resumed.state.streak, 1)
    }
}
