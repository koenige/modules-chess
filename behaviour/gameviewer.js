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

var chessGameViewerConfig = window.chessGameViewerConfig || {};
var pieceTheme = chessGameViewerConfig.pieceTheme
	|| '/_behaviour/chessboardjs/releases/0.3.0/img/chesspieces/wikipedia/{piece}.png';
var viewerText = chessGameViewerConfig.text || {};
var game = null;
var gameHistory = [];
var currentPly = -1;
var board = null;
var playTimer = null;
var playDelay = 2000;
var followLive = true;
var refreshTimer = null;
var clockByPly = [];
var pgnHasClocks = false;

$(document).ready(function() {
	board = new ChessBoard('board', {
		pieceTheme: pieceTheme,
		position: 'start',
		showNotation: false,
		onChange: markLastMove
	});
	syncRowsToBoard();
	loadPgn(chessGameViewerConfig.pgn || '');
	bindControls();
	applyHash(true);
	window.addEventListener('hashchange', function() {
		applyHash(false);
	});
	window.addEventListener('popstate', function() {
		applyHash(false);
	});
	$(window).on('resize', function() {
		if (board && typeof board.resize === 'function') {
			board.resize();
			syncRowsToBoard();
			markLastMove();
		}
	});
	if (chessGameViewerConfig.live) startLiveRefresh();
});

function bindControls() {
	$('#board-buttons .btnStart').on('click', function() {
		stopPlay();
		goToHalfMove(0, true);
	});
	$('#board-buttons .btnPrevious').on('click', function() {
		stopPlay();
		goToHalfMove(currentHalfMove() - 1, true);
	});
	$('#board-buttons .btnNext').on('click', function() {
		stopPlay();
		goToHalfMove(currentHalfMove() + 1, true);
	});
	$('#board-buttons .btnEnd').on('click', function() {
		stopPlay();
		goToHalfMove(gameHistory.length, true);
	});
	$('#board-buttons .btnPlay').on('click', function() {
		togglePlay();
	});
	$('#board-buttons .btnSpeed').on('change', function() {
		playDelay = parseInt(this.value, 10) || 2000;
	});
	playDelay = parseInt($('#board-buttons .btnSpeed').val(), 10) || 2000;
	$(document).on('click', '.PgnMoveText a[href^="#"]', function() {
		stopPlay();
	});
	document.addEventListener('keyup', navigateKeys);
}

function navigateKeys(event) {
	if (event.altKey) return;
	if (document.activeElement && document.activeElement.nodeName !== 'BODY') return;
	if (event.keyCode === 37) {
		stopPlay();
		goToHalfMove(currentHalfMove() - 1, true);
	} else if (event.keyCode === 39) {
		stopPlay();
		goToHalfMove(currentHalfMove() + 1, true);
	}
}

function loadPgn(pgn) {
	game = new Chess();
	try {
		game.loadPgn(chessPgnWithoutComments(pgn));
	} catch (error) {
		// no reset: keep the moves before an illegal move
		console.log(error);
	}
	gameHistory = game.history({verbose: true});
	readClocks(pgn);
}

/*
 * chess.js 1.4 accepts only one brace comment per move; live PGNs often have
 * both [%clk] and [%emt]
 */
function chessPgnWithoutComments(pgn) {
	return String(pgn || '').replace(/\{[^}]*\}/g, ' ');
}

function currentHalfMove() {
	return currentPly + 1;
}

