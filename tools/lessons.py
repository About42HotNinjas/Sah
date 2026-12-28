"""Prebere data/lekcije.txt, preveri dovoljenost in kakovost potez ter zapiše JSON.
Uporaba: lessons.py vhod.txt izhod.json [pot do Stockfisha]"""
import sys, re, json, chess, chess.engine
E = None
L = []
for ln in open(sys.argv[1], encoding='utf8'):
    ln = ln.rstrip()
    if not ln: continue
    if ln[0] == '#': i, t, s, o = [x.strip() for x in ln[1:].split('|')]; L.append(dict(id=i, title=t, side=s, opening=o, intro='', src=[], lines=[], plan=[], avoid=[], help=[]))
    elif ln[0] == '>': L[-1]['intro'] = ln[1:].strip()
    elif ln[0] == '@': L[-1]['src'].append([x.strip() for x in ln[1:].split('|')])
    elif ln[0] == '!': L[-1]['gambit'] = 1
    elif ln[0] in '*-?': L[-1][{'*': 'plan', '-': 'avoid', '?': 'help'}[ln[0]]].append([x.strip() for x in ln[1:].split('|')])
    elif ln.strip() == '%': L[-1]['lines'][-1]['game'] = 1
    elif ln[0] == '~': L[-1]['lines'][-1]['goal'] = ln[1:].strip()
    elif ln[:2] == '==': L[-1]['lines'].append(dict(title=ln[2:].strip(), moves=[]))
    else:
        m = re.match(r'(\S+) \{(.*)\}$', ln); assert m, ln
        L[-1]['lines'][-1]['moves'].append([m[1], m[2]])
only = sys.argv[4].split(',') if len(sys.argv) > 4 else None
eng = chess.engine.SimpleEngine.popen_uci(sys.argv[3]) if len(sys.argv) > 3 else None
if eng: eng.configure({'Threads': 1, 'Hash': 128})
seen = {}
def ev(b):
    k = b.fen()
    if k not in seen:
        i = eng.analyse(b, chess.engine.Limit(nodes=400000)); seen[k] = (i['score'].white().score(mate_score=3000), b.san(i['pv'][0]) if i.get('pv') else '')
    return seen[k]
for l in L:
    if only and l['id'] not in only: continue
    for x in l['lines']:
        b = chess.Board()
        for j, (s, c) in enumerate(x['moves']):
            try: m = b.parse_san(s)
            except ValueError as e: print('NAPAKA', l['id'], x['title'], j, s, e); break
            assert b.san(m) == s, (b.san(m), s)
            me = b.turn == (l['side'] == 'w'); a = ev(b) if eng else None; w = b.turn; b.push(m)
            if eng and not b.is_game_over():
                z = ev(b); d = (a[0] - z[0]) * (1 if w else -1)
                if d > (45 if me else 90): print(f"{l['id']:9}{x['title'][:26]:27}{(j//2)+1}{'.' if w else '...'}{s:7} {'MOJA' if me else 'nasp'} -{d} (bolje {a[1]}) ocena {z[0]}")
        if eng: print('   ', l['id'], x['title'], 'konec', 'mat' if b.is_checkmate() else ev(b))
if eng: eng.quit()
json.dump(L, open(sys.argv[2], 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
