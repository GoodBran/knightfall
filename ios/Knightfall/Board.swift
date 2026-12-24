import SwiftUI

// Cream and slate navy sit behind the black and white pieces. Gold marks the last move and
// sky the selection, each with a light and a dark tone so the checkering stays visible.
struct BoardPalette {
    typealias Pair = (light: Color, dark: Color)
    let plain, last, selected, hint, wrong: Pair
    let ink: Pair

    init(night: Bool) {
        func pair(_ light: Int, _ dark: Int) -> Pair { (Color(hex: light), Color(hex: dark)) }
        plain = night ? pair(0xd8d0bd, 0x50658f) : pair(0xf8efdb, 0x6a80ad)
        last = night ? pair(0xeccb74, 0xcf9f3c) : pair(0xfbdc85, 0xeab64a)
        selected = night ? pair(0x9fd0ee, 0x58a4d6) : pair(0xaee0f8, 0x6cbbea)
        hint = night ? pair(0xf3b06a, 0xdd8434) : pair(0xffc182, 0xf59a43)
        wrong = night ? pair(0xe79a8c, 0xc85f52) : pair(0xf7b0a2, 0xe0766a)
        ink = night ? pair(0x394c73, 0xe6dfce) : pair(0x4c6290, 0xfbf4e4)
    }

    static func tone(_ pair: Pair, dark: Bool) -> Color { dark ? pair.dark : pair.light }

    func square(dark: Bool, from: Bool, to: Bool) -> Color {
        Self.tone(from || to ? last : plain, dark: dark)
    }
}

struct BoardLayout {
    static let white = (0..<64).map { String(UnicodeScalar(97 + $0 % 8)!) + String(8 - $0 / 8) }
    static let black = Array(white.reversed())
    let squares: [String]
    let tile: CGFloat
    let whiteBelow: Bool

    init(_ width: CGFloat, whiteBelow: Bool) {
        squares = whiteBelow ? Self.white : Self.black
        tile = width / 8
        self.whiteBelow = whiteBelow
    }

    func square(at point: CGPoint) -> String? {
        guard point.x >= 0, point.y >= 0, point.x < 8 * tile, point.y < 8 * tile else { return nil }
        return squares[Int(point.x / tile) + 8 * Int(point.y / tile)]
    }

    func center(_ square: String) -> CGPoint {
        let index = squares.firstIndex(of: square) ?? 0
        return CGPoint(x: (CGFloat(index % 8) + 0.5) * tile, y: (CGFloat(index / 8) + 0.5) * tile)
    }

    // How many rows from the mating piece "Checkmate" appears. It stays on the board and off the king's row.
    func mateCalloutOffset(piece: String, king: String) -> Int {
        let row = (squares.firstIndex(of: piece) ?? 0) / 8, kingRow = (squares.firstIndex(of: king) ?? 0) / 8
        return [-1, 1, -2, 2].first { (0..<8).contains(row + $0) && row + $0 != kingRow } ?? -1
    }
}

struct Board: View {
    let game: Game
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var selected: String?
    @State private var promotions: [String] = []
    @State private var shown = false
    @GestureState private var drag: DragGesture.Value?

    private var palette: BoardPalette {
        BoardPalette(night: scheme == .dark)
    }

    private var mated: Bool { game.position.terminal == "Checkmate" && game.travel == nil }

    private func movable(_ square: String) -> Bool {
        game.position.legal.contains { $0.hasPrefix(square) }
    }

    private func tryMove(from: String, to: String, dropped: Bool = false) -> Bool {
        let options = game.position.legal.filter { $0.hasPrefix(from + to) }
        guard let move = options.first else { return false }
        if options.count > 1 { promotions = options }
        else { game.move(move, dropped: dropped) }
        selected = nil
        return true
    }

    private func tap(_ square: String) {
        guard game.canMove else { return }
        if let selected, tryMove(from: selected, to: square) { return }
        selected = selected != square && movable(square) ? square : nil
        if selected != nil { game.feedback.select(game.prefs) }
    }

