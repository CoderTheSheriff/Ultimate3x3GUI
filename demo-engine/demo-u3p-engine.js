const readline = require('readline');

const WIN_MASKS = new Uint16Array([
  0b000000111,
  0b000111000,
  0b111000000,
  0b001001001,
  0b010010010,
  0b100100100,
  0b100010001,
  0b001010100
]);

const IS_WIN = new Uint8Array(512);
for (let mask = 0; mask < 512; mask++) {
  for (let i = 0; i < 8; i++) {
    if ((mask & WIN_MASKS[i]) === WIN_MASKS[i]) {
      IS_WIN[mask] = 1;
      break;
    }
  }
}

const POPCOUNT = new Uint8Array(512);
for (let i = 1; i < 512; i++) {
  POPCOUNT[i] = POPCOUNT[i >> 1] + (i & 1);
}

const IDX_TO_MACRO = new Uint8Array(81);
const IDX_TO_CELL = new Uint8Array(81);
const MACRO_CELL_TO_IDX = Array.from({ length: 9 }, () => new Uint8Array(9));

for (let idx = 0; idx < 81; idx++) {
  const row = (idx / 9) | 0;
  const col = idx % 9;
  const macro = ((row / 3) | 0) * 3 + ((col / 3) | 0);
  const cell = (row % 3) * 3 + (col % 3);
  IDX_TO_MACRO[idx] = macro;
  IDX_TO_CELL[idx] = cell;
  MACRO_CELL_TO_IDX[macro][cell] = idx;
}

const POS_WEIGHT = new Int16Array([105, 80, 105, 80, 140, 80, 105, 80, 105]);
const CELL_WEIGHT = new Int16Array([5, 2, 5, 2, 9, 2, 5, 2, 5]);
const MACRO_SCALE = new Float32Array([1.15, 0.9, 1.15, 0.9, 1.4, 0.9, 1.15, 0.9, 1.15]);

const MACRO_LINES_FOR_CELL = Array.from({ length: 9 }, (_, m) => {
  const lines = [];
  const bit = 1 << m;
  for (let i = 0; i < 8; i++) {
    if (WIN_MASKS[i] & bit) lines.push(WIN_MASKS[i]);
  }
  return lines;
});

