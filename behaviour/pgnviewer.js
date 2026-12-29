/**
 * chess module
 * interactive multi-board PGN viewer
 *
 * Part of »Zugzwang Project«
 * https://www.zugzwang.org/modules/chess
 *
 * Ported from TYPO3 extension ek_pgn_viewer (Erik Kothe).
 *
 * @author Erik Kothe <kontakt@erikkothe.de>
 * @author Gustaf Mossakowski <gustaf@koenige.org>
 * @copyright Copyright © 2017 Erik Kothe, 2026 Gustaf Mossakowski
 * @license http://opensource.org/licenses/lgpl-3.0.html LGPL-3.0
 */

/* Init */
var board = [];
var gameHistory = [];
var currentPly = [];
var game = {};
var pgnData = [];
var gamesTurnier = [];
var gameNotation = [];
var turnier = '';
var partie = '';
var clocks = [];
var countdowns = {};
var chessPgnViewerConfig = window.chessPgnViewerConfig || {};
var refreshrate = chessPgnViewerConfig.refreshSeconds || 60;
var maxStartBoards = chessPgnViewerConfig.maxStartBoards || 12;
var pieceTheme = chessPgnViewerConfig.pieceTheme
	|| '/_behaviour/chessboardjs/releases/0.3.0/img/chesspieces/wikipedia/{piece}.png';
var viewerText = chessPgnViewerConfig.text || {};
var pgnurl = '';
var boardsPerRow = 4;
var boardsPerRowPreferred = 4;
var teamPaarings = [];
var shownGames = {};

function chessPgnViewerTrack(category, action, label) {
	if (typeof ga === 'function') {
		ga('send', 'event', category, action, label);
	}
}

$( document ).ready(function() {
	pgnlink.forEach(function(item){
		pgnFromUrl(item.url, item.id);
	});
	//getAjaxRequest(false);
	boardResizeInit();
	notationInit();
	gameChooserInit();
	gameHashInit();
	gameSelectionStart();
	getAjaxRequest(false);
});

function pgnStartGameIds() {
	var gameids = [];
	for (var key in gamesTurnier) {
		if (!gamesTurnier.hasOwnProperty(key)) continue;
		gamesTurnier[key].forEach(function(gameid) {
			gameids.push(gameid);
		});
	}
	return gameids;
}

/*
 * open every board when there are at most twice the initial count
 */
function pgnStartLimit(count) {
	if (count <= maxStartBoards * 2) return count;
	return maxStartBoards;
}

function gameDefaultIds() {
	var gameids = pgnStartGameIds();
	return gameids.slice(0, pgnStartLimit(gameids.length));
}

function gameSelectionStart() {
	var gameids = gameIdsFromHash(location.hash);
	if (gameids === null) gameids = gameDefaultIds();
	gameSelectionApply(gameids);
}

function gameHashInit() {
	window.addEventListener('hashchange', gameHashApply);
	window.addEventListener('popstate', gameHashApply);
}

function gameHashApply() {
	var gameids = gameIdsFromHash(location.hash);
	if (gameids === null) gameids = gameDefaultIds();
	gameSelectionApply(gameids);
}

function gameSelectionApply(gameids) {
	var wanted = {};
	gameids.forEach(function(gameid) {
		wanted[gameid] = true;
	});
	Object.keys(shownGames).forEach(function(gameid) {
		if (!wanted[gameid]) gameHide(gameid);
	});
	gameids.forEach(gameShow);
}

/*
 * write the shortest hash for the current selection; default start has no hash
 */
function gameHashWrite() {
	var hash = gameHashFromShown();
	var current = gameHashCurrent();
	if (hash === current) return;
	var url = location.pathname + location.search + (hash ? '#' + hash : '');
	history.pushState(null, '', url);
}

function gameHashRefresh() {
	if (!location.hash) return;
	gameHashApply();
}

