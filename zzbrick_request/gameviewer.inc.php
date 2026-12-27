<?php

/**
 * chess module
 * interactive single-game board
 *
 * Part of »Zugzwang Project«
 * https://www.zugzwang.org/modules/chess
 *
 * @author Gustaf Mossakowski <gustaf@koenige.org>
 * @copyright Copyright © 2026 Gustaf Mossakowski
 * @license http://opensource.org/licenses/lgpl-3.0.html LGPL-3.0
 */


/**
 * Interactive board for one game, using the liveboards pieces and controls
 *
 * @param array $game
 *		string 'pgn' moves
 *		string 'pgn_url' live PGN URL
 *		string 'json_url' live JSON URL
 *		bool 'live'
 *		string 'weiss' / 'White'
 *		string 'schwarz' / 'Black'
 *		string 'WhiteClock' / 'BlackClock'
 * @param array $settings optional brick settings
 * @return array $page
 */
function mod_chess_gameviewer($game, $settings = []) {
	wrap_include('zzbrick_request/diagram', 'chess');

	$fen = $game['fen'] ?? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
	$diagram = mod_chess_diagram(explode(' ', $fen), [
		'pieces' => 'theme',
		'piece_theme' => $settings['piece_theme']
			?? wrap_setting('chess_pgnviewer_piece_theme'),
	]);

	$white = $game['weiss'] ?? $game['White'] ?? '';
	$black = $game['schwarz'] ?? $game['Black'] ?? '';

	$data = [
		'diagram' => $diagram['text'] ?? '',
		'white' => $white,
		'black' => $black,
		'WhiteClock' => $game['WhiteClock'] ?? '',
		'BlackClock' => $game['BlackClock'] ?? '',
		'pgn_url' => $game['pgn_url'] ?? '',
		'json_url' => $game['json_url'] ?? '',
		'live' => !empty($game['live']) AND empty($game['finished']),
		'piece_theme' => $settings['piece_theme']
			?? wrap_setting('chess_pgnviewer_piece_theme'),
		'refresh_seconds' => (int) ($settings['refresh_seconds']
			?? wrap_setting('chess_pgnviewer_refresh_seconds')),
		'with_jquery' => array_key_exists('with_jquery', $settings)
			? (bool) $settings['with_jquery']
			: (bool) wrap_setting('chess_pgnviewer_with_jquery'),
		'pgn_json' => json_encode(mod_chess_gameviewer_pgn($game),
			JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP),
	];

	$page['head'] = wrap_template('gameviewer-head');
	if (!empty($diagram['head'])) $page['head'] .= $diagram['head'];
	$page['text'] = wrap_template('gameviewer', $data);
	return $page;
}

/**
 * PGN text for chess.js, from stored moves and known headers
 *
 * @param array $game
 * @return string
 */
function mod_chess_gameviewer_pgn($game) {
	$headers = [];
	$white = $game['White'] ?? $game['weiss'] ?? '';
	$black = $game['Black'] ?? $game['schwarz'] ?? '';
	if ($white !== '') $headers[] = '[White "'.mod_chess_gameviewer_pgn_header($white).'"]';
	if ($black !== '') $headers[] = '[Black "'.mod_chess_gameviewer_pgn_header($black).'"]';
	$result = '*';
	if (!empty($game['finished'])) {
		if (!empty($game['weiss_ergebnis']) OR !empty($game['schwarz_ergebnis'])) {
			$result = mod_chess_gameviewer_result($game);
		}
	}
	$headers[] = '[Result "'.$result.'"]';
	if (!empty($game['WhiteClock']))
		$headers[] = '[WhiteClock "'.$game['WhiteClock'].'"]';
	if (!empty($game['BlackClock']))
		$headers[] = '[BlackClock "'.$game['BlackClock'].'"]';

	$moves = trim($game['pgn'] ?? '');
	return implode("\n", $headers)."\n\n".$moves."\n";
}

function mod_chess_gameviewer_pgn_header($value) {
	return str_replace(['\\', '"'], ['\\\\', '\\"'], $value);
}

function mod_chess_gameviewer_result($game) {
	$white = $game['weiss_ergebnis'] ?? null;
	$black = $game['schwarz_ergebnis'] ?? null;
	if ($white === null OR $black === null) return '*';
	if ($white == 1 AND $black == 0) return '1-0';
	if ($white == 0 AND $black == 1) return '0-1';
	if ($white == 0.5 AND $black == 0.5) return '1/2-1/2';
	return '*';
}
