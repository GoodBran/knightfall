import SwiftUI
import JavaScriptCore

struct Catalog: Decodable {
    let count, maxFileBytes: Int
}

struct Round: Decodable {
    let id: String
    let number, hint: Int
    let review, missed: Bool
    let played: [String]
    let done: String?

    var replying: Bool { done == nil && !played.count.isMultiple(of: 2) }
}

struct Snapshot: Decodable {
    struct Reward: Decodable {
        let tier, sound: String
        let milestone: Bool
    }
    let round: Round
    let solved, clean, streak, best, attempts: Int
    let startFen, setup, side: String
    let solution: [String]
    let reward: Reward
}

struct Entry: Decodable, Identifiable {
    let id: String
    let number: Int
    let result: String
}

struct ProgressPreview: Decodable {
    let number, solved, best: Int
}

struct Piece: Decodable, Identifiable {
    let id, square, image, name: String
    let checked: Bool
}

struct Move: Decodable {
    let uci, from, to, piece, san, notation: String
    let capture: Bool
}

struct Position: Decodable {
    let fen, turn: String
    let ply: Int
    let pieces: [Piece]
    let legal: [String]
    let history: [Move]
    let tip, last: Move?
    let terminal: String?
}

// Only animate adjacent positions on the same line. A reset or a jump to
// another variation must never send several unrelated pieces across the board.
struct BoardMove {
    // Set down with a short tail, so a move starts gently and arrives with some weight.
    static let glide = UnitCurve.bezier(startControlPoint: UnitPoint(x: 0.42, y: 0.04),
                                        endControlPoint: UnitPoint(x: 0.36, y: 1))
    let movingID: String
    let from: String
    let dropped: Bool
    let captured: Piece?
    let promotion: Piece?
    let duration: Double
    // The offset from the start square, in files and ranks.
    let step: CGVector

    // The eased tail is still settling when the piece looks home. Sound and haptics belong here.
    var arrival: Double { duration * time(at: 0.985) }
    // The moment the pieces meet, about two thirds of a square before the end.
    var contact: Double { duration * time(at: 1 - 0.66 / max(1, hypot(step.dx, step.dy))) }

    private func time(at distance: Double) -> Double {
        stride(from: 0.0, to: 1, by: 0.02).first { Self.glide.value(at: $0) >= distance } ?? 1
    }

    init?(from old: Position, to new: Position, dropped: Bool, reduced: Bool) {
        guard !reduced, abs(new.ply - old.ply) == 1 else { return nil }
        let forward = new.ply > old.ply
        let (before, after) = forward ? (old, new) : (new, old)
        let prefix = max(0, before.ply)
        guard before.history.prefix(prefix).map(\.uci) == after.history.prefix(prefix).map(\.uci),
              let move = after.last,
              let piece = before.pieces.first(where: { $0.square == move.from }),
              let target = after.pieces.first(where: { $0.square == move.to }),
              piece.id == target.id else { return nil }
        movingID = piece.id
        from = forward ? move.from : move.to
        self.dropped = dropped
        // Compare identities so an en passant capture fades on the right square.
        let survivors = Set(after.pieces.map(\.id))
        captured = forward && move.capture ? before.pieces.first { !survivors.contains($0.id) } : nil
        promotion = forward && piece.image != target.image ? piece : nil
        let delta = zip(move.from.utf8, move.to.utf8).map { Double($1) - Double($0) }
        guard delta.count == 2 else { return nil }
        step = forward ? CGVector(dx: delta[0], dy: delta[1]) : CGVector(dx: -delta[0], dy: -delta[1])
        duration = dropped ? 0.13 : min(0.38, 0.21 + 0.028 * hypot(delta[0], delta[1]))
    }
}

enum GameError: Error {
    case missingResources, invalidPosition, engineUnavailable
}

extension Bundle {
    func resource(_ name: String, _ ext: String) throws -> URL {
        guard let url = url(forResource: name, withExtension: ext) else { throw GameError.missingResources }
        return url
    }
}

// Run the same rules and progress validator as the web game, with no DOM,
// network access or dynamic source code from the player.
@MainActor
final class GameCore {
    private let context: JSContext
    private let api: JSValue
    let catalog: Catalog

    init() throws {
        guard let js = JSContext() else { throw GameError.missingResources }
        let script = try Bundle.main.resource("game", "js")
        js.evaluateScript(try String(contentsOf: script, encoding: .utf8), withSourceURL: script)
        let deck = try String(contentsOf: Bundle.main.resource("puzzles", "json"), encoding: .utf8)
        guard let api = js.objectForKeyedSubscript("GameCore"),
              let json = api.invokeMethod("load", withArguments: [deck])?.toString(),
              js.exception == nil else { throw GameError.missingResources }
        self.context = js
        self.api = api
        catalog = try JSONDecoder().decode(Catalog.self, from: Data(json.utf8))
    }

    @discardableResult
    func call(_ name: String, _ arguments: [Any] = []) throws -> JSValue {
        context.exception = nil
        guard let value = api.invokeMethod(name, withArguments: arguments),
              context.exception == nil else { throw GameError.invalidPosition }
        return value
    }

    func read<T: Decodable>(_ name: String, _ arguments: [Any] = []) throws -> T {
        let json = try call(name, arguments).toString() ?? ""
        return try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    func export() throws -> Data {
        guard let json = try call("save").toString() else { throw GameError.invalidPosition }
        return Data(json.utf8)
    }

    func board(_ moves: [String], at: Int? = nil) throws -> Position {
        try read("board", [moves, at ?? moves.count])
    }
}
