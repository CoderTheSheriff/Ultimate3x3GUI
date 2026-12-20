export function parseHelloLine(line) {
  const m = line.match(/^hello\s+myname\s+(.+)$/i);
  if (!m) return null;
  const rest = m[1].trim();
  const authorIdx = rest.search(/\s+author\s+/i);
  let namePart = rest;
  let author = '';
  if (authorIdx !== -1) {
    namePart = rest.slice(0, authorIdx).trim();
    author = rest.slice(authorIdx).replace(/^\s+author\s+/i, '').trim();
  }
  const tokens = namePart.split(/\s+/);
  const name = tokens[0] || namePart;
  const version = tokens.length > 1 ? tokens.slice(1).join(' ') : '';
  return { name, version, author };
}

export function parseAboutLine(line) {
  if (line === 'about end') return { type: 'end' };
  if (line.startsWith('about author ')) return { type: 'author', value: line.slice(13).trim() };
  if (line.startsWith('about desc ')) return { type: 'desc', value: line.slice(11).trim() };
  if (line.startsWith('about ')) return { type: 'header', value: line.slice(6).trim() };
  return null;
}

export function parseListOptLine(line) {
  if (line.trim() === 'listoptend') return { type: 'end' };
  const match = line.match(/^(.+?)\s+type\s+(int|list|path|bool)\s+(.+)$/);
  if (!match) return null;
  const name = match[1].trim();
  const optType = match[2];
  const rest = match[3].trim();

  if (optType === 'int') {
    const m = rest.match(/def\s+(-?\d+)\s+min\s+(-?\d+)\s+max\s+(-?\d+)/);
    if (!m) return null;
    const def = parseInt(m[1], 10);
    return {
      name,
      type: 'int',
      def,
      value: def,
      min: parseInt(m[2], 10),
      max: parseInt(m[3], 10)
    };
  }

  if (optType === 'bool') {
    const m = rest.match(/def\s+(true|false)/i);
    if (!m) return null;
    const def = m[1].toLowerCase() === 'true';
    return {
      name,
      type: 'bool',
      def,
      value: def
    };
  }

  if (optType === 'path') {
    const m = rest.match(/^def\s+(.+)$/);
    if (!m) return null;
    const raw = m[1].trim();
    const def = raw === '<empty>' ? '' : raw.replace(/^"(.*)"$/, '$1');
    return {
      name,
      type: 'path',
      def,
      value: def
    };
  }

  if (optType === 'list') {
    const defMatch = rest.match(/^(.*?)\s+def\s+"([^"]*)"$/);
    if (!defMatch) return null;
    const valuesRaw = defMatch[1];
    const def = defMatch[2];
    const choices = [];
    const regex = /"([^"]*)"/g;
    let item;
    while ((item = regex.exec(valuesRaw)) !== null) {
      choices.push(item[1]);
    }
    return {
      name,
      type: 'list',
      choices,
      def,
      value: def
    };
  }

  return null;
}

export function parseGetOptLine(line) {
  const err = line.match(/^getopt\s+bad\s+(\S+)/);
  if (err) return { ok: false, reason: err[1] };
  const m = line.match(/^(.+?)\s+val\s+(.+)$/);
  if (!m) return null;
  const rawVal = m[2].trim();
  const value = rawVal === '<empty>' ? '' : rawVal.replace(/^"(.*)"$/, '$1');
  return { ok: true, name: m[1].trim(), value };
}

export function parseConfLine(line) {
  if (line.startsWith('confok ')) return { ok: true, message: line.slice(7).trim() };
  const err = line.match(/^conf\s+bad\s+(\S+)/);
  if (err) return { ok: false, reason: err[1] };
  return null;
}

export function parseSearchLine(line) {
  if (!/^depth\s+\d+/.test(line)) return null;
  const tokens = line.trim().split(/\s+/);
  const info = {
    depth: 0,
    actdepth: 0,
    multipv: 1,
    nodes: 0,
    nps: 0,
    scoreType: 'cb',
    scoreValue: 0,
    usedhash: 0,
    tbhits: 0,
    time: 0,
    moves: []
  };

  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok === 'depth' && i + 1 < tokens.length) {
      info.depth = parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'actdepth' && i + 1 < tokens.length) {
      info.actdepth = parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'multipv' && i + 1 < tokens.length) {
      info.multipv = parseInt(tokens[++i], 10) || 1;
    } else if (tok === 'nodes' && i + 1 < tokens.length) {
      info.nodes = parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'nps' && i + 1 < tokens.length) {
      info.nps = parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'usedhash' && i + 1 < tokens.length) {
      info.usedhash = parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'tbhits' && i + 1 < tokens.length) {
      info.tbhits = parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'time' && i + 1 < tokens.length) {
      info.time = parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'score' && i + 2 < tokens.length) {
      const stype = tokens[++i];
      const sval = parseInt(tokens[++i], 10) || 0;
      if (stype === 'cb') {
        info.scoreType = 'cb';
        info.scoreValue = sval;
      } else if (stype === 'win') {
        info.scoreType = 'win';
        info.scoreValue = sval;
      } else if (stype === '-win') {
        info.scoreType = '-win';
        info.scoreValue = sval;
      }
    } else if (tok === 'moves') {
      info.moves = tokens.slice(i + 1).map((v) => parseInt(v, 10)).filter((n) => Number.isFinite(n));
      break;
    }
    i += 1;
  }

  return info;
}