    private func gesture(_ layout: BoardLayout) -> some Gesture {
        DragGesture(minimumDistance: 0)
            .updating($drag) { value, state, _ in
                guard game.canMove, let from = layout.square(at: value.startLocation), movable(from) else { return }
                state = value
            }
            .onEnded { value in
                guard game.canMove, let from = layout.square(at: value.startLocation) else { return }
                guard let to = layout.square(at: value.location) else { selected = nil; return }
                if from == to { tap(to) }
                else if movable(from) && !tryMove(from: from, to: to, dropped: true) { selected = from }
            }
    }

    var body: some View {
        GeometryReader { proxy in
            let size = proxy.size.width
            let layout = BoardLayout(size, whiteBelow: game.whiteBelow)
            let source = drag.flatMap { layout.square(at: $0.startLocation) }
            let lifted = drag.map { hypot($0.translation.width, $0.translation.height) > 5 } == true
            let hover = lifted ? drag.flatMap { layout.square(at: $0.location) } : nil
            let focus = source ?? selected
            let targets = destinations(from: focus)
            let pieces = Dictionary(uniqueKeysWithValues: game.position.pieces.map { ($0.square, $0) })
            let shape = RoundedRectangle(cornerRadius: size * 0.034, style: .continuous)
            let matedKing = mated ? game.position.pieces.first { $0.checked }?.square : nil
            ZStack(alignment: .topLeading) {
                // Clip only the squares. Pieces, rings and sparks may cross the edge.
                ZStack(alignment: .topLeading) {
                    ForEach(layout.squares, id: \.self) { sq in
                        cell(sq, piece: pieces[sq], layout: layout, selected: focus == sq,
                             target: targets.contains(sq), hover: hover == sq, lifted: lifted)
                            .position(layout.center(sq))
                    }
                    if !reduceMotion, let impact = game.impact, impact.kind == .win {
                        Expiring(after: WinWave.length) {
                            WinWave(origin: impact.square, whiteBelow: game.whiteBelow,
                                    color: impact.heat.wave,
                                    echo: impact.heat == .blazing ? StreakHeat.hot.wave : nil)
                        }
                        .id(impact.id)
                    }
                }
                .frame(width: size, height: size)
                .clipShape(shape)
                .accessibilityElement(children: .contain)
                .accessibilityHidden(!promotions.isEmpty)
                if !reduceMotion, let impact = game.impact, impact.kind != .quiet {
                    LandingRing(color: impact.kind == .wrong ? Theme.coral : impact.heat.wave, tile: layout.tile)
                        .position(layout.center(impact.square))
                        .id(impact.id)
                }
                if let travel = game.travel, let victim = travel.captured {
                    CapturedPiece(image: victim.image, travel: travel, tile: layout.tile, whiteBelow: game.whiteBelow)
                        .id(game.position.fen)
                        .position(layout.center(victim.square))
                        .opacity(shown ? 1 : 0)
                        .accessibilityHidden(true)
                }
                piecesLayer(layout, dragging: lifted ? source : nil)
                if game.travel == nil, let arrow = game.arrow, arrow.count >= 4 {
                    arrowShape(arrow, layout: layout)
                        .fill(Color(hex: 0xf0a92c).opacity(0.94))
                        .shadow(color: Theme.navy.opacity(0.6), radius: 1.2)
                        .accessibilityHidden(true)
                        .transition(.opacity.animation(.easeOut(duration: 0.16)))
                        .zIndex(3)
                }
                if !reduceMotion, let impact = game.impact, impact.clean || (impact.kind == .correct && impact.heat > .cold) {
                    Expiring(after: Sparks.length) {
                        Sparks(center: layout.center(impact.square), tile: layout.tile,
                               color: impact.heat > .cold ? impact.heat.glow : impact.badge?.color ?? Theme.flame,
                               count: impact.clean ? (impact.unlocked ? 40 : 22) + 9 * impact.heat.rawValue : 6 * impact.heat.rawValue)
                    }
                    .id(impact.id)
                    .zIndex(4)
                }
                let markSize = layout.tile * 0.54
                if let token = game.flying {
                    Color.clear.frame(width: markSize, height: markSize)
                        .anchorPreference(key: FlightEnds.self, value: .bounds) { FlightEnds.Ends(from: $0) }
                        .position(corner(of: token.square, layout: layout))
                        .allowsHitTesting(false)
                }
                if !reduceMotion, let impact = game.impact, let grade = impact.grade, game.line == nil, !impact.unlocked {
                    let p = layout.center(impact.square)
                    let rows = matedKing.map { layout.mateCalloutOffset(piece: impact.square, king: $0) }
                    let room = layout.tile * (rows == nil ? 1.1 : 1.5)
                    Expiring(after: GradeCallout.length) {
                        GradeCallout(text: rows == nil ? grade : "Checkmate", tile: layout.tile,
                                     scale: rows == nil ? 0.36 : 0.44, below: (rows ?? -1) > 0)
                    }
                        .position(x: min(size - room, max(room, p.x)), y: p.y + layout.tile * (rows.map { CGFloat($0) } ?? -0.92))
                        .allowsHitTesting(false)
                        .id(impact.id)
                        .zIndex(6)
                }
                if let matedKing {
                    // Stamps down once the king has fallen.
                    GradeStamp(grade: "Checkmate", size: markSize, delay: 0.3)
                        .shadow(color: .black.opacity(0.3), radius: 2, y: 1.5)
                        .accessibilityIdentifier("mateBadge")
                        .position(corner(of: matedKing, layout: layout))
                        .allowsHitTesting(false)
                        .transition(.identity)
                        .zIndex(5)
                }
                if let to = game.position.last?.to {
                    ZStack {
                        if let grade = game.boardGrade {
                            GradeStamp(grade: grade, size: markSize)
                                .shadow(color: .black.opacity(0.3), radius: 2, y: 1.5)
                                .accessibilityIdentifier("boardGrade")
                                .transition(.identity)
                                .id(grade)
                        }
                    }
                    .frame(width: markSize, height: markSize)
                    .position(corner(of: to, layout: layout))
                    .allowsHitTesting(false)
                    .zIndex(5)
                }
            }
            .frame(width: size, height: size)
            .contentShape(Rectangle())
            .gesture(gesture(layout))
            .overlay {
                if let first = promotions.first {
                    PromotionPicker(options: promotions, side: game.position.turn, palette: palette,
                                    target: layout.center(String(first.dropFirst(2).prefix(2))), tile: layout.tile) { uci in
                        promotions = []
                        if let uci { game.move(uci) }
                    }
                    .clipShape(shape)
                    .transition(.opacity)
                }
            }
            .animation(reduceMotion ? nil : .easeOut(duration: 0.14), value: promotions)
            .onChange(of: game.position.fen) { selected = nil; promotions = [] }
            .onChange(of: game.whiteBelow) { selected = nil; promotions = [] }
            .onChange(of: game.line == nil) { selected = nil; promotions = [] }
            .onChange(of: lifted) { if lifted { game.feedback.lift(game.prefs) } }
            .onChange(of: hover) {
                if let hover, targets.contains(hover) { game.feedback.select(game.prefs) }
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .onAppear { shown = true }
    }

    // Badges sit on the top right corner of a piece, just inside the wall.
    private func corner(of square: String, layout: BoardLayout) -> CGPoint {
        let center = layout.center(square), edge = layout.tile * 0.24
        return CGPoint(x: min(layout.tile * 8 - edge, center.x + layout.tile * 0.36),
                       y: max(edge, center.y - layout.tile * 0.36))
    }

    private func piecesLayer(_ layout: BoardLayout, dragging: String?) -> some View {
        let travel = game.travel
        let flight = travel.map {
            $0.dropped ? Animation.easeOut(duration: $0.duration) : .timingCurve(BoardMove.glide, duration: $0.duration)
        }
        let releasing = !reduceMotion && dragging == nil ? Animation.easeOut(duration: 0.1) : nil
        return ZStack(alignment: .topLeading) {
            ForEach(game.position.pieces) { piece in
                let held = dragging == piece.square
                let moving = travel?.movingID == piece.id
                let center = layout.center(piece.square)
                PieceView(image: moving ? travel?.promotion?.image ?? piece.image : piece.image,
                          tile: layout.tile,
                          center: held ? heldCenter(from: center, tile: layout.tile) : center,
                          target: center,
                          origin: moving && travel?.dropped == false ? travel.map { layout.center($0.from) } : nil,
                          held: held,
                          raised: selected == piece.square,
                          fallen: mated && piece.checked,
                          shown: shown || reduceMotion,
                          entrance: center.y / layout.tile * 0.011,
                          act: game.acts[piece.id] ?? Act(),
                          reduceMotion: reduceMotion)
                    .animation(releasing, value: held)
                    .zIndex(held ? 5 : moving ? 2 : 1)
                    .transition(.asymmetric(insertion: .opacity, removal: .identity))
            }
        }
        .frame(width: layout.tile * 8, height: layout.tile * 8)
        .animation(reduceMotion ? nil : flight, value: game.position.fen)
        .accessibilityHidden(true)
    }

    // Ease the piece from its square to just above the finger. Its base then
    // stands on the square that will receive it.
    private func heldCenter(from center: CGPoint, tile: CGFloat) -> CGPoint {
        guard let drag else { return center }
        let delta = drag.translation
        let pull = min(1, hypot(delta.width, delta.height) / (tile * 0.7))
        let lift = reduceMotion ? 0 : tile * 0.55
        return CGPoint(x: center.x + delta.width + (drag.startLocation.x - center.x) * pull,
                       y: center.y + delta.height + (drag.startLocation.y - center.y - lift) * pull)
    }

    private func destinations(from source: String?) -> Set<String> {
        guard let source else { return [] }
        return Set(game.position.legal.filter { $0.hasPrefix(source) }.map { String($0.dropFirst(2).prefix(2)) })
    }

    private func cell(_ sq: String, piece: Piece?, layout: BoardLayout,
                      selected: Bool, target: Bool, hover: Bool, lifted: Bool) -> some View {
        let index = layout.squares.firstIndex(of: sq) ?? 0
        let dark = (index % 8 + index / 8) % 2 == 1
        let move = game.position.last
        let hint = game.tip?.from == sq
        let wrong = game.phase == .wrong && game.travel == nil && move?.to == sq
        let checked = game.travel == nil && game.phase != .opening && piece?.checked == true
        let plain = !(selected || (hover && target) || hint || wrong || move?.from == sq || move?.to == sq)
        let pair = selected || (hover && target) ? palette.selected : hint ? palette.hint : wrong ? palette.wrong :
            move?.from == sq || move?.to == sq ? palette.last : palette.plain
        let tile = layout.tile
        let quick = reduceMotion ? nil : Animation.easeOut(duration: 0.09)
        return ZStack {
            Rectangle().fill(BoardPalette.tone(pair, dark: dark)).padding(-0.25)
                .animation(quick, value: "\(selected)\(hint)\(wrong)\(move?.uci ?? "")")
            ZStack {
                if checked && mated {
                    // Solid, so mate never looks like a plain check.
                    Rectangle().fill(RadialGradient(colors: [Color(hex: 0xee5f50), Color(hex: 0xd63a32)],
                                                    center: .center, startRadius: 0, endRadius: tile * 0.7))
                        .padding(-0.25)
                        .transition(.opacity)
                } else if checked {
                    RadialGradient(colors: [Color(hex: 0xff3b30).opacity(0.95), Color(hex: 0xff3b30).opacity(0)],
                                   center: .center, startRadius: tile * 0.1, endRadius: tile * 0.72)
                        .transition(.opacity)
                }
                if target && game.prefs.dots {
                    Group {
                        if piece != nil {
                            Circle().strokeBorder(Color(hex: 0x102033).opacity(0.42), lineWidth: tile * 0.085)
                                .padding(tile * 0.03)
                        } else {
                            Circle().fill(Color(hex: 0x102033).opacity(0.34)).frame(width: tile * 0.3)
                        }
                    }
                    .opacity(hover ? 0 : 1)
                    .transition(.scale(scale: 0.4).combined(with: .opacity))
                }
            }
            .animation(quick, value: target)
            .animation(quick, value: checked)
            if hint {
                Rectangle().strokeBorder(Color(hex: 0xe07b12), lineWidth: tile * 0.07)
            }
            if hover && target { Rectangle().strokeBorder(.white.opacity(0.95), lineWidth: tile * 0.065) }
            if selected && lifted, let piece {
                Image(piece.image).resizable().opacity(0.28)
            }
            if game.prefs.coordinates {
                if index % 8 == 0 {
                    Text(String(sq.suffix(1)))
                        .padding(.leading, 3).padding(.top, index == 0 ? 4 : 1)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                }
                if index >= 56 {
                    Text(String(sq.prefix(1)))
                        .padding(.trailing, index == 63 ? 5 : 3)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
                }
            }
        }
        .font(.system(size: tile * 0.21, weight: .bold))
        .foregroundStyle(plain ? BoardPalette.tone(palette.ink, dark: dark) : Color.black.opacity(0.68))
        .frame(width: tile, height: tile)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(sq), \(piece?.name ?? "empty")")
        .accessibilityValue(selected ? "Selected" : target ? "Legal move" : hint ? "Hint" : "")
        .accessibilityIdentifier("square.\(sq)")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { tap(sq) }
    }

    private func arrowShape(_ uci: String, layout: BoardLayout) -> Path {
        let from = layout.center(String(uci.prefix(2)))
        let to = layout.center(String(uci.dropFirst(2).prefix(2)))
        let dx = to.x - from.x, dy = to.y - from.y
        let length = hypot(dx, dy)
        let t = layout.tile
        var path = Path()
        path.move(to: CGPoint(x: 0, y: -0.085 * t))
        path.addLine(to: CGPoint(x: length - 0.43 * t, y: -0.085 * t))
        path.addLine(to: CGPoint(x: length - 0.54 * t, y: -0.28 * t))
        path.addLine(to: CGPoint(x: length, y: 0))
        path.addLine(to: CGPoint(x: length - 0.54 * t, y: 0.28 * t))
        path.addLine(to: CGPoint(x: length - 0.43 * t, y: 0.085 * t))
        path.addLine(to: CGPoint(x: 0, y: 0.085 * t))
        path.closeSubpath()
        return path.applying(CGAffineTransform(translationX: from.x, y: from.y).rotated(by: atan2(dy, dx)))
    }
}

// Animatable in its own right, so the height of a move always follows the
// piece's actual place on the path, even when the animation is interrupted.
private struct PieceView: View, Animatable {
    let image: String
    let tile: CGFloat
    var center: CGPoint
    let target: CGPoint
    let origin: CGPoint?
    let held, raised, fallen, shown: Bool
    let entrance: Double
    let act: Act
    let reduceMotion: Bool

    var animatableData: AnimatablePair<CGFloat, CGFloat> {
        get { AnimatablePair(center.x, center.y) }
        set { center = CGPoint(x: newValue.first, y: newValue.second) }
    }

    private struct Pose {
        var scale: CGFloat = 1
        var x: CGFloat = 0
        var y: CGFloat = 0
    }

    // Highest at the middle of the path. Longer moves rise a little further.
    private var height: CGFloat {
        guard let origin else { return 0 }
        let whole = hypot(target.x - origin.x, target.y - origin.y)
        guard whole > 0 else { return 0 }
        let left = min(1, max(0, hypot(target.x - center.x, target.y - center.y) / whole))
        return sin(.pi * left) * min(1, 0.7 + whole / tile * 0.06)
    }

    var body: some View {
        let height = height
        let settle: CGFloat = act.kind == .hop ? 0 : 1
        let shake: CGFloat = act.kind == .shake ? tile * 0.085 : 0
        let hop: CGFloat = act.kind == .hop ? tile * 0.24 : 0
        Image(image)
            .resizable()
            .frame(width: tile, height: tile)
            .rotationEffect(.degrees(fallen ? -90 : 0))
            .scaleEffect(fallen ? 1.08 : 1)
            .offset(y: fallen ? tile * 0.1 : 0)
            .animation(reduceMotion ? nil : .spring(duration: 0.42, bounce: 0.46).delay(0.06), value: fallen)
            .shadow(color: .black.opacity(held ? 0.3 : 0.16 + 0.1 * height),
                    radius: held ? 7 : 0.8 + 4 * height, y: held ? 9 : 1 + 6 * height)
            .scaleEffect(held && !reduceMotion ? 1.36 : raised && !reduceMotion ? 1.08 : 1 + 0.13 * height)
            .animation(reduceMotion ? nil : .spring(duration: 0.2, bounce: 0.25), value: held)
            .animation(reduceMotion ? nil : .spring(duration: 0.2, bounce: 0.3), value: raised)
            .keyframeAnimator(initialValue: Pose(), trigger: act.id) { content, pose in
                content.scaleEffect(pose.scale).offset(x: pose.x, y: pose.y)
            } keyframes: { _ in
                KeyframeTrack(\.scale) {
                    CubicKeyframe(1 - 0.11 * settle, duration: 0.045)
                    SpringKeyframe(1, duration: 0.24, spring: .init(duration: 0.18, bounce: 0.5))
                }
                KeyframeTrack(\.x) {
                    CubicKeyframe(shake, duration: 0.05)
                    CubicKeyframe(-shake, duration: 0.075)
                    CubicKeyframe(shake * 0.6, duration: 0.07)
                    CubicKeyframe(-shake * 0.3, duration: 0.06)
                    CubicKeyframe(0, duration: 0.06)
                }
                KeyframeTrack(\.y) {
                    LinearKeyframe(0, duration: max(0.001, act.delay))
                    CubicKeyframe(-hop, duration: 0.1)
                    CubicKeyframe(0, duration: 0.11)
                    CubicKeyframe(-hop * 0.2, duration: 0.07)
                    CubicKeyframe(0, duration: 0.07)
                }
            }
            .scaleEffect(shown ? 1 : 0.72)
            .opacity(shown ? 1 : 0)
            .animation(reduceMotion ? nil : .spring(duration: 0.22, bounce: 0.28).delay(entrance), value: shown)
            .position(center)
    }
}

// Stay solid until the attacker arrives, then give way in the direction of the hit.
private struct CapturedPiece: View {
    let image: String
    let travel: BoardMove
    let tile: CGFloat
    let whiteBelow: Bool
    @State private var taken = false

    var body: some View {
        let length = max(1, hypot(travel.step.dx, travel.step.dy))
        let push = tile * 0.34 * (whiteBelow ? 1 : -1) / length
        let contact = travel.dropped ? 0 : min(travel.contact, travel.arrival * 0.7)
        Image(image).resizable()
            .frame(width: tile, height: tile)
            .scaleEffect(taken ? 0.62 : 1)
            .opacity(taken ? 0 : 1)
            .offset(x: taken ? travel.step.dx * push : 0, y: taken ? -travel.step.dy * push : 0)
            .onAppear {
                withAnimation(.easeOut(duration: max(0.07, travel.arrival - contact)).delay(contact)) {
                    taken = true
                }
            }
    }
}

// Choose a piece where the pawn arrives. Tap anywhere else to take the move back.
private struct PromotionPicker: View {
    let options: [String]
    let side: String
    let palette: BoardPalette
    let target: CGPoint
    let tile: CGFloat
    let choose: (String?) -> Void

    var body: some View {
        let down: CGFloat = target.y < tile * 4 ? 1 : -1
        ZStack(alignment: .topLeading) {
            Color.black.opacity(0.45)
                .contentShape(Rectangle())
                .onTapGesture { choose(nil) }
                .accessibilityElement()
                .accessibilityLabel("Cancel promotion")
                .accessibilityAddTraits(.isButton)
            ForEach(Array(["q", "n", "r", "b"].enumerated()), id: \.element) { index, kind in
                if let uci = options.first(where: { $0.hasSuffix(kind) }) {
                    Button { choose(uci) } label: {
                        Image(side + kind).resizable()
                            .frame(width: tile * 0.94, height: tile * 0.94)
                            .frame(width: tile, height: tile)
                            .background(index == 0 ? palette.selected.light : palette.plain.light)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(["q": "Queen", "n": "Knight", "r": "Rook", "b": "Bishop"][kind] ?? "")
                    .position(x: target.x, y: target.y + down * CGFloat(index) * tile)
                }
            }
        }
    }
}