function hashHalfMove() {
	var hash = decodeURIComponent(String(location.hash || '').replace(/^#/, ''));
	if (!/^\d+$/.test(hash)) return null;
	return parseInt(hash, 10);
}

function applyHash(initial) {
	var halfMove = hashHalfMove();
	if (halfMove === null) {
		followLive = true;
		goToHalfMove(gameHistory.length, false);
		return;
	}
	followLive = (halfMove >= gameHistory.length);
	goToHalfMove(halfMove, false);
}

function goToHalfMove(halfMove, writeHash) {
	if (halfMove < 0) halfMove = 0;
	if (halfMove > gameHistory.length) halfMove = gameHistory.length;
	game.reset();
	for (var i = 0; i < halfMove; i++) {
		try {
			game.move(gameHistory[i].san);
		} catch (error) {
			console.log(error);
			break;
		}
	}
	currentPly = halfMove - 1;
	board.position(game.fen());
	markLastMove();
	highlightMoveText(halfMove);
	showClocks(halfMove);
	followLive = (halfMove >= gameHistory.length);
	if (writeHash) writeHalfMoveHash(halfMove);
}

function writeHalfMoveHash(halfMove) {
	var hash = '';
	if (halfMove > 0 && halfMove < gameHistory.length) hash = String(halfMove);
	if (halfMove > 0 && halfMove === gameHistory.length && !chessGameViewerConfig.live) {
		hash = String(halfMove);
	}
	var current = decodeURIComponent(String(location.hash || '').replace(/^#/, ''));
	if (hash === current) return;
	var url = location.pathname + location.search + (hash ? '#' + hash : '');
	history.pushState(null, '', url);
}

function highlightMoveText(halfMove) {
	$('.PgnMoveText strong.curmove').each(function() {
		restoreMoveLink(this);
	});
	if (halfMove < 1) return;
	var link = document.getElementById('halbzug' + halfMove);
	if (!link || link.tagName !== 'A') return;
	var strong = document.createElement('strong');
	strong.id = link.id;
	strong.className = 'curmove';
	strong.textContent = link.textContent;
	link.replaceWith(strong);
}

function restoreMoveLink(strong) {
	var halfMove = String(strong.id || '').replace(/^halbzug/, '');
	var link = document.createElement('a');
	link.href = '#' + halfMove;
	link.id = strong.id;
	var bold = document.createElement('b');
	bold.textContent = strong.textContent;
	link.appendChild(bold);
	strong.replaceWith(link);
}

function markLastMove() {
	var boardEl = $('#board');
	boardEl.find('.move-highlight').removeClass('move-highlight');
	if (currentPly < 0) return;
	var move = gameHistory[currentPly];
	if (!move) return;
	boardEl.find('.square-' + move.from).addClass('move-highlight');
	boardEl.find('.square-' + move.to).addClass('move-highlight');
}

function syncRowsToBoard() {
	var inner = document.querySelector('#board [class^="board-"]');
	var viewer = document.querySelector('.chess-gameviewer');
	if (!inner || !viewer) return;
	var width = inner.getBoundingClientRect().width;
	if (!width) return;
	viewer.style.setProperty('--board-width', width + 'px');
}

function togglePlay() {
	if (playTimer) {
		stopPlay();
		return;
	}
	if (currentHalfMove() >= gameHistory.length) goToHalfMove(0, true);
	$('#board-buttons .btnPlay').text('❚❚').attr('title', viewerText.pause || 'Pause');
	playTimer = setInterval(function() {
		if (currentHalfMove() >= gameHistory.length) {
			stopPlay();
			return;
		}
		goToHalfMove(currentHalfMove() + 1, true);
	}, playDelay);
}

function stopPlay() {
	if (playTimer) {
		clearInterval(playTimer);
		playTimer = null;
	}
	$('#board-buttons .btnPlay').text('▶').attr('title', viewerText.play || 'Play');
}

function startLiveRefresh() {
	var seconds = chessGameViewerConfig.refreshSeconds || 60;
	refreshTimer = setInterval(refreshLivePgn, seconds * 1000);
}

function refreshLivePgn() {
	if (chessGameViewerConfig.jsonUrl) {
		$.ajax({
			url: chessGameViewerConfig.jsonUrl,
			cache: false,
			dataType: 'json'
		}).done(applyLiveJson);
		return;
	}
	if (!chessGameViewerConfig.pgnUrl) return;
	$.ajax({
		url: chessGameViewerConfig.pgnUrl,
		cache: false
	}).done(function(pgn) {
		applyLivePgn(pgn);
	});
}

function applyLiveJson(data) {
	if (!data) return;
	if (data.PgnMoveText) $('.PgnMoveText').html(data.PgnMoveText);
	if (data.WhiteClock) $('.WhiteClock').text(data.WhiteClock);
	if (data.BlackClock) $('.BlackClock').text(data.BlackClock);
	if (data.ECO) $('.ECO').text(data.ECO);
	if (data.LastUpdate) $('.LastUpdate').text(data.LastUpdate);
	// Moves is this game. PGN can contain every game on the same board number.
	var pgn = data.Moves || data.PGN || '';
	applyLivePgn(pgn, data.Live);
}

function applyLivePgn(pgn, live) {
	var previousLength = gameHistory.length;
	var atEnd = followLive || currentHalfMove() >= previousLength;
	loadPgn(pgn);
	updateClocksFromPgn(pgn);
	if (gameHistory.length !== previousLength) {
		flashBoardMove();
		if (atEnd) goToHalfMove(gameHistory.length, false);
		else goToHalfMove(currentHalfMove(), false);
	} else {
		highlightMoveText(currentHalfMove());
		showClocks(currentHalfMove());
	}
	var stillLive = (typeof live === 'undefined') ? pgnHasLiveResult(pgn) : !!live;
	if (!stillLive) {
		chessGameViewerConfig.live = false;
		if (refreshTimer) {
			clearInterval(refreshTimer);
			refreshTimer = null;
		}
	}
}

function pgnHasLiveResult(pgn) {
	return /\[Result "\*"\]/.test(pgn) || /\*\s*$/.test(pgn);
}

function updateClocksFromPgn(pgn) {
	var white = pgnHeader(pgn, 'WhiteClock');
	var black = pgnHeader(pgn, 'BlackClock');
	if (white) $('.WhiteClock').text(white);
	if (black) $('.BlackClock').text(black);
}

function readClocks(pgn) {
	clockByPly = [{white: '', black: ''}];
	pgnHasClocks = false;
	var white = '';
	var black = '';
	var ply = 0;
	var variant = 0;
	var comment = '';
	var inComment = false;
	var token = '';
	var text = String(pgn || '').replace(/^\s*(?:\[[^\]]*\]\s*)+/, ' ');
	for (var i = 0; i < text.length; i++) {
		var ch = text.charAt(i);
		if (inComment) {
			if (ch === '}') {
				inComment = false;
				var clk = comment.match(/\[%clk\s+([0-9:.]+)\]/);
				if (clk && variant === 0 && ply > 0) {
					pgnHasClocks = true;
					if (ply % 2 === 1) white = clk[1];
					else black = clk[1];
				}
				comment = '';
				clockByPly[ply] = {white: white, black: black};
			} else {
				comment += ch;
			}
			continue;
		}
		if (ch === '{') {
			if (isMainlineMove(token, variant)) {
				ply++;
				clockByPly[ply] = {white: white, black: black};
			}
			token = '';
			inComment = true;
			continue;
		}
		if (ch === '(') {
			if (isMainlineMove(token, variant)) {
				ply++;
				clockByPly[ply] = {white: white, black: black};
			}
			token = '';
			variant++;
			continue;
		}
		if (ch === ')') {
			token = '';
			if (variant > 0) variant--;
			continue;
		}
		if (/\s/.test(ch)) {
			if (isMainlineMove(token, variant)) {
				ply++;
				clockByPly[ply] = {white: white, black: black};
			}
			token = '';
			continue;
		}
		token += ch;
	}
	if (isMainlineMove(token, variant)) {
		ply++;
		clockByPly[ply] = {white: white, black: black};
	}
}

function showClocks(halfMove) {
	if (!pgnHasClocks) return;
	var clocks = clockByPly[halfMove] || {white: '', black: ''};
	$('.WhiteClock').text(clocks.white);
	$('.BlackClock').text(clocks.black);
}

function pgnHeader(pgn, name) {
	var match = String(pgn).match(new RegExp('\\[' + name + ' "([^"]*)"\\]'));
	return match ? match[1] : '';
}

function isMainlineMove(token, variant) {
	if (variant > 0 || !token) return false;
	if (/^\d+\.+$/.test(token)) return false;
	if (token === '1-0' || token === '0-1' || token === '1/2-1/2' || token === '*') return false;
	if (token.charAt(0) === '$') return false;
	return true;
}

function flashBoardMove() {
	var item = $('#boardcont');
	item.removeClass('boarditem-moved');
	if (item[0]) void item[0].offsetWidth;
	item.addClass('boarditem-moved');
}
