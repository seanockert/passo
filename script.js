 // ═══════════════════════════════════════════
// CONFIG
// ═══════════════════════════════════════════
const CELL_PX = 64, GAP_PX = 3, STRIDE = CELL_PX + GAP_PX, COLS = 5, ROWS = 5;
const P = { RED: 'red', BLUE: 'blue' };

// ─── Game config ───
let MODE = null;        // 'human' | 'ai'
let DIFFICULTY = null;  // 'easy' | 'medium' | 'hard'
let AI_COLOUR = null;   // which colour is AI
let HUMAN_COLOUR = null;

// ═══════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════
let S = {};

function cloneState(state) {
  return {
    tiles: state.tiles.map(r => [...r]),
    stacks: state.stacks.map(r => r.map(c => [...c])),
    turn: state.turn,
    over: state.over
  };
}

function initState() {
  const tiles = Array.from({ length: ROWS }, () => Array(COLS).fill(true));
  const stacks = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => []));
  for (let c = 0; c < COLS; c++) {
    stacks[4][c] = [P.RED];
    stacks[0][c] = [P.BLUE];
  }
  const firstTurn = Math.random() < 0.5 ? P.RED : P.BLUE;
  S = { tiles, stacks, turn: firstTurn, sel: null, over: false };
}

// ═══════════════════════════════════════════
// LOGIC
// ═══════════════════════════════════════════
function oppFrontline(player, state) {
  const st = state || S;
  const opp = player === P.RED ? P.BLUE : P.RED;
  const rows = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (st.stacks[r][c].some(x => x === opp)) rows.push(r);
  if (!rows.length) return null;
  return player === P.RED ? Math.min(...rows) : Math.max(...rows);
}

function validMovesFor(r, c, state) {
  const st = state || S;
  const stack = st.stacks[r][c];
  if (!stack.length) return [];
  const colour = stack[stack.length - 1];
  const front = oppFrontline(colour, st);
  const moves = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = r + dr, nc = c + dc;
      if (nc < 0 || nc >= COLS) continue;
      const isWinningStep = front !== null && (
        (colour === P.RED && nr < front) ||
        (colour === P.BLUE && nr > front)
      );
      if (isWinningStep) { moves.push([nr, nc]); continue; }
      if (nr < 0 || nr >= ROWS) continue;
      if (!st.tiles[nr][nc]) continue;
      if (st.stacks[nr][nc].length >= 3) continue;
      moves.push([nr, nc]);
    }
  }
  return moves;
}

function validMoves(r, c) { return validMovesFor(r, c, S); }

function canMovePlayer(player, state) {
  const st = state || S;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const stack = st.stacks[r][c];
      if (stack.length && stack[stack.length-1] === player && validMovesFor(r, c, st).length)
        return true;
    }
  return false;
}

function checkPassWin(player, toR, frontline) {
  if (toR < 0 || toR >= ROWS) return true;
  if (frontline === null) return false;
  if (player === P.RED) return toR < frontline;
  if (player === P.BLUE) return toR > frontline;
  return false;
}

// Apply a move to a given state (mutates it), returns { won, winner }
function applyMoveToState(st, fr, fc, tr, tc) {
  const piece = st.stacks[fr][fc].pop();
  if (tr >= 0 && tr < ROWS) st.stacks[tr][tc].push(piece);
  if (!st.stacks[fr][fc].length) st.tiles[fr][fc] = false;
  const frontlineBeforePrune = oppFrontline(st.turn, st);
  pruneIsolatedState(st);
  if (checkPassWin(st.turn, tr, frontlineBeforePrune)) {
    return { won: true, winner: st.turn };
  }
  const next = st.turn === P.RED ? P.BLUE : P.RED;
  if (!canMovePlayer(next, st)) {
    return { won: true, winner: st.turn };
  }
  st.turn = next;
  return { won: false };
}

function pruneIsolatedState(st) {
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        if (!st.tiles[r][c]) continue;
        if (isIsolatedIn(r, c, st)) {
          st.tiles[r][c] = false;
          st.stacks[r][c] = [];
          changed = true;
        }
      }
  }
}

