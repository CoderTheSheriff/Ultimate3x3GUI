const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { computeMatchStatistics } = require('./matchStats');

function parseGridSpec(spec) {
  const clean = String(spec || '3x3').trim().toLowerCase();
  const parts = clean.split('x').map((p) => parseInt(p, 10)).filter((n) => Number.isFinite(n) && n >= 2);
  if (parts.length === 2 && parts[0] === parts[1]) {
    const n = parts[0];
    const lc = Math.pow(n, 4);
    return { label: `${n}x${n}`, n, d: 2, lc, layers: 1, totalCells: lc, side: n * n, macrosPerLayer: n * n, totalMacros: n * n };
  }
  if (parts.length >= 3 && parts.every((v) => v === parts[0])) {
    const n = parts[0];
    const d = parts.length;
    const lc = Math.pow(n, 4);
    const totalCells = Math.pow(n, d + 2);
    const layers = totalCells / lc;
    return {
      label: parts.join('x'),
      n,
      d,
      lc,
      layers,
      totalCells,
      side: n * n,
      macrosPerLayer: n * n,
      totalMacros: layers * n * n
    };
  }
  return { label: '3x3', n: 3, d: 2, lc: 81, layers: 1, totalCells: 81, side: 9, macrosPerLayer: 9, totalMacros: 9 };
}

function flatToPos(index, grid) {
  const { n, lc, side } = grid;
  const zero = index - 1;
  const layer = Math.floor(zero / lc) + 1;
  const r = zero % lc;
  const row = Math.floor(r / side);
  const col = r % side;
  const localMacro = Math.floor(row / n) * n + Math.floor(col / n) + 1;
  const macro = (layer - 1) * grid.macrosPerLayer + localMacro;
  const cell = (row % n) * n + (col % n) + 1;
  return { layer, row, col, localMacro, macro, cell };
}

function posToFlat(layer, localMacro, cell, grid) {
  const { n, lc, side } = grid;
  const row = Math.floor((localMacro - 1) / n) * n + Math.floor((cell - 1) / n);
  const col = ((localMacro - 1) % n) * n + ((cell - 1) % n);
  return (layer - 1) * lc + row * side + col + 1;
}

function checkSmallGridWinner(values, n) {
  for (let r = 0; r < n; r++) {
    const first = values[r * n];
    if (first === 'X' || first === 'O') {
      let ok = true;
      for (let c = 1; c < n; c++) {
        if (values[r * n + c] !== first) {
          ok = false;
          break;
        }
      }
      if (ok) return first;
    }
  }
  for (let c = 0; c < n; c++) {
    const first = values[c];
    if (first === 'X' || first === 'O') {
      let ok = true;
      for (let r = 1; r < n; r++) {
        if (values[r * n + c] !== first) {
          ok = false;
          break;
        }
      }
      if (ok) return first;
    }
  }
  const d1 = values[0];
  if (d1 === 'X' || d1 === 'O') {
    let ok = true;
    for (let k = 1; k < n; k++) {
      if (values[k * n + k] !== d1) {
        ok = false;
        break;
      }
    }
    if (ok) return d1;
  }
  const d2 = values[n - 1];
  if (d2 === 'X' || d2 === 'O') {
    let ok = true;
    for (let k = 1; k < n; k++) {
      if (values[k * n + (n - 1 - k)] !== d2) {
        ok = false;
        break;
      }
    }
    if (ok) return d2;
  }
  return '';
}

function computeMacroStates(cells, grid) {
  const { n, layers, macrosPerLayer } = grid;
  const states = new Array(grid.totalMacros).fill('');
  for (let layer = 1; layer <= layers; layer++) {
    for (let lm = 1; lm <= macrosPerLayer; lm++) {
      const sub = new Array(n * n);
      let full = true;
      for (let cell = 1; cell <= n * n; cell++) {
        const idx = posToFlat(layer, lm, cell, grid);
        const val = cells[idx - 1] || '';
        sub[cell - 1] = val;
        if (!val) full = false;
      }
      const winner = checkSmallGridWinner(sub, n);
      const macroIdx = (layer - 1) * macrosPerLayer + (lm - 1);
      if (winner) {
        states[macroIdx] = winner;
      } else if (full) {
        states[macroIdx] = 'D';
      } else {
        states[macroIdx] = '';
      }
    }
  }
  return states;
}

function computeGameWinner(macroStates, grid) {
  const { n, layers, macrosPerLayer } = grid;
  for (let layer = 0; layer < layers; layer++) {
    const slice = macroStates.slice(layer * macrosPerLayer, (layer + 1) * macrosPerLayer);
    const w = checkSmallGridWinner(slice, n);
    if (w) return w;
  }
  if (layers === n && layers > 1) {
    for (let pos = 0; pos < macrosPerLayer; pos++) {
      const first = macroStates[pos];
      if (first === 'X' || first === 'O') {
        let ok = true;
        for (let l = 1; l < layers; l++) {
          if (macroStates[l * macrosPerLayer + pos] !== first) {
            ok = false;
            break;
          }
        }
        if (ok) return first;
      }
    }
  }
  return '';
}

function getLegalMoves(state) {
  if (state.winner || state.draw) return [];
  const { cells, targetMacro, grid, macroStates } = state;
  const moves = [];
  if (targetMacro !== null && targetMacro >= 1 && targetMacro <= grid.totalMacros && !macroStates[targetMacro - 1]) {
    const layer = Math.floor((targetMacro - 1) / grid.macrosPerLayer) + 1;
    const localMacro = ((targetMacro - 1) % grid.macrosPerLayer) + 1;
    for (let cell = 1; cell <= grid.n * grid.n; cell++) {
      const idx = posToFlat(layer, localMacro, cell, grid);
      if (!cells[idx - 1]) moves.push(idx);
    }
    return moves;
  }
  for (let m = 1; m <= grid.totalMacros; m++) {
    if (macroStates[m - 1]) continue;
    const layer = Math.floor((m - 1) / grid.macrosPerLayer) + 1;
    const localMacro = ((m - 1) % grid.macrosPerLayer) + 1;
    for (let cell = 1; cell <= grid.n * grid.n; cell++) {
      const idx = posToFlat(layer, localMacro, cell, grid);
      if (!cells[idx - 1]) moves.push(idx);
    }
  }
  return moves;
}