let rngState = 0x9e3779b9;
function nextU32() {
  rngState = (rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

const Z_CELL_HI = [new Uint32Array(81), new Uint32Array(81)];
const Z_CELL_LO = [new Uint32Array(81), new Uint32Array(81)];
for (let s = 0; s < 2; s++) {
  for (let i = 0; i < 81; i++) {
    Z_CELL_HI[s][i] = nextU32();
    Z_CELL_LO[s][i] = nextU32();
  }
}
const Z_TARGET_HI = new Uint32Array(10);
const Z_TARGET_LO = new Uint32Array(10);
for (let i = 0; i < 10; i++) {
  Z_TARGET_HI[i] = nextU32();
  Z_TARGET_LO[i] = nextU32();
}
const Z_SIDE_HI = nextU32();
const Z_SIDE_LO = nextU32();

const INF = 30000;
const WIN_SCORE = 29000;
const WIN_THRESHOLD = 28000;
const MAX_PLY = 84;

const TT_EMPTY = 0;
const TT_EXACT = 1;
const TT_LOWER = 2;
const TT_UPPER = 3;

const options = {
  GridSupport: { type: 'list', choices: ['3x3'], def: '3x3', value: '3x3' },
  Hash: { type: 'int', def: 16, min: 1, max: 512, value: 16 },
  'Move Overhead': { type: 'int', def: 20, min: 0, max: 5000, value: 20 },
  MultiPV: { type: 'int', def: 1, min: 1, max: 16, value: 1 }
};

let ttSize = 0;
let ttMask = 0;
let ttUsed = 0;
let ttKeyHi = null;
let ttKeyLo = null;
let ttScore = null;
let ttDepth = null;
let ttFlag = null;
let ttMove = null;

function initTT(hashMB) {
  const maxEntries = Math.floor((hashMB * 1024 * 1024) / 16);
  let size = 1024;
  while ((size << 1) <= maxEntries && size < (1 << 22)) {
    size <<= 1;
  }
  ttSize = size;
  ttMask = size - 1;
  ttUsed = 0;
  ttKeyHi = new Uint32Array(size);
  ttKeyLo = new Uint32Array(size);
  ttScore = new Int16Array(size);
  ttDepth = new Int8Array(size);
  ttFlag = new Uint8Array(size);
  ttMove = new Uint8Array(size);
}

function clearTT() {
  ttFlag.fill(0);
  ttUsed = 0;
}

initTT(options.Hash.value);

const xMini = new Uint16Array(9);
const oMini = new Uint16Array(9);
let macroX = 0;
let macroO = 0;
let macroDone = 0;
let side = 0;
let target = -1;
let winner = 0;
let fullmove = 1;
let totalPieces = 0;
let hashHi = 0;
let hashLo = 0;
let resigned = false;
let drawAccepted = false;
let gameHistory = [];

function targetKeyIdx(t) {
  return t < 0 ? 9 : t;
}

function recomputeHash() {
  let hi = Z_TARGET_HI[targetKeyIdx(target)];
  let lo = Z_TARGET_LO[targetKeyIdx(target)];
  if (side === 1) {
    hi = (hi ^ Z_SIDE_HI) >>> 0;
    lo = (lo ^ Z_SIDE_LO) >>> 0;
  }
  for (let m = 0; m < 9; m++) {
    let xm = xMini[m];
    while (xm) {
      const lsb = xm & -xm;
      const c = 31 - Math.clz32(lsb);
      const idx = MACRO_CELL_TO_IDX[m][c];
      hi = (hi ^ Z_CELL_HI[0][idx]) >>> 0;
      lo = (lo ^ Z_CELL_LO[0][idx]) >>> 0;
      xm ^= lsb;
    }
    let om = oMini[m];
    while (om) {
      const lsb = om & -om;
      const c = 31 - Math.clz32(lsb);
      const idx = MACRO_CELL_TO_IDX[m][c];
      hi = (hi ^ Z_CELL_HI[1][idx]) >>> 0;
      lo = (lo ^ Z_CELL_LO[1][idx]) >>> 0;
      om ^= lsb;
    }
  }
  hashHi = hi;
  hashLo = lo;
}

function resetBoard() {
  xMini.fill(0);
  oMini.fill(0);
  macroX = 0;
  macroO = 0;
  macroDone = 0;
  side = 0;
  target = -1;
  winner = 0;
  fullmove = 1;
  totalPieces = 0;
  resigned = false;
  drawAccepted = false;
  gameHistory = [];
  recomputeHash();
}

function cloneState() {
  return {
    xMini: new Uint16Array(xMini),
    oMini: new Uint16Array(oMini),
    macroX,
    macroO,
    macroDone,
    side,
    target,
    winner,
    fullmove,
    totalPieces,
    hashHi,
    hashLo,
    resigned,
    drawAccepted,
    gameHistory: gameHistory.slice()
  };
}

function restoreState(snap) {
  xMini.set(snap.xMini);
  oMini.set(snap.oMini);
  macroX = snap.macroX;
  macroO = snap.macroO;
  macroDone = snap.macroDone;
  side = snap.side;
  target = snap.target;
  winner = snap.winner;
  fullmove = snap.fullmove;
  totalPieces = snap.totalPieces;
  hashHi = snap.hashHi;
  hashLo = snap.hashLo;
  resigned = snap.resigned;
  drawAccepted = snap.drawAccepted;
  gameHistory = snap.gameHistory;
}

function isGameOver() {
  return winner !== 0 || macroDone === 0x1ff || resigned || drawAccepted;
}

function isLegalIndex(idx) {
  if (idx < 0 || idx >= 81) return false;
  if (isGameOver()) return false;
  const m = IDX_TO_MACRO[idx];
  const c = IDX_TO_CELL[idx];
  if (target !== -1 && target !== m) return false;
  if (macroDone & (1 << m)) return false;
  if ((xMini[m] | oMini[m]) & (1 << c)) return false;
  return true;
}

function generateLegalMoves(out) {
  let count = 0;
  if (winner !== 0 || macroDone === 0x1ff) return 0;
  if (target !== -1) {
    if (macroDone & (1 << target)) return 0;
    let free = (~(xMini[target] | oMini[target])) & 0x1ff;
    const rowMap = MACRO_CELL_TO_IDX[target];
    while (free) {
      const lsb = free & -free;
      const c = 31 - Math.clz32(lsb);
      out[count++] = rowMap[c];
      free ^= lsb;
    }
    return count;
  }
  for (let m = 0; m < 9; m++) {
    if (macroDone & (1 << m)) continue;
    let free = (~(xMini[m] | oMini[m])) & 0x1ff;
    const rowMap = MACRO_CELL_TO_IDX[m];
    while (free) {
      const lsb = free & -free;
      const c = 31 - Math.clz32(lsb);
      out[count++] = rowMap[c];
      free ^= lsb;
    }
  }
  return count;
}

const undoIdx = new Uint8Array(MAX_PLY + 8);
const undoTarget = new Int8Array(MAX_PLY + 8);
const undoMacroX = new Uint16Array(MAX_PLY + 8);
const undoMacroO = new Uint16Array(MAX_PLY + 8);
const undoMacroDone = new Uint16Array(MAX_PLY + 8);
const undoWinner = new Uint8Array(MAX_PLY + 8);
const undoFullmove = new Uint16Array(MAX_PLY + 8);
const undoHashHi = new Uint32Array(MAX_PLY + 8);
const undoHashLo = new Uint32Array(MAX_PLY + 8);
let searchUndoTop = 0;

function makeMoveFast(idx) {
  const sp = searchUndoTop++;
  undoIdx[sp] = idx;
  undoTarget[sp] = target;
  undoMacroX[sp] = macroX;
  undoMacroO[sp] = macroO;
  undoMacroDone[sp] = macroDone;
  undoWinner[sp] = winner;
  undoFullmove[sp] = fullmove;
  undoHashHi[sp] = hashHi;
  undoHashLo[sp] = hashLo;

  const m = IDX_TO_MACRO[idx];
  const c = IDX_TO_CELL[idx];
  const cBit = 1 << c;
  const mBit = 1 << m;

  hashHi = (hashHi ^ Z_TARGET_HI[targetKeyIdx(target)] ^ Z_CELL_HI[side][idx] ^ Z_SIDE_HI) >>> 0;
  hashLo = (hashLo ^ Z_TARGET_LO[targetKeyIdx(target)] ^ Z_CELL_LO[side][idx] ^ Z_SIDE_LO) >>> 0;

  if (side === 0) {
    xMini[m] |= cBit;
    if (IS_WIN[xMini[m]]) {
      macroX |= mBit;
      macroDone |= mBit;
      if (IS_WIN[macroX]) winner = 1;
    }
  } else {
    oMini[m] |= cBit;
    if (IS_WIN[oMini[m]]) {
      macroO |= mBit;
      macroDone |= mBit;
      if (IS_WIN[macroO]) winner = 2;
    }
    fullmove += 1;
  }

  if ((xMini[m] | oMini[m]) === 0x1ff) {
    macroDone |= mBit;
  }

  totalPieces += 1;
  side ^= 1;

  if (winner !== 0 || macroDone === 0x1ff || (macroDone & (1 << c))) {
    target = -1;
  } else {
    target = c;
  }

  hashHi = (hashHi ^ Z_TARGET_HI[targetKeyIdx(target)]) >>> 0;
  hashLo = (hashLo ^ Z_TARGET_LO[targetKeyIdx(target)]) >>> 0;
}

function unmakeMoveFast() {
  const sp = --searchUndoTop;
  const idx = undoIdx[sp];
  const m = IDX_TO_MACRO[idx];
  const cBit = 1 << IDX_TO_CELL[idx];

  side ^= 1;
  if (side === 0) {
    xMini[m] &= ~cBit;
  } else {
    oMini[m] &= ~cBit;
  }

  totalPieces -= 1;
  target = undoTarget[sp];
  macroX = undoMacroX[sp];
  macroO = undoMacroO[sp];
  macroDone = undoMacroDone[sp];
  winner = undoWinner[sp];
  fullmove = undoFullmove[sp];
  hashHi = undoHashHi[sp];
  hashLo = undoHashLo[sp];
}

function playGameMove(move1Based) {
  const idx = move1Based - 1;
  if (!isLegalIndex(idx)) return false;
  gameHistory.push({
    move: move1Based,
    idx,
    target,
    macroX,
    macroO,
    macroDone,
    winner,
    fullmove,
    hashHi,
    hashLo
  });
  searchUndoTop = 0;
  makeMoveFast(idx);
  searchUndoTop = 0;
  return true;
}

function undoGameMove() {
  if (gameHistory.length === 0) return false;
  const rec = gameHistory.pop();
  const m = IDX_TO_MACRO[rec.idx];
  const cBit = 1 << IDX_TO_CELL[rec.idx];
  side ^= 1;
  if (side === 0) {
    xMini[m] &= ~cBit;
  } else {
    oMini[m] &= ~cBit;
  }
  totalPieces -= 1;
  target = rec.target;
  macroX = rec.macroX;
  macroO = rec.macroO;
  macroDone = rec.macroDone;
  winner = rec.winner;
  fullmove = rec.fullmove;
  hashHi = rec.hashHi;
  hashLo = rec.hashLo;
  resigned = false;
  drawAccepted = false;
  return true;
}

function serializeUTTTN() {
  const rows = [];
  for (let r = 0; r < 9; r++) {
    let rowStr = '';
    let empty = 0;
    for (let c = 0; c < 9; c++) {
      const idx = r * 9 + c;
      const m = IDX_TO_MACRO[idx];
      const bit = 1 << IDX_TO_CELL[idx];
      let ch = '';
      if (xMini[m] & bit) ch = 'X';
      else if (oMini[m] & bit) ch = 'O';
      if (ch) {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        rowStr += ch;
      } else {
        empty += 1;
      }
    }
    if (empty > 0) rowStr += String(empty);
    rows.push(rowStr);
  }
  let p = side === 0 ? 'x' : 'o';
  if (winner === 1) p = 'x*';
  else if (winner === 2) p = 'o*';
  const t = (winner !== 0 || macroDone === 0x1ff || target === -1) ? '-' : String(target + 1);
  return `${rows.join('/')} ${p} ${t} ${fullmove}`;
}

function formatKeyHex() {
  return (
    hashHi.toString(16).toUpperCase().padStart(8, '0') +
    hashLo.toString(16).toUpperCase().padStart(8, '0')
  );
}

function renderAsciiBoard() {
  const lines = [''];
  const sep = ' +---+---+---+ +---+---+---+ +---+---+---+';
  for (let r = 0; r < 9; r++) {
    lines.push(sep);
    let rowLine = '';
    for (let b = 0; b < 3; b++) {
      rowLine += ' |';
      for (let lc = 0; lc < 3; lc++) {
        const c = b * 3 + lc;
        const idx = r * 9 + c;
        const m = IDX_TO_MACRO[idx];
        const bit = 1 << IDX_TO_CELL[idx];
        const ch = (xMini[m] & bit) ? 'X' : (oMini[m] & bit) ? 'O' : ' ';
        rowLine += ` ${ch} |`;
      }
    }
    lines.push(rowLine);
    if (r % 3 === 2) {
      lines.push(sep);
    }
  }
  lines.push('');
  lines.push(`UTTTN: ${serializeUTTTN()}`);
  lines.push(`Key: ${formatKeyHex()}`);
  return lines.join('\n') + '\n';
}

function parseStrictInt(str) {
  if (!/^-?\d+$/.test(str)) return null;
  const n = Number(str);
  if (!Number.isSafeInteger(n)) return null;
  return n;
}

function loadUTTTN(str) {
  const parts = str.trim().split(/\s+/);
  if (parts.length !== 4) return false;
  const [boardPart, playerPart, targetPart, movePart] = parts;
  const rows = boardPart.split('/');
  if (rows.length !== 9) return false;

  const nextX = new Uint16Array(9);
  const nextO = new Uint16Array(9);
  let pieces = 0;

  for (let r = 0; r < 9; r++) {
    let col = 0;
    const row = rows[r];
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === 'X' || ch === 'O') {
        if (col >= 9) return false;
        const idx = r * 9 + col;
        const m = IDX_TO_MACRO[idx];
        const bit = 1 << IDX_TO_CELL[idx];
        if (ch === 'X') nextX[m] |= bit;
        else nextO[m] |= bit;
        pieces += 1;
        col += 1;
      } else if (ch >= '1' && ch <= '9') {
        col += ch.charCodeAt(0) - 48;
        if (col > 9) return false;
      } else {
        return false;
      }
    }
    if (col !== 9) return false;
  }

  let nextMacroX = 0;
  let nextMacroO = 0;
  let nextMacroDone = 0;
  for (let m = 0; m < 9; m++) {
    const xWon = IS_WIN[nextX[m]] === 1;
    const oWon = IS_WIN[nextO[m]] === 1;
    if (xWon && oWon) return false;
    if (xWon) {
      nextMacroX |= 1 << m;
      nextMacroDone |= 1 << m;
    } else if (oWon) {
      nextMacroO |= 1 << m;
      nextMacroDone |= 1 << m;
    } else if ((nextX[m] | nextO[m]) === 0x1ff) {
      nextMacroDone |= 1 << m;
    }
  }

  const gX = IS_WIN[nextMacroX] === 1;
  const gO = IS_WIN[nextMacroO] === 1;
  if (gX && gO) return false;

  let nextSide = 0;
  let nextWinner = 0;
  if (playerPart === 'x') {
    nextSide = 0;
    nextWinner = gX ? 1 : gO ? 2 : 0;
  } else if (playerPart === 'o') {
    nextSide = 1;
    nextWinner = gX ? 1 : gO ? 2 : 0;
  } else if (playerPart === 'x*') {
    if (!gX) return false;
    nextSide = 0;
    nextWinner = 1;
  } else if (playerPart === 'o*') {
    if (!gO) return false;
    nextSide = 1;
    nextWinner = 2;
  } else {
    return false;
  }

  let nextTarget = -1;
  if (targetPart === '-') {
    nextTarget = -1;
  } else {
    const tVal = parseStrictInt(targetPart);
    if (tVal === null || tVal < 1 || tVal > 9) return false;
    if (nextWinner !== 0 || nextMacroDone === 0x1ff) return false;
    if (nextMacroDone & (1 << (tVal - 1))) return false;
    nextTarget = tVal - 1;
  }

  const nextFullmove = parseStrictInt(movePart);
  if (nextFullmove === null || nextFullmove < 1) return false;

  xMini.set(nextX);
  oMini.set(nextO);
  macroX = nextMacroX;
  macroO = nextMacroO;
  macroDone = nextMacroDone;
  side = nextSide;
  target = nextTarget;
  winner = nextWinner;
  fullmove = nextFullmove;
  totalPieces = pieces;
  resigned = false;
  drawAccepted = false;
  gameHistory = [];
  recomputeHash();
  return true;
}

