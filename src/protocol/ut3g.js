export function formatTodayUt3gDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}.${m}.${d}`;
}

export function createDefaultUt3gMeta() {
  return {
    event: '?',
    site: '?',
    date: formatTodayUt3gDate(),
    round: '?',
    x: '',
    o: '',
    xElo: '',
    oElo: '',
    result: ''
  };
}

function escapeTagValue(val) {
  return String(val ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function sanitizeComment(text) {
  return String(text || '').replace(/[{}]/g, '').trim();
}

export function serializeUt3g({
  meta,
  xDisplayName,
  oDisplayName,
  computedResult,
  moves,
  moveComments = {},
  postComment = '',
  gridSpec = '3x3',
  baseUtttn = null
}) {
  const eventVal = (meta.event || '?').trim() || '?';
  const siteVal = (meta.site || '?').trim() || '?';
  const dateVal = (meta.date || formatTodayUt3gDate()).trim() || formatTodayUt3gDate();
  const roundVal = (meta.round || '?').trim() || '?';
  const xName = (meta.x || xDisplayName || 'X').trim();
  const oName = (meta.o || oDisplayName || 'O').trim();
  const resultVal = (meta.result || computedResult || '*').trim() || '*';

  const lines = [
    `[Event "${escapeTagValue(eventVal)}"]`,
    `[Site "${escapeTagValue(siteVal)}"]`,
    `[Date "${escapeTagValue(dateVal)}"]`,
    `[Round "${escapeTagValue(roundVal)}"]`,
    `[X "${escapeTagValue(xName)}"]`,
    `[O "${escapeTagValue(oName)}"]`,
    `[Result "${escapeTagValue(resultVal)}"]`
  ];

  if (meta.xElo && String(meta.xElo).trim()) {
    lines.push(`[XElo "${escapeTagValue(String(meta.xElo).trim())}"]`);
  }
  if (meta.oElo && String(meta.oElo).trim()) {
    lines.push(`[OElo "${escapeTagValue(String(meta.oElo).trim())}"]`);
  }
  if (gridSpec && gridSpec !== '3x3') {
    lines.push(`[Grid "${escapeTagValue(gridSpec)}"]`);
  }
  if (baseUtttn) {
    lines.push(`[UTTTN "${escapeTagValue(baseUtttn)}"]`);
  }

  const tokens = [];
  for (let i = 0; i < moves.length; i++) {
    if (i % 2 === 0) {
      tokens.push(`${Math.floor(i / 2) + 1}.`);
    }
    tokens.push(String(moves[i]));
    const c = sanitizeComment(moveComments[i + 1]);
    if (c) {
      tokens.push(`{ ${c} }`);
    }
  }

  const endComment = sanitizeComment(postComment);
  if (endComment) {
    tokens.push(`{ ${endComment} }`);
  }

  tokens.push(resultVal);

  return `${lines.join('\n')}\n\n${tokens.join(' ')}\n`;
}

export function parseUt3g(text) {
  const raw = String(text || '').replace(/\r\n/g, '\n');
  const meta = createDefaultUt3gMeta();
  let gridSpec = '3x3';
  let baseUtttn = null;

  const tagRegex = /^\s*\[([A-Za-z0-9_]+)\s+"((?:\\.|[^"\\])*)"\]\s*$/;
  const lines = raw.split('\n');
  const bodyLines = [];

  for (const line of lines) {
    const m = line.match(tagRegex);
    if (m) {
      const key = m[1].toLowerCase();
      const val = m[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      if (key === 'event') meta.event = val;
      else if (key === 'site') meta.site = val;
      else if (key === 'date') meta.date = val;
      else if (key === 'round') meta.round = val;
      else if (key === 'x') meta.x = val;
      else if (key === 'o') meta.o = val;
      else if (key === 'xelo') meta.xElo = val;
      else if (key === 'oelo') meta.oElo = val;
      else if (key === 'result') meta.result = val;
      else if (key === 'grid') gridSpec = val;
      else if (key === 'utttn') baseUtttn = val;
    } else {
      bodyLines.push(line);
    }
  }

  const body = bodyLines.join(' ').trim();
  const moves = [];
  const moveComments = {};
  let postComment = '';
  let parsedResult = meta.result || '*';

  const tokenRegex = /\{([^}]*)\}|(1-0|0-1|1\/2-1\/2|\*)|(\d+\.+)|(\d+)/g;
  let match;
  let lastCommentTarget = 0;

  while ((match = tokenRegex.exec(body)) !== null) {
    if (match[1] !== undefined) {
      const commentText = match[1].trim();
      if (commentText) {
        if (moves.length > 0 && lastCommentTarget === moves.length) {
          moveComments[moves.length] = moveComments[moves.length]
            ? `${moveComments[moves.length]} ${commentText}`
            : commentText;
        } else {
          postComment = postComment ? `${postComment} ${commentText}` : commentText;
        }
      }
    } else if (match[2] !== undefined) {
      parsedResult = match[2];
    } else if (match[3] !== undefined) {
      continue;
    } else if (match[4] !== undefined) {
      const num = parseInt(match[4], 10);
      if (Number.isFinite(num) && num >= 1) {
        moves.push(num);
        lastCommentTarget = moves.length;
      }
    }
  }

  if (!meta.result && parsedResult) {
    meta.result = parsedResult;
  }

  return {
    ok: true,
    meta,
    moves,
    moveComments,
    postComment,
    gridSpec,
    baseUtttn
  };
}