function buildGameState(cells, activePlayer, targetMacro, fullmove, grid, explicitWinner = '') {
  const macroStates = computeMacroStates(cells, grid);
  const detectedWinner = explicitWinner || computeGameWinner(macroStates, grid);
  let normalizedTarget = targetMacro;
  if (detectedWinner) {
    normalizedTarget = null;
  } else if (normalizedTarget !== null) {
    if (normalizedTarget < 1 || normalizedTarget > grid.totalMacros || macroStates[normalizedTarget - 1]) {
      normalizedTarget = null;
    }
  }
  const draft = {
    grid,
    cells,
    macroStates,
    activePlayer,
    targetMacro: normalizedTarget,
    fullmove,
    winner: detectedWinner,
    draw: false
  };
  if (!detectedWinner && getLegalMoves(draft).length === 0) {
    draft.draw = true;
    draft.targetMacro = null;
  }
  return draft;
}

function createInitialState(gridSpec = '3x3') {
  const grid = typeof gridSpec === 'string' ? parseGridSpec(gridSpec) : gridSpec;
  return buildGameState(new Array(grid.totalCells).fill(''), 'x', null, 1, grid, '');
}

function applyMove(state, moveIndex) {
  const idx = parseInt(moveIndex, 10);
  if (!Number.isFinite(idx) || idx < 1 || idx > state.grid.totalCells) {
    return { ok: false, error: 'Move index out of range' };
  }
  if (state.winner || state.draw) {
    return { ok: false, error: 'Game is already over' };
  }
  const legal = getLegalMoves(state);
  if (!legal.includes(idx)) {
    return { ok: false, error: 'Illegal move' };
  }
  const nextCells = state.cells.slice();
  nextCells[idx - 1] = state.activePlayer === 'x' ? 'X' : 'O';
  const pos = flatToPos(idx, state.grid);
  const nextPlayer = state.activePlayer === 'x' ? 'o' : 'x';
  const nextFullmove = state.activePlayer === 'o' ? state.fullmove + 1 : state.fullmove;
  const nextTarget = (pos.layer - 1) * state.grid.macrosPerLayer + pos.cell;
  const nextState = buildGameState(nextCells, nextPlayer, nextTarget, nextFullmove, state.grid, '');
  return { ok: true, state: nextState, pos };
}

function toUTTTN(state) {
  const { grid, cells, activePlayer, targetMacro, fullmove, winner } = state;
  const { layers, lc, side } = grid;
  const layerStrings = [];
  for (let l = 0; l < layers; l++) {
    const rowStrings = [];
    for (let r = 0; r < side; r++) {
      let rowStr = '';
      let emptyCount = 0;
      for (let c = 0; c < side; c++) {
        const val = cells[l * lc + r * side + c];
        if (val === 'X' || val === 'O') {
          if (emptyCount > 0) {
            rowStr += String(emptyCount);
            emptyCount = 0;
          }
          rowStr += val;
        } else {
          emptyCount += 1;
        }
      }
      if (emptyCount > 0) rowStr += String(emptyCount);
      rowStrings.push(rowStr);
    }
    layerStrings.push(rowStrings.join('/'));
  }
  const playerField = winner ? `${winner.toLowerCase()}*` : activePlayer;
  const targetField = winner || state.draw || targetMacro === null ? '-' : String(targetMacro);
  return `${layerStrings.join('|')} ${playerField} ${targetField} ${fullmove}`;
}

function parseUTTTN(utttnStr) {
  const trimmed = String(utttnStr || '').trim();
  const parts = trimmed.split(/\s+/);
  if (parts.length !== 4) return { ok: false, error: 'Invalid UTTTN field count' };
  const [boardPart, playerPart, targetPart, movePart] = parts;
  const layerParts = boardPart.split('|');
  const firstLayerRows = layerParts[0].split('/');
  const side = firstLayerRows.length;
  const n = Math.round(Math.sqrt(side));
  if (n < 2 || n * n !== side) return { ok: false, error: 'Invalid board side' };
  const layers = layerParts.length;
  const specLabel = layers > 1 ? (layers === n ? `${n}x${n}x${n}` : null) : `${n}x${n}`;
  if (!specLabel) return { ok: false, error: 'Unsupported layers' };
  const grid = parseGridSpec(specLabel);
  const cells = new Array(grid.totalCells).fill('');

  for (let l = 0; l < layers; l++) {
    const rows = layerParts[l].split('/');
    if (rows.length !== side) return { ok: false, error: 'Row count mismatch' };
    for (let r = 0; r < side; r++) {
      const rowToken = rows[r];
      let c = 0;
      let i = 0;
      while (i < rowToken.length) {
        const ch = rowToken[i];
        if (ch === 'X' || ch === 'O') {
          if (c >= side) return { ok: false, error: 'Row overflow' };
          cells[l * grid.lc + r * side + c] = ch;
          c += 1;
          i += 1;
        } else if (ch >= '0' && ch <= '9') {
          let numStr = '';
          while (i < rowToken.length && rowToken[i] >= '0' && rowToken[i] <= '9') {
            numStr += rowToken[i];
            i += 1;
          }
          const count = parseInt(numStr, 10);
          if (!Number.isFinite(count) || count < 1 || c + count > side) {
            return { ok: false, error: 'Invalid empty count' };
          }
          c += count;
        } else {
          return { ok: false, error: 'Invalid token' };
        }
      }
      if (c !== side) return { ok: false, error: 'Row incomplete' };
    }
  }

  let activePlayer = '';
  let explicitWinner = '';
  if (playerPart === 'x' || playerPart === 'o') {
    activePlayer = playerPart;
  } else if (playerPart === 'x*' || playerPart === 'o*') {
    activePlayer = playerPart[0];
    explicitWinner = playerPart[0].toUpperCase();
  } else {
    return { ok: false, error: 'Invalid active player' };
  }

  let targetMacro = null;
  if (targetPart !== '-') {
    const parsedTarget = parseInt(targetPart, 10);
    if (!Number.isFinite(parsedTarget) || parsedTarget < 1 || parsedTarget > grid.totalMacros) {
      return { ok: false, error: 'Invalid target macro' };
    }
    targetMacro = parsedTarget;
  }

  const fullmove = parseInt(movePart, 10);
  if (!Number.isFinite(fullmove) || fullmove < 1) {
    return { ok: false, error: 'Invalid fullmove' };
  }

  const state = buildGameState(cells, activePlayer, targetMacro, fullmove, grid, explicitWinner);
  return { ok: true, state };
}