function evaluate() {
  let scoreX = 0;
  const deadMacro = macroDone & ~(macroX | macroO);
  let xMacroThreats = 0;
  let oMacroThreats = 0;
  let criticalMask = 0;

  for (let m = 0; m < 9; m++) {
    const bit = 1 << m;
    if (macroX & bit) scoreX += POS_WEIGHT[m];
    else if (macroO & bit) scoreX -= POS_WEIGHT[m];
  }

  for (let i = 0; i < 8; i++) {
    const line = WIN_MASKS[i];
    if (deadMacro & line) continue;
    const xOn = macroX & line;
    const oOn = macroO & line;
    if (xOn && oOn) continue;
    if (xOn) {
      const cnt = POPCOUNT[xOn];
      if (cnt === 2) {
        scoreX += 210;
        xMacroThreats += 1;
        criticalMask |= line & ~xOn;
      } else if (cnt === 1) {
        scoreX += 28;
      }
    } else if (oOn) {
      const cnt = POPCOUNT[oOn];
      if (cnt === 2) {
        scoreX -= 210;
        oMacroThreats += 1;
        criticalMask |= line & ~oOn;
      } else if (cnt === 1) {
        scoreX -= 28;
      }
    }
  }

  if (xMacroThreats >= 2) scoreX += 140;
  if (oMacroThreats >= 2) scoreX -= 140;

  for (let m = 0; m < 9; m++) {
    const mBit = 1 << m;
    if (macroDone & mBit) continue;
    const xm = xMini[m];
    const om = oMini[m];
    if ((xm | om) === 0) continue;

    const scale = (criticalMask & mBit) ? MACRO_SCALE[m] * 2.1 : MACRO_SCALE[m];
    let local = 0;

    for (let i = 0; i < 8; i++) {
      const line = WIN_MASKS[i];
      const xOn = xm & line;
      const oOn = om & line;
      if (xOn && oOn) continue;
      if (xOn) {
        const cnt = POPCOUNT[xOn];
        if (cnt === 2) local += 30;
        else if (cnt === 1) local += 4;
      } else if (oOn) {
        const cnt = POPCOUNT[oOn];
        if (cnt === 2) local -= 30;
        else if (cnt === 1) local -= 4;
      }
    }

    let tmp = xm;
    while (tmp) {
      const lsb = tmp & -tmp;
      local += CELL_WEIGHT[31 - Math.clz32(lsb)];
      tmp ^= lsb;
    }
    tmp = om;
    while (tmp) {
      const lsb = tmp & -tmp;
      local -= CELL_WEIGHT[31 - Math.clz32(lsb)];
      tmp ^= lsb;
    }

    scoreX += Math.round(local * scale);
  }

  if (target === -1) {
    scoreX += side === 0 ? 55 : -55;
  }

  return side === 0 ? scoreX : -scoreX;
}

