"""Izbere uganke iz proste zbirke Lichess (CC0). Uporaba: puzzles.py izhod.json p0.parquet ..."""
import sys, json, random, collections
import pyarrow.parquet as pq, pyarrow.compute as pc, pyarrow as pa
random.seed(7)
t = []
for f in sys.argv[2:]:
    x = pq.read_table(f, columns=['PuzzleId', 'FEN', 'Moves', 'Rating', 'RatingDeviation', 'Popularity', 'NbPlays', 'Themes', 'OpeningTags'])
    m = pc.and_(pc.and_(pc.greater_equal(x['Popularity'], 90), pc.greater_equal(x['NbPlays'], 800)),
        pc.and_(pc.less_equal(x['RatingDeviation'], 85), pc.and_(pc.greater_equal(x['Rating'], 1000), pc.less(x['Rating'], 2600))))
    t.append(x.filter(m))
t = pa.concat_tables(t); print('kandidati', len(t))
rows = t.to_pylist(); random.shuffle(rows)
MOTIF = ['fork','pin','skewer','discoveredAttack','hangingPiece','trappedPiece','deflection','attraction','backRankMate','sacrifice','defensiveMove','quietMove','intermezzo','promotion','advancedPawn','mateIn1','mateIn2','mateIn3','kingsideAttack','exposedKing','rookEndgame','pawnEndgame','bishopEndgame','knightEndgame','queenEndgame','capturingDefender','clearance','xRayAttack','zugzwang','equality']
need = lambda b: 60 if 1400 <= b < 2100 else 25
got = collections.Counter(); fam = collections.Counter(); out = []
for r in rows:
    b = r['Rating'] // 100 * 100; th = [x for x in r['Themes'] if x in MOTIF]; op = (r['OpeningTags'] or [''])[0]
    a = any(got[b, x] < need(b) for x in th); o = op and fam[op] < 40 and 1300 <= b < 2200
    if not th or not (a or o): continue
    for x in th: got[b, x] += 1
    if op: fam[op] += 1
    out.append([r['PuzzleId'], r['FEN'], r['Moves'], r['Rating'], ' '.join(th), op])
out.sort(key=lambda r: r[3]); json.dump(out, open(sys.argv[1], 'w'), separators=(',', ':'))
print('izbrane', len(out), 'otvoritve', len(fam)); print(collections.Counter(r[3] // 100 for r in out))
