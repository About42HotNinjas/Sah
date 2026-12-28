# Šah vsak dan

Spletna aplikacija za dnevno šahovsko vadbo v slovenščini. Deluje na telefonu in brez interneta.

- **Danes:** ponavljanje, uganke, otvoritev in napake iz lastnih partij.
- **Otvoritve:** 3177 poimenovanih otvoritev in variant, ideje za 149 družin in vodene lekcije.
- **Partije:** javne partije s chess.com, analizirane s Stockfishem v napravi.

Napredek ostane v napravi. V zavihku Napredek ga lahko shraniš kot kopijo.

## Razvoj

```
npm install
npm run build   # zgradi docs/, od koder objavlja GitHub Pages
npm test
```

Razlage so v `data/ideje.txt` in `data/lekcije.txt`. Po spremembi zaženi:

```
python3 tools/lessons.py data/lekcije.txt data/lessons.json [pot do Stockfisha]
python3 tools/pack.py data
npm run build
```

Prvi ukaz s potjo do Stockfisha izpiše tudi poteze, ki so po oceni slabše. Potrebuje Pythonovo knjižnico `chess`.

## Viri in licence

Koda ima licenco GPL-3.0 ali novejšo (`LICENSE`).

- [Stockfish.js 19](https://github.com/nmrugg/stockfish.js) 19.0.2, GPL-3.0
- [chessground](https://github.com/lichess-org/chessground), GPL-3.0, figure Colin M. L. Burnett
- [chess.js](https://github.com/jhlywa/chess.js), BSD-2-Clause; [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs), MIT; pisava Figtree, OFL
- [Otvoritve](https://github.com/lichess-org/chess-openings), [uganke in partije](https://database.lichess.org) Lichess, CC0

Aplikacija ni povezana s podjetjem Chess.com.
