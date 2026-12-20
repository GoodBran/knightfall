"""Build a deterministic balanced deck from the CC0 Lichess CSV on stdin."""
from collections import defaultdict
import json
import random
import subprocess
import sys

rng = random.Random(321)
# Number of puzzles wanted at each difficulty and solution length.
quotas = [
    [1450, 3300, 1150, 100],
    [500, 3100, 2000, 400],
    [250, 2550, 2400, 800],
    [100, 1900, 2700, 1300],
    [0, 1450, 2600, 1950],
]
buckets = defaultdict(list)
seen = defaultdict(int)
first = '120Gk'
tags = set('mateIn1 mateIn2 mateIn3 mateIn4 mateIn5 fork pin skewer sacrifice discoveredAttack hangingPiece trappedPiece backRankMate promotion deflection attraction intermezzo defensiveMove quietMove kingsideAttack queensideAttack advancedPawn exposedKing clearance doubleCheck discoveredCheck capturingDefender'.split())
next(sys.stdin)
for line in sys.stdin:
    uid, fen, moves, rating, rd, votes, plays, themes, *_ = line.split(',')
    if int(votes) < 92 or int(plays) < 1500 or int(rd) > 90 or 'equality' in themes:
        continue
    r = int(rating)
    if not 450 <= r < 2600:
        continue
    plies = len(moves.split())
    if plies not in (2,4,6,8,10,12):
        continue
    level = sum(r >= boundary for boundary in (1100,1500,1900,2200))
    key = (level, min(3, plies // 2 - 1))
    cap = quotas[key[0]][key[1]]
    if not cap:
        continue
    # Reservoir sampling across the whole export. Hold the opening position fixed.
    if uid == first:
        opener = [uid,fen,moves,r,'middlegame kingsideAttack mateIn2']
        continue
    cap += 25  # reserve fresh positions to replace transpositions
    seen[key] += 1
    bucket = buckets[key]
    j = len(bucket) if len(bucket) < cap else rng.randrange(seen[key])
    if j >= cap:
        continue
    stage = next((t for t in themes.split() if t in ('opening','middlegame','endgame')), '')
    labels = [t for t in themes.split() if t in tags]
    item = [uid,fen,moves,r,' '.join([stage,*labels]).strip()]
    if j == len(bucket):
        bucket.append(item)
    else:
        bucket[j] = item

def unique_positions():
    source = [opener, *(p for bucket in buckets.values() for p in bucket)]
    code = """
    import {Chess} from 'chess.js'
    import {readFileSync} from 'node:fs'
    for(const [,fen,line] of JSON.parse(readFileSync(0))) {
        const game=new Chess(fen)
        game.move(line.split(' ')[0])
        console.log(game.fen().split(' ').slice(0,4).join(' '))
    }
    """
    rows = subprocess.check_output(['node','--input-type=module','-e',code],
                                   text=True, input=json.dumps(source))
    positions = {}
    for p, fen in zip(source,rows.splitlines(),strict=True):
        positions.setdefault(fen,p[0])
    return set(positions.values())

unique = unique_positions()
for (i,j), group in buckets.items():
    buckets[i,j] = [item for item in group if item[0] in unique][:quotas[i][j]]
buckets[1,1][0] = opener
deck = [item for group in buckets.values() for item in group if item[0]!=first]
rng.shuffle(deck)
deck.insert(0,opener)
# Ease into the mixed deck with varied tactics for both colors. The regular
# shuffled deck takes over after these examples, with no duplicate encounters.
welcome = [first,'eCKTp','31Rzj','zamnh','uYuTS','n2JXs','fTETo','Y1Nqb','knZLB','ocwN4']
order = {uid:i for i,uid in enumerate(welcome)}
deck.sort(key=lambda puzzle:order.get(puzzle[0],len(order)))
assert len(deck)==30000
assert len(set(x[0] for x in deck)) == len(deck)
with open('public/puzzles.json','w') as out:
    out.write('[\n'+',\n'.join(json.dumps(row,separators=(',',':')) for row in deck)+'\n]\n')
