import XCTest

final class KnightfallUITests: XCTestCase {
    private let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-uitest", "-fresh"]
        app.launch()
        XCTAssertTrue(app.buttons["Hint"].waitForExistence(timeout: 6))
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func square(_ name: String) -> XCUIElement {
        app.buttons["square." + name]
    }

    private func expect(_ text: String) {
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", text))
            .firstMatch.waitForExistence(timeout: 10), "Missing \(text)")
    }

    func testPlayAndResume() {
        capture("Play")
        XCTAssertFalse(app.buttons["Save puzzle"].exists)
        square("g4").tap()
        capture("Selected")
        square("f6").tap()
        expect("Nxf6+")
        app.terminate()
        app.launchArguments = ["-uitest"]
        app.launch()
        XCTAssertTrue(app.buttons["Hint"].waitForExistence(timeout: 6))
        XCTAssertTrue(square("f6").label.contains("Black pawn"))
        square("d3").press(forDuration: 0.16, thenDragTo: square("h7"))
        XCTAssertTrue(app.buttons["Next Puzzle"].waitForExistence(timeout: 5))
        capture("Solved")
        XCTAssertTrue(app.descendants(matching: .any)["mateBadge"].exists)
        app.buttons["Next Puzzle"].tap()
        expect("Puzzle 2")
        expect("Black to move")
        app.buttons["History"].tap()
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS 'Solved' AND label CONTAINS 'Puzzle 1'"))
            .firstMatch.waitForExistence(timeout: 5))
        capture("History")
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Puzzle 1'")).firstMatch.tap()
        XCTAssertTrue(app.buttons["Return"].waitForExistence(timeout: 5))
        app.buttons["Return"].tap()
        expect("Puzzle 2")
    }

    func testTryAnotherMove() {
        square("a3").tap()
        square("a4").tap()
        expect("Try again")
        app.buttons["Analyze"].tap()
        expect("Stockfish played")
        let better = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Try Nxf6'")).firstMatch
        XCTAssertTrue(better.waitForExistence(timeout: 6))
        capture("Compare")
        better.tap()
        app.buttons["Return"].tap()
        app.buttons["Retry"].tap()
        XCTAssertTrue(square("a3").label.contains("White pawn"))
        app.buttons["Flip board"].tap()
        XCTAssertLessThan(square("a1").frame.minY, square("a8").frame.minY)
        app.buttons["Back to puzzle"].tap()
        expect("Try again")
    }

    func testOfflineAnalysis() {
        app.buttons["Analyze"].tap()
        expect("Stockfish 19")
        XCTAssertTrue(app.buttons["Play best line"].waitForExistence(timeout: 12))
        square("g4").tap()
        square("f6").tap()
        expect("Stockfish played gxf6")
        expect("M1")
        capture("Analysis")
        app.buttons["Previous move"].tap()
        expect("Stockfish 19")
        app.buttons["Analysis options"].tap()
        app.buttons["Reset Position"].tap()
        app.buttons["Solution"].tap()
        app.buttons["Next move"].tap()
        app.buttons["Next move"].tap()
        expect("Checkmate")
        app.buttons["Back to puzzle"].tap()
        expect("White to move")
        expect("Assisted")
        XCTAssertTrue(square("g4").label.contains("White knight"))
    }

    func testHintsAndSettings() {
        app.buttons["Hint"].tap()
        expect("knight on g4")
        app.buttons["Show Move"].tap()
        expect("Try Nxf6+")
        app.buttons["Show Solution"].tap()
        XCTAssertTrue(app.buttons["Replay"].waitForExistence(timeout: 6))
        app.buttons["Settings"].tap()
        XCTAssertFalse(app.buttons["Carbon"].exists)
        let coordinates = app.switches["Board Coordinates"]
        XCTAssertEqual(coordinates.value as? String, "0")
        coordinates.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
        XCTAssertEqual(coordinates.value as? String, "1")
        capture("Settings")
        app.buttons["Close"].tap()
        capture("Coordinates")
        app.buttons["History"].tap()
        let historyPuzzle = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Puzzle 1'")).firstMatch
        XCTAssertTrue(historyPuzzle.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Difficulty' OR label BEGINSWITH 'Tactic'")).firstMatch.exists)
        XCTAssertFalse(app.buttons["Start Puzzles"].exists)
        historyPuzzle.tap()
        XCTAssertTrue(app.buttons["Return"].waitForExistence(timeout: 5))
        app.buttons["Return"].tap()
        app.buttons["Next Puzzle"].tap()
        expect("Puzzle 2")
    }

    func testStreakAndMoveBadges() {
        func waitForPiece(_ squareName: String, _ piece: String) {
            let arrived = XCTNSPredicateExpectation(
                predicate: NSPredicate(format: "label CONTAINS %@", piece), object: square(squareName))
            wait(for: [arrived], timeout: 5)
        }
        let puzzles = [
            (setup: ("f4", "Black bishop"), moves: ["g4", "f6", "d3", "h7"], reply: ("f6", "Black pawn")),
            (setup: ("c2", "White rook"), moves: ["c6", "d4", "d4", "c2"], reply: ("f2", "White queen")),
            (setup: ("d8", "Black rook"), moves: ["d1", "d8", "b3", "c2"], reply: ("h7", "Black king"))
        ]
        for (index, puzzle) in puzzles.enumerated() {
            if index > 0 { app.buttons["Next Puzzle"].tap() }
            let moves = puzzle.moves
            waitForPiece(puzzle.setup.0, puzzle.setup.1)
            square(moves[0]).tap()
            square(moves[1]).tap()
            waitForPiece(puzzle.reply.0, puzzle.reply.1)
            square(moves[2]).tap()
            square(moves[3]).tap()
            XCTAssertTrue(app.buttons["Next Puzzle"].waitForExistence(timeout: 5))
        }
        XCTAssertEqual(app.buttons["streak"].label, "Streak, 3 in a row")
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS 'Ember unlocked'"))
            .firstMatch.waitForExistence(timeout: 4))
        capture("Milestone")
        app.buttons["streak"].tap()
        expect("Earned at 3")
        XCTAssertEqual(app.buttons["Ember, 3 in a row"].value as? String, "Earned")
        XCTAssertEqual(app.buttons["Volt, 5 in a row"].value as? String, "Locked")
        capture("Streaks")
        app.buttons["Volt, 5 in a row"].tap()
        expect("Solve 5 in a row")
        app.buttons["Ember, 3 in a row"].tap()
        expect("Earned at 3")
        app.buttons["Move Grades"].tap()
        app.buttons["Excellent"].tap()
        expect("Nearly as strong")
        capture("Grades")
        app.buttons["Close"].tap()
        app.buttons["Analyze"].tap()
        XCTAssertTrue(app.buttons["Next move"].waitForExistence(timeout: 5))
        app.buttons["Back to puzzle"].tap()
        XCTAssertEqual(app.buttons["streak"].label, "Streak, 3 in a row")
        app.buttons["Next Puzzle"].tap()
        expect("Puzzle 4")
        app.buttons["Skip"].tap()
        app.buttons["Skip Puzzle"].tap()
        expect("Puzzle 5")
        XCTAssertEqual(app.buttons["streak"].label, "Streak, 0 in a row")
        app.buttons["streak"].tap()
        expect("Best 3")
        XCTAssertEqual(app.buttons["Ember, 3 in a row"].value as? String, "Earned")
    }
}