const moveBuf = Array.from({ length: MAX_PLY + 4 }, () => new Uint8Array(81));
const scoreBuf = Array.from({ length: MAX_PLY + 4 }, () => new Int32Array(81));
const pvTable = Array.from({ length: MAX_PLY + 4 }, () => new Uint8Array(MAX_PLY + 4));
const pvLen = new Uint8Array(MAX_PLY + 4);
const killer1 = new Uint8Array(MAX_PLY + 4);
const killer2 = new Uint8Array(MAX_PLY + 4);
const historyTable = [new Int32Array(81), new Int32Array(81)];

let activeSearchId = 0;
let searchState = null;

function scoreMoves(moves, count, ply, ttBestMove) {
  const scores = scoreBuf[ply];
  const ownMini = side === 0 ? xMini : oMini;
  const oppMini = side === 0 ? oMini : xMini;
  const ownMacro = side === 0 ? macroX : macroO;
  const k1 = killer1[ply];
  const k2 = killer2[ply];
  const hist = historyTable[side];

  for (let i = 0; i < count; i++) {
    const idx = moves[i];
    if (idx === ttBestMove) {
      scores[i] = 2000000;
      continue;
    }
    const m = IDX_TO_MACRO[idx];
    const c = IDX_TO_CELL[idx];
    const cBit = 1 << c;
    let sc = CELL_WEIGHT[c] * 16 + POS_WEIGHT[m];

    const winsMini = IS_WIN[ownMini[m] | cBit] === 1;
    if (winsMini) {
      if (IS_WIN[ownMacro | (1 << m)] === 1) {
        scores[i] = 1800000;
        continue;
      }
      sc += 60000;
    } else if (IS_WIN[oppMini[m] | cBit] === 1) {
      sc += 32000;
    }

    if (idx === k1) sc += 16000;
    else if (idx === k2) sc += 13000;

    if (!winsMini && (macroDone & (1 << c))) {
      sc -= 10000;
    }

    sc += hist[idx];
    scores[i] = sc;
  }
}

function pickBestMove(moves, scores, startIdx, count) {
  let bestI = startIdx;
  let bestS = scores[startIdx];
  for (let i = startIdx + 1; i < count; i++) {
    if (scores[i] > bestS) {
      bestS = scores[i];
      bestI = i;
    }
  }
  if (bestI !== startIdx) {
    const tm = moves[startIdx];
    moves[startIdx] = moves[bestI];
    moves[bestI] = tm;
    const ts = scores[startIdx];
    scores[startIdx] = scores[bestI];
    scores[bestI] = ts;
  }
}

function storeTT(depth, score, flag, bestMove, ply) {
  let adj = score;
  if (adj > WIN_THRESHOLD) adj += ply;
  else if (adj < -WIN_THRESHOLD) adj -= ply;

  const slot = (hashLo & ttMask) >>> 0;
  if (ttFlag[slot] === TT_EMPTY) {
    ttUsed += 1;
  }
  if (ttFlag[slot] === TT_EMPTY || ttDepth[slot] <= depth || ttKeyHi[slot] !== hashHi || ttKeyLo[slot] !== hashLo) {
    ttKeyHi[slot] = hashHi;
    ttKeyLo[slot] = hashLo;
    ttScore[slot] = adj;
    ttDepth[slot] = depth;
    ttFlag[slot] = flag;
    ttMove[slot] = bestMove;
  }
}