function gameHashCurrent() {
	return decodeURIComponent(String(location.hash || '').replace(/^#/, ''));
}

/*
 * hash grammar: tournament[/boards][,tournament[/boards]…]
 * boards: table, table.board or board, joined by +
 * empty hash = default start; all = every game; none = no games
 */
function gameIdsFromHash(hash) {
	hash = decodeURIComponent(String(hash || '').replace(/^#/, ''));
	if (!hash) return null;
	if (hash === 'none') return [];
	if (hash === 'all') return pgnStartGameIds();
	var gameids = [];
	hash.split(',').forEach(function(part) {
		gameIdsFromSelection(part).forEach(function(gameid) {
			if (gameids.indexOf(gameid) === -1) gameids.push(gameid);
		});
	});
	if (!gameids.length) return null;
	return gameids;
}

function gameIdsFromSelection(part) {
	if (!part) return [];
	if (part === 'all') return pgnStartGameIds();
	var slash = part.indexOf('/');
	var tournament = '';
	var boards = '';
	if (slash !== -1) {
		tournament = part.slice(0, slash);
		boards = part.slice(slash + 1);
	} else if (pgnHasTournament(part)) {
		tournament = part;
	} else if (pgnlink.length === 1) {
		tournament = pgnTournamentKey(pgnlink[0].id);
		boards = part;
	} else {
		return [];
	}
	if (!pgnHasTournament(tournament)) return [];
	var gameids = pgnTournamentGameIds(tournament);
	if (!boards) return gameids;
	return gameids.filter(function(gameid) {
		return gameBoardMatches(gameid, boards);
	});
}

function gameBoardMatches(gameid, boards) {
	var board = pgnGameBoard(gameid);
	var tokens = boards.split('+');
	for (var i = 0; i < tokens.length; i++) {
		if (gameBoardMatchesToken(board, tokens[i])) return true;
	}
	return false;
}

function gameBoardMatchesToken(board, token) {
	if (!token) return false;
	if (board === token) return true;
	if (token.indexOf('.') !== -1) return false;
	return board.indexOf(token + '.') === 0;
}

function gameHashFromShown() {
	var shown = pgnShownGameIds();
	if (!shown.length) return 'none';
	if (pgnGameIdsEqual(shown, gameDefaultIds())) return '';
	if (pgnGameIdsEqual(shown, pgnStartGameIds())) return 'all';
	var parts = [];
	pgnTournamentKeys().forEach(function(tournament) {
		var tournamentShown = shown.filter(function(gameid) {
			return pgnData[gameid] && pgnData[gameid]['Tournament'] === tournament;
		});
		if (!tournamentShown.length) return;
		parts.push(gameHashTournament(tournament, tournamentShown));
	});
	return parts.join(',');
}

function gameHashTournament(tournament, shown) {
	var games = pgnTournamentGameIds(tournament);
	var omitTournament = pgnlink.length === 1;
	if (shown.length === games.length) return omitTournament ? 'all' : tournament;
	var boards = gameHashBoards(games, shown);
	if (omitTournament) return boards;
	return tournament + '/' + boards;
}

function gameHashBoards(games, shown) {
	var shownSet = {};
	shown.forEach(function(gameid) {
		shownSet[gameid] = true;
	});
	var tokens = [];
	var used = {};
	games.forEach(function(gameid) {
		if (!shownSet[gameid] || used[gameid]) return;
		var board = pgnGameBoard(gameid);
		var table = pgnBoardTable(board);
		if (table && pgnTableFullyShown(games, shownSet, table)) {
			tokens.push(table);
			games.forEach(function(other) {
				if (pgnBoardTable(pgnGameBoard(other)) === table) used[other] = true;
			});
			return;
		}
		tokens.push(board);
		used[gameid] = true;
	});
	return tokens.join('+');
}

function pgnShownGameIds() {
	return pgnStartGameIds().filter(function(gameid) {
		return !!shownGames[gameid];
	});
}

function pgnGameIdsEqual(left, right) {
	if (left.length !== right.length) return false;
	var rightSet = {};
	right.forEach(function(gameid) {
		rightSet[gameid] = true;
	});
	for (var i = 0; i < left.length; i++) {
		if (!rightSet[left[i]]) return false;
	}
	return true;
}

function pgnTournamentKeys() {
	return pgnlink.map(function(item) {
		return pgnTournamentKey(item.id);
	});
}

function pgnHasTournament(tournament) {
	return pgnTournamentKeys().indexOf(tournament) !== -1;
}

function pgnTournamentGameIds(tournament) {
	return pgnStartGameIds().filter(function(gameid) {
		return pgnData[gameid] && pgnData[gameid]['Tournament'] === tournament;
	});
}

function pgnGameBoard(gameid) {
	var data = pgnData[gameid] || {};
	if (data['Board']) return String(data['Board']);
	if (data['Position']) return String(data['Position']);
	return '';
}

function pgnBoardTable(board) {
	var match = String(board).match(/^([^.]+)\./);
	return match ? match[1] : '';
}

function pgnTableFullyShown(games, shownSet, table) {
	var tableGames = games.filter(function(gameid) {
		return pgnBoardTable(pgnGameBoard(gameid)) === table;
	});
	if (!tableGames.length) return false;
	for (var i = 0; i < tableGames.length; i++) {
		if (!shownSet[tableGames[i]]) return false;
	}
	return true;
}

/* Main Functions Begin */
function notationInit(){
	jQuery("#notation").on("change",function(){
		if(jQuery(this).prop('checked')==false){
			jQuery('#board').addClass('nonotation');
		}else{
			jQuery('#board').removeClass('nonotation');
		}
	});
}

function gameChooserInit(){
	var dialog = document.getElementById('gameChooser');
	jQuery('#gameChooserOpen').on('click', function(){
		buildGameChooser();
		dialog.showModal();
	});
	// click on the backdrop closes the dialog
	jQuery(dialog).on('click', function(event){
		if (event.target === dialog) dialog.close();
	});
	jQuery('#gameSelectCont').on('change', 'input[type=checkbox]', function(){
		if (this.checked) gameShow(this.value);
		else gameHide(this.value);
		gameHashWrite();
		chessPgnViewerTrack('GameChange', 'Change', '');
	});
	jQuery('#gameSelectCont').on('click', '.pgnviewer-only', function(){
		var group = jQuery(this).closest('fieldset');
		var gameids = group.find('input[type=checkbox]').map(function(){ return this.value; }).get();
		Object.keys(shownGames).forEach(function(gameid){
			if (gameids.indexOf(gameid) === -1) gameHide(gameid);
		});
		gameids.forEach(gameShow);
		gameHashWrite();
		chessPgnViewerTrack('GroupChange', 'Change', group.find('legend .label').text());
		dialog.close();
	});
}

/*
 * one group per tournament, or per team pairing in team tournaments
 */
function buildGameChooser(){
	var pairingOf = {};
	for (var pairing in teamPaarings) {
		teamPaarings[pairing].forEach(function(gameid){ pairingOf[gameid] = pairing; });
	}
	var groups = {};
	var order = [];
	for (var eventname in gamesTurnier) {
		gamesTurnier[eventname].forEach(function(gameid){
			var label = pairingOf[gameid] ? eventname + ': ' + pairingOf[gameid] : eventname;
			if (!groups[label]) {
				groups[label] = [];
				order.push(label);
			}
			groups[label].push(gameid);
		});
	}

	var container = jQuery('#gameSelectCont').empty();
	order.forEach(function(label){
		var legend = jQuery('<legend>').append(
			jQuery('<span class="label">').text(label),
			' ',
			jQuery('<button type="button" class="pgnviewer-only">').text(viewerText.onlyThese)
		);
		var fieldset = jQuery('<fieldset>').append(legend);
		groups[label].forEach(function(gameid){
			var input = jQuery('<input type="checkbox">').val(gameid).prop('checked', !!shownGames[gameid]);
			fieldset.append(jQuery('<label>').append(input, ' ', document.createTextNode(gameChooserLabel(gameid))));
		});
		container.append(fieldset);
	});
}

function gameChooserLabel(gameid){
	var data = pgnData[gameid];
	var result = data['Result'] == '*' ? viewerText.live : data['Result'];
	var label = data['White'] + ' – ' + data['Black'] + ' (' + result + ')';
	if (!data['Board']) return label;
	return viewerText.board + ' ' + data['Board'] + ': ' + label;
}

function gameShow(gameid){
	newBoard(gameid);
	jQuery('#boardcont'+gameid).show();
	boardRedraw(gameid);
	shownGames[gameid] = true;
}

function gameHide(gameid){
	jQuery('#boardcont'+gameid).hide();
	delete shownGames[gameid];
}

function pgnFromUrl(url, linkId) { 			// analyzes the imported PGN file
	var pgn = getURL(url);
	pgnurl = url;
  if(pgn !== undefined){
	  pgn = pgn.split(/[\r\n]+/g);
	  var i,m=0,z=0,gameid=false,pgnDataTemp=[];
	  for(i=0;i<pgn.length; i++){
			if(pgn[i].match(/\[ePGN /gi) != null){
				continue;
			}
	    if(pgn[i].match(/\[Event /gi) != null){
				/* TODO gameid wiederherstellbar machen */
	      gameid = 'pgn' + m;
				pgnDataTemp[gameid] = new Array();
	      m++;
	      z=0;
	      pgnDataTemp[gameid]['PGN'] = new Array();
	    }

			if(pgn[i].match(/\[Event /gi) != null)			pgnDataTemp[gameid]['Event'] 			= prozessLine(pgn[i], 'Event');
			if(pgn[i].match(/\[White /gi) != null)			pgnDataTemp[gameid]['White'] 			= prozessLine(pgn[i], 'White');
			if(pgn[i].match(/\[Black /gi) != null)			pgnDataTemp[gameid]['Black'] 			= prozessLine(pgn[i], 'Black');
			if(pgn[i].match(/\[Result /gi) != null)			pgnDataTemp[gameid]['Result'] 		= prozessLine(pgn[i], 'Result');
			if(pgn[i].match(/\[WhiteTeam /gi) != null)	pgnDataTemp[gameid]['WhiteTeam'] 	= prozessLine(pgn[i], 'WhiteTeam');
			if(pgn[i].match(/\[BlackTeam /gi) != null)	pgnDataTemp[gameid]['BlackTeam'] 	= prozessLine(pgn[i], 'BlackTeam');
			if(pgn[i].match(/\[Round /gi) != null) 			pgnDataTemp[gameid]['Round'] 			= prozessLine(pgn[i], 'Round');
			if(pgn[i].match(/\[Board /gi) != null)			pgnDataTemp[gameid]['Board'] 			= prozessLine(pgn[i], 'Board');

	    if(pgn[i].match(/^\[/gi) != null){
	      pgnDataTemp[gameid]['PGN'][z] = pgn[i];
	      z++;
	    }else{
	      if(pgn[i] != '' && pgnDataTemp[gameid] !== undefined){
	        if(pgnDataTemp[gameid]['PGN'][z] === undefined){
	          pgnDataTemp[gameid]['PGN'][z] = pgn[i];
	        }else{
	          pgnDataTemp[gameid]['PGN'][z] += " " + pgn[i];
	        }
	      }
	    }
	  }
		var position = 0;
		for (var k in pgnDataTemp){
			if (pgnDataTemp.hasOwnProperty(k)) {
				position++;
				var temp = pgnDataTemp[k]['PGN'].join('\n');
		  	//console.log(temp.split(/\d+\.\s/g));
				var matches = temp.match(/"\d+:\d+:\d+"/g);

				if(matches != null){
					if(matches.length%2==0){
						pgnDataTemp[k]['BlackClock'] = pgnClockValue(matches);
						pgnDataTemp[k]['WhiteClock'] = pgnClockValue(matches);
					}else{
						pgnDataTemp[k]['WhiteClock'] = pgnClockValue(matches);
						pgnDataTemp[k]['BlackClock'] = pgnClockValue(matches);
					}
				}
				var gameidTemp = pgnGameId(linkId, pgnDataTemp[k], position);
				pgnDataTemp[k]['LinkId'] = linkId;
				pgnDataTemp[k]['Tournament'] = pgnTournamentKey(linkId);
				pgnDataTemp[k]['Position'] = position;
				pgnData[gameidTemp] = pgnDataTemp[k];

				if(gamesTurnier[pgnDataTemp[k]['Event']] === undefined){
					gamesTurnier[pgnDataTemp[k]['Event']] = [];
				}
				if(gamesTurnier[pgnDataTemp[k]['Event']].indexOf(gameidTemp) === -1){
					gamesTurnier[pgnDataTemp[k]['Event']].push(gameidTemp);
				}

				if(pgnDataTemp[k]['Board'] != undefined && pgnDataTemp[k]['WhiteTeam'] != undefined){
					var paaring;
					// Schauen nach dem dem Board Nummer um die Brettfarbe richtig zuzuweisen

					paaring = pgnDataTemp[k]['WhiteTeam'] + ' - ' + pgnDataTemp[k]['BlackTeam'];
					if((pgnDataTemp[k]['BlackTeam'] + ' - ' + pgnDataTemp[k]['WhiteTeam']) in teamPaarings){
						paaring = pgnDataTemp[k]['BlackTeam'] + ' - ' + pgnDataTemp[k]['WhiteTeam'];
					}else	if(teamPaarings[paaring] === undefined){
						teamPaarings[paaring] = [];
					}
					if(teamPaarings[paaring].indexOf(gameidTemp) === -1){
						teamPaarings[paaring].push(gameidTemp);
					}

					// if(pgnDataTemp[k]['Board'] % 2 == 0){
					// 	paaring = pgnDataTemp[k]['WhiteTeam'] + ' - ' + pgnDataTemp[k]['BlackTeam']
					// }else{
					// 	paaring = pgnDataTemp[k]['BlackTeam'] + ' - ' + pgnDataTemp[k]['WhiteTeam']
					// }
					// if(teamPaarings[paaring] === undefined){
					// 	teamPaarings[paaring] = [];
					// }
					// teamPaarings[paaring].push(gameidTemp);
				}
				//newBoard(gameidTemp);
		  }
		}
	}
}

/*
 * game id from link id, round and board, e.g. 2024-dem-u18-4-3-2;
 * used in element ids and selectors, so only letters, digits, - and _
 */
function pgnGameId(linkId, gameData, position) {
	var parts = [linkId, gameData['Round'] || '', gameData['Board'] || position];
	return parts.join('-').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+$/, '');
}

function pgnTournamentKey(linkId) {
	var parts = String(linkId || '').split('/');
	return parts[parts.length - 1];
}

/*
 * last clock comment, or the translated "unknown" when that side has none
 */
function pgnClockValue(matches) {
	var clock = matches.pop();
	if (!clock) return viewerText.unknown;
	return clock.replaceAll('"', '');
}

function newBoardFromHTML(gameid, pgn){
  /* TODO: Hier muss noch ein laden von einer URL möglich sein*/
  pgn = Object.keys(pgn).map(function (key) { return pgn[key]; });
  pgnData[gameid] = pgn;

  newBoard(gameid);
}

function loadGame(gameid) {
	game[gameid] = new Chess();
	chessLoadPgn(game[gameid], pgnData[gameid]["PGN"].join('\n'));
	$("#game"+gameid+"-dataTop").html(getGametextTop(game[gameid], gameid));
	$("#game"+gameid+"-data").html(getGametextButton(game[gameid], gameid));
	gameHistory[gameid] = game[gameid].history({verbose: true});
	goToMove(1000, gameid);
}

function newBoard(gameid){
	//url = siteurl+turnier+'/partien/'+partie+'.json';
	if(typeof board[gameid] == 'undefined'){
		/* Hier könnte der Ajax-Request kommen */

		/* HTML bauen */
		var html = "<div class='boarditem' id='boardcont"+gameid+"'><div class='boardtexttop' id='game"+gameid+"-dataTop'></div><div class='boardview' id='board"+gameid+"'></div>";
		html += "<div class='boardtextbuttom' id='game"+gameid+"-data'></div>";
		html += "<div class='boardbutton' id='board"+gameid+"-buttons'><span class='boardnav'>";
		html += "<button title='"+viewerText.toStart+"' aria-label='"+viewerText.toStart+"' type='button' class='btnStart' rel='"+gameid+"'>«</button>";
		html += "<button title='"+viewerText.previousMove+"' aria-label='"+viewerText.previousMove+"' type='button' class='btnPrevious' rel='"+gameid+"'>‹</button>";
		html += "<button title='"+viewerText.nextMove+"' aria-label='"+viewerText.nextMove+"' type='button' class='btnNext' rel='"+gameid+"'>›</button>";
		html += "<button title='"+viewerText.toEnd+"' aria-label='"+viewerText.toEnd+"' type='button' class='btnEnd' rel='"+gameid+"'>»</button></span>";
		html += "<button type='button' title='"+viewerText.closeBoard+"' class='boardclose' rel='"+gameid+"'><span class='boardclose-text'>"+viewerText.closeBoard+"</span><span class='boardclose-icon' aria-hidden='true'>×</span></button></div>";
		html += "</div>";

		$("#board").append(html);

		//set up the board
		var cfg = {
			pieceTheme: pieceTheme,
		  position: 'start',
		  showNotation: false,
		  onChange: function() {
			markLastMove(gameid);
		  },
		  gameid: gameid
		};

		board[gameid] = new ChessBoard('board'+gameid, cfg);
		loadGame(gameid);

		$('#board'+gameid+'-buttons .btnStart').on('click', function() {
			game[$(this).attr("rel")].reset();
			currentPly[$(this).attr("rel")] = -1;
			board[$(this).attr("rel")].position(game[$(this).attr("rel")].fen());
			jQuery(".gameMoves-"+$(this).attr("rel")+" > span").removeClass("curmove");
			jQuery(".gameMove0-"+$(this).attr("rel")).addClass("curmove");
		});

		$('#board'+gameid+'-buttons .btnPrevious').on('click', function() {
			if (currentPly[$(this).attr("rel")] >= 0) {
				game[$(this).attr("rel")].undo();
				currentPly[$(this).attr("rel")]--;
				board[$(this).attr("rel")].position(game[$(this).attr("rel")].fen());
				jQuery(".gameMoves-"+$(this).attr("rel")+" > span").removeClass("curmove");
				jQuery(".gameMove"+currentPly[$(this).attr("rel")]+"-"+$(this).attr("rel")).addClass("curmove");
			}
		});

		$('#board'+gameid+'-buttons .btnNext').on('click', function() {
			if (currentPly[$(this).attr("rel")] < gameHistory[$(this).attr("rel")].length - 1) {
				currentPly[$(this).attr("rel")]++;
				chessPlaySan(game[$(this).attr("rel")], gameHistory[$(this).attr("rel")][currentPly[$(this).attr("rel")]].san);
				board[$(this).attr("rel")].position(game[$(this).attr("rel")].fen());
				jQuery(".gameMoves-"+$(this).attr("rel")+" > span").removeClass("curmove");
				jQuery(".gameMove"+currentPly[$(this).attr("rel")]+"-"+$(this).attr("rel")).addClass("curmove");
			}
		});

		$('#board'+gameid+'-buttons .btnEnd').on('click', function() {
			while (currentPly[$(this).attr("rel")] < gameHistory[$(this).attr("rel")].length - 1) {
				currentPly[$(this).attr("rel")]++;
				chessPlaySan(game[$(this).attr("rel")], gameHistory[$(this).attr("rel")][currentPly[$(this).attr("rel")]].san);
			}
			board[$(this).attr("rel")].position(game[$(this).attr("rel")].fen());
			jQuery(".gameMoves-"+$(this).attr("rel")+" > span").removeClass("curmove");
			jQuery(".gameMove"+currentPly[$(this).attr("rel")]+"-"+$(this).attr("rel")).addClass("curmove");
		});

		jQuery("#boardcont"+gameid+" .boardclose").on('click',function(){
			gameHide($(this).attr('rel'));
			gameHashWrite();
			return false;
		});
		loadAjaxGame(gameid);
	}
}

function getAjaxRequest(loadpgn){
	countdownStop('refreshcountdown');

	jQuery(".refreshloader").show();
	jQuery("#refreshcountdown").hide();
	jQuery(".refreshcountdown-cont").hide();

	if(typeof loadpgn === 'undefined' || loadpgn == true){
		pgnlink.forEach(function(item){
			pgnFromUrl(item.url, item.id);
		});
		gameHashRefresh();
	}
	$.each( Object.keys(game), function(index, value ){
		if(value != ''){
			loadAjaxGame(value);
		}
	});

	jQuery(".refreshloader").hide();
	if (pgnHasLiveGames()) {
		jQuery("#refreshcountdown").show();
		jQuery(".refreshcountdown-cont").show();
	} else {
		jQuery("#refreshcountdown").hide();
		jQuery(".refreshcountdown-cont").hide();
	}
	// keep polling so a later round can still appear after this one ends
	countdownStart('refreshcountdown', refreshrate, countdownSeconds, getAjaxRequest);
}

/*
 * true while any loaded game is unfinished, or before games have arrived
 */
function pgnHasLiveGames() {
	var gameids = Object.keys(pgnData);
	if (!gameids.length) return true;
	for (var i = 0; i < gameids.length; i++) {
		var result = pgnData[gameids[i]]['Result'];
		if (!result || result == '*') return true;
	}
	return false;
}

function loadAjaxGame(gameid) {
	countdownStop("BlackClock"+gameid);
	countdownStop("WhiteClock"+gameid);

	var plyBefore = gameHistory[gameid] ? gameHistory[gameid].length : 0;

	chessLoadPgn(game[gameid], pgnData[gameid]["PGN"].join('\n'));

	var h = game[gameid].getHeaders();
	if(pgnGameResult(gameid, h) == '*'){
		pgnData[gameid]['Live'] = true;
	}else{
		pgnData[gameid]['Live'] = false;
	}

	$("#game"+gameid+"-dataTop").html(getGametextTop(game[gameid], gameid));
	$("#game"+gameid+"-data").html(getGametextButton(game[gameid], gameid));
	gameHistory[gameid] = game[gameid].history({verbose: true});
	var fenNew = game[gameid].fen().split(" ");
	var plyAfter = gameHistory[gameid].length;

	if (plyAfter !== plyBefore) {
		if (plyAfter) goToMove(plyAfter - 1, gameid);
		if (plyAfter > plyBefore) flashBoardMove(gameid);
	}

	if(pgnData[gameid]['Live'] == true){
		if(fenNew[1]=='w'){
			if(pgnClockTicks(pgnData[gameid]["WhiteClock"])){
				countdownStart("WhiteClock"+gameid, countdownParse(pgnData[gameid]["WhiteClock"]), countdownClock);
			}
		}else{
			if(pgnClockTicks(pgnData[gameid]["BlackClock"])){
				countdownStart("BlackClock"+gameid, countdownParse(pgnData[gameid]["BlackClock"]), countdownClock);
			}
		}
	}
}

/*
 * orange wash on the board block after a new half-move
 */
function flashBoardMove(gameid) {
	var item = jQuery('#boardcont'+gameid);
	item.removeClass('boarditem-moved');
	if (item[0]) void item[0].offsetWidth;
	item.addClass('boarditem-moved');
}

function pgnClockTicks(clock) {
	return typeof clock === 'string' && /^\d+:\d+:\d+$/.test(clock);
}

function getGametextTop(g, gameid) {
	var h = g.getHeaders();

	var result = pgnGameResult(gameid, h);
	if(result == '*')
		result = '';
	else{
		result = result.split("-");
		result = result[1];
	}

	// clock floats before the team text, so it stays on line 2 when the header is cut to 3 lines
	var clockHtml = (typeof pgnData[gameid]['BlackClock'] != 'undefined') ? '<span class="clock"><span class="BlackClock" id="BlackClock'+gameid+'">'+pgnData[gameid]['BlackClock']+'</span></span>' : '';
	var gameHeaderText = pgnBoardHtml(h) + '<div class="boardplayer"><span class="boardergebnis">'+result+'</span><span class="schwarz" title="' + viewerText.black + '"></span><strong>' + h.Black + '</strong>' + pgnPlayerRating(h.BlackElo) + ((h.BlackTeam != undefined) ? '<br>' + clockHtml + '<span class="teamname">' + h.BlackTeam + '</span>' : clockHtml);
	return gameHeaderText + '</div>';
}

function getGametextButton(g, gameid) {
	var h = g.getHeaders();

	var result = pgnGameResult(gameid, h);
	if(result == '*')
		result = '';
	else{
		result = result.split("-");
		result = result[0];
	}

	var clockHtml = (typeof pgnData[gameid]['WhiteClock'] != 'undefined') ? '<span class="clock"><span class="WhiteClock" id="WhiteClock'+gameid+'">'+pgnData[gameid]['WhiteClock']+'</span></span>' : '';
	var gameHeaderText = '<div class="boardplayer"><span class="boardergebnis">'+result+'</span><span class="weiss" title="' + viewerText.white + '"></span><strong>' + h.White + '</strong>' + pgnPlayerRating(h.WhiteElo) + ((h.WhiteTeam != undefined) ? '<br>' + clockHtml + '<span class="teamname">' + h.WhiteTeam + '</span>' : clockHtml);
	gameHeaderText += '</div>';

	var pgn = g.pgn();
	var gameMoves = pgn.replace(/\[(.*?)\]/gm, '').replace(h.Result, '').trim();

	if(gameMoves){
		//format the moves so each one is individually identified, so it can be highlighted
		moveArray = gameMoves.split(/([0-9]+\.\s)/).filter(function(n) {return n;});
		for (var i = 0, l = moveArray.length; i < l; ++i) {
			var s = $.trim(moveArray[i]);
			if (!/^[0-9]+\.$/.test(s)) { //move numbers
				s = s.replace(new RegExp("N", 'g'),"♘");
				s = s.replace(new RegExp("R", 'g'),"♖");
				s = s.replace(new RegExp("Q", 'g'),"♕");
				s = s.replace(new RegExp("N", 'g'),"♗");
				s = s.replace(new RegExp("B", 'g'),"♗");
				s = s.replace(new RegExp("K", 'g'),"♔");
				m = s.split(/\s+/);
				for (var j = 0, ll = m.length; j < ll; ++j) {
					m[j] = '<span class="gameMove' + (i + j - 1) + '-' + gameid + '"><a id="myLink" href="javascript:void(0)" onclick="goToMove(' + (i + j - 1) + ',\''+ gameid +'\');return false;">' + m[j] + '</a></span>';
				}
				s = m.join(' ');
			}
			moveArray[i] = s;
		}
		return gameHeaderText + '<div class="gameNotation gameMoves-'+ gameid +'">' + moveArray.join(' ') + '</div>';
	}else{
		return gameHeaderText + '<div class="gameNotation gameMoves-'+ gameid +'"></div>';
	}
}

/*
 * result from the PGN header; chess.js replaces it with the termination marker
 * after the moves, which may still be * for a finished game
 */
function pgnGameResult(gameid, header) {
	return pgnData[gameid]['Result'] || header.Result;
}

function pgnBoardHtml(header) {
	if (header.Board == undefined) return '';
	return '<div class="board">' + viewerText.board + ' ' + header.Board + '</div>';
}

function pgnPlayerRating(elo) {
	if (elo == undefined) return '';
	if (elo === '') return '';
	return ' ' + elo;
}

function goToMove(ply, gameid) {
	if (ply > gameHistory[gameid].length - 1) ply = gameHistory[gameid].length - 1;
	game[gameid].reset();
	for (var i = 0; i <= ply; i++) {
		chessPlaySan(game[gameid], gameHistory[gameid][i].san);
	}
	currentPly[gameid] = i - 1;
	board[gameid].position(game[gameid].fen());
	jQuery(".gameMoves-"+gameid+" > span").removeClass("curmove");
	jQuery(".gameMove"+(i-1)+"-"+gameid).addClass("curmove");
}

function boardResizeInit(){
	boardsPerRowPreferred = parseInt(jQuery('#boardsize').val(), 10) || 4;
	boardsPerRowControlUpdate();
	jQuery("#boardsize").on('change',function(){
		boardsPerRowPreferred = parseInt(jQuery(this).val(), 10) || 4;
		boardResize(boardsPerRowPreferred);
		chessPgnViewerTrack('BoardResize', 'Change', boardsPerRowPreferred);
	});

	$( window ).resize(function() {
		boardsPerRowControlUpdate();
		for(var key in board) {
			boardRedraw(key);
		}
	});
}

/*
 * keep the select in sync with the CSS breakpoints (560px → 1, 740px → 2)
 */
function boardsPerRowMax() {
	if (window.matchMedia('(max-width: 560px)').matches) return 1;
	if (window.matchMedia('(max-width: 740px)').matches) return 2;
	return 4;
}

function boardsPerRowControlUpdate() {
	var max = boardsPerRowMax();
	var label = jQuery('.pgnviewer-columns');
	var select = jQuery('#boardsize');
	if (max <= 1) {
		label.hide();
		boardResize(1);
		return;
	}
	label.show();
	select.find('option').each(function() {
		this.hidden = parseInt(this.value, 10) > max;
	});
	var columns = Math.min(boardsPerRowPreferred, max);
	select.val(String(columns));
	boardResize(columns);
}

function boardResize(columns){
	boardsPerRow = columns;
	jQuery('#board').attr('data-columns', columns);
	for(var key in board) {
		boardRedraw(key);
	}
}

function boardRedraw(key) {
	if (!board[key] || typeof board[key].resize !== 'function') return;
	board[key].resize();
	markLastMove(key);
}

/*
 * mark the move that led to the position on screen; resize rebuilds the squares
 */
function markLastMove(gameid) {
	var boardEl = jQuery('#board'+gameid);
	boardEl.find('.move-highlight').removeClass('move-highlight');
	var ply = currentPly[gameid];
	if (typeof ply !== 'number' || ply < 0) return;
	var move = gameHistory[gameid][ply];
	if (!move) return;
	boardEl.find('.square-' + move.from).addClass('move-highlight');
	boardEl.find('.square-' + move.to).addClass('move-highlight');
}
/* Main Functions End */

/* Helper Functions Begin*/
/*
 * chess.js 1.4 accepts only one brace comment per move; live PGNs often have
 * both [%clk] and [%emt]
 *
 * reset first, a syntax error would leave the previous position in place;
 * no reset on error: keep headers and the moves before an illegal move
 */
function chessLoadPgn(chess, pgn) {
	chess.reset();
	try {
		chess.loadPgn(chessPgnWithoutComments(pgn));
		return true;
	} catch (error) {
		console.log(error);
		return false;
	}
}

function chessPgnWithoutComments(pgn) {
	return String(pgn || '').replace(/\{[^}]*\}/g, ' ');
}

function chessPlaySan(chess, san) {
	try {
		chess.move(san);
		return true;
	} catch (error) {
		console.log(error);
		return false;
	}
}

function prozessLine(temp, label){
	temp = temp.replace("["+label+" ","");
	temp = temp.replace("]","");
	temp = temp.replace(new RegExp('"', 'g'),"");
	return temp;
}

/*
 * counts down once per second, writes the formatted time into the element
 * and calls timeUp after 0; elements may be replaced while running
 */
function countdownStart(elementId, seconds, format, timeUp) {
	countdownStop(elementId);
	var tick = function() {
		var element = document.getElementById(elementId);
		if (!element) {
			countdownStop(elementId);
			return;
		}
		element.textContent = format(seconds);
		seconds--;
		if (seconds >= 0) return;
		countdownStop(elementId);
		if (timeUp) timeUp();
	};
	tick();
	countdowns[elementId] = setInterval(tick, 1000);
}

function countdownStop(elementId) {
	clearInterval(countdowns[elementId]);
	delete countdowns[elementId];
}

function countdownParse(time) {
	var parts = time.split(':');
	return parts[0] * 3600 + parts[1] * 60 + parts[2] * 1;
}

function countdownSeconds(seconds) {
	return countdownPad(seconds) + ' ' + viewerText.seconds;
}

function countdownClock(seconds) {
	var hours = Math.floor(seconds / 3600);
	var minutes = Math.floor(seconds / 60) % 60;
	return countdownPad(hours) + ':' + countdownPad(minutes) + ':' + countdownPad(seconds % 60);
}

function countdownPad(number) {
	return (number < 10 ? '0' : '') + number;
}

function clock(gameid, color) {
    var startTime = $("#boardcont"+ gameid +" ."+ color +"Clock").html();
    var pieces = startTime.split(":");
    var time = new Date();
    time.setHours(pieces[0]);
    time.setMinutes(pieces[1]);
    time.setSeconds(pieces[2]);
    var timedif = new Date(time.valueOf() - 1000);
    var newtime = timedif.toTimeString().split(" ")[0];
    $("#board"+ gameid +" ."+ color +"Clock").html(newtime);
}

function getURL(url){
    return $.ajax({
        type: "GET",
        //url: url + '?p=' + new Date().getTime(),
				url: url,
        async: false,
    	error: function(xhr, ajaxOptions, thrownError){
			return false;
		}
	}).always(function(jqXHR, textStatus) {
    if (textStatus != "success") {
        console.log("Error: " + jqXHR.statusText);
    }
}).responseText;
}

/* Helper Functions Ende*/
/*
$.each( Object.keys(game), function(index, value ){
		if(value != ''){
			var score = JSON.parse(getURL("https://schach.ehtokkire.de/pgnScoreByFen.php?fenhash="+MD5(game[value].fen())));
jQuery("#game"+value+"-score").html("<br>Bewertung: " + score.score);
jQuery("#game"+value+"-depth").html("<br>Tiefe: " + score.depth);
jQuery("#game"+value+"-bestmove").html("<br>Vorschlag: " + score.bestmove);
jQuery("#game"+value+"-proposal").html("<br>" + score.proposal);
		}
	});
	*/