function createMulberry32(seed) {
  let a = (Number(seed) || 1) >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseScoreFromInfo(line) {
  const m = line.match(/\bscore\s+(cb|win|-win)\s+(-?\d+)/i);
  if (!m) return null;
  const kind = m[1].toLowerCase();
  const val = parseInt(m[2], 10);
  if (!Number.isFinite(val)) return null;
  if (kind === 'cb') return { type: 'cb', valueX: val };
  if (kind === 'win') return { type: 'win', valueX: val >= 0 ? Math.max(1, val) : -Math.max(1, Math.abs(val)) };
  return { type: 'win', valueX: -Math.max(1, Math.abs(val)) };
}

function parseBestMove(line) {
  const m = line.match(/^best\s+(\S+)(?:\s+pred\s+(\S+))?/i);
  if (!m) return null;
  return { best: m[1], pred: m[2] || null };
}

function parseOptionsText(text) {
  const out = [];
  const lines = String(text || '').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const eq = line.indexOf('=');
    if (eq > 0) {
      const name = line.slice(0, eq).trim();
      const value = line.slice(eq + 1).trim();
      if (name && value !== '') out.push({ name, value });
    } else {
      const parts = line.split(/\s+/);
      if (parts.length >= 2) {
        out.push({ name: parts[0], value: parts.slice(1).join(' ') });
      }
    }
  }
  return out;
}

function parseOpeningBookFile(filePath, gridSpec = '3x3', maxBookPlies = 6) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const ext = path.extname(filePath).toLowerCase();
  const openings = [];
  let skipped = 0;
  const baseState = createInitialState(gridSpec);

  if (ext === '.ut3g') {
    const blocks = raw.split(/\n(?=\[Event\s)/g);
    for (const block of blocks) {
      const cleaned = block
        .replace(/^\[[^\]]*\]\s*$/gm, '')
        .replace(/\{[^}]*\}/g, ' ')
        .replace(/\b\d+\.\s*/g, ' ')
        .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
        .trim();
      if (!cleaned) continue;
      const tokens = cleaned.split(/\s+/).map((t) => parseInt(t, 10)).filter((n) => Number.isFinite(n));
      if (tokens.length === 0) continue;
      const limit = Math.min(tokens.length, Math.max(1, Number(maxBookPlies) || 6));
      let cur = baseState;
      const appliedMoves = [];
      let valid = true;
      for (let i = 0; i < limit; i++) {
        const res = applyMove(cur, tokens[i]);
        if (!res.ok) {
          valid = false;
          break;
        }
        cur = res.state;
        appliedMoves.push(tokens[i]);
        if (cur.winner || cur.draw) break;
      }
      if (valid && !cur.winner && !cur.draw && appliedMoves.length > 0) {
        openings.push({ type: 'moves', moves: appliedMoves, utttn: null });
      } else {
        skipped += 1;
      }
    }
    return { openings, skipped };
  }

  const lines = raw.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    if (line.includes('/')) {
      const parsed = parseUTTTN(line);
      if (parsed.ok && !parsed.state.winner && !parsed.state.draw && parsed.state.grid.label === baseState.grid.label) {
        openings.push({ type: 'utttn', moves: [], utttn: toUTTTN(parsed.state) });
      } else {
        skipped += 1;
      }
    } else {
      const tokens = line.replace(/\b\d+\.\s*/g, ' ').trim().split(/\s+/).map((t) => parseInt(t, 10)).filter((n) => Number.isFinite(n));
      if (tokens.length === 0) {
        skipped += 1;
        continue;
      }
      const limit = Math.min(tokens.length, Math.max(1, Number(maxBookPlies) || tokens.length));
      let cur = baseState;
      const appliedMoves = [];
      let valid = true;
      for (let i = 0; i < limit; i++) {
        const res = applyMove(cur, tokens[i]);
        if (!res.ok) {
          valid = false;
          break;
        }
        cur = res.state;
        appliedMoves.push(tokens[i]);
        if (cur.winner || cur.draw) break;
      }
      if (valid && !cur.winner && !cur.draw && appliedMoves.length > 0) {
        openings.push({ type: 'moves', moves: appliedMoves, utttn: null });
      } else {
        skipped += 1;
      }
    }
  }
  return { openings, skipped };
}

function generateRandomOpening(gridSpec, plies, rng) {
  const targetPlies = Math.max(0, Math.min(20, Number(plies) || 0));
  if (targetPlies === 0) return { type: 'moves', moves: [], utttn: null };

  for (let attempt = 0; attempt < 25; attempt++) {
    let cur = createInitialState(gridSpec);
    const moves = [];
    let ok = true;
    for (let p = 0; p < targetPlies; p++) {
      const legal = getLegalMoves(cur);
      if (legal.length === 0) {
        ok = false;
        break;
      }
      const pick = legal[Math.floor(rng() * legal.length)];
      const res = applyMove(cur, pick);
      if (!res.ok || res.state.winner || res.state.draw) {
        ok = false;
        break;
      }
      cur = res.state;
      moves.push(pick);
    }
    if (ok) return { type: 'moves', moves, utttn: null };
  }
  return { type: 'moves', moves: [], utttn: null };
}

function formatUt3gGame(record, eventName) {
  const now = new Date();
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
  const lines = [
    `[Event "${eventName || 'Ultimate3x3GUI Match'}"]`,
    '[Site "Ultimate3x3GUI"]',
    `[Date "${dateStr}"]`,
    `[Round "${record.gameNumber}"]`,
    `[X "${record.xName}"]`,
    `[O "${record.oName}"]`,
    `[Result "${record.resultStr}"]`
  ];
  if (record.startUtttn) {
    lines.push(`[UTTTN "${record.startUtttn}"]`);
  }
  lines.push('');

  const tokens = [];
  for (let i = 0; i < record.moves.length; i += 2) {
    const moveNo = Math.floor(i / 2) + 1;
    const xm = record.moves[i];
    const om = record.moves[i + 1];
    if (om !== undefined) {
      tokens.push(`${moveNo}. ${xm} ${om}`);
    } else {
      tokens.push(`${moveNo}. ${xm}`);
    }
  }
  if (record.termination) {
    tokens.push(`{ ${record.termination} }`);
  }
  tokens.push(record.resultStr);
  lines.push(tokens.join(' '));
  lines.push('');
  return lines.join('\n');
}

