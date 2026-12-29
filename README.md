# Chess Module

Displaying chess boards and games in Zugzwang Project CMS.

## What is this repository for?

Integrate chess positions via FEN strings or chess games via PGN.

## Interactive PGN viewer

Multi-board viewer (ported from TYPO3 `ek_pgn_viewer` by Erik Kothe). Uses
`chessboard.js` and `chess.js` from `/_behaviour/chessboardjs` and
`/_behaviour/chess.js`. Install `chess.js` on the development server on the
maintenance page, under “JavaScript Libraries”. Compatible and tested versions
are defined in `configuration/libraries.cfg`.

```
%%% request pgnviewer /2024/dem-u18/partien/1-live.pgn %%%
%%% request pgnviewer /a/partien/1-live.pgn /b/partien/1-live.pgn %%%
```

Tournament liveboards pages call this viewer.

## Interactive game viewer

Single-game board using the same `chessboard.js` pieces and live refresh
as the PGN viewer. Tournament game pages call it from PHP.

## How do I get set up?

* Install as a Module in folder `_inc/modules/chess`
* Install `chess.js` from the maintenance page “JavaScript Libraries” into
  `www/_behaviour/chess.js`

## Who do I talk to?

* Gustaf Mossakowski <gustaf@koenige.org>
