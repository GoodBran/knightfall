import Foundation
import WebKit

struct Verdict: Decodable {
    let grade, san, before, after, reason: String
    let alternative, tryMove: String?
}

struct Evaluation: Decodable {
    let cp, depth: Int
    let value: String
    let bestMove: String?
    let pv, notation: [String]
    let verdict: Verdict?
}

// WebKit runs the bundled Stockfish.js WASM worker off the main thread.
// The document is never displayed and can only read its own local file.
@MainActor
final class Stockfish {
    private var page: WKWebView?

    func evaluate(start: String, moves: [String]) async throws -> Evaluation {
        let view: WKWebView
        if let page {
            view = page
        } else {
            let file = try Bundle.main.resource("engine", "html")
            let config = WKWebViewConfiguration()
            config.websiteDataStore = .nonPersistent()
            view = WKWebView(frame: .zero, configuration: config)
            page = view
            view.loadFileURL(file, allowingReadAccessTo: file)
        }
        do {
            let deadline = ContinuousClock.now + .seconds(10)
            while view.isLoading {
                guard ContinuousClock.now < deadline else { throw GameError.engineUnavailable }
                try await Task.sleep(for: .milliseconds(20))
            }
            try Task.checkCancellation()
            let answer = try await view.callAsyncJavaScript(
                "return await Analysis.evaluate(start, moves)",
                arguments: ["start": start, "moves": moves], in: nil, contentWorld: .page)
            try Task.checkCancellation()
            guard let json = answer as? String else { throw GameError.engineUnavailable }
            return try JSONDecoder().decode(Evaluation.self, from: Data(json.utf8))
        } catch {
            if !Task.isCancelled && page === view { page = nil }
            throw error
        }
    }
}