function isIsolatedIn(r, c, st) {
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = r+dr, nc = c+dc;
      if (nr<0||nr>=ROWS||nc<0||nc>=COLS) continue;
      if (st.tiles[nr][nc]) return false;
    }
  return true;
}

function applyMove(fr, fc, tr, tc) {
  const result = applyMoveToState(S, fr, fc, tr, tc);
  S.sel = null;
  if (result.won) {
    endGame(result.winner, result.winner === S.turn
      ? "Moved past the opponent's last disc."
      : 'Opponent has no moves left.');
  }
}

// ═══════════════════════════════════════════
// AI ENGINE
// ═══════════════════════════════════════════

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Collect all legal moves for a player, with winning moves sorted first
function allMovesForPlayer(player, st) {
  const winning = [], normal = [];
  const front = oppFrontline(player, st);
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const stack = st.stacks[r][c];
      if (!stack.length || stack[stack.length-1] !== player) continue;
      const vm = validMovesFor(r, c, st);
      for (const [tr, tc] of vm) {
        // A move is immediately winning if it goes past the frontline
        const isWin = front !== null && (
          (player === P.RED && tr < front) ||
          (player === P.BLUE && tr > front)
        );
        if (isWin) winning.push([r, c, tr, tc]);
        else normal.push([r, c, tr, tc]);
      }
    }
  // Shuffle normal moves for variety, but always try winning moves first
  shuffle(normal);
  return [...winning, ...normal];
}

// How many steps away is a player from being able to make a winning move?
// Returns 0 if a winning move exists right now, higher = further away
function distToWin(player, st) {
  const front = oppFrontline(player, st);
  if (front === null) return 99;
  let minDist = 99;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const stack = st.stacks[r][c];
      if (!stack.length || stack[stack.length-1] !== player) continue;
      // Distance from this piece to one step past the frontline
      const stepsNeeded = player === P.RED ? (r - front) : (front - r);
      if (stepsNeeded <= 1) return 0; // can win in one move (diagonals count)
      minDist = Math.min(minDist, stepsNeeded);
    }
  return minDist;
}

// Heuristic evaluation — positive = good for AI
function evaluate(st) {
  const ai = AI_COLOUR;
  const human = ai === P.RED ? P.BLUE : P.RED;

  // Terminal checks (shouldn't normally reach here but be safe)
  if (!canMovePlayer(ai, st)) return -900;
  if (!canMovePlayer(human, st)) return 900;

  let score = 0;

  const aiFront = oppFrontline(ai, st);       // opponent's frontline row (AI wants to pass this)
  const humanFront = oppFrontline(human, st); // human's frontline row

  // ── 1. Proximity to winning (most important) ──
  // Reward AI pieces that are close to crossing aiFront
  // Penalise human pieces close to crossing humanFront
  if (aiFront !== null) {
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const stack = st.stacks[r][c];
        if (!stack.length) continue;
        const top = stack[stack.length - 1];
        if (top === ai) {
          // Steps until this piece can make a winning move (need to be adjacent to front)
          const stepsToFront = ai === P.RED ? Math.max(0, r - aiFront - 1) : Math.max(0, aiFront - r - 1);
          score += (8 - Math.min(stepsToFront, 8)) * 5;
        }
      }
  }

  if (humanFront !== null) {
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const stack = st.stacks[r][c];
        if (!stack.length) continue;
        const top = stack[stack.length - 1];
        if (top === human) {
          const stepsToFront = human === P.RED ? Math.max(0, r - humanFront - 1) : Math.max(0, humanFront - r - 1);
          score -= (8 - Math.min(stepsToFront, 8)) * 5;
        }
      }
  }

  // ── 2. Frontline position (how far back is the opponent's last disc?) ──
  // AI wants the opponent's frontline to be as far from their goal as possible
  if (aiFront !== null) {
    // AI is Blue (advances down, increasing row): wants aiFront (Red's min row) to be as low as possible (already pushed back)
    // AI is Red (advances up, decreasing row): wants aiFront (Blue's max row) to be as high as possible
    const frontlineAdvantage = ai === P.BLUE ? (ROWS - 1 - aiFront) : aiFront;
    score += frontlineAdvantage * 4;
  }

  // ── 3. Penalise opponent frontline being close to their goal ──
  if (humanFront !== null) {
    const humanProgress = human === P.BLUE ? (ROWS - 1 - humanFront) : humanFront;
    score -= humanProgress * 4;
  }

  // ── 4. Piece advancement — reward pieces that have moved forward ──
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const stack = st.stacks[r][c];
      for (const piece of stack) {
        const progress = piece === P.BLUE ? r : (ROWS - 1 - r);
        if (piece === ai) score += progress * 1.5;
        else score -= progress * 1.5;
      }
    }

  // ── 5. Mobility — more moves = more options ──
  const aiMoves = allMovesForPlayer(ai, st).length;
  const humanMoves = allMovesForPlayer(human, st).length;
  score += (aiMoves - humanMoves) * 0.5;

  return score;
}

