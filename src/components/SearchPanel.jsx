import React from 'react';
import { IconPlay, IconStop } from './SvgIcons';

const CLOCK_PRESETS = [
  { label: '1+0', baseMs: 60000, incMs: 0, mtg: 0 },
  { label: '3+2', baseMs: 180000, incMs: 2000, mtg: 0 },
  { label: '5+0', baseMs: 300000, incMs: 0, mtg: 0 },
  { label: '10+5', baseMs: 600000, incMs: 5000, mtg: 0 },
  { label: '6s+0.15 (40)', baseMs: 6000, incMs: 150, mtg: 40 }
];

export default function SearchPanel({
  searchConfig,
  onChangeConfig,
  onApplyClockPreset,
  onResetClocks,
  onStartSearch,
  onHaltSearch,
  isSearching,
  engineReady
}) {
  const update = (patch) => onChangeConfig({ ...searchConfig, ...patch });

  return (
    <div className="panel-stack">
      <section className="card-block">
        <div className="section-head">
          <h3 className="section-title">Search Limit Mode (srch)</h3>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="srch-mode">Control Type</label>
          <select
            id="srch-mode"
            className="select-input"
            value={searchConfig.mode}
            onChange={(e) => update({ mode: e.target.value })}
          >
            <option value="clock">Game Clocks (xtime / otime / inc / mtg)</option>
            <option value="movetime">Fixed Move Time (movetime)</option>
            <option value="depth">Fixed Depth (depth)</option>
            <option value="nodes">Fixed Nodes (nodes)</option>
            <option value="win">Forced Win Search (win)</option>
            <option value="infinite">Infinite Analysis (infinite)</option>
            <option value="perft">Perft Test (perft)</option>
          </select>
        </div>

        {searchConfig.mode === 'clock' && (
          <>
            <div className="preset-row">
              {CLOCK_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="chip-btn"
                  onClick={() => onApplyClockPreset(p.baseMs, p.incMs, p.mtg)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="form-grid-2">
              <div className="form-group">
                <label className="form-label">X Time (ms)</label>
                <input
                  type="number"
                  className="text-input"
                  min={100}
                  step={1000}
                  value={searchConfig.xtime}
                  onChange={(e) => update({ xtime: Math.max(100, parseInt(e.target.value, 10) || 1000) })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">O Time (ms)</label>
                <input
                  type="number"
                  className="text-input"
                  min={100}
                  step={1000}
                  value={searchConfig.otime}
                  onChange={(e) => update({ otime: Math.max(100, parseInt(e.target.value, 10) || 1000) })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">X Increment (ms)</label>
                <input
                  type="number"
                  className="text-input"
                  min={0}
                  step={100}
                  value={searchConfig.xinc}
                  onChange={(e) => update({ xinc: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">O Increment (ms)</label>
                <input
                  type="number"
                  className="text-input"
                  min={0}
                  step={100}
                  value={searchConfig.oinc}
                  onChange={(e) => update({ oinc: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                />
              </div>
            </div>

            <div className="form-row-split">
              <div className="form-group form-grow">
                <label className="form-label">Moves to Go (mtg, 0 = sudden death)</label>
                <input
                  type="number"
                  className="text-input"
                  min={0}
                  value={searchConfig.mtg}
                  onChange={(e) => update({ mtg: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                />
              </div>
              <button type="button" className="btn btn-secondary align-end" onClick={onResetClocks}>
                Reset Clocks
              </button>
            </div>
          </>
        )}

        {searchConfig.mode === 'movetime' && (
          <div className="form-group">
            <label className="form-label">Move Time (ms)</label>
            <input
              type="number"
              className="text-input"
              min={50}
              step={100}
              value={searchConfig.movetime}
              onChange={(e) => update({ movetime: Math.max(50, parseInt(e.target.value, 10) || 1000) })}
            />
          </div>
        )}

        {searchConfig.mode === 'depth' && (
          <div className="form-group">
            <label className="form-label">Search Depth (plies)</label>
            <input
              type="number"
              className="text-input"
              min={1}
              max={81}
              value={searchConfig.depth}
              onChange={(e) => update({ depth: Math.max(1, parseInt(e.target.value, 10) || 6) })}
            />
          </div>
        )}

        {searchConfig.mode === 'nodes' && (
          <div className="form-group">
            <label className="form-label">Max Nodes</label>
            <input
              type="number"
              className="text-input"
              min={100}
              step={10000}
              value={searchConfig.nodes}
              onChange={(e) => update({ nodes: Math.max(100, parseInt(e.target.value, 10) || 100000) })}
            />
          </div>
        )}

        {searchConfig.mode === 'win' && (
          <div className="form-group">
            <label className="form-label">Forced Win in Full Moves (win)</label>
            <input
              type="number"
              className="text-input"
              min={1}
              max={41}
              value={searchConfig.winMoves}
              onChange={(e) => update({ winMoves: Math.max(1, parseInt(e.target.value, 10) || 5) })}
            />
          </div>
        )}

        {searchConfig.mode === 'perft' && (
          <div className="form-group">
            <label className="form-label">Perft Depth</label>
            <input
              type="number"
              className="text-input"
              min={1}
              max={10}
              value={searchConfig.perftDepth}
              onChange={(e) => update({ perftDepth: Math.max(1, parseInt(e.target.value, 10) || 1) })}
            />
          </div>
        )}

        {searchConfig.mode !== 'perft' && (
          <div className="form-group">
            <label className="form-label">Restrict Root Moves (optional space-separated indices)</label>
            <input
              type="text"
              className="text-input"
              placeholder="e.g. 41 33 17"
              value={searchConfig.restrictMoves}
              onChange={(e) => update({ restrictMoves: e.target.value })}
            />
          </div>
        )}

        <div className="button-row">
          <button
            type="button"
            className="btn btn-primary btn-flex"
            disabled={!engineReady || isSearching}
            onClick={onStartSearch}
          >
            <IconPlay className="btn-icon" />
            <span>Start Search</span>
          </button>
          <button
            type="button"
            className="btn btn-danger-soft"
            disabled={!isSearching}
            onClick={onHaltSearch}
          >
            <IconStop className="btn-icon" />
            <span>Halt</span>
          </button>
        </div>
      </section>
    </div>
  );
}
