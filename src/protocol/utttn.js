export function parseGridSpec(spec) {
  const clean = String(spec || '3x3').trim().toLowerCase();
  const parts = clean.split('x').map((p) => parseInt(p, 10)).filter((n) => Number.isFinite(n) && n >= 2);
  if (parts.length === 2 && parts[0] === parts[1]) {
    const n = parts[0];
    const d = 2;
    const lc = Math.pow(n, 4);
    const layers = 1;
    return { label: `${n}x${n}`, n, d, lc, layers, totalCells: lc, side: n * n, macrosPerLayer: n * n, totalMacros: n * n };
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

export function flatToPos(index, grid) {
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

export function posToFlat(layer, localMacro, cell, grid) {
  const { n, lc, side } = grid;
  const row = Math.floor((localMacro - 1) / n) * n + Math.floor((cell - 1) / n);
  const col = ((localMacro - 1) % n) * n + ((cell - 1) % n);
  return (layer - 1) * lc + row * side + col + 1;
}

export function createEmptyCells(grid) {
  return new Array(grid.totalCells).fill('');
}

export function checkSmallGridWinner(values, n) {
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
  const diag1 = values[0];
  if (diag1 === 'X' || diag1 === 'O') {
    let ok = true;
    for (let k = 1; k < n; k++) {
      if (values[k * n + k] !== diag1) {
        ok = false;
        break;
      }
    }
    if (ok) return diag1;
  }
  const diag2 = values[n - 1];
  if (diag2 === 'X' || diag2 === 'O') {
    let ok = true;
    for (let k = 1; k < n; k++) {
      if (values[k * n + (n - 1 - k)] !== diag2) {
        ok = false;
        break;
      }
    }
    if (ok) return diag2;
  }
  return '';
}

export function computeMacroStates(cells, grid) {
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

export function computeGameWinner(macroStates, grid) {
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

export function getLegalMoves(state) {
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

export function buildGameState(cells, activePlayer, targetMacro, fullmove, grid, explicitWinner = '') {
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
  if (!detectedWinner) {
    const legal = getLegalMoves(draft);
    if (legal.length === 0) {
      draft.draw = true;
      draft.targetMacro = null;
    }
  }
  return draft;
}

export function createInitialState(gridSpec = '3x3') {
  const grid = typeof gridSpec === 'string' ? parseGridSpec(gridSpec) : gridSpec;
  return buildGameState(createEmptyCells(grid), 'x', null, 1, grid, '');
}

export function applyMove(state, moveIndex) {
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
  const mark = state.activePlayer === 'x' ? 'X' : 'O';
  nextCells[idx - 1] = mark;
  const pos = flatToPos(idx, state.grid);
  const nextPlayer = state.activePlayer === 'x' ? 'o' : 'x';
  const nextFullmove = state.activePlayer === 'o' ? state.fullmove + 1 : state.fullmove;
  const nextTarget = (pos.layer - 1) * state.grid.macrosPerLayer + pos.cell;
  const nextState = buildGameState(nextCells, nextPlayer, nextTarget, nextFullmove, state.grid, '');
  return { ok: true, state: nextState, pos };
}

export function toUTTTN(state) {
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

export function parseUTTTN(utttnStr) {
  const trimmed = String(utttnStr || '').trim();
  const parts = trimmed.split(/\s+/);
  if (parts.length !== 4) {
    return { ok: false, error: 'UTTTN must contain exactly 4 space-separated fields' };
  }
  const [boardPart, playerPart, targetPart, movePart] = parts;
  const layerParts = boardPart.split('|');
  const firstLayerRows = layerParts[0].split('/');
  const side = firstLayerRows.length;
  const n = Math.round(Math.sqrt(side));
  if (n < 2 || n * n !== side) {
    return { ok: false, error: `Invalid row count (${side}); must be N^2` };
  }
  const layers = layerParts.length;
  let specLabel = `${n}x${n}`;
  if (layers > 1) {
    if (layers === n) {
      specLabel = `${n}x${n}x${n}`;
    } else {
      return { ok: false, error: `Unsupported layer count (${layers}) for ${n}x${n}` };
    }
  }
  const grid = parseGridSpec(specLabel);
  const cells = createEmptyCells(grid);

  for (let l = 0; l < layers; l++) {
    const rows = layerParts[l].split('/');
    if (rows.length !== side) {
      return { ok: false, error: `Layer ${l + 1} has ${rows.length} rows instead of ${side}` };
    }
    for (let r = 0; r < side; r++) {
      const rowToken = rows[r];
      let c = 0;
      let i = 0;
      while (i < rowToken.length) {
        const ch = rowToken[i];
        if (ch === 'X' || ch === 'O') {
          if (c >= side) return { ok: false, error: `Row ${r + 1} exceeds ${side} cells` };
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
            return { ok: false, error: `Invalid empty count "${numStr}" in row ${r + 1}` };
          }
          c += count;
        } else {
          return { ok: false, error: `Unexpected character "${ch}" in row ${r + 1}` };
        }
      }
      if (c !== side) {
        return { ok: false, error: `Row ${r + 1} totals ${c} cells instead of ${side}` };
      }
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
    return { ok: false, error: `Invalid active player "${playerPart}"` };
  }

  let targetMacro = null;
  if (targetPart !== '-') {
    const parsedTarget = parseInt(targetPart, 10);
    if (!Number.isFinite(parsedTarget) || parsedTarget < 1 || parsedTarget > grid.totalMacros) {
      return { ok: false, error: `Invalid target miniboard "${targetPart}"` };
    }
    targetMacro = parsedTarget;
  }

  const fullmove = parseInt(movePart, 10);
  if (!Number.isFinite(fullmove) || fullmove < 1) {
    return { ok: false, error: `Invalid fullmove number "${movePart}"` };
  }

  const state = buildGameState(cells, activePlayer, targetMacro, fullmove, grid, explicitWinner);
  return { ok: true, state };
}

export function replayMoves(initialState, moves) {
  let current = initialState;
  for (const m of moves) {
    const res = applyMove(current, m);
    if (!res.ok) return { ok: false, error: res.error, failedMove: m };
    current = res.state;
  }
  return { ok: true, state: current };
}