function negamax(depth, alpha, beta, ply, ctx) {
  pvLen[ply] = 0;

  if (ply > ctx.seldepth) ctx.seldepth = ply;

  if (winner !== 0) {
    const winSide = winner - 1;
    return winSide === side ? (WIN_SCORE - ply) : -(WIN_SCORE - ply);
  }
  if (macroDone === 0x1ff) {
    return 0;
  }

  ctx.nodes += 1;
  if ((ctx.nodes & 1023) === 0) {
    if (ctx.maxNodes > 0 && ctx.nodes >= ctx.maxNodes) {
      ctx.aborted = true;
      return 0;
    }
    if (ctx.deadline > 0 && Date.now() >= ctx.deadline) {
      ctx.aborted = true;
      return 0;
    }
  }

  if (depth <= 0 || ply >= MAX_PLY - 1) {
    return evaluate();
  }

  const alphaOrig = alpha;
  let ttBestMove = 255;
  const slot = (hashLo & ttMask) >>> 0;
  if (ttFlag[slot] !== TT_EMPTY && ttKeyHi[slot] === hashHi && ttKeyLo[slot] === hashLo) {
    ttBestMove = ttMove[slot];
    if (ttDepth[slot] >= depth && ply > 0) {
      let ttVal = ttScore[slot];
      if (ttVal > WIN_THRESHOLD) ttVal -= ply;
      else if (ttVal < -WIN_THRESHOLD) ttVal += ply;
      const fl = ttFlag[slot];
      if (fl === TT_EXACT) return ttVal;
      if (fl === TT_LOWER && ttVal >= beta) return ttVal;
      if (fl === TT_UPPER && ttVal <= alpha) return ttVal;
    }
  }

  const moves = moveBuf[ply];
  const count = generateLegalMoves(moves);
  if (count === 0) return 0;

  scoreMoves(moves, count, ply, ttBestMove);
  const scores = scoreBuf[ply];

  let bestScore = -INF;
  let bestMove = moves[0];

  for (let i = 0; i < count; i++) {
    pickBestMove(moves, scores, i, count);
    const mv = moves[i];
    makeMoveFast(mv);
    let sc;
    if (i === 0) {
      sc = -negamax(depth - 1, -beta, -alpha, ply + 1, ctx);
    } else {
      sc = -negamax(depth - 1, -alpha - 1, -alpha, ply + 1, ctx);
      if (!ctx.aborted && sc > alpha && sc < beta) {
        sc = -negamax(depth - 1, -beta, -alpha, ply + 1, ctx);
      }
    }
    unmakeMoveFast();

    if (ctx.aborted) return 0;

    if (sc > bestScore) {
      bestScore = sc;
      bestMove = mv;
      if (sc > alpha) {
        alpha = sc;
        pvTable[ply][0] = mv;
        const childLen = pvLen[ply + 1];
        for (let j = 0; j < childLen; j++) {
          pvTable[ply][j + 1] = pvTable[ply + 1][j];
        }
        pvLen[ply] = childLen + 1;
        if (alpha >= beta) {
          if (killer1[ply] !== mv) {
            killer2[ply] = killer1[ply];
            killer1[ply] = mv;
          }
          const h = historyTable[side][mv] + depth * depth;
          historyTable[side][mv] = h > 10000 ? 10000 : h;
          break;
        }
      }
    }
  }

  let flag = TT_EXACT;
  if (bestScore <= alphaOrig) flag = TT_UPPER;
  else if (bestScore >= beta) flag = TT_LOWER;
  storeTT(depth, bestScore, flag, bestMove, ply);

  return bestScore;
}

function formatScoreX(sideScore) {
  const xScore = side === 0 ? sideScore : -sideScore;
  if (Math.abs(xScore) >= WIN_THRESHOLD) {
    const plies = Math.max(1, WIN_SCORE - Math.abs(xScore));
    const full = Math.max(1, Math.ceil(plies / 2));
    return xScore > 0 ? `win ${full}` : `-win ${full}`;
  }
  return `cb ${xScore}`;
}

function validatePred(bestIdx, predIdx) {
  if (bestIdx === null || predIdx === null) return null;
  if (!isLegalIndex(bestIdx)) return null;
  searchUndoTop = 0;
  makeMoveFast(bestIdx);
  const ok = !isGameOver() && isLegalIndex(predIdx);
  unmakeMoveFast();
  searchUndoTop = 0;
  return ok ? predIdx : null;
}

function emitBestMove(st) {
  if (!st || st.finished) return;
  st.finished = true;
  if (searchState === st) searchState = null;

  if (st.bestMoveIdx === null) {
    process.stdout.write('best 0000\n');
    return;
  }
  const predIdx = validatePred(st.bestMoveIdx, st.predMoveIdx);
  if (predIdx !== null) {
    process.stdout.write(`best ${st.bestMoveIdx + 1} pred ${predIdx + 1}\n`);
  } else {
    process.stdout.write(`best ${st.bestMoveIdx + 1}\n`);
  }
}

function cancelActiveSearch(emitResult) {
  if (!searchState) return;
  const st = searchState;
  st.ctx.aborted = true;
  activeSearchId += 1;
  if (emitResult) {
    emitBestMove(st);
  } else {
    st.finished = true;
    searchState = null;
  }
}

function perftRec(depth) {
  if (depth <= 0) return 1;
  if (winner !== 0 || macroDone === 0x1ff) return 0;
  const moves = moveBuf[depth];
  const count = generateLegalMoves(moves);
  if (depth === 1) return count;
  let nodes = 0;
  for (let i = 0; i < count; i++) {
    makeMoveFast(moves[i]);
    nodes += perftRec(depth - 1);
    unmakeMoveFast();
  }
  return nodes;
}

function runPerft(depth) {
  const start = Date.now();
  const rootMoves = new Uint8Array(81);
  const count = generateLegalMoves(rootMoves);
  let total = 0;
  searchUndoTop = 0;
  for (let i = 0; i < count; i++) {
    const mv = rootMoves[i];
    let sub = 1;
    if (depth > 1) {
      makeMoveFast(mv);
      sub = perftRec(depth - 1);
      unmakeMoveFast();
    }
    total += sub;
    process.stdout.write(`${mv + 1}: ${sub}\n`);
  }
  searchUndoTop = 0;
  const elapsed = Math.max(1, Date.now() - start);
  process.stdout.write(`\nNodes searched: ${total} (${elapsed} ms)\n`);
}

