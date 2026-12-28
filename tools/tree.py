"""Prešteje najpogostejše poteze v otvoritvah iz prostih partij Lichess (CC0).
Uporaba: tree.py izhod.json partije1.parquet [partije2.parquet ...]"""
import sys, re, json, collections
from multiprocessing import Pool
import pyarrow.parquet as pq, chess

PLY = 22
clean = re.compile(r'\{[^}]*\}|\d+\.+|[?!]+')

def part(a):
    f, groups = a
    x = pq.ParquetFile(f); c = collections.defaultdict(lambda: [0, 0, 0])
    for g in groups:
        t = x.read_row_group(g, columns=['Event', 'Result', 'WhiteElo', 'BlackElo', 'movetext']).to_pydict()
        for ev, r, w, b, m in zip(*t.values()):
            if not w or not b or not (1500 <= w <= 2000 and 1500 <= b <= 2000) or 'ullet' in ev or r not in ('1-0', '0-1', '1/2-1/2'): continue
            s = clean.sub(' ', m[:1600]).split()[:PLY]
            i = ('1-0', '1/2-1/2', '0-1').index(r); k = ''
            for v in s:
                if v[0] in '01' and v[0:2] in ('1-', '0-', '1/'): break
                k += v + ' '; c[k][i] += 1
    return {k: v for k, v in c.items() if sum(v) > 1}

def key(b): return ' '.join(b.fen(en_passant='legal').split()[:4])

if __name__ == '__main__':
    jobs = []
    for f in sys.argv[2:]:
        n = pq.ParquetFile(f).num_row_groups
        jobs += [(f, range(i, min(n, i + 60))) for i in range(0, n, 60)]
    tot = collections.defaultdict(lambda: [0, 0, 0])
    with Pool(4) as p:
        for d in p.imap_unordered(part, jobs):
            for k, v in d.items():
                t = tot[k]
                for i in range(3): t[i] += v[i]
    print('prefiksi', len(tot), 'partije', sum(sum(v) for k, v in tot.items() if k.count(' ') == 1))
    pos = collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0, 0]))
    def walk(b, pre, kids):
        for k in kids.get(pre, ()):
            v = tot[k]; san = k[len(pre):-1]
            try: m = b.parse_san(san)
            except ValueError: continue
            t = pos[key(b)][b.san(m)]
            for i in range(3): t[i] += v[i]
            b.push(m); walk(b, k, kids); b.pop()
    kids = collections.defaultdict(list)
    for k, v in tot.items():
        if sum(v) >= 12: kids[k[:k[:-1].rfind(' ') + 1]].append(k)
    walk(chess.Board(), '', kids)
    out = {}
    for k, ms in pos.items():
        n = sum(sum(v) for v in ms.values())
        if n < 50: continue
        top = sorted(ms.items(), key=lambda t: -sum(t[1]))[:6]
        out[k] = [[s, round(100 * sum(v) / n), round(100 * (v[0] + v[1] / 2) / sum(v))] for s, v in top if sum(v) / n >= .02] + [n]
    json.dump(out, open(sys.argv[1], 'w'), separators=(',', ':'))
    print('položaji', len(out))
