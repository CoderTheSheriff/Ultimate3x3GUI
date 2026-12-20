import React, { useState } from 'react';
import { formatEvalLabel } from '../protocol/u3pParser';
import { applyMove, posToFlat, flatToPos } from '../protocol/utttn';
import { IconCopy, IconX, IconO, IconDraw } from './SvgIcons';

function formatNum(n) {
  if (!Number.isFinite(n)) return '0';
  if (n >= 1000000) return `${(n / 1000000).toFixed(2)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function MiniBoardPopover({ preview }) {
  if (!preview || !preview.state) return null;
  const { state, move, plyIndex, x, y } = preview;
  const { grid, cells, macroStates, targetMacro, winner, draw } = state;
  const { n, macrosPerLayer } = grid;
  const movePos = flatToPos(move, grid);
  const layer = movePos.layer;

  const left = Math.max(12, Math.min(x - 224, window.innerWidth - 228));
  const top = Math.max(12, Math.min(y - 116, window.innerHeight - 252));

  const macros = [];
  for (let lm = 1; lm <= macrosPerLayer; lm++) macros.push(lm);

  let subLabel = `${state.activePlayer.toUpperCase()} to move`;
  if (winner) subLabel = `${winner} wins`;
  else if (draw) subLabel = 'Draw';

  return (
    <div className="mini-board-popover" style={{ left: `${left}px`, top: `${top}px` }}>
      <div className="mini-board-head">
        <span className="mini-board-title">Move {move} (Ply {plyIndex + 1})</span>
        <span className="mini-board-sub">{subLabel}</span>
      </div>
      <div className="mini-board-grid" style={{ '--mini-n': n }}>
        {macros.map((localMacro) => {
          const globalMacro = (layer - 1) * macrosPerLayer + localMacro;
          const mState = macroStates[globalMacro - 1];
          const isForced = !winner && !draw && targetMacro === globalMacro;
          const subCells = [];
          for (let c = 1; c <= n * n; c++) subCells.push(c);

          return (
            <div
              key={globalMacro}
              className={[
                'mini-macro',
                mState === 'X' ? 'mini-macro-x' : '',
                mState === 'O' ? 'mini-macro-o' : '',
                mState === 'D' ? 'mini-macro-d' : '',
                isForced ? 'mini-macro-forced' : ''
              ].filter(Boolean).join(' ')}
              style={{ '--mini-cell-n': n }}
            >
              {subCells.map((cellPos) => {
                const flatIdx = posToFlat(layer, localMacro, cellPos, grid);
                const mark = cells[flatIdx - 1];
                const isHoveredMove = flatIdx === move;
                return (
                  <div
                    key={flatIdx}
                    className={`mini-cell ${isHoveredMove ? 'mini-cell-last' : ''}`}
                  >
                    {mark === 'X' && <IconX className="mini-svg mini-svg-x" strokeWidth={4} />}
                    {mark === 'O' && <IconO className="mini-svg mini-svg-o" strokeWidth={4} />}
                  </div>
                );
              })}
              {mState && (
                <div className={`mini-overlay mini-overlay-${mState.toLowerCase()}`}>
                  {mState === 'X' && <IconX className="mini-overlay-svg" strokeWidth={3.5} />}
                  {mState === 'O' && <IconO className="mini-overlay-svg" strokeWidth={3.5} />}
                  {mState === 'D' && <IconDraw className="mini-overlay-svg" />}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function GamePanel({
  searchStats,
  multiPvLines,
  pvBaseState,
  moveHistory,
  viewIndex,
  onSelectPly,
  currentUtttn,
  hashKey,
  onCopyText,
  lastNotice
}) {
  const [hoverPreview, setHoverPreview] = useState(null);

  const handleHoverMove = (e, moves, idx) => {
    if (!pvBaseState) return;
    let cur = pvBaseState;
    for (let k = 0; k <= idx; k++) {
      const res = applyMove(cur, moves[k]);
      if (!res.ok) return;
      cur = res.state;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setHoverPreview({
      state: cur,
      move: moves[idx],
      plyIndex: idx,
      x: rect.left,
      y: rect.top + rect.height / 2
    });
  };

  const rows = [];
  for (let i = 0; i < moveHistory.length; i += 2) {
    rows.push({
      moveNum: Math.floor(i / 2) + 1,
      xPly: i + 1,
      xMove: moveHistory[i],
      oPly: i + 2 <= moveHistory.length ? i + 2 : null,
      oMove: moveHistory[i + 1] || null
    });
  }

  return (
    <div className="panel-stack">
      <section className="card-block">
        <div className="section-head">
          <h3 className="section-title">Engine Search</h3>
          {searchStats.depth > 0 && (
            <span className="badge badge-neutral">
              Depth {searchStats.depth}{searchStats.actdepth ? `/${searchStats.actdepth}` : ''}
            </span>
          )}
        </div>

        <div className="stats-grid">
          <div className="stat-box">
            <span className="stat-label">Nodes</span>
            <span className="stat-value">{formatNum(searchStats.nodes)}</span>
          </div>
          <div className="stat-box">
            <span className="stat-label">NPS</span>
            <span className="stat-value">{formatNum(searchStats.nps)}</span>
          </div>
          <div className="stat-box">
            <span className="stat-label">Time</span>
            <span className="stat-value">{searchStats.time} ms</span>
          </div>
          <div className="stat-box">
            <span className="stat-label">Hash / TB</span>
            <span className="stat-value">{searchStats.usedhash} / {searchStats.tbhits}</span>
          </div>
        </div>

        <div className="pv-list" onMouseLeave={() => setHoverPreview(null)}>
          {multiPvLines.length === 0 ? (
            <div className="empty-hint">Run a search or play against an engine to view principal variations.</div>
          ) : (
            multiPvLines.map((line) => (
              <div key={line.multipv} className="pv-row">
                <span className="pv-rank">#{line.multipv}</span>
                <span className={`pv-score ${line.evalX.type === 'win' || (line.evalX.type === 'cb' && line.evalX.value >= 0) ? 'pv-score-x' : 'pv-score-o'}`}>
                  {formatEvalLabel(line.evalX)}
                </span>
                <div className="pv-moves-wrap">
                  {line.moves.map((mv, idx) => (
                    <span
                      key={`${line.multipv}-${idx}-${mv}`}
                      className="pv-move-token"
                      onMouseEnter={(e) => handleHoverMove(e, line.moves, idx)}
                      onMouseLeave={() => setHoverPreview(null)}
                    >
                      {mv}
                    </span>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="card-block card-grow">
        <div className="section-head">
          <h3 className="section-title">Move History</h3>
          <div className="inline-actions">
            <button
              type="button"
              className="btn-link"
              onClick={() => onCopyText(currentUtttn, 'UTTTN copied')}
              title="Copy current UTTTN"
            >
              <IconCopy className="btn-icon-sm" />
              <span>UTTTN</span>
            </button>
            <button
              type="button"
              className="btn-link"
              onClick={() => onCopyText(
                moveHistory.length ? `startplay place ${moveHistory.join(' ')}` : 'startplay',
                'Move sequence copied'
              )}
              title="Copy startplay place command"
            >
              <IconCopy className="btn-icon-sm" />
              <span>Moves</span>
            </button>
          </div>
        </div>

        <div className="moves-scroll">
          {rows.length === 0 ? (
            <div className="empty-hint">No moves played yet. Click any highlighted cell to begin.</div>
          ) : (
            <div className="moves-table">
              {rows.map((r) => (
                <div key={r.moveNum} className="move-row">
                  <span className="move-num">{r.moveNum}.</span>
                  <button
                    type="button"
                    className={`move-cell ${viewIndex === r.xPly ? 'move-cell-active' : ''}`}
                    onClick={() => onSelectPly(r.xPly)}
                  >
                    {r.xMove}
                  </button>
                  {r.oMove !== null ? (
                    <button
                      type="button"
                      className={`move-cell ${viewIndex === r.oPly ? 'move-cell-active' : ''}`}
                      onClick={() => onSelectPly(r.oPly)}
                    >
                      {r.oMove}
                    </button>
                  ) : (
                    <span className="move-cell-empty" />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="utttn-strip">
          <span className="utttn-code" title={currentUtttn}>{currentUtttn}</span>
          {hashKey && <span className="hash-tag">Key: {hashKey}</span>}
        </div>
        {lastNotice && <div className="notice-banner">{lastNotice}</div>}
      </section>

      <MiniBoardPopover preview={hoverPreview} />
    </div>
  );
}
