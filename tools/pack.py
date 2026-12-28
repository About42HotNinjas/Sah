"""Združi otvoritve in ideje v eno datoteko za aplikacijo."""
import json, re, sys
D = sys.argv[1]; O = json.load(open(D + '/openings.json'))
I = {}
for l in open(D + '/ideje.txt', encoding='utf8'):
    p = l.rstrip('\n').split('|')
    if len(p) == 5: I[p[0]] = p[1:]
    elif l.strip(): print('oblika', l[:50])
fam = lambda n: n.split(':')[0]
def find(f):
    for k in (f, re.sub(r' (Accepted|Declined|Refused)$', '', f), f.split(',')[0], re.sub(r' (Accepted|Declined)$', '', f.split(',')[0])):
        if k in I: return k
F = {}
for r in O:
    f = fam(r[1]); k = find(f)
    if not k: print('brez ideje', f)
    F[f] = I[k] if k else [f, '', '', '']
unused = set(I) - {find(f) for f in F}
if unused: print('neuporabljene', unused)
json.dump({'o': O, 'f': F}, open(D + '/lib.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':')); print(len(O), len(F), 'z idejo', sum(bool(v[1]) for v in F.values()))