// Minimax with alpha-beta pruning
function minimax(st, depth, alpha, beta, maximizing) {
  const currentPlayer = st.turn;

  // No moves = loss for current player
  if (!canMovePlayer(currentPlayer, st)) {
    const isAILoss = currentPlayer === AI_COLOUR;
    return isAILoss ? (-900 - depth) : (900 + depth);
  }

  if (depth === 0) return evaluate(st);

  const moves = allMovesForPlayer(currentPlayer, st);

  if (maximizing) {
    let best = -Infinity;
    for (const [fr, fc, tr, tc] of moves) {
      const clone = cloneState(st);
      const result = applyMoveToState(clone, fr, fc, tr, tc);
      let val;
      if (result.won) {
        val = result.winner === AI_COLOUR ? (900 + depth) : (-900 - depth);
      } else {
        val = minimax(clone, depth - 1, alpha, beta, clone.turn === AI_COLOUR);
      }
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break; // prune
    }
    return best;
  } else {
    let best = Infinity;
    for (const [fr, fc, tr, tc] of moves) {
      const clone = cloneState(st);
      const result = applyMoveToState(clone, fr, fc, tr, tc);
      let val;
      if (result.won) {
        val = result.winner === AI_COLOUR ? (900 + depth) : (-900 - depth);
      } else {
        val = minimax(clone, depth - 1, alpha, beta, clone.turn === AI_COLOUR);
      }
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break; // prune
    }
    return best;
  }
}

// Score each move and return the best one. depth=0 uses one-ply evaluate, depth>0 uses minimax.
function bestScoredMove(moves, depth) {
  let best = null, bestScore = -Infinity;
  for (const mv of moves) {
    const clone = cloneState(S);
    const result = applyMoveToState(clone, mv[0], mv[1], mv[2], mv[3]);
    const score = result.won
      ? (result.winner === AI_COLOUR ? 900 : -900)
      : depth > 0
        ? minimax(clone, depth, -Infinity, Infinity, clone.turn === AI_COLOUR)
        : evaluate(clone);
    if (score > bestScore) { bestScore = score; best = mv; }
  }
  return best;
}

function pickAIMove() {
  const moves = allMovesForPlayer(AI_COLOUR, S);
  if (!moves.length) return null;

  // Always take an immediate win, regardless of difficulty
  for (const mv of moves) {
    const clone = cloneState(S);
    const result = applyMoveToState(clone, mv[0], mv[1], mv[2], mv[3]);
    if (result.won && result.winner === AI_COLOUR) return mv;
  }

  if (DIFFICULTY === 'easy') {
    // 65% random, 35% one-ply greedy
    if (Math.random() < 0.65) return moves[Math.floor(Math.random() * moves.length)];
    return bestScoredMove(moves, 0);
  }

  if (DIFFICULTY === 'medium') {
    // Depth 3 minimax, 8% random blunder
    if (Math.random() < 0.08) return moves[Math.floor(Math.random() * moves.length)];
    return bestScoredMove(moves, 3);
  }

  // Hard: depth 5 minimax, no randomness
  return bestScoredMove(moves, 5);
}

