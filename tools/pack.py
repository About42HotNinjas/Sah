"""Združi otvoritve, ideje in povezave na Wikibooks v eno datoteko za aplikacijo."""
import json, re, sys
D = sys.argv[1]; O = json.load(open(D + '/openings.json')); W = json.load(open(D + '/wikibooks.json'))
EXTRA = {'London System': 'https://en.wikipedia.org/wiki/London_System', 'Colle System': 'https://en.wikipedia.org/wiki/Colle_System', 'Old Indian Defense': 'https://en.wikipedia.org/wiki/Old_Indian_Defense',
         'Blumenfeld Countergambit': 'https://en.wikipedia.org/wiki/Blumenfeld_Gambit', 'Robatsch Defense': 'https://en.wikipedia.org/wiki/Modern_Defense', 'Wade Defense': 'https://en.wikipedia.org/wiki/Wade_Defence'}
I = {}
for l in open(D + '/ideje.txt', encoding='utf8'):
    p = l.rstrip('\n').split('|')
    if len(p) == 5: I[p[0]] = p[1:]
    elif l.strip(): print('oblika', l[:50])
def find(f):
    for k in (f, re.sub(r' (Accepted|Declined|Refused)$', '', f), f.split(',')[0], re.sub(r' (Accepted|Declined)$', '', f.split(',')[0])):
        if k in I: return k
fams = dict.fromkeys(r[1].split(':')[0] for r in O); src = dict(EXTRA)
for f in fams:
    if f in W['f']: src.setdefault(find(f), W['f'][f])
F = {}
for f in fams:
    k = find(f); assert k, f
    F[f] = I[k] + [W['f'].get(f) or src.get(k, '')]
for r in O:
    u = W['o'].get(r[2])
    if u: r.append(u)
json.dump({'o': O, 'f': F}, open(D + '/lib.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(len(O), 'vnosov,', sum(len(r) > 5 for r in O), 'z lastno stranjo;', len(F), 'družin,', sum(bool(v[4]) for v in F.values()), 'primerjanih; brez vira:', [f for f, v in F.items() if not v[4]])

# Ime po položaju: velja tudi, če poteze pridejo v drugem vrstnem redu.
import chess
P = {}
for i, r in enumerate(O):
    b = chess.Board()
    for m in r[2].split(): b.push_san(m)
    P.setdefault(' '.join(b.fen(en_passant='legal').split()[:4]), i)
json.dump(P, open(D + '/names.json', 'w'), separators=(',', ':'))
print(len(P), 'poimenovanih položajev')