function parseSearchArgs(args, legalSet) {
  const cfg = {
    xtime: null,
    otime: null,
    xinc: 0,
    oinc: 0,
    mtg: null,
    movetime: null,
    depth: null,
    nodes: 0,
    win: null,
    infinite: false,
    perft: null,
    restricted: null
  };

  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === 'infinite') {
      cfg.infinite = true;
    } else if (flag === 'moves') {
      if (i + 1 >= args.length) return null;
      const list = [];
      const seen = new Set();
      for (let j = i + 1; j < args.length; j++) {
        const mv = parseStrictInt(args[j]);
        if (mv === null || mv < 1 || mv > 81 || !legalSet.has(mv - 1)) return null;
        if (!seen.has(mv - 1)) {
          seen.add(mv - 1);
          list.push(mv - 1);
        }
      }
      if (list.length === 0) return null;
      cfg.restricted = list;
      break;
    } else if (
      flag === 'xtime' ||
      flag === 'otime' ||
      flag === 'xinc' ||
      flag === 'oinc' ||
      flag === 'mtg' ||
      flag === 'movetime' ||
      flag === 'depth' ||
      flag === 'nodes' ||
      flag === 'win' ||
      flag === 'perft'
    ) {
      if (i + 1 >= args.length) return null;
      const val = parseStrictInt(args[++i]);
      if (val === null) return null;
      if (flag === 'xtime' || flag === 'otime' || flag === 'xinc' || flag === 'oinc') {
        if (val < 0) return null;
      } else {
        if (val < 1) return null;
      }
      cfg[flag] = val;
    } else {
      return null;
    }
  }

  return cfg;
}

function computeBudgetMs(cfg) {
  if (cfg.infinite) return 0;
  const overhead = options['Move Overhead'].value;
  if (cfg.movetime !== null) {
    return Math.max(1, cfg.movetime - overhead);
  }
  const myTime = side === 0 ? cfg.xtime : cfg.otime;
  const myInc = side === 0 ? cfg.xinc : cfg.oinc;
  if (myTime !== null) {
    const movesLeft = cfg.mtg !== null ? cfg.mtg : Math.max(8, Math.ceil((81 - totalPieces) / 3));
    let budget = Math.floor(myTime / movesLeft + myInc * 0.75) - overhead;
    const cap = Math.max(5, Math.floor(myTime * 0.45) - overhead);
    if (budget > cap) budget = cap;
    if (budget < 5) budget = Math.max(1, Math.min(5, myTime));
    return budget;
  }
  return 0;
}

function startSearch(args) {
  cancelActiveSearch(false);

  const rootBuf = new Uint8Array(81);
  const legalCount = generateLegalMoves(rootBuf);
  const legalList = [];
  const legalSet = new Set();
  for (let i = 0; i < legalCount; i++) {
    legalList.push(rootBuf[i]);
    legalSet.add(rootBuf[i]);
  }

  const cfg = parseSearchArgs(args, legalSet);
  if (!cfg) {
    process.stdout.write('srch bad bad_limit\n');
    return;
  }

  if (cfg.perft !== null) {
    runPerft(cfg.perft);
    return;
  }

  if (isGameOver() || legalList.length === 0) {
    process.stdout.write('best 0000\n');
    return;
  }

  const pool = cfg.restricted ? cfg.restricted : legalList;
  const budgetMs = computeBudgetMs(cfg);
  let maxDepth = cfg.depth !== null ? Math.min(81, cfg.depth) : (cfg.infinite || budgetMs > 0 || cfg.nodes > 0 || cfg.win !== null ? 81 : 6);
  if (cfg.win !== null && cfg.depth === null) {
    maxDepth = Math.min(maxDepth, cfg.win * 2 + 1);
  }

  const mpvCount = Math.min(options.MultiPV.value, pool.length);
  const startMs = Date.now();
  const deadline = budgetMs > 0 ? startMs + budgetMs : 0;

  killer1.fill(255);
  killer2.fill(255);
  historyTable[0].fill(0);
  historyTable[1].fill(0);

  const myId = ++activeSearchId;
  const st = {
    id: myId,
    pool: pool.slice(),
    mpvCount,
    maxDepth,
    winLimit: cfg.win,
    startMs,
    finished: false,
    bestMoveIdx: pool[0],
    predMoveIdx: null,
    curDepth: 1,
    pvPass: 0,
    moveIdx: 0,
    excluded: new Set(),
    depthLines: [],
    passBestScore: -INF,
    passBestMove: pool[0],
    passBestPv: [pool[0]],
    alpha: -INF,
    beta: INF,
    ctx: {
      nodes: 0,
      seldepth: 1,
      maxNodes: cfg.nodes,
      deadline,
      aborted: false
    }
  };
  searchState = st;

  function step() {
    if (st.id !== activeSearchId || st.finished) return;
    const sliceStart = Date.now();

    while (st.curDepth <= st.maxDepth) {
      if (st.pvPass === 0 && st.moveIdx === 0) {
        st.excluded.clear();
        st.depthLines = [];
      }

      while (st.pvPass < st.mpvCount) {
        if (st.moveIdx === 0) {
          st.passBestScore = -INF;
          st.passBestMove = -1;
          st.passBestPv = [];
          st.alpha = -INF;
          st.beta = INF;
        }

        const depth = st.curDepth;
        while (st.moveIdx < st.pool.length) {
          const mv = st.pool[st.moveIdx++];
          if (st.excluded.has(mv)) continue;

          searchUndoTop = 0;
          makeMoveFast(mv);
          let sc;
          if (st.passBestMove === -1) {
            sc = -negamax(depth - 1, -st.beta, -st.alpha, 1, st.ctx);
          } else {
            sc = -negamax(depth - 1, -st.alpha - 1, -st.alpha, 1, st.ctx);
            if (!st.ctx.aborted && sc > st.alpha && sc < st.beta) {
              sc = -negamax(depth - 1, -st.beta, -st.alpha, 1, st.ctx);
            }
          }
          unmakeMoveFast();
          searchUndoTop = 0;

          if (st.ctx.aborted) {
            emitBestMove(st);
            return;
          }

          if (sc > st.passBestScore) {
            st.passBestScore = sc;
            st.passBestMove = mv;
            const pv = [mv];
            const childLen = pvLen[1];
            for (let j = 0; j < childLen; j++) {
              pv.push(pvTable[1][j]);
            }
            st.passBestPv = pv;
            if (sc > st.alpha) st.alpha = sc;
          }

          if (Date.now() - sliceStart >= 20) {
            setImmediate(step);
            return;
          }
        }

        if (st.passBestMove !== -1) {
          st.excluded.add(st.passBestMove);
          st.depthLines.push({
            score: st.passBestScore,
            move: st.passBestMove,
            pv: st.passBestPv
          });
        }
        st.pvPass += 1;
        st.moveIdx = 0;
      }

      st.depthLines.sort((a, b) => b.score - a.score);

      if (st.depthLines.length > 0) {
        const primary = st.depthLines[0];
        st.bestMoveIdx = primary.move;
        st.predMoveIdx = primary.pv.length >= 2 ? primary.pv[1] : null;

        const ordered = [];
        for (const ln of st.depthLines) ordered.push(ln.move);
        for (const mv of st.pool) {
          if (!ordered.includes(mv)) ordered.push(mv);
        }
        st.pool = ordered;

        const elapsed = Math.max(1, Date.now() - st.startMs);
        const nps = Math.round((st.ctx.nodes * 1000) / elapsed);
        const usedHash = Math.min(1000, Math.floor((ttUsed * 1000) / ttSize));

        for (let k = 0; k < st.depthLines.length; k++) {
          const ln = st.depthLines[k];
          const pvStr = ln.pv.map((idx) => idx + 1).join(' ');
          process.stdout.write(
            `depth ${st.curDepth} actdepth ${Math.max(st.curDepth, st.ctx.seldepth)} multipv ${k + 1} nodes ${st.ctx.nodes} nps ${nps} score ${formatScoreX(ln.score)} usedhash ${usedHash} tbhits 0 time ${elapsed} moves ${pvStr}\n`
          );
        }

        if (Math.abs(primary.score) >= WIN_THRESHOLD) {
          const plies = Math.max(1, WIN_SCORE - Math.abs(primary.score));
          const full = Math.max(1, Math.ceil(plies / 2));
          if (st.winLimit === null || full <= st.winLimit) {
            if (st.mpvCount === 1) {
              emitBestMove(st);
              return;
            }
          }
        }
      }

      st.curDepth += 1;
      st.pvPass = 0;
      st.moveIdx = 0;

      if (st.ctx.deadline > 0 && Date.now() >= st.ctx.deadline) {
        emitBestMove(st);
        return;
      }
      if (st.curDepth <= st.maxDepth) {
        setImmediate(step);
        return;
      }
    }

    emitBestMove(st);
  }

  setImmediate(step);
}