class MatchEngineProcess {
  constructor(filePath, options, gridSpec) {
    this.filePath = filePath;
    this.options = options || [];
    this.gridSpec = gridSpec || '3x3';
    this.child = null;
    this.buffer = '';
    this.alive = false;
    this.lineListeners = new Set();
    this.exitListeners = new Set();
  }

  start() {
    this.kill();
    const ext = path.extname(this.filePath).toLowerCase();
    const cwd = path.dirname(this.filePath);
    let command = this.filePath;
    let spawnArgs = [];
    const env = { ...process.env };

    if (process.platform === 'win32' && (ext === '.bat' || ext === '.cmd')) {
      command = process.env.ComSpec || 'cmd.exe';
      spawnArgs = ['/c', this.filePath];
    } else if (ext === '.py') {
      command = process.platform === 'win32' ? 'python' : 'python3';
      spawnArgs = [this.filePath];
    } else if (ext === '.js') {
      command = process.execPath;
      spawnArgs = [this.filePath];
      env.ELECTRON_RUN_AS_NODE = '1';
    } else if (ext === '.sh' && process.platform !== 'win32') {
      command = '/bin/sh';
      spawnArgs = [this.filePath];
    } else if (process.platform !== 'win32') {
      try {
        fs.chmodSync(this.filePath, 0o755);
      } catch (_) {}
    }

    this.buffer = '';
    const child = spawn(command, spawnArgs, {
      cwd,
      env,
      shell: false,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    this.child = child;
    this.alive = true;

    child.stdout.on('data', (chunk) => {
      if (this.child !== child) return;
      this.buffer += chunk.toString('utf8');
      const lines = this.buffer.split(/\r?\n/);
      this.buffer = lines.pop();
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        for (const fn of this.lineListeners) fn(trimmed);
      }
    });

    child.stderr.on('data', () => {});

    child.on('error', () => {
      if (this.child !== child) return;
      this.alive = false;
      for (const fn of this.exitListeners) fn(-1);
    });

    child.on('exit', (code) => {
      if (this.child !== child) return;
      this.alive = false;
      for (const fn of this.exitListeners) fn(code);
    });
  }

  send(cmd) {
    if (!this.alive || !this.child || !this.child.stdin || !this.child.stdin.writable) {
      return false;
    }
    try {
      this.child.stdin.write(`${cmd}\n`);
      return true;
    } catch (_) {
      return false;
    }
  }

  waitFor(predicate, timeoutMs = 10000, tracker = null) {
    return new Promise((resolve, reject) => {
      if (!this.alive) {
        reject(new Error('Engine exited'));
        return;
      }
      let settled = false;
      let timer = null;
      let remainingMs = Math.max(100, timeoutMs);
      let armedAt = Date.now();
      let paused = false;

      const arm = (ms) => {
        if (timer) clearTimeout(timer);
        if (settled || paused) return;
        remainingMs = Math.max(100, ms);
        armedAt = Date.now();
        timer = setTimeout(() => {
          if (settled || paused) return;
          settled = true;
          cleanup();
          reject(new Error('Timeout waiting for engine'));
        }, remainingMs);
      };

      const ctrl = {
        pause: () => {
          if (settled || paused) return;
          paused = true;
          const elapsed = Math.max(0, Date.now() - armedAt);
          remainingMs = Math.max(250, remainingMs - elapsed);
          if (timer) {
            clearTimeout(timer);
            timer = null;
          }
        },
        resume: () => {
          if (settled || !paused) return;
          paused = false;
          arm(remainingMs + 500);
        },
        extend: (extraMs) => {
          if (settled || paused) return;
          const elapsed = Math.max(0, Date.now() - armedAt);
          arm(Math.max(250, remainingMs - elapsed) + Math.max(0, extraMs));
        }
      };

      if (tracker) tracker.add(ctrl);
      arm(remainingMs);

      const onLine = (line) => {
        if (settled) return;
        const result = predicate(line);
        if (result) {
          settled = true;
          cleanup();
          resolve(result);
        }
      };

      const onExit = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Engine crashed'));
      };

      const cleanup = () => {
        if (timer) clearTimeout(timer);
        if (tracker) tracker.delete(ctrl);
        this.lineListeners.delete(onLine);
        this.exitListeners.delete(onExit);
      };

      this.lineListeners.add(onLine);
      this.exitListeners.add(onExit);
    });
  }

  async init() {
    this.start();
    this.send('hello');
    try {
      await this.waitFor((line) => /^hello\b/i.test(line), 4000);
    } catch (_) {}
    if (this.gridSpec && this.gridSpec !== '3x3') {
      this.send(`conf Grid ${this.gridSpec}`);
    }
    for (const opt of this.options) {
      this.send(`conf ${opt.name} ${opt.value}`);
    }
    this.send('hello');
    try {
      await this.waitFor((line) => /^hello\b/i.test(line), 3000);
    } catch (_) {}
  }

  async ensureReady() {
    if (!this.alive) {
      await this.init();
      return;
    }
    this.send('hello');
    try {
      await this.waitFor((line) => /^hello\b/i.test(line), 2500);
    } catch (_) {
      await this.init();
    }
  }

  kill() {
    this.alive = false;
    this.lineListeners.clear();
    this.exitListeners.clear();
    if (!this.child) return;
    const proc = this.child;
    this.child = null;
    try {
      if (proc.stdin && proc.stdin.writable) proc.stdin.write('bye\n');
    } catch (_) {}
    setTimeout(() => {
      try {
        if (!proc.killed) proc.kill();
      } catch (_) {}
    }, 150);
  }
}