// ═══════════════════════════════════════════
// DOM ELEMENTS
// ═══════════════════════════════════════════
const gridEl = document.getElementById('grid');
const pieceLayer = document.getElementById('piece-layer');
const boardWrap = document.getElementById('grid-wrap');
const statusEl = document.getElementById('status-msg');
const aiThinkingEl = document.getElementById('ai-thinking');
const exitTopEl = document.getElementById('exit-top');
const exitBotEl = document.getElementById('exit-bot');
const winOverlay = document.getElementById('win-overlay');
const winNameEl = document.getElementById('win-name');
const winReasonEl = document.getElementById('win-reason');

let cellEls = [];

function buildGrid() {
  gridEl.innerHTML = '';
  cellEls = [];
  for (let r = 0; r < ROWS; r++) {
    cellEls[r] = [];
    for (let c = 0; c < COLS; c++) {
      const el = document.createElement('div');
      el.className = 'cell'; el.dataset.r = r; el.dataset.c = c;
      el.addEventListener('click', onCellClick);
      gridEl.appendChild(el);
      cellEls[r][c] = el;
    }
  }
  const boardPx = ROWS * STRIDE - GAP_PX;
  const boardW = COLS * STRIDE - GAP_PX;
  pieceLayer.style.width = boardW + 'px';
  pieceLayer.style.height = boardPx + 'px';
  pieceLayer.style.top = '0px';
  boardWrap.style.width = boardW + 'px';
  boardWrap.style.height = boardPx + 'px';
}

function cellXY(r, c) { return { x: c * STRIDE, y: r * STRIDE }; }

// ═══════════════════════════════════════════
// RENDER
// ═══════════════════════════════════════════
function render() {
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      cellEls[r][c].className = 'cell' + (S.tiles[r][c] ? '' : ' removed');

  exitTopEl.classList.remove('active');
  exitBotEl.classList.remove('active');

  // Only show highlights if it's the human's turn (or 2-player mode)
  const isHumanTurn = MODE === 'human' || S.turn === HUMAN_COLOUR;
  if (S.sel && !S.over && isHumanTurn) {
    const moves = validMoves(S.sel.r, S.sel.c);
    let hasExitTop = false, hasExitBot = false;
    moves.forEach(([mr, mc]) => {
      if (mr < 0) { hasExitTop = true; return; }
      if (mr >= ROWS) { hasExitBot = true; return; }
      cellEls[mr][mc].classList.add('highlight');
      if (!S.tiles[mr][mc]) cellEls[mr][mc].classList.add('win-dest');
    });
    if (hasExitTop) exitTopEl.classList.add('active');
    if (hasExitBot) exitBotEl.classList.add('active');
  }

  interact('.piece').unset();
  pieceLayer.innerHTML = '';

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const stack = S.stacks[r][c];
      stack.forEach((colour, idx) => {
        const isTop = idx === stack.length - 1;
        const pos = cellXY(r, c);
        const offset = idx * 3;
        const el = document.createElement('div');
        el.className = `piece ${colour}`;
        el.dataset.r = r; el.dataset.c = c;
        el.dataset.baseX = pos.x - offset;
        el.dataset.baseY = pos.y - offset;
        el.style.left = pos.x - offset + 'px';
        el.style.top = pos.y - offset + 'px';
        el.style.zIndex = 10 + idx;
        const pip = document.createElement('span'); pip.className = 'pip';
        el.appendChild(pip);
        if (idx > 0) el.classList.add('show-pip');
        // Movable only if human's turn
        const isHumanPiece = MODE === 'human' || colour === HUMAN_COLOUR;
        const movable = isTop && colour === S.turn && !S.over && isHumanPiece;
        if (!movable) el.classList.add('blocked');
        if (S.sel && S.sel.r === r && S.sel.c === c && isTop) el.classList.add('selected');
        el.addEventListener('click', onPieceClick);
        pieceLayer.appendChild(el);
      });
    }
  }

  setupDrag();

  document.documentElement.classList.toggle('turn-red', S.turn === P.RED);
  document.documentElement.classList.toggle('turn-blue', S.turn === P.BLUE);

  updateStatus();
}