const BENCH_POSITIONS = [
  '9/9/9/9/9/9/9/9/9 x - 1',
  '9/9/9/9/4X4/9/9/9/9 o 5 1',
  '9/9/9/5O3/4X4/9/9/9/9 x 3 2',
  '9/3X3O1/9/4OX3/1O2X4/3X5/9/1O7/9 x - 5',
  'X2O5/1X2O4/2X6/3OX4/4X4/5O3/6X2/7O1/9 o 1 7',
  'XX1OO4/3X5/6O2/4X4/1O2X4/5O3/2X6/4O4/8X x 9 9'
];

function runBench(depth) {
  cancelActiveSearch(false);
  const saved = cloneState();
  let totalNodes = 0;
  const totalStart = Date.now();

  for (let p = 0; p < BENCH_POSITIONS.length; p++) {
    const utttn = BENCH_POSITIONS[p];
    if (!loadUTTTN(utttn)) continue;
    clearTT();
    killer1.fill(255);
    killer2.fill(255);
    historyTable[0].fill(0);
    historyTable[1].fill(0);

    process.stdout.write(`\nPosition ${p + 1}: ${p + 1}/${BENCH_POSITIONS.length} (${utttn})\n`);

    const rootBuf = new Uint8Array(81);
    const legalCount = generateLegalMoves(rootBuf);
    if (legalCount === 0) {
      process.stdout.write('best 0000\n');
      continue;
    }

    const pool = [];
    for (let i = 0; i < legalCount; i++) pool.push(rootBuf[i]);

    const ctx = { nodes: 0, seldepth: 1, maxNodes: 0, deadline: 0, aborted: false };
    const posStart = Date.now();
    let bestMoveIdx = pool[0];
    let predMoveIdx = null;

    for (let d = 1; d <= depth; d++) {
      let alpha = -INF;
      let bestScore = -INF;
      let bestPv = [pool[0]];

      for (let i = 0; i < pool.length; i++) {
        const mv = pool[i];
        searchUndoTop = 0;
        makeMoveFast(mv);
        let sc;
        if (i === 0) {
          sc = -negamax(d - 1, -INF, -alpha, 1, ctx);
        } else {
          sc = -negamax(d - 1, -alpha - 1, -alpha, 1, ctx);
          if (sc > alpha) {
            sc = -negamax(d - 1, -INF, -alpha, 1, ctx);
          }
        }
        unmakeMoveFast();
        searchUndoTop = 0;

        if (sc > bestScore) {
          bestScore = sc;
          bestMoveIdx = mv;
          const pv = [mv];
          for (let j = 0; j < pvLen[1]; j++) pv.push(pvTable[1][j]);
          bestPv = pv;
          if (sc > alpha) alpha = sc;
        }
      }

      const idxInPool = pool.indexOf(bestMoveIdx);
      if (idxInPool > 0) {
        pool.splice(idxInPool, 1);
        pool.unshift(bestMoveIdx);
      }

      predMoveIdx = bestPv.length >= 2 ? bestPv[1] : null;
      const elapsed = Math.max(1, Date.now() - posStart);
      const nps = Math.round((ctx.nodes * 1000) / elapsed);
      const usedHash = Math.min(1000, Math.floor((ttUsed * 1000) / ttSize));
      const pvStr = bestPv.map((idx) => idx + 1).join(' ');
      process.stdout.write(
        `depth ${d} actdepth ${Math.max(d, ctx.seldepth)} multipv 1 nodes ${ctx.nodes} nps ${nps} score ${formatScoreX(bestScore)} usedhash ${usedHash} tbhits 0 time ${elapsed} moves ${pvStr}\n`
      );
    }

    const validPred = validatePred(bestMoveIdx, predMoveIdx);
    if (validPred !== null) {
      process.stdout.write(`best ${bestMoveIdx + 1} pred ${validPred + 1}\n`);
    } else {
      process.stdout.write(`best ${bestMoveIdx + 1}\n`);
    }
    totalNodes += ctx.nodes;
  }

  const totalElapsed = Math.max(1, Date.now() - totalStart);
  const totalNps = Math.round((totalNodes * 1000) / totalElapsed);
  process.stdout.write('\n===========================\n');
  process.stdout.write(`Total time (ms) : ${totalElapsed}\n`);
  process.stdout.write(`Nodes searched  : ${totalNodes}\n`);
  process.stdout.write(`Nodes/second    : ${totalNps}\n\n`);

  restoreState(saved);
}

resetBoard();

const rl = readline.createInterface({ input: process.stdin, terminal: false });