class MatchRunner {
  constructor(sendToRenderer) {
    this.sendToRenderer = sendToRenderer;
    this.status = 'idle';
    this.stopReason = '';
    this.config = null;
    this.workers = [];
    this.workerSnapshots = [];
    this.winsA = 0;
    this.draws = 0;
    this.lossesA = 0;
    this.completedGames = 0;
    this.totalNodes = 0;
    this.nextGameNumber = 1;
    this.nextPairId = 1;
    this.pendingPairs = new Map();
    this.penta = { ww: 0, wd: 0, wl: 0, dd: 0, ld: 0, ll: 0 };
    this.terminations = { normal: 0, timeout: 0, illegal: 0, crash: 0, adjudicated: 0, maxPlies: 0 };
    this.recentGames = [];
    this.history = [];
    this.openings = [];
    this.openingOrder = [];
    this.openingCursor = 0;
    this.rng = createMulberry32(1);
    this.startedAt = 0;
    this.endedAt = 0;
    this.outputStream = null;
    this.emitTimer = null;
    this.jobQueue = [];
    this.activeWorkersCount = 0;
    this.runToken = 0;
    this.activeWatchdogs = new Set();
    this.activeMoveClocks = new Set();
    this.isSuspended = false;
    this.suspendedAt = 0;
    this.heartbeatTimer = null;
    this.lastHeartbeatAt = 0;
  }

  startSleepGuard() {
    this.stopSleepGuard();
    this.lastHeartbeatAt = Date.now();
    this.heartbeatTimer = setInterval(() => {
      const now = Date.now();
      const gap = now - this.lastHeartbeatAt;
      this.lastHeartbeatAt = now;
      if (gap > 4000 && !this.isSuspended) {
        const sleptMs = gap - 1000;
        this.compensateSleep(sleptMs);
      }
    }, 1000);
  }

  stopSleepGuard() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  compensateSleep(sleptMs) {
    if (!Number.isFinite(sleptMs) || sleptMs <= 0) return;
    if (this.startedAt) this.startedAt += sleptMs;
    for (const mc of this.activeMoveClocks) {
      mc.moveStart += sleptMs;
    }
    for (const wd of this.activeWatchdogs) {
      wd.extend(sleptMs + 500);
    }
  }

  handleSystemSuspend() {
    if (this.isSuspended) return;
    this.isSuspended = true;
    this.suspendedAt = Date.now();
    for (const wd of this.activeWatchdogs) {
      wd.pause();
    }
  }

  handleSystemResume() {
    if (!this.isSuspended) return;
    const sleptMs = Math.max(0, Date.now() - this.suspendedAt);
    this.isSuspended = false;
    this.suspendedAt = 0;
    this.lastHeartbeatAt = Date.now();
    if (this.startedAt) this.startedAt += sleptMs;
    for (const mc of this.activeMoveClocks) {
      mc.moveStart += sleptMs;
    }
    for (const wd of this.activeWatchdogs) {
      wd.resume();
    }
  }

  getSnapshot() {
    const cfg = this.config || {};
    const stats = computeMatchStatistics(
      this.winsA,
      this.draws,
      this.lossesA,
      { ...this.penta },
      cfg.baseElo,
      cfg.sprt
    );
    const now = this.endedAt || Date.now();
    const elapsedMs = this.startedAt ? Math.max(0, now - this.startedAt) : 0;
    const gamesPerSec = elapsedMs > 500 ? (this.completedGames / (elapsedMs / 1000)) : 0;
    const unlimitedSprt = Boolean(cfg.sprt?.enabled);
    const totalTarget = unlimitedSprt ? null : (Number(cfg.totalGames) || 0);
    const remainingGames = unlimitedSprt ? 0 : Math.max(0, totalTarget - this.completedGames);
    const etaMs = gamesPerSec > 0.001 && !unlimitedSprt ? (remainingGames / gamesPerSec) * 1000 : null;
    const mnps = elapsedMs > 500 && this.totalNodes > 0 ? Number(((this.totalNodes / (elapsedMs / 1000)) / 1e6).toFixed(3)) : 0;

    return {
      status: this.status,
      stopReason: this.stopReason,
      completedGames: this.completedGames,
      totalGames: totalTarget,
      unlimitedSprt,
      totalNodes: this.totalNodes,
      mnps,
      elapsedMs,
      gamesPerSec,
      etaMs,
      stats,
      terminations: { ...this.terminations },
      workers: this.workerSnapshots.map((w) => ({ ...w })),
      recentGames: this.recentGames.slice(0, 100),
      history: this.history.slice(-240),
      engineAName: cfg.engineA?.name || 'Engine A',
      engineBName: cfg.engineB?.name || 'Engine B',
      gridSpec: cfg.gridSpec || '3x3',
      openingsLoaded: this.openings.length
    };
  }