export function parseBestLine(line) {
  const m = line.match(/^best\s+(\S+)(?:\s+pred\s+(\S+))?/);
  if (!m) return null;
  return {
    best: m[1],
    pred: m[2] || null
  };
}

export function parseUndoLine(line) {
  if (line.startsWith('undo bad ')) return { ok: false, reason: line.slice(9).trim() };
  const m = line.match(/^Undo successful to (\S+) \((.+)\)$/);
  if (!m) return null;
  return { ok: true, target: m[1], utttn: m[2] };
}

export function parseEvalLine(line) {
  const finalMatch = line.match(/^Final evaluation\s+([+-]?\d+(?:\.\d+)?)\s+\(([XO])\s+side\)/i);
  if (finalMatch) {
    const val = parseFloat(finalMatch[1]);
    const side = finalMatch[2].toUpperCase();
    const cbX = Math.round((side === 'X' ? val : -val) * 100);
    return { scoreType: 'cb', scoreValueX: cbX, raw: line };
  }
  return null;
}

export function parseShowLine(line) {
  if (line.startsWith('UTTTN:')) return { type: 'utttn', value: line.slice(6).trim() };
  if (line.startsWith('Key:')) return { type: 'key', value: line.slice(4).trim() };
  return null;
}

export function parseBenchSummaryLine(line) {
  const t = line.match(/^Total time \(ms\)\s*:\s*(\d+)/);
  if (t) return { field: 'time', value: parseInt(t[1], 10) };
  const n = line.match(/^Nodes searched\s*:\s*(\d+)/);
  if (n) return { field: 'nodes', value: parseInt(n[1], 10) };
  const nps = line.match(/^Nodes\/second\s*:\s*(\d+)/);
  if (nps) return { field: 'nps', value: parseInt(nps[1], 10) };
  return null;
}

export function buildConfCommand(option, value) {
  if (option.type === 'list') {
    return `conf ${option.name} sel ${value}`;
  }
  if (option.type === 'path') {
    const v = String(value || '').trim();
    return `conf ${option.name} val ${v === '' ? '<empty>' : v}`;
  }
  if (option.type === 'bool') {
    return `conf ${option.name} val ${value ? 'true' : 'false'}`;
  }
  return `conf ${option.name} val ${value}`;
}

export function buildSearchCommand(searchConfig, clocks) {
  const parts = ['srch'];
  const mode = searchConfig.mode;

  if (mode === 'clock') {
    parts.push('xtime', String(Math.max(10, Math.round(clocks.xTimeMs))));
    parts.push('otime', String(Math.max(10, Math.round(clocks.oTimeMs))));
    if (searchConfig.xinc > 0) parts.push('xinc', String(searchConfig.xinc));
    if (searchConfig.oinc > 0) parts.push('oinc', String(searchConfig.oinc));
    if (searchConfig.mtg > 0) parts.push('mtg', String(searchConfig.mtg));
  } else if (mode === 'movetime') {
    parts.push('movetime', String(Math.max(10, searchConfig.movetime)));
  } else if (mode === 'depth') {
    parts.push('depth', String(Math.max(1, searchConfig.depth)));
  } else if (mode === 'nodes') {
    parts.push('nodes', String(Math.max(1, searchConfig.nodes)));
  } else if (mode === 'win') {
    parts.push('win', String(Math.max(1, searchConfig.winMoves)));
  } else if (mode === 'infinite') {
    parts.push('infinite');
  } else if (mode === 'perft') {
    parts.push('perft', String(Math.max(1, searchConfig.perftDepth)));
  }

  if (mode !== 'perft' && searchConfig.restrictMoves && searchConfig.restrictMoves.trim()) {
    const cleanMoves = searchConfig.restrictMoves
      .trim()
      .split(/[\s,]+/)
      .map((v) => parseInt(v, 10))
      .filter((n) => Number.isFinite(n) && n >= 1);
    if (cleanMoves.length > 0) {
      parts.push('moves', ...cleanMoves.map(String));
    }
  }

  return parts.join(' ');
}

export function toXPerspectiveEval(scoreType, scoreValue) {
  if (scoreType === 'cb') {
    return { type: 'cb', value: scoreValue };
  }
  if (scoreType === 'win') {
    return { type: 'win', value: scoreValue };
  }
  if (scoreType === '-win') {
    return { type: '-win', value: scoreValue };
  }
  return { type: 'cb', value: 0 };
}

export function formatEvalLabel(evalX) {
  if (!evalX) return '0.00';
  if (evalX.type === 'win') return `W${evalX.value}`;
  if (evalX.type === '-win') return `-W${evalX.value}`;
  const val = evalX.value / 100;
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${val.toFixed(2)}`;
}
