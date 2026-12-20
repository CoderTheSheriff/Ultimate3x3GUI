import React from 'react';
import { posToFlat } from '../protocol/utttn';
import { IconX, IconO, IconDraw } from './SvgIcons';

export default function Board({
  state,
  legalMovesSet,
  lastMove,
  bestMove,
  predMove,
  activeLayer,
  onSelectLayer,
  showCoords,
  showHints,
  editorMode,
  disabled,
  onCellClick
}) {
  const { grid, cells, macroStates, targetMacro, winner, draw } = state;
  const { n, layers, macrosPerLayer } = grid;
  const isFreeMove = !winner && !draw && targetMacro === null;

  const macroIndices = [];
  for (let lm = 1; lm <= macrosPerLayer; lm++) {
    macroIndices.push(lm);
  }

  return (
    <div className="board-column">
      {layers > 1 && (
        <div className="layer-bar">
          {Array.from({ length: layers }, (_, idx) => {
            const layerNum = idx + 1;
            const startM = idx * macrosPerLayer + 1;
            const endM = startM + macrosPerLayer - 1;
            const hasTarget = targetMacro !== null && targetMacro >= startM && targetMacro <= endM;
            return (
              <button
                key={layerNum}
                type="button"
                className={`layer-tab ${activeLayer === layerNum ? 'layer-tab-active' : ''} ${hasTarget ? 'layer-tab-target' : ''}`}
                onClick={() => onSelectLayer(layerNum)}
              >
                Layer {layerNum}
                {hasTarget && <span className="layer-target-dot" />}
              </button>
            );
          })}
        </div>
      )}

      <div
        className={`board-frame board-size-${n}`}
        style={{ '--macro-n': n }}
      >
        {macroIndices.map((localMacro) => {
          const globalMacro = (activeLayer - 1) * macrosPerLayer + localMacro;
          const mState = macroStates[globalMacro - 1];
          const isTarget = !editorMode && !winner && !draw && (targetMacro === globalMacro || (isFreeMove && !mState));
          const isForced = !editorMode && !winner && !draw && targetMacro === globalMacro;

          const subCells = [];
          for (let c = 1; c <= n * n; c++) {
            subCells.push(c);
          }

          return (
            <div
              key={globalMacro}
              className={[
                'macro-board',
                mState === 'X' ? 'macro-won-x' : '',
                mState === 'O' ? 'macro-won-o' : '',
                mState === 'D' ? 'macro-drawn' : '',
                isForced ? 'macro-forced' : isTarget ? 'macro-open' : ''
              ].filter(Boolean).join(' ')}
              style={{ '--cell-n': n }}
            >
              {subCells.map((cellPos) => {
                const flatIdx = posToFlat(activeLayer, localMacro, cellPos, grid);
                const mark = cells[flatIdx - 1];
                const isLegal = editorMode ? true : (!disabled && legalMovesSet.has(flatIdx));
                const isLast = lastMove === flatIdx;
                const isBest = showHints && bestMove === flatIdx && !mark;
                const isPred = showHints && predMove === flatIdx && !mark && !isBest;

                return (
                  <button
                    key={flatIdx}
                    type="button"
                    className={[
                      'cell-btn',
                      isLegal ? 'cell-legal' : 'cell-locked',
                      isLast ? 'cell-last' : '',
                      isBest ? 'cell-best' : '',
                      isPred ? 'cell-pred' : '',
                      mark === 'X' ? 'cell-has-x' : mark === 'O' ? 'cell-has-o' : ''
                    ].filter(Boolean).join(' ')}
                    onClick={() => isLegal && onCellClick(flatIdx)}
                    aria-label={`Cell ${flatIdx}${mark ? ` ${mark}` : ''}`}
                    title={`Cell ${flatIdx} (Macro ${globalMacro}, Slot ${cellPos})`}
                  >
                    {showCoords && <span className="cell-coord">{flatIdx}</span>}
                    {mark === 'X' && <IconX className="cell-svg cell-svg-x" />}
                    {mark === 'O' && <IconO className="cell-svg cell-svg-o" />}
                    {isBest && <span className="cell-hint-dot cell-hint-best" />}
                    {isPred && <span className="cell-hint-dot cell-hint-pred" />}
                  </button>
                );
              })}

              {mState && (
                <div className={`macro-overlay macro-overlay-${mState.toLowerCase()}`}>
                  {mState === 'X' && <IconX className="macro-overlay-svg" strokeWidth={2.8} />}
                  {mState === 'O' && <IconO className="macro-overlay-svg" strokeWidth={2.8} />}
                  {mState === 'D' && <IconDraw className="macro-overlay-svg" />}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