  scheduleEmit(immediate = false) {
    if (immediate) {
      if (this.emitTimer) {
        clearTimeout(this.emitTimer);
        this.emitTimer = null;
      }
      this.sendToRenderer('match:update', this.getSnapshot());
      return;
    }
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.sendToRenderer('match:update', this.getSnapshot());
    }, 180);
  }

  prepareOpenings(cfg) {
    this.openings = [];
    this.openingOrder = [];
    this.openingCursor = 0;
    const seed = Number(cfg.opening?.seed) || Date.now();
    this.rng = createMulberry32(seed);

    if (cfg.opening?.mode === 'book' && cfg.opening?.filePath) {
      const parsed = parseOpeningBookFile(cfg.opening.filePath, cfg.gridSpec, cfg.opening.bookPlies || 6);
      if (!parsed.openings.length) {
        throw new Error('Opening book contains no valid positions for this grid.');
      }
      this.openings = parsed.openings;
      this.openingOrder = this.openings.map((_, idx) => idx);
      if (cfg.opening.order === 'random') {
        for (let i = this.openingOrder.length - 1; i > 0; i--) {
          const j = Math.floor(this.rng() * (i + 1));
          const tmp = this.openingOrder[i];
          this.openingOrder[i] = this.openingOrder[j];
          this.openingOrder[j] = tmp;
        }
      }
    }
  }

  nextOpening() {
    const cfg = this.config;
    if (cfg.opening?.mode === 'book' && this.openings.length > 0) {
      const idx = this.openingOrder[this.openingCursor % this.openingOrder.length];
      this.openingCursor += 1;
      return { opening: this.openings[idx], openingIndex: idx + 1 };
    }
    if (cfg.opening?.mode === 'random') {
      const opening = generateRandomOpening(cfg.gridSpec, cfg.opening.randomPlies || 4, this.rng);
      this.openingCursor += 1;
      return { opening, openingIndex: this.openingCursor };
    }
    this.openingCursor += 1;
    return { opening: { type: 'moves', moves: [], utttn: null }, openingIndex: 0 };
  }

  pullNextJob() {
    if (this.status !== 'running') return null;
    if (this.jobQueue.length > 0) {
      return this.jobQueue.shift();
    }
    const unlimitedSprt = Boolean(this.config.sprt?.enabled);
    const maxGames = unlimitedSprt ? Infinity : (Number(this.config.totalGames) || 1000);
    if (this.nextGameNumber > maxGames) return null;

    const { opening, openingIndex } = this.nextOpening();
    if (this.config.swapSides && (unlimitedSprt || this.nextGameNumber + 1 <= maxGames)) {
      const pairId = this.nextPairId++;
      const g1 = this.nextGameNumber++;
      const g2 = this.nextGameNumber++;
      this.jobQueue.push({
        gameNumber: g2,
        pairId,
        aIsX: false,
        opening,
        openingIndex
      });
      return {
        gameNumber: g1,
        pairId,
        aIsX: true,
        opening,
        openingIndex
      };
    }

    const g1 = this.nextGameNumber++;
    return {
      gameNumber: g1,
      pairId: null,
      aIsX: this.config.swapSides ? (g1 % 2 === 1) : true,
      opening,
      openingIndex
    };
  }

  async start(config) {
    if (this.status === 'running' || this.status === 'paused') {
      return { ok: false, error: 'A match is already active.' };
    }
    if (!config?.engineA?.filePath || !config?.engineB?.filePath) {
      return { ok: false, error: 'Select both Engine A and Engine B before starting.' };
    }

    this.resetInternal();
    this.config = config;
    try {
      this.prepareOpenings(config);
    } catch (err) {
      return { ok: false, error: err.message };
    }

    if (config.outputUt3gPath) {
      try {
        this.outputStream = fs.createWriteStream(config.outputUt3gPath, { flags: 'a', encoding: 'utf8' });
      } catch (err) {
        return { ok: false, error: `Cannot open output file: ${err.message}` };
      }
    }

    const concurrency = Math.max(1, Math.min(32, parseInt(config.concurrency, 10) || 1));
    this.status = 'running';
    this.stopReason = '';
    this.startedAt = Date.now();
    this.endedAt = 0;
    this.runToken += 1;
    const token = this.runToken;

    const optsA = parseOptionsText(config.engineA.optionsText);
    const optsB = parseOptionsText(config.engineB.optionsText);

    this.workers = [];
    this.workerSnapshots = [];
    for (let i = 0; i < concurrency; i++) {
      const worker = {
        id: i + 1,
        procA: new MatchEngineProcess(config.engineA.filePath, optsA, config.gridSpec),
        procB: new MatchEngineProcess(config.engineB.filePath, optsB, config.gridSpec),
        running: false
      };
      this.workers.push(worker);
      this.workerSnapshots.push({
        id: i + 1,
        status: 'starting',
        gameNumber: null,
        xName: '',
        oName: '',
        ply: 0,
        openingIndex: 0,
        lastEval: ''
      });
    }

    this.startSleepGuard();
    this.scheduleEmit(true);

    for (const worker of this.workers) {
      this.runWorkerLoop(worker, token);
    }

    return { ok: true, openingsLoaded: this.openings.length };
  }

  async runWorkerLoop(worker, token) {
    this.activeWorkersCount += 1;
    try {
      await Promise.all([worker.procA.init(), worker.procB.init()]);
    } catch (_) {}

    while (token === this.runToken && this.status === 'running') {
      const job = this.pullNextJob();
      if (!job) break;
      await this.playSingleGame(worker, job, token);
    }

    if (token === this.runToken) {
      const snap = this.workerSnapshots[worker.id - 1];
      if (snap) {
        snap.status = this.status === 'paused' ? 'paused' : 'idle';
      }
    }

    this.activeWorkersCount -= 1;
    if (token === this.runToken && this.activeWorkersCount === 0) {
      if (this.status === 'running') {
        this.finalizeMatch(this.stopReason || 'completed');
      } else if (this.status === 'paused') {
        this.scheduleEmit(true);
      }
    }
  }

  async playSingleGame(worker, job, token) {
    const cfg = this.config;
    const xProc = job.aIsX ? worker.procA : worker.procB;
    const oProc = job.aIsX ? worker.procB : worker.procA;
    const xName = job.aIsX ? (cfg.engineA.name || 'Engine A') : (cfg.engineB.name || 'Engine B');
    const oName = job.aIsX ? (cfg.engineB.name || 'Engine B') : (cfg.engineA.name || 'Engine A');
    const snap = this.workerSnapshots[worker.id - 1];

    snap.status = 'playing';
    snap.gameNumber = job.gameNumber;
    snap.xName = xName;
    snap.oName = oName;
    snap.ply = 0;
    snap.openingIndex = job.openingIndex;
    snap.lastEval = '';
    this.scheduleEmit();

    let state = createInitialState(cfg.gridSpec);
    let customStartUtttn = null;
    const moves = [];

    if (job.opening.type === 'utttn' && job.opening.utttn) {
      const parsed = parseUTTTN(job.opening.utttn);
      if (parsed.ok) {
        state = parsed.state;
        customStartUtttn = job.opening.utttn;
      }
    } else if (job.opening.moves && job.opening.moves.length > 0) {
      for (const m of job.opening.moves) {
        const res = applyMove(state, m);
        if (res.ok) {
          state = res.state;
          moves.push(m);
        }
      }
    }

    await Promise.all([xProc.ensureReady(), oProc.ensureReady()]);
    if (token !== this.runToken || this.status === 'stopped') return;

    xProc.send('newgame');
    oProc.send('newgame');

    const gameStart = Date.now();
    let xTimeMs = Math.max(100, Number(cfg.timeControl?.baseMs) || 10000);
    let oTimeMs = xTimeMs;
    const incMs = Math.max(0, Number(cfg.timeControl?.incMs) || 100);
    const marginMs = Math.max(0, Number(cfg.timeControl?.marginMs) || 150);
    const maxPlies = Math.max(20, Number(cfg.maxPlies) || state.grid.totalCells + 10);

    let winnerSide = '';
    let termination = 'normal';
    let drawStreak = 0;
    let resignStreakX = 0;
    let resignStreakO = 0;

    while (token === this.runToken && this.status !== 'stopped' && !state.winner && !state.draw) {
      if (moves.length >= maxPlies) {
        termination = 'maxPlies';
        break;
      }

      const side = state.activePlayer;
      const activeProc = side === 'x' ? xProc : oProc;

      if (!activeProc.alive) {
        winnerSide = side === 'x' ? 'O' : 'X';
        termination = 'crash';
        break;
      }

      if (customStartUtttn) {
        activeProc.send(`startplay utttn ${toUTTTN(state)}`);
      } else if (moves.length === 0) {
        activeProc.send('startplay');
      } else {
        activeProc.send(`startplay place ${moves.join(' ')}`);
      }

      const tcMode = cfg.timeControl?.mode || 'clock';
      let srchCmd = 'srch depth 4';
      let watchdogMs = 60000;

      if (tcMode === 'clock') {
        const remX = Math.max(1, Math.round(xTimeMs));
        const remO = Math.max(1, Math.round(oTimeMs));
        srchCmd = `srch xtime ${remX} otime ${remO} xinc ${incMs} oinc ${incMs}`;
        watchdogMs = Math.max(300, (side === 'x' ? xTimeMs : oTimeMs) + marginMs + 300);
      } else if (tcMode === 'movetime') {
        const mt = Math.max(5, Number(cfg.timeControl?.movetimeMs) || 50);
        srchCmd = `srch movetime ${mt}`;
        watchdogMs = mt + 5000;
      } else if (tcMode === 'depth') {
        const d = Math.max(1, Number(cfg.timeControl?.depth) || 4);
        srchCmd = `srch depth ${d}`;
        watchdogMs = 60000;
      } else if (tcMode === 'nodes') {
        const nd = Math.max(1, Number(cfg.timeControl?.nodes) || 10000);
        srchCmd = `srch nodes ${nd}`;
        watchdogMs = 60000;
      }

      let lastScoreX = null;
      let moveNodes = 0;
      const moveClock = { moveStart: Date.now() };
      this.activeMoveClocks.add(moveClock);
      let bestLine = null;
      let moveErr = null;

      activeProc.send(srchCmd);
      try {
        bestLine = await activeProc.waitFor((line) => {
          const nm = line.match(/\bnodes\s+(\d+)/i);
          if (nm) {
            const parsedNodes = parseInt(nm[1], 10);
            if (Number.isFinite(parsedNodes) && parsedNodes > moveNodes) moveNodes = parsedNodes;
          }
          if (/\bscore\s+(cb|win|-win)\b/i.test(line)) {
            const sc = parseScoreFromInfo(line);
            if (sc) {
              lastScoreX = sc;
              snap.lastEval = sc.type === 'win'
                ? `${sc.valueX > 0 ? '+' : '-'}W${Math.abs(sc.valueX)}`
                : `${sc.valueX >= 0 ? '+' : ''}${(sc.valueX / 100).toFixed(2)}`;
            }
          }
          return parseBestMove(line);
        }, watchdogMs, this.activeWatchdogs);
      } catch (err) {
        moveErr = err;
      } finally {
        this.activeMoveClocks.delete(moveClock);
        if (moveNodes > 0) this.totalNodes += moveNodes;
      }

      const elapsed = Math.max(0, Date.now() - moveClock.moveStart);
      if (token !== this.runToken || this.status === 'stopped') return;

      if (moveErr) {
        activeProc.send('halt');
        winnerSide = side === 'x' ? 'O' : 'X';
        termination = moveErr.message.includes('Timeout') ? 'timeout' : 'crash';
        if (termination === 'timeout') {
          activeProc.kill();
        }
        break;
      }

      if (tcMode === 'clock') {
        if (side === 'x') {
          xTimeMs -= elapsed;
          if (xTimeMs < -marginMs) {
            winnerSide = 'O';
            termination = 'timeout';
            break;
          }
          xTimeMs = Math.max(1, xTimeMs) + incMs;
        } else {
          oTimeMs -= elapsed;
          if (oTimeMs < -marginMs) {
            winnerSide = 'X';
            termination = 'timeout';
            break;
          }
          oTimeMs = Math.max(1, oTimeMs) + incMs;
        }
      }

      const moveNum = parseInt(bestLine.best, 10);
      if (bestLine.best === '0000' || !Number.isFinite(moveNum)) {
        winnerSide = side === 'x' ? 'O' : 'X';
        termination = 'illegal';
        break;
      }

      const applied = applyMove(state, moveNum);
      if (!applied.ok) {
        winnerSide = side === 'x' ? 'O' : 'X';
        termination = 'illegal';
        break;
      }

      state = applied.state;
      moves.push(moveNum);
      snap.ply = moves.length;

      if (lastScoreX && cfg.adjudication) {
        const adj = cfg.adjudication;
        if (adj.drawEnabled && moves.length >= (Number(adj.drawMoveNumber) || 30)) {
          const threshold = Math.max(0, Number(adj.drawScore) || 15);
          if (lastScoreX.type === 'cb' && Math.abs(lastScoreX.valueX) <= threshold) {
            drawStreak += 1;
            if (drawStreak >= (Number(adj.drawCount) || 6)) {
              termination = 'adjudicated';
              winnerSide = '';
              break;
            }
          } else {
            drawStreak = 0;
          }
        }
        if (adj.resignEnabled) {
          const rScore = Math.max(100, Number(adj.resignScore) || 600);
          const rCount = Math.max(1, Number(adj.resignCount) || 4);
          const sideScore = side === 'x'
            ? (lastScoreX.type === 'win' ? (lastScoreX.valueX > 0 ? 10000 : -10000) : lastScoreX.valueX)
            : (lastScoreX.type === 'win' ? (lastScoreX.valueX < 0 ? 10000 : -10000) : -lastScoreX.valueX);

          if (sideScore <= -rScore) {
            if (side === 'x') {
              resignStreakX += 1;
              if (resignStreakX >= rCount) {
                winnerSide = 'O';
                termination = 'adjudicated';
                break;
              }
            } else {
              resignStreakO += 1;
              if (resignStreakO >= rCount) {
                winnerSide = 'X';
                termination = 'adjudicated';
                break;
              }
            }
          } else {
            if (side === 'x') resignStreakX = 0;
            else resignStreakO = 0;
          }
        }
      }
    }

    if (token !== this.runToken || this.status === 'stopped') return;

    if (!winnerSide && state.winner) {
      winnerSide = state.winner;
    }

    const resultStr = winnerSide === 'X' ? '1-0' : (winnerSide === 'O' ? '0-1' : '1/2-1/2');
    let scoreA = 0.5;
    if (winnerSide === 'X') scoreA = job.aIsX ? 1 : 0;
    else if (winnerSide === 'O') scoreA = job.aIsX ? 0 : 1;

    this.completedGames += 1;
    if (scoreA === 1) this.winsA += 1;
    else if (scoreA === 0) this.lossesA += 1;
    else this.draws += 1;

    if (this.terminations[termination] !== undefined) {
      this.terminations[termination] += 1;
    }

    if (job.pairId !== null) {
      if (this.pendingPairs.has(job.pairId)) {
        const firstScore = this.pendingPairs.get(job.pairId);
        this.pendingPairs.delete(job.pairId);
        const sum = firstScore + scoreA;
        if (sum === 2) this.penta.ww += 1;
        else if (sum === 1.5) this.penta.wd += 1;
        else if (sum === 1) {
          if (firstScore === 0.5) this.penta.dd += 1;
          else this.penta.wl += 1;
        } else if (sum === 0.5) this.penta.ld += 1;
        else this.penta.ll += 1;
      } else {
        this.pendingPairs.set(job.pairId, scoreA);
      }
    }

    const record = {
      gameNumber: job.gameNumber,
      xName,
      oName,
      aIsX: job.aIsX,
      resultStr,
      scoreA,
      termination,
      plies: moves.length,
      durationMs: Date.now() - gameStart,
      openingIndex: job.openingIndex,
      startUtttn: customStartUtttn,
      moves
    };

    this.recentGames.unshift(record);
    if (this.recentGames.length > 100) this.recentGames.pop();

    if (this.outputStream) {
      this.outputStream.write(formatUt3gGame(record, cfg.eventName));
    }

    const stats = computeMatchStatistics(
      this.winsA,
      this.draws,
      this.lossesA,
      { ...this.penta },
      cfg.baseElo,
      cfg.sprt
    );

    const sampleStride = this.completedGames < 60 ? 1 : (this.completedGames < 400 ? 4 : (this.completedGames < 2000 ? 15 : 50));
    if (this.completedGames % sampleStride === 0 || (cfg.sprt?.enabled && (stats.sprt.status === 'H1' || stats.sprt.status === 'H0'))) {
      this.history.push({
        games: this.completedGames,
        llr: Number(stats.sprt.llr.toFixed(4)),
        elo: stats.standard.elo !== null ? Number(stats.standard.elo.toFixed(2)) : 0,
        err95: stats.standard.error95 !== null ? Number(stats.standard.error95.toFixed(2)) : null,
        bayesDiff: stats.bayes.diff !== null ? Number(stats.bayes.diff.toFixed(2)) : 0,
        scorePct: Number(((this.winsA + 0.5 * this.draws) / this.completedGames * 100).toFixed(2))
      });
      if (this.history.length > 300) {
        const compacted = [];
        for (let i = 0; i < this.history.length; i += 2) compacted.push(this.history[i]);
        if (compacted[compacted.length - 1] !== this.history[this.history.length - 1]) {
          compacted.push(this.history[this.history.length - 1]);
        }
        this.history = compacted;
      }
    }

    if (cfg.sprt?.enabled) {
      if (stats.sprt.status === 'H1' || stats.sprt.status === 'H0') {
        this.stopReason = stats.sprt.status === 'H1' ? 'sprt_H1' : 'sprt_H0';
        this.finalizeMatch(this.stopReason);
        return;
      }
    }

    this.scheduleEmit();
  }

  pause() {
    if (this.status !== 'running') return { ok: false, error: 'Match is not running' };
    this.status = 'paused';
    this.scheduleEmit(true);
    return { ok: true };
  }

  resume() {
    if (this.status !== 'paused' || !this.config) return { ok: false, error: 'Match is not paused' };
    this.status = 'running';
    const token = this.runToken;
    for (const worker of this.workers) {
      this.runWorkerLoop(worker, token);
    }
    this.scheduleEmit(true);
    return { ok: true };
  }

  finalizeMatch(reason) {
    if (this.status === 'completed' || this.status === 'stopped') return;
    this.status = reason === 'stopped' ? 'stopped' : 'completed';
    this.stopReason = reason;
    this.endedAt = Date.now();
    this.runToken += 1;
    this.stopSleepGuard();
    this.activeWatchdogs.clear();
    this.activeMoveClocks.clear();
    this.isSuspended = false;
    for (const w of this.workers) {
      w.procA.kill();
      w.procB.kill();
    }
    for (const s of this.workerSnapshots) {
      s.status = 'idle';
    }
    if (this.outputStream) {
      try {
        this.outputStream.end();
      } catch (_) {}
      this.outputStream = null;
    }
    this.scheduleEmit(true);
    this.sendToRenderer('match:done', this.getSnapshot());
  }

  stop() {
    if (this.status === 'idle') return { ok: true };
    this.finalizeMatch('stopped');
    return { ok: true };
  }

  resetInternal() {
    for (const w of this.workers) {
      w.procA.kill();
      w.procB.kill();
    }
    if (this.outputStream) {
      try {
        this.outputStream.end();
      } catch (_) {}
      this.outputStream = null;
    }
    this.workers = [];
    this.workerSnapshots = [];
    this.winsA = 0;
    this.draws = 0;
    this.lossesA = 0;
    this.completedGames = 0;
    this.totalNodes = 0;
    this.nextGameNumber = 1;
    this.nextPairId = 1;
    this.pendingPairs.clear();
    this.penta = { ww: 0, wd: 0, wl: 0, dd: 0, ld: 0, ll: 0 };
    this.terminations = { normal: 0, timeout: 0, illegal: 0, crash: 0, adjudicated: 0, maxPlies: 0 };
    this.recentGames = [];
    this.history = [];
    this.jobQueue = [];
    this.startedAt = 0;
    this.endedAt = 0;
    this.stopReason = '';
    this.status = 'idle';
  }

  reset() {
    this.runToken += 1;
    this.resetInternal();
    this.scheduleEmit(true);
    return { ok: true };
  }
}

module.exports = {
  MatchRunner,
  parseOpeningBookFile
};