rl.on('line', (raw) => {
  const line = raw.trim();
  if (!line) return;
  const parts = line.split(/\s+/);
  const cmd = parts[0].toLowerCase();

  if (cmd === 'hello' || cmd === 'hi') {
    process.stdout.write('hello myname DemoU3P 2.0.0 author Ultimate3x3GUI\n');
  } else if (cmd === 'about') {
    process.stdout.write('about DemoU3P 2.0.0\n');
    process.stdout.write('about author Ultimate3x3GUI\n');
    process.stdout.write('about desc Minimal U3P v1.0.0 alpha-beta engine for 3x3 Ultimate Tic-Tac-Toe\n');
    process.stdout.write('about end\n');
  } else if (cmd === 'listopt') {
    for (const [name, opt] of Object.entries(options)) {
      if (opt.type === 'int') {
        process.stdout.write(`${name} type int def ${opt.def} min ${opt.min} max ${opt.max}\n`);
      } else if (opt.type === 'list') {
        process.stdout.write(`${name} type list ${opt.choices.map((c) => `"${c}"`).join(', ')} def "${opt.def}"\n`);
      }
    }
    process.stdout.write('listoptend\n');
  } else if (cmd === 'getopt') {
    const name = line.slice(parts[0].length).trim();
    const opt = options[name];
    if (!opt) {
      process.stdout.write('getopt bad unknown_option\n');
    } else if (opt.type === 'list') {
      process.stdout.write(`${name} val "${opt.value}"\n`);
    } else {
      process.stdout.write(`${name} val ${opt.value}\n`);
    }
  } else if (cmd === 'conf') {
    const m = line.match(/^conf\s+(.+?)\s+(val|sel)\s+(.+)$/i);
    if (!m) {
      process.stdout.write('conf bad bad_value\n');
      return;
    }
    const name = m[1].trim();
    const kw = m[2].toLowerCase();
    const rawVal = m[3].trim();
    const opt = options[name];
    if (!opt) {
      process.stdout.write('conf bad unknown_option\n');
      return;
    }
    if (opt.type === 'int') {
      if (kw !== 'val') {
        process.stdout.write('conf bad bad_value\n');
        return;
      }
      const n = parseStrictInt(rawVal);
      if (n === null) {
        process.stdout.write('conf bad bad_value\n');
        return;
      }
      if (n < opt.min || n > opt.max) {
        process.stdout.write('conf bad out_of_range\n');
        return;
      }
      opt.value = n;
      if (name === 'Hash') {
        initTT(n);
      }
      process.stdout.write(`confok set ${name} to ${n}.\n`);
    } else if (opt.type === 'list') {
      if (kw !== 'sel') {
        process.stdout.write('conf bad bad_value\n');
        return;
      }
      const cleaned = rawVal.replace(/^"(.*)"$/, '$1');
      if (!opt.choices.includes(cleaned)) {
        process.stdout.write('conf bad bad_value\n');
        return;
      }
      opt.value = cleaned;
      if (name === 'GridSupport') {
        cancelActiveSearch(false);
        resetBoard();
        process.stdout.write(`confok Selected ${cleaned} Grid.\n`);
      } else {
        process.stdout.write(`confok set ${name} to ${cleaned}.\n`);
      }
    }
  } else if (cmd === 'newgame') {
    cancelActiveSearch(false);
    resetBoard();
    clearTT();
  } else if (cmd === 'startplay') {
    cancelActiveSearch(false);
    if (parts.length === 1) {
      resetBoard();
    } else if (parts[1] === 'place') {
      const snap = cloneState();
      resetBoard();
      let ok = true;
      for (let i = 2; i < parts.length; i++) {
        const mv = parseStrictInt(parts[i]);
        if (mv === null || !playGameMove(mv)) {
          ok = false;
          break;
        }
      }
      if (!ok) {
        restoreState(snap);
        process.stdout.write('startplay bad illegal_move\n');
      }
    } else if (parts[1] === 'utttn') {
      const idx = line.toLowerCase().indexOf('utttn');
      const utttn = line.slice(idx + 5).trim();
      if (!loadUTTTN(utttn)) {
        process.stdout.write('startplay bad illegal_utttn\n');
      }
    } else {
      process.stdout.write('startplay bad illegal_move\n');
    }
  } else if (cmd === 'srch') {
    startSearch(parts.slice(1));
  } else if (cmd === 'halt') {
    if (searchState) {
      cancelActiveSearch(true);
    }
  } else if (cmd === 'undo') {
    cancelActiveSearch(false);
    if (!undoGameMove()) {
      process.stdout.write('undo bad nothing_to_undo\n');
    } else {
      const last = gameHistory.length > 0 ? String(gameHistory[gameHistory.length - 1].move) : 'startpos';
      process.stdout.write(`Undo successful to ${last} (${serializeUTTTN()})\n`);
    }
  } else if (cmd === 'draw') {
    if (isGameOver()) {
      process.stdout.write('draw bad game_over\n');
    } else if (fullmove >= 5 && Math.abs(evaluate()) < 30) {
      cancelActiveSearch(false);
      drawAccepted = true;
      process.stdout.write('Draw offer accepted\n');
    } else {
      process.stdout.write('Draw offer rejected\n');
    }
  } else if (cmd === 'resign') {
    if (isGameOver()) {
      process.stdout.write('resign bad game_over\n');
    } else {
      cancelActiveSearch(false);
      resigned = true;
      winner = side === 0 ? 2 : 1;
      process.stdout.write(`Opponent resigned, player ${winner === 1 ? 'X' : 'O'} won\n`);
    }
  } else if (cmd === 'show') {
    process.stdout.write(renderAsciiBoard());
  } else if (cmd === 'eval') {
    const sc = evaluate();
    const xSc = side === 0 ? sc : -sc;
    const fmtSide = `${sc >= 0 ? '+' : ''}${sc}`;
    const fmtX = `${xSc >= 0 ? '+' : ''}${(xSc / 100).toFixed(2)}`;
    process.stdout.write(`Static evaluation        ${fmtSide} (side to move, internal units)\n`);
    process.stdout.write(`Final evaluation         ${fmtX} (X side)\n`);
  } else if (cmd === 'bench') {
    const d = parts[1] !== undefined ? parseStrictInt(parts[1]) : 5;
    runBench(d !== null && d >= 1 ? Math.min(12, d) : 5);
  } else if (cmd === 'bye' || cmd === 'quit' || cmd === 'exit') {
    cancelActiveSearch(false);
    process.exit(0);
  }
});