// ═══════════════════════════════════════════
// DRAG & DROP
// ═══════════════════════════════════════════
let dragging = false;
let animating = false;

function setupDrag() {
  interact('.piece:not(.blocked)').draggable({
    inertia: false, autoScroll: false,
    listeners: {
      start(ev) {
        dragging = true;
        const el = ev.target;
        const r = +el.dataset.r, c = +el.dataset.c;
        const stack = S.stacks[r][c];
        if (!stack.length || stack[stack.length-1] !== S.turn) return;
        S.sel = { r, c };
        el.classList.add('selected');
        el.style.zIndex = 50;
        validMoves(r, c).forEach(([mr, mc]) => {
          if (mr < 0) { exitTopEl.classList.add('active'); return; }
          if (mr >= ROWS) { exitBotEl.classList.add('active'); return; }
          cellEls[mr][mc].classList.add('highlight');
        });
      },
      move(ev) {
        const el = ev.target;
        el.style.left = parseFloat(el.style.left) + ev.dx + 'px';
        el.style.top = parseFloat(el.style.top) + ev.dy + 'px';
      },
      end(ev) {
        setTimeout(() => { dragging = false; }, 50);
        const el = ev.target;
        if (!S.sel) { snapBack(el); return; }
        const cx = parseFloat(el.style.left) + CELL_PX / 2;
        const cy = parseFloat(el.style.top) + CELL_PX / 2;
        const moves = validMoves(S.sel.r, S.sel.c);
        let best = null, bestD = Infinity;
        moves.forEach(([mr, mc]) => {
          const tx = mc * STRIDE + CELL_PX / 2, ty = mr * STRIDE + CELL_PX / 2;
          const d = Math.hypot(cx - tx, cy - ty);
          if (d < bestD) { bestD = d; best = [mr, mc]; }
        });
        if (best && bestD < STRIDE * 1.1) {
          applyMove(S.sel.r, S.sel.c, best[0], best[1]);
          render();
          if (!S.over && MODE === 'ai' && S.turn === AI_COLOUR) scheduleAIMove();
        } else {
          S.sel = null; snapBack(el); render();
        }
      }
    }
  });
}

function snapBack(el) {
  el.style.left = el.dataset.baseX + 'px';
  el.style.top = el.dataset.baseY + 'px';
}

