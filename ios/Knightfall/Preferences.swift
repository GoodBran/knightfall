import SwiftUI
import AVFoundation

struct Preferences: Codable, Equatable {
    var audio = true
    var haptics = true
    var dots = true
    var coordinates = false
    var autoNext = false
    var arrows = true
    var autoReply = true
}

// Starting a clip can block for a frame or two, so all of it stays off the main thread.
private final class Speaker: @unchecked Sendable {
    private let queue = DispatchQueue(label: "com.goodbran.knightfall.audio", qos: .userInteractive)
    private var players: [String: AVAudioPlayer] = [:]

    // Decode the short clips up front, so the first move sounds on time.
    func prepare() {
        queue.async { [self] in
            try? AVAudioSession.sharedInstance().setCategory(.ambient)
            for name in ["move0", "move1", "move2", "move3", "move4", "take", "take1", "take2",
                         "check", "miss", "hint", "solved", "step1", "step2", "step3",
                         "collect1", "collect2", "collect3", "heat1", "heat2", "heat3"] {
                player(name)?.prepareToPlay()
            }
        }
    }

    func play(_ name: String, volume: Float, after delay: Double) {
        queue.async { [self] in
            guard let clip = player(name) else { return }
            clip.stop()
            clip.currentTime = 0
            clip.volume = volume
            if delay > 0 { clip.play(atTime: clip.deviceCurrentTime + delay) } else { clip.play() }
        }
    }

    func stop() {
        queue.async { [self] in
            for clip in players.values { clip.stop() }
        }
    }

    private func player(_ name: String) -> AVAudioPlayer? {
        if players[name] == nil,
           let file = Bundle.main.url(forResource: name, withExtension: "wav", subdirectory: "audio")
            ?? Bundle.main.url(forResource: name, withExtension: "wav") {
            players[name] = try? AVAudioPlayer(contentsOf: file)
        }
        return players[name]
    }
}

@MainActor
final class Feedback {
    private let speaker = Speaker()
    private let tap = UISelectionFeedbackGenerator()
    private let lifted = UIImpactFeedbackGenerator(style: .soft)
    private let impact = UIImpactFeedbackGenerator(style: .light)
    private let strike = UIImpactFeedbackGenerator(style: .rigid)
    private let heavy = UIImpactFeedbackGenerator(style: .heavy)
    private var followUp: Task<Void, Never>?
    private let notification = UINotificationFeedbackGenerator()

    func select(_ prefs: Preferences) {
        if prefs.haptics { tap.selectionChanged() }
    }

    func lift(_ prefs: Preferences) {
        guard prefs.haptics else { return }
        lifted.impactOccurred(intensity: 0.6)
        impact.prepare()
        strike.prepare()
    }

    func prepare() { speaker.prepare() }

    func play(_ name: String, _ prefs: Preferences, volume: Float = 0.72, after delay: Double = 0) {
        guard prefs.audio, UIApplication.shared.applicationState == .active else { return }
        speaker.play(name, volume: volume, after: delay)
    }

    // Every move lands on wood first. The musical cue follows it.
    func move(_ move: Move?, _ prefs: Preferences, missed: Bool = false, step: Int? = nil, reward: String? = nil,
              heat: StreakHeat = .cold) {
        guard let move else { return }
        let good = step != nil || reward != nil
        play(move.capture ? ["take", "take1", "take2"].randomElement()! : "move\(Int.random(in: 0...4))",
             prefs, volume: good || missed ? 0.6 : 0.72)
        if let reward { play(reward, prefs, volume: 1, after: 0.07) }
        else if missed { play("miss", prefs, volume: 0.9, after: 0.04) }
        else if let step { play("step\(min(3, step + 1))", prefs, volume: 0.85, after: 0.05) }
        else if move.san.hasSuffix("+") { play("check", prefs, after: 0.03) }

        // The fire breathes under the cue and roars on a win.
        if good && heat > .cold { play("heat\(heat.rawValue)", prefs, volume: reward == nil ? 0.4 : 0.9, after: 0.06) }

        guard prefs.haptics else { return }
        if missed { notification.notificationOccurred(.error); return }
        if move.capture || good { strike.impactOccurred(intensity: reward == nil ? 0.75 : 1) }
        else { impact.impactOccurred(intensity: 0.6) }
        guard reward != nil else { return }
        notification.prepare()
        followUp = Task {
            do { try await Task.sleep(for: .milliseconds(120)) } catch { return }
            notification.notificationOccurred(.success)
            // A longer streak lands with a few more beats, each lighter than the last.
            for beat in 0..<heat.rawValue {
                do { try await Task.sleep(for: .milliseconds(beat == 0 ? 190 : 85)) } catch { return }
                heavy.impactOccurred(intensity: 0.9 - 0.2 * Double(beat))
            }
        }
    }

    // The badge hits the board just after the piece does.
    func stamp(_ prefs: Preferences) {
        guard prefs.haptics else { return }
        heavy.prepare()
        Task {
            try? await Task.sleep(for: .seconds(GradeStamp.contact))
            heavy.impactOccurred(intensity: 0.8)
        }
    }

    // Each badge in the tray rings a step higher than the one before.
    func collect(_ prefs: Preferences, count: Int) {
        play("collect\(min(3, max(1, count)))", prefs, volume: 0.7)
        if prefs.haptics { lifted.impactOccurred(intensity: 0.8) }
    }

    func stop() {
        followUp?.cancel()
        speaker.stop()
    }
}
