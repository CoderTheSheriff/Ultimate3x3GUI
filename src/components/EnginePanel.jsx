import React, { useState } from 'react';
import { IconUpload, IconFolder, IconRefresh, IconPlay } from './SvgIcons';

export default function EnginePanel({
  engines,
  activeSlot,
  onSelectSlot,
  onImportEngine,
  onLoadDemoEngine,
  onDisconnectEngine,
  onRefreshOptions,
  onUpdateOption,
  onPickOptionPath,
  onRunBench,
  benchResult
}) {
  const [benchDepth, setBenchDepth] = useState(4);
  const eng = engines[activeSlot];

  return (
    <div className="panel-stack">
      <section className="card-block">
        <div className="section-head">
          <h3 className="section-title">Engine Slots</h3>
          <div className="segmented-control">
            <button
              type="button"
              className={`seg-btn ${activeSlot === 'A' ? 'seg-btn-active' : ''}`}
              onClick={() => onSelectSlot('A')}
            >
              Engine A {engines.A.connected ? '(On)' : ''}
            </button>
            <button
              type="button"
              className={`seg-btn ${activeSlot === 'B' ? 'seg-btn-active' : ''}`}
              onClick={() => onSelectSlot('B')}
            >
              Engine B {engines.B.connected ? '(On)' : ''}
            </button>
          </div>
        </div>

        <div className="engine-meta-card">
          <div className="engine-meta-top">
            <div className="engine-meta-names">
              <span className="engine-name">
                {eng.connected ? (eng.name || 'Unnamed U3P Engine') : 'No engine loaded'}
              </span>
              {eng.version && <span className="badge badge-blue">{/^\d/.test(eng.version) ? `v${eng.version}` : eng.version}</span>}
            </div>
            <span className={`status-dot ${eng.connected ? 'status-dot-on' : 'status-dot-off'}`} />
          </div>
          {eng.author && <div className="engine-meta-line">Author: {eng.author}</div>}
          {eng.desc && <div className="engine-meta-line">{eng.desc}</div>}
          {eng.filePath && <div className="engine-path" title={eng.filePath}>{eng.filePath}</div>}
        </div>

        <div className="button-row">
          <button
            type="button"
            className="btn btn-primary btn-flex"
            onClick={() => onImportEngine(activeSlot)}
          >
            <IconUpload className="btn-icon" />
            <span>Import .exe / .bat / Script</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onLoadDemoEngine(activeSlot)}
            title="Load built-in U3P v1.0.0 demo engine"
          >
            Demo
          </button>
          {eng.connected && (
            <button
              type="button"
              className="btn btn-danger-soft"
              onClick={() => onDisconnectEngine(activeSlot)}
            >
              Unload
            </button>
          )}
        </div>
      </section>

      <section className="card-block card-grow">
        <div className="section-head">
          <h3 className="section-title">Options (listopt)</h3>
          <button
            type="button"
            className="btn-link"
            disabled={!eng.connected}
            onClick={() => onRefreshOptions(activeSlot)}
            title="Re-query listopt"
          >
            <IconRefresh className="btn-icon-sm" />
            <span>Detect</span>
          </button>
        </div>

        <div className="options-scroll">
          {!eng.connected ? (
            <div className="empty-hint">Import a U3P engine to automatically detect options via listopt.</div>
          ) : eng.options.length === 0 ? (
            <div className="empty-hint">No options reported by this engine yet.</div>
          ) : (
            <div className="options-list">
              {eng.options.map((opt) => (
                <div key={opt.name} className="option-row">
                  <div className="option-label-col">
                    <span className="option-name">{opt.name}</span>
                    {opt.type === 'int' && (
                      <span className="option-sub">min {opt.min} / max {opt.max}</span>
                    )}
                  </div>

                  <div className="option-control-col">
                    {opt.type === 'int' && (
                      <input
                        type="number"
                        className="text-input input-sm"
                        value={opt.value}
                        min={opt.min}
                        max={opt.max}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (Number.isFinite(v)) onUpdateOption(activeSlot, opt, v);
                        }}
                      />
                    )}

                    {opt.type === 'list' && (
                      <select
                        className="select-input input-sm"
                        value={opt.value}
                        onChange={(e) => onUpdateOption(activeSlot, opt, e.target.value)}
                      >
                        {opt.choices.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    )}

                    {opt.type === 'bool' && (
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={Boolean(opt.value)}
                          onChange={(e) => onUpdateOption(activeSlot, opt, e.target.checked)}
                        />
                        <span className="switch-track" />
                      </label>
                    )}

                    {opt.type === 'path' && (
                      <div className="path-input-group">
                        <input
                          type="text"
                          className="text-input input-sm"
                          value={opt.value}
                          placeholder="<empty>"
                          onChange={(e) => onUpdateOption(activeSlot, opt, e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn-icon-only"
                          onClick={() => onPickOptionPath(activeSlot, opt)}
                          title="Browse path"
                        >
                          <IconFolder className="btn-icon-sm" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="card-block">
        <div className="section-head">
          <h3 className="section-title">Benchmark (bench)</h3>
          <div className="inline-actions">
            <input
              type="number"
              className="text-input input-xs"
              min={1}
              max={20}
              value={benchDepth}
              onChange={(e) => setBenchDepth(parseInt(e.target.value, 10) || 4)}
              aria-label="Benchmark depth"
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!eng.connected}
              onClick={() => onRunBench(activeSlot, benchDepth)}
            >
              <IconPlay className="btn-icon-sm" />
              <span>Run</span>
            </button>
          </div>
        </div>
        {benchResult && (
          <div className="bench-summary">
            <span>Time: <strong>{benchResult.time ?? '-'} ms</strong></span>
            <span>Nodes: <strong>{benchResult.nodes ?? '-'}</strong></span>
            <span>NPS: <strong>{benchResult.nps ?? '-'}</strong></span>
          </div>
        )}
      </section>
    </div>
  );
}