function animatePieceMove(fromR, fromC, toR, toC, callback) {
  const pieces = pieceLayer.querySelectorAll(`.piece[data-r="${fromR}"][data-c="${fromC}"]`);
  const el = pieces[pieces.length - 1];
  if (!el) { callback(); return; }

  const sx = +el.dataset.baseX;
  const sy = +el.dataset.baseY;

  let ex, ey;
  if (toR < 0) {
    ex = sx;
    ey = -CELL_PX - 8;
  } else if (toR >= ROWS) {
    ex = sx;
    ey = ROWS * STRIDE + 8;
  } else {
    const destPos = cellXY(toR, toC);
    const stackSize = S.stacks[toR][toC].length;
    ex = destPos.x - stackSize * 3;
    ey = destPos.y - stackSize * 3;
  }

  const dx = ex - sx;
  const dy = ey - sy;
  const arcH = Math.min(Math.hypot(dx, dy) * 0.45, 28);

  el.style.zIndex = '50';

  const anim = el.animate([
    { transform: 'translate(0px, 0px) scaleX(1) scaleY(1)', offset: 0 },
    { transform: 'translate(0px, 2px) scaleX(1.2) scaleY(0.8)', offset: 0.10 },
    { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - arcH}px) scaleX(0.85) scaleY(1.2)`, offset: 0.45 },
    { transform: `translate(${dx * 0.82}px, ${dy * 0.82 - arcH * 0.2}px) scaleX(0.9) scaleY(1.1)`, offset: 0.75 },
    { transform: `translate(${dx}px, ${dy}px) scaleX(1.18) scaleY(0.82)`, offset: 0.88 },
    { transform: `translate(${dx}px, ${dy}px) scaleX(1) scaleY(1)`, offset: 1 }
  ], { duration: 300, easing: 'linear', fill: 'none' });

  anim.onfinish = callback;
}

function executeMove(fr, fc, tr, tc) {
  animating = true;
  animatePieceMove(fr, fc, tr, tc, () => {
    animating = false;
    applyMove(fr, fc, tr, tc);
    render();
    if (!S.over && MODE === 'ai' && S.turn === AI_COLOUR) scheduleAIMove();
  });
}

// ═══════════════════════════════════════════
// CLICK HANDLERS
// ═══════════════════════════════════════════
function onPieceClick(ev) {
  if (dragging || animating) return;
  ev.stopPropagation();
  if (S.over) return;
  if (MODE === 'ai' && S.turn === AI_COLOUR) return; // not human's turn

  const r = +ev.currentTarget.dataset.r, c = +ev.currentTarget.dataset.c;

  if (S.sel && !(S.sel.r === r && S.sel.c === c)) {
    const moves = validMoves(S.sel.r, S.sel.c);
    const ok = moves.some(([mr, mc]) => mr === r && mc === c);
    if (ok) {
      executeMove(S.sel.r, S.sel.c, r, c);
      return;
    }
  }

  const stack = S.stacks[r][c];
  if (!stack.length || stack[stack.length-1] !== S.turn) { S.sel = null; render(); return; }
  S.sel = (S.sel && S.sel.r === r && S.sel.c === c) ? null : { r, c };
  render();
}

function onCellClick(ev) {
  if (dragging || animating) return;
  if (S.over || !S.sel) return;
  if (MODE === 'ai' && S.turn === AI_COLOUR) return;

  const tr = +ev.currentTarget.dataset.r, tc = +ev.currentTarget.dataset.c;
  const moves = validMoves(S.sel.r, S.sel.c);
  const ok = moves.some(([mr, mc]) => mr === tr && mc === tc);
  if (ok) {
    executeMove(S.sel.r, S.sel.c, tr, tc);
    return;
  }
  S.sel = null; render();
}

function onExitBarClick(ev) {
  if (dragging || animating) return;
  if (S.over || !S.sel) return;
  if (MODE === 'ai' && S.turn === AI_COLOUR) return;
  const isTop = ev.currentTarget.dataset.exit === 'top';
  const moves = validMoves(S.sel.r, S.sel.c);
  const winMove = moves.find(([mr]) => isTop ? mr < 0 : mr >= ROWS);
  if (!winMove) return;
  const exitRow = isTop ? -1 : 5;
  executeMove(S.sel.r, S.sel.c, exitRow, S.sel.c);
}

// ═══════════════════════════════════════════
// AI MOVE SCHEDULING
// ═══════════════════════════════════════════
function scheduleAIMove() {
  aiThinkingEl.classList.add('show');
  statusEl.style.display = 'none';
  // Use setTimeout to allow render to paint first
  setTimeout(() => {
    const mv = pickAIMove();
    aiThinkingEl.classList.remove('show');
    statusEl.style.display = '';
    if (!mv) return;
    executeMove(mv[0], mv[1], mv[2], mv[3]);
  }, 800);
}

// ═══════════════════════════════════════════
// WIN
// ═══════════════════════════════════════════
function endGame(player, reason) {
  S.over = true; S.sel = null;
  let winText = player === P.RED ? 'Red wins' : 'Blue wins';
  if (MODE === 'ai') {
    if (player === AI_COLOUR) winText = 'Opponent wins';
    else winText = 'You win!';
  }
  winNameEl.textContent = winText;
  winNameEl.className = player;
  winReasonEl.textContent = reason;
  winOverlay.classList.add('show');
  render();
}

// ═══════════════════════════════════════════
// STATUS
// ═══════════════════════════════════════════
function updateStatus() {
  if (S.over) return;
  const isHumanTurn = MODE === 'human' || S.turn === HUMAN_COLOUR;
  if (!isHumanTurn) { statusEl.textContent = ''; return; }
  const name = MODE === 'ai' ? 'Your' : (S.turn === P.RED ? "Red's" : "Blue's");
  statusEl.textContent = S.sel
    ? 'Tap a cell or drag to move'
    : `${name} turn — tap or drag a piece`;
}

// ═══════════════════════════════════════════
// MODE SELECTION UI
// ═══════════════════════════════════════════
let currentDiff = 'medium'; // default

const diffDropdown = document.getElementById('diff-dropdown');
const btnAiPlay = document.getElementById('btn-ai-play');
const btnDiffToggle = document.getElementById('btn-diff-toggle');

// Toggle difficulty dropdown
btnDiffToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  diffDropdown.classList.toggle('open');
});

// Close dropdown on outside click
document.addEventListener('click', () => diffDropdown.classList.remove('open'));

// Difficulty option selected
document.querySelectorAll('.diff-opt').forEach(btn => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    currentDiff = btn.dataset.diff;
    document.querySelectorAll('.diff-opt').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    diffDropdown.classList.remove('open');
    // Start AI game immediately with chosen difficulty
    launchAIGame();
  });
});

// "1 Player" button — start AI game with current difficulty
btnAiPlay.addEventListener('click', (e) => {
  e.stopPropagation();
  diffDropdown.classList.remove('open');
  launchAIGame();
});

function launchAIGame() {
  MODE = 'ai';
  DIFFICULTY = currentDiff;
  AI_COLOUR = P.BLUE;
  HUMAN_COLOUR = P.RED;
  btnAiPlay.classList.add('active');
  btnDiffToggle.classList.add('active');
  startGame();
}

function startGame() {
  winOverlay.classList.remove('show');
  interact('.piece').unset();
  initState();
  render();
  if (!S.over && MODE === 'ai' && S.turn === AI_COLOUR) scheduleAIMove();
}

// New Game — reset to 2-player, clear AI active state
document.getElementById('btn-reset').addEventListener('click', () => {
  winOverlay.classList.remove('show');
  MODE = 'human';
  DIFFICULTY = null;
  AI_COLOUR = null;
  HUMAN_COLOUR = null;
  btnAiPlay.classList.remove('active');
  btnDiffToggle.classList.remove('active');
  startGame();
});

document.getElementById('btn-play-again').addEventListener('click', () => {
  winOverlay.classList.remove('show');
  startGame();
});

// ═══════════════════════════════════════════
// EXIT BARS
// ═══════════════════════════════════════════
document.getElementById('exit-top').addEventListener('click', onExitBarClick);
document.getElementById('exit-bot').addEventListener('click', onExitBarClick);

// ═══════════════════════════════════════════
// WATER SHADER
// ═══════════════════════════════════════════
(function () {
  const waterCanvas = document.getElementById('water-canvas');
  const gl = waterCanvas.getContext('webgl');
  if (!gl) return;

  const vsSource = `
    attribute vec2 a_position;
    void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
  `;
  const fsSource = `
    precision highp float;
    uniform float u_time;
    uniform float u_radius;
    uniform vec4 u_tiles[25];

    vec2 hash2(vec2 p) {
      p = vec2(dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3)));
      return -1.0 + 2.0*fract(sin(p)*43758.5453123);
    }
    float noise(in vec2 p) {
      const float K1 = 0.366025404;
      const float K2 = 0.211324865;
      vec2 i = floor(p + (p.x+p.y)*K1);
      vec2 a = p - i + (i.x+i.y)*K2;
      vec2 o = (a.x>a.y) ? vec2(1.0,0.0) : vec2(0.0,1.0);
      vec2 b = a - o + K2;
      vec2 c = a - 1.0 + 2.0*K2;
      vec3 h = max(0.5-vec3(dot(a,a), dot(b,b), dot(c,c)), 0.0);
      vec3 n = h*h*h*h*vec3(dot(a,hash2(i+0.0)), dot(b,hash2(i+o)), dot(c,hash2(i+1.0)));
      return dot(n, vec3(70.0));
    }
    float sdRoundRect(vec2 p, vec2 extents, float radius) {
      vec2 q = abs(p) - extents + radius;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
    }
    void main() {
      vec2 coord = gl_FragCoord.xy;
      float d = 9999.0;
      for (int i = 0; i < 25; i++) {
        vec2 center = u_tiles[i].xy;
        vec2 halfSize = u_tiles[i].zw;
        if (halfSize.x < 1.0) continue;
        float current_d = sdRoundRect(coord - center, halfSize, u_radius);
        d = min(d, current_d);
      }
      if (d <= 0.0) { gl_FragColor = vec4(0.0); return; }
      float tSlow = u_time * 0.4;
      float n = noise(vec2(coord.x * 0.02 - tSlow, coord.y * 0.02)) * 3.0;
      float wave = sin(d * 0.15 - tSlow * 3.0) * 1.5;
      float d_distort = d + wave - n;
      float alpha = 0.0;
      float edge1 = 3.0 + n * 0.5;
      float b1 = smoothstep(edge1 + 0.5, edge1 - 0.5, d);
      alpha = max(alpha, b1 * 0.85);
      float b2 = smoothstep(7.5, 8.5, d_distort) * smoothstep(12.5, 11.5, d_distort);
      alpha = max(alpha, b2 * 0.6);
      float b3 = smoothstep(15.5, 16.5, d_distort) * smoothstep(18.5, 17.5, d_distort);
      alpha = max(alpha, b3 * 0.25);
      gl_FragColor = vec4(alpha, alpha, alpha, alpha);
    }
  `;

  function createShader(gl, type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, createShader(gl, gl.VERTEX_SHADER, vsSource));
  gl.attachShader(prog, createShader(gl, gl.FRAGMENT_SHADER, fsSource));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]), gl.STATIC_DRAW);
  const posLoc = gl.getAttribLocation(prog, 'a_position');
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  const uTime   = gl.getUniformLocation(prog, 'u_time');
  const uRadius = gl.getUniformLocation(prog, 'u_radius');
  const uTiles  = gl.getUniformLocation(prog, 'u_tiles');
  const tileData = new Float32Array(25 * 4);

  function resizeWater() {
    waterCanvas.width  = window.innerWidth;
    waterCanvas.height = window.innerHeight;
    gl.viewport(0, 0, waterCanvas.width, waterCanvas.height);
  }
  window.addEventListener('resize', resizeWater);
  resizeWater();

  const startTime = Date.now();
  function renderWater() {
    gl.uniform1f(uTime, (Date.now() - startTime) * 0.001);
    gl.uniform1f(uRadius, 12.0);

    let i = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const el = cellEls[r] && cellEls[r][c];
        if (el) {
          const rect = el.getBoundingClientRect();
          tileData[i*4+0] = rect.left + rect.width  / 2;
          tileData[i*4+1] = waterCanvas.height - (rect.top + rect.height / 2);
          tileData[i*4+2] = rect.width  / 2;
          tileData[i*4+3] = rect.height / 2;
        } else {
          tileData[i*4+0] = tileData[i*4+1] = tileData[i*4+2] = tileData[i*4+3] = 0;
        }
        i++;
      }
    }
    gl.uniform4fv(uTiles, tileData);

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    requestAnimationFrame(renderWater);
  }
  renderWater();
})();

// ═══════════════════════════════════════════
// BOOT — start in 2-player mode
// ═══════════════════════════════════════════
MODE = 'human';
DIFFICULTY = null;
AI_COLOUR = null;
HUMAN_COLOUR = null;
initState();
buildGrid();
render();