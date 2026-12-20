import React, { useState, useEffect } from 'react';
import { parseUTTTN } from '../protocol/utttn';

const PRESETS = [
  { label: '3x3 Start', utttn: '9/9/9/9/9/9/9/9/9 x - 1' },
  { label: '3x3 Center X', utttn: '9/9/9/9/4X4/9/9/9/9 o 5 1' },
  { label: '3x3 Mid-Game', utttn: '9/3X3O1/9/4OX3/1O2X4/3X5/9/1O7/9 x - 5' },
  { label: '4x4 Empty', utttn: '16/16/16/16/16/16/16/16/16/16/16/16/16/16/16/16 x - 1' },
  { label: '3x3x3 Empty', utttn: '9/9/9/9/9/9/9/9/9|9/9/9/9/9/9/9/9/9|9/9/9/9/9/9/9/9/9 x - 1' }
];

export default function PositionPanel({
  currentUtttn,
  grid,
  onLoadUtttn,
  onLoadMoveSequence,
  editorMode,
  onToggleEditorMode,
  editorBrush,
  onChangeBrush,
  editorMeta,
  onChangeEditorMeta,
  onApplyEditorPosition,
  onClearBoard
}) {
  const [utttnInput, setUtttnInput] = useState(currentUtttn);
  const [seqInput, setSeqInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setUtttnInput(currentUtttn);
  }, [currentUtttn]);

  const handleLoadUtttn = () => {
    const parsed = parseUTTTN(utttnInput);
    if (!parsed.ok) {
      setErrorMsg(parsed.error);
      return;
    }
    setErrorMsg('');
    onLoadUtttn(utttnInput.trim());
  };

  const handleLoadSeq = () => {
    const nums = seqInput
      .trim()
      .replace(/^startplay\s+place\s+/i, '')
      .split(/[\s,]+/)
      .map((s) => parseInt(s, 10))
      .filter((n) => Number.isFinite(n));
    if (nums.length === 0) {
      setErrorMsg('Enter one or more 1-based flat cell indices.');
      return;
    }
    setErrorMsg('');
    const err = onLoadMoveSequence(nums);
    if (err) setErrorMsg(err);
  };

  return (
    <div className="panel-stack">
      <section className="card-block">
        <div className="section-head">
          <h3 className="section-title">Custom UTTTN Position</h3>
        </div>

        <div className="preset-row">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className="chip-btn"
              onClick={() => {
                setUtttnInput(p.utttn);
                setErrorMsg('');
                onLoadUtttn(p.utttn);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="utttn-box">UTTTN String</label>
          <textarea
            id="utttn-box"
            className="textarea-input"
            rows={2}
            value={utttnInput}
            onChange={(e) => setUtttnInput(e.target.value)}
            spellCheck={false}
          />
        </div>

        <button type="button" className="btn btn-primary" onClick={handleLoadUtttn}>
          Load UTTTN (startplay utttn)
        </button>

        <div className="form-group">
          <label className="form-label" htmlFor="seq-box">Move Sequence (startplay place)</label>
          <div className="form-row-split">
            <input
              id="seq-box"
              type="text"
              className="text-input form-grow"
              placeholder="e.g. 41 32 13 38 33 17 49 65"
              value={seqInput}
              onChange={(e) => setSeqInput(e.target.value)}
            />
            <button type="button" className="btn btn-secondary" onClick={handleLoadSeq}>
              Apply
            </button>
          </div>
        </div>

        {errorMsg && <div className="error-banner">{errorMsg}</div>}
      </section>

      <section className="card-block">
        <div className="section-head">
          <h3 className="section-title">Board Editor</h3>
          <label className="switch">
            <input
              type="checkbox"
              checked={editorMode}
              onChange={(e) => onToggleEditorMode(e.target.checked)}
            />
            <span className="switch-track" />
          </label>
        </div>

        {editorMode ? (
          <div className="editor-controls">
            <div className="segmented-control">
              <button
                type="button"
                className={`seg-btn ${editorBrush === 'X' ? 'seg-btn-active-x' : ''}`}
                onClick={() => onChangeBrush('X')}
              >
                Place X
              </button>
              <button
                type="button"
                className={`seg-btn ${editorBrush === 'O' ? 'seg-btn-active-o' : ''}`}
                onClick={() => onChangeBrush('O')}
              >
                Place O
              </button>
              <button
                type="button"
                className={`seg-btn ${editorBrush === '' ? 'seg-btn-active' : ''}`}
                onClick={() => onChangeBrush('')}
              >
                Erase
              </button>
            </div>

            <div className="form-grid-3">
              <div className="form-group">
                <label className="form-label">Turn</label>
                <select
                  className="select-input"
                  value={editorMeta.activePlayer}
                  onChange={(e) => onChangeEditorMeta({ ...editorMeta, activePlayer: e.target.value })}
                >
                  <option value="x">X</option>
                  <option value="o">O</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Target</label>
                <select
                  className="select-input"
                  value={editorMeta.targetMacro === null ? '-' : String(editorMeta.targetMacro)}
                  onChange={(e) => onChangeEditorMeta({
                    ...editorMeta,
                    targetMacro: e.target.value === '-' ? null : parseInt(e.target.value, 10)
                  })}
                >
                  <option value="-">- (Free)</option>
                  {Array.from({ length: grid.totalMacros }, (_, idx) => (
                    <option key={idx + 1} value={String(idx + 1)}>#{idx + 1}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Move #</label>
                <input
                  type="number"
                  className="text-input"
                  min={1}
                  value={editorMeta.fullmove}
                  onChange={(e) => onChangeEditorMeta({
                    ...editorMeta,
                    fullmove: Math.max(1, parseInt(e.target.value, 10) || 1)
                  })}
                />
              </div>
            </div>

            <div className="button-row">
              <button type="button" className="btn btn-primary btn-flex" onClick={onApplyEditorPosition}>
                Sync Edited Board
              </button>
              <button type="button" className="btn btn-secondary" onClick={onClearBoard}>
                Clear
              </button>
            </div>
          </div>
        ) : (
          <div className="empty-hint">Enable Board Editor to paint custom X/O positions directly on the board.</div>
        )}
      </section>
    </div>
  );
}
