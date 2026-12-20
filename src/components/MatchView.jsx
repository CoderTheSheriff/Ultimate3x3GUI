import React, { useState, useEffect } from 'react';
import { IconPlay, IconStop, IconUpload } from './SvgIcons';

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '0s';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

function formatSigned(val, digits = 1) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(digits)}`;
}

function formatBaseName(filePath) {
  if (!filePath) return '';
  return String(filePath).split(/[\\/]/).pop() || filePath;
}

function statusMeta(status, stopReason) {
  if (status === 'running') return { label: 'Running', cls: 'match-badge-running' };
  if (status === 'paused') return { label: 'Paused', cls: 'match-badge-paused' };
  if (stopReason === 'sprt_H1') return { label: 'SPRT Passed (H1)', cls: 'match-badge-pass' };
  if (stopReason === 'sprt_H0') return { label: 'SPRT Rejected (H0)', cls: 'match-badge-fail' };
  if (status === 'completed') return { label: 'Completed', cls: 'match-badge-pass' };
  if (status === 'stopped') return { label: 'Stopped', cls: 'match-badge-stopped' };
  return { label: 'Ready', cls: 'match-badge-idle' };
}

export default function MatchView({
  engines,
  gridChoices,
  matchState,
  onInspectGame,
  onNotify
}) {
  const [cpuCount, setCpuCount] = useState(4);
  const [setupTab, setSetupTab] = useState('match');
  const [dashTab, setDashTab] = useState('workers');
  const [errorMsg, setErrorMsg] = useState('');

  const [config, setConfig] = useState({
    eventName: 'Ultimate3x3GUI Match',
    gridSpec: '3x3',
    totalGames: 1000,
    concurrency: 4,
    swapSides: true,
    baseElo: '',
    maxPlies: 90,
    outputUt3gPath: '',
    engineA: {
      name: 'Engine A',
      filePath: '',
      optionsText: ''
    },
    engineB: {
      name: 'Engine B',
      filePath: '',
      optionsText: ''
    },
    timeControl: {
      mode: 'movetime',
      baseMs: 10000,
      incMs: 100,
      marginMs: 150,
      movetimeMs: 50,
      depth: 4,
      nodes: 10000
    },
    opening: {
      mode: 'random',
      order: 'random',
      randomPlies: 4,
      bookPlies: 6,
      seed: 1,
      filePath: '',
      bookCount: 0,
      bookSkipped: 0
    },
    sprt: {
      enabled: false,
      model: 'pentanomial',
      elo0: 0,
      elo1: 10,
      alpha: 0.05,
      beta: 0.05
    },
    adjudication: {
      drawEnabled: false,
      drawMoveNumber: 30,
      drawCount: 6,
      drawScore: 15,
      resignEnabled: false,
      resignCount: 4,
      resignScore: 600
    }
  });

  useEffect(() => {
    if (!window.u3pBridge?.getCpuCount) return;
    window.u3pBridge.getCpuCount().then((n) => {
      const detected = Math.max(1, Number(n) || 4);
      setCpuCount(detected);
      setConfig((prev) => ({
        ...prev,
        concurrency: Math.min(detected, Math.max(1, Math.floor(detected / 2) || 1))
      }));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    setConfig((prev) => {
      let next = prev;
      if (!prev.engineA.filePath && engines?.A?.filePath) {
        next = {
          ...next,
          engineA: {
            ...next.engineA,
            filePath: engines.A.filePath,
            name: engines.A.name || formatBaseName(engines.A.filePath)
          }
        };
      }
      if (!prev.engineB.filePath && engines?.B?.filePath) {
        next = {
          ...next,
          engineB: {
            ...next.engineB,
            filePath: engines.B.filePath,
            name: engines.B.name || formatBaseName(engines.B.filePath)
          }
        };
      }
      return next;
    });
  }, [engines?.A?.filePath, engines?.A?.name, engines?.B?.filePath, engines?.B?.name]);

  const status = matchState?.status || 'idle';
  const isLocked = status === 'running' || status === 'paused';
  const stats = matchState?.stats;
  const completedGames = matchState?.completedGames || 0;
  const totalGames = matchState?.totalGames || config.totalGames;
  const wins = stats?.wins || 0;
  const draws = stats?.draws || 0;
  const losses = stats?.losses || 0;
  const penta = stats?.penta || { ww: 0, wd: 0, wl: 0, dd: 0, ld: 0, ll: 0 };
  const terms = matchState?.terminations || { normal: 0, timeout: 0, illegal: 0, crash: 0, adjudicated: 0, maxPlies: 0 };
  const workers = matchState?.workers || [];
  const recentGames = matchState?.recentGames || [];
  const sprt = stats?.sprt;
  const bayes = stats?.bayes;
  const standard = stats?.standard;
  const pentaStats = stats?.pentanomial;

  const badge = statusMeta(status, matchState?.stopReason);

  const pickEngineFor = async (key) => {
    if (!window.u3pBridge?.pickEngine) return;
    const fp = await window.u3pBridge.pickEngine();
    if (!fp) return;
    setConfig((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        filePath: fp,
        name: formatBaseName(fp)
      }
    }));
  };

  const useDemoFor = async (key) => {
    if (!window.u3pBridge?.getBuiltinDemoPath) return;
    const fp = await window.u3pBridge.getBuiltinDemoPath();
    if (!fp) return;
    setConfig((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        filePath: fp,
        name: key === 'engineA' ? 'Demo Engine A' : 'Demo Engine B'
      }
    }));
  };

  const useLoadedSlot = (key, slot) => {
    const eng = engines?.[slot];
    if (!eng?.filePath) {
      setErrorMsg(`Slot ${slot} does not have an engine loaded yet.`);
      return;
    }
    setErrorMsg('');
    setConfig((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        filePath: eng.filePath,
        name: eng.name || formatBaseName(eng.filePath)
      }
    }));
  };

  const handlePickBook = async () => {
    if (!window.u3pBridge?.pickOpeningBook) return;
    const res = await window.u3pBridge.pickOpeningBook(config.gridSpec, config.opening.bookPlies);
    if (!res || res.canceled) return;
    if (!res.ok) {
      setErrorMsg(res.error || 'Failed to read opening book.');
      return;
    }
    setErrorMsg('');
    setConfig((prev) => ({
      ...prev,
      opening: {
        ...prev.opening,
        mode: 'book',
        filePath: res.filePath,
        bookCount: res.count,
        bookSkipped: res.skipped
      }
    }));
  };

  const handlePickOutput = async () => {
    if (!window.u3pBridge?.pickMatchOutput) return;
    const fp = await window.u3pBridge.pickMatchOutput();
    if (!fp) return;
    setConfig((prev) => ({ ...prev, outputUt3gPath: fp }));
  };

  const handleStart = async () => {
    setErrorMsg('');
    if (!window.u3pBridge?.startMatch) return;
    const res = await window.u3pBridge.startMatch(config);
    if (!res?.ok) {
      setErrorMsg(res?.error || 'Could not start match.');
    } else if (onNotify) {
      onNotify('Tournament match started');
    }
  };

  const handlePause = async () => {
    if (window.u3pBridge?.pauseMatch) await window.u3pBridge.pauseMatch();
  };

  const handleResume = async () => {
    if (window.u3pBridge?.resumeMatch) await window.u3pBridge.resumeMatch();
  };

  const handleStop = async () => {
    if (window.u3pBridge?.stopMatch) await window.u3pBridge.stopMatch();
  };

  const handleReset = async () => {
    setErrorMsg('');
    if (window.u3pBridge?.resetMatch) await window.u3pBridge.resetMatch();
  };

  const handleExportSummary = async (ext) => {
    if (!window.u3pBridge?.saveMatchSummary || !matchState) return;
    let content = '';
    if (ext === 'csv') {
      const headers = ['Game', 'X', 'O', 'Result', 'ScoreA', 'Termination', 'Plies', 'DurationMs', 'Opening'];
      const rows = recentGames.map((g) => [
        g.gameNumber,
        `"${String(g.xName).replace(/"/g, '""')}"`,
        `"${String(g.oName).replace(/"/g, '""')}"`,
        g.resultStr,
        g.scoreA,
        g.termination,
        g.plies,
        g.durationMs,
        g.openingIndex
      ].join(','));
      content = [headers.join(','), ...rows].join('\n');
    } else {
      content = JSON.stringify({
        eventName: config.eventName,
        engineA: config.engineA.name,
        engineB: config.engineB.name,
        gridSpec: config.gridSpec,
        baseElo: config.baseElo || null,
        completedGames,
        totalGames,
        status,
        stopReason: matchState.stopReason,
        stats,
        terminations: terms
      }, null, 2);
    }
    const res = await window.u3pBridge.saveMatchSummary(content, `match_summary.${ext}`, ext);
    if (res?.ok && onNotify) {
      onNotify(`Saved ${formatBaseName(res.filePath)}`);
    }
  };

  const pctComplete = totalGames > 0 ? Math.min(100, (completedGames / totalGames) * 100) : 0;
  const winPct = completedGames > 0 ? (wins / completedGames) * 100 : 0;
  const drawPct = completedGames > 0 ? (draws / completedGames) * 100 : 0;
  const lossPct = completedGames > 0 ? (losses / completedGames) * 100 : 0;
  const scorePct = completedGames > 0 ? ((wins + 0.5 * draws) / completedGames) * 100 : 0;

  const sprtLower = sprt?.lowerBound ?? -2.9444;
  const sprtUpper = sprt?.upperBound ?? 2.9444;
  const sprtLlr = sprt?.llr ?? 0;
  const sprtSpan = Math.max(0.001, sprtUpper - sprtLower);
  const sprtZeroPos = ((0 - sprtLower) / sprtSpan) * 100;
  const sprtLlrPos = Math.max(0, Math.min(100, ((sprtLlr - sprtLower) / sprtSpan) * 100));

  const hasBaseElo = config.baseElo !== '' && Number.isFinite(Number(config.baseElo));
  const bayesHeadline = bayes?.ready
    ? (hasBaseElo && bayes.absoluteElo !== null
      ? bayes.absoluteElo.toFixed(1)
      : formatSigned(bayes.diff, 1))
    : '—';

  const stdHeadline = standard?.ready
    ? (hasBaseElo && standard.absoluteElo !== null
      ? standard.absoluteElo.toFixed(1)
      : formatSigned(standard.elo, 1))
    : '—';

  return (
    <div className="match-workspace">
      <aside className="match-config-pane">
        <div className="match-pane-header">
          <div>
            <h2 className="match-pane-title">Match Setup</h2>
            <p className="match-pane-sub">Cute Chess-style bulk runner with concurrency, openings, BayesElo, and SPRT</p>
          </div>
        </div>

        <nav className="match-subtabs" role="tablist">
          {[
            { id: 'match', label: 'Engines & TC' },
            { id: 'openings', label: 'Openings' },
            { id: 'sprt', label: 'SPRT & Elo' },
            { id: 'rules', label: 'Rules & Save' }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={setupTab === t.id}
              className={`match-subtab-btn ${setupTab === t.id ? 'match-subtab-active' : ''}`}
              onClick={() => setSetupTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="match-config-body">
          {setupTab === 'match' && (
            <div className="match-form-stack">
              <div className="match-card">
                <div className="match-card-title">Engine A (Test Candidate)</div>
                <div className="field-group">
                  <label className="field-label">Display Name</label>
                  <input
                    type="text"
                    className="text-input"
                    disabled={isLocked}
                    value={config.engineA.name}
                    onChange={(e) => setConfig((p) => ({ ...p, engineA: { ...p.engineA, name: e.target.value } }))}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Executable Path</label>
                  <div className="match-path-row">
                    <input
                      type="text"
                      className="text-input mono"
                      readOnly
                      placeholder="Select Engine A executable..."
                      value={config.engineA.filePath}
                    />
                    <button type="button" className="btn btn-secondary" disabled={isLocked} onClick={() => pickEngineFor('engineA')}>
                      <IconUpload className="btn-icon-sm" />
                      <span>Browse</span>
                    </button>
                  </div>
                  <div className="match-quick-links">
                    <button type="button" className="btn-link" disabled={isLocked} onClick={() => useLoadedSlot('engineA', 'A')}>
                      Use Slot A
                    </button>
                    <button type="button" className="btn-link" disabled={isLocked} onClick={() => useDemoFor('engineA')}>
                      Use Demo Engine
                    </button>
                  </div>
                </div>
                <div className="field-group">
                  <label className="field-label">U3P Options (optional, Name = Value per line)</label>
                  <textarea
                    className="text-area mono"
                    rows={2}
                    disabled={isLocked}
                    placeholder={'Threads = 1\nHash = 64'}
                    value={config.engineA.optionsText}
                    onChange={(e) => setConfig((p) => ({ ...p, engineA: { ...p.engineA, optionsText: e.target.value } }))}
                  />
                </div>
              </div>

              <div className="match-card">
                <div className="match-card-title">Engine B (Baseline / Reference)</div>
                <div className="field-group">
                  <label className="field-label">Display Name</label>
                  <input
                    type="text"
                    className="text-input"
                    disabled={isLocked}
                    value={config.engineB.name}
                    onChange={(e) => setConfig((p) => ({ ...p, engineB: { ...p.engineB, name: e.target.value } }))}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Executable Path</label>
                  <div className="match-path-row">
                    <input
                      type="text"
                      className="text-input mono"
                      readOnly
                      placeholder="Select Engine B executable..."
                      value={config.engineB.filePath}
                    />
                    <button type="button" className="btn btn-secondary" disabled={isLocked} onClick={() => pickEngineFor('engineB')}>
                      <IconUpload className="btn-icon-sm" />
                      <span>Browse</span>
                    </button>
                  </div>
                  <div className="match-quick-links">
                    <button type="button" className="btn-link" disabled={isLocked} onClick={() => useLoadedSlot('engineB', 'B')}>
                      Use Slot B
                    </button>
                    <button type="button" className="btn-link" disabled={isLocked} onClick={() => useDemoFor('engineB')}>
                      Use Demo Engine
                    </button>
                  </div>
                </div>
                <div className="field-group">
                  <label className="field-label">U3P Options (optional, Name = Value per line)</label>
                  <textarea
                    className="text-area mono"
                    rows={2}
                    disabled={isLocked}
                    placeholder={'Threads = 1\nHash = 64'}
                    value={config.engineB.optionsText}
                    onChange={(e) => setConfig((p) => ({ ...p, engineB: { ...p.engineB, optionsText: e.target.value } }))}
                  />
                </div>
              </div>

              <div className="match-card">
                <div className="match-card-title">Scale, Concurrency & Time Control</div>
                <div className="match-grid-2">
                  <div className="field-group">
                    <label className="field-label">Grid</label>
                    <select
                      className="select-input"
                      disabled={isLocked}
                      value={config.gridSpec}
                      onChange={(e) => setConfig((p) => ({ ...p, gridSpec: e.target.value }))}
                    >
                      {gridChoices.map((g) => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                  </div>

                  <div className="field-group">
                    <label className="field-label">
                      {config.sprt.enabled ? 'Max Games Cap' : 'Total Games'}
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={100000}
                      className="text-input mono"
                      disabled={isLocked}
                      value={config.totalGames}
                      onChange={(e) => setConfig((p) => ({ ...p, totalGames: Math.max(2, parseInt(e.target.value, 10) || 2) }))}
                    />
                  </div>
                </div>

                <div className="match-preset-row">
                  {[100, 1000, 5000, 10000, 25000].map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={isLocked}
                      className={`preset-pill ${config.totalGames === n ? 'preset-pill-active' : ''}`}
                      onClick={() => setConfig((p) => ({ ...p, totalGames: n }))}
                    >
                      {n >= 1000 ? `${n / 1000}k` : n}
                    </button>
                  ))}
                </div>

                <div className="field-group">
                  <div className="field-label-row">
                    <label className="field-label">Concurrency (Parallel Games)</label>
                    <span className="field-hint mono">{config.concurrency} workers ({cpuCount} CPU threads)</span>
                  </div>
                  <div className="match-slider-row">
                    <input
                      type="range"
                      min={1}
                      max={Math.max(16, cpuCount)}
                      disabled={isLocked}
                      value={config.concurrency}
                      onChange={(e) => setConfig((p) => ({ ...p, concurrency: parseInt(e.target.value, 10) || 1 }))}
                    />
                    <input
                      type="number"
                      min={1}
                      max={32}
                      className="text-input mono match-num-sm"
                      disabled={isLocked}
                      value={config.concurrency}
                      onChange={(e) => setConfig((p) => ({ ...p, concurrency: Math.max(1, Math.min(32, parseInt(e.target.value, 10) || 1)) }))}
                    />
                  </div>
                </div>

                <label className="match-checkbox">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={config.swapSides}
                    onChange={(e) => setConfig((p) => ({ ...p, swapSides: e.target.checked }))}
                  />
                  <span>Swap X/O sides per opening (paired games for Pentanomial stats)</span>
                </label>

                <div className="field-group">
                  <label className="field-label">Time Control Mode</label>
                  <select
                    className="select-input"
                    disabled={isLocked}
                    value={config.timeControl.mode}
                    onChange={(e) => setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, mode: e.target.value } }))}
                  >
                    <option value="clock">Clock (Base + Increment)</option>
                    <option value="movetime">Fixed Time per Move (ms)</option>
                    <option value="depth">Fixed Depth (plies)</option>
                    <option value="nodes">Fixed Nodes per Move</option>
                  </select>
                </div>

                {config.timeControl.mode === 'clock' && (
                  <div className="match-grid-3">
                    <div className="field-group">
                      <label className="field-label">Base (ms)</label>
                      <input
                        type="number"
                        min={100}
                        step={500}
                        className="text-input mono"
                        disabled={isLocked}
                        value={config.timeControl.baseMs}
                        onChange={(e) => setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, baseMs: parseInt(e.target.value, 10) || 1000 } }))}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Inc (ms)</label>
                      <input
                        type="number"
                        min={0}
                        step={50}
                        className="text-input mono"
                        disabled={isLocked}
                        value={config.timeControl.incMs}
                        onChange={(e) => setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, incMs: parseInt(e.target.value, 10) || 0 } }))}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Margin (ms)</label>
                      <input
                        type="number"
                        min={0}
                        step={50}
                        className="text-input mono"
                        disabled={isLocked}
                        value={config.timeControl.marginMs}
                        onChange={(e) => setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, marginMs: parseInt(e.target.value, 10) || 0 } }))}
                      />
                    </div>
                  </div>
                )}

                {config.timeControl.mode === 'movetime' && (
                  <div className="field-group">
                    <label className="field-label">Time per Move (ms)</label>
                    <input
                      type="number"
                      min={5}
                      step={10}
                      className="text-input mono"
                      disabled={isLocked}
                      value={config.timeControl.movetimeMs}
                      onChange={(e) => setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, movetimeMs: parseInt(e.target.value, 10) || 50 } }))}
                    />
                  </div>
                )}

                {config.timeControl.mode === 'depth' && (
                  <div className="field-group">
                    <label className="field-label">Search Depth</label>
                    <input
                      type="number"
                      min={1}
                      max={64}
                      className="text-input mono"
                      disabled={isLocked}
                      value={config.timeControl.depth}
                      onChange={(e) => setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, depth: parseInt(e.target.value, 10) || 4 } }))}
                    />
                  </div>
                )}

                {config.timeControl.mode === 'nodes' && (
                  <div className="field-group">
                    <label className="field-label">Nodes per Move</label>
                    <input
                      type="number"
                      min={100}
                      step={1000}
                      className="text-input mono"
                      disabled={isLocked}
                      value={config.timeControl.nodes}
                      onChange={(e) => setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, nodes: parseInt(e.target.value, 10) || 10000 } }))}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {setupTab === 'openings' && (
            <div className="match-form-stack">
              <div className="match-card">
                <div className="match-card-title">Opening Suite</div>
                <div className="field-group">
                  <label className="field-label">Opening Source</label>
                  <select
                    className="select-input"
                    disabled={isLocked}
                    value={config.opening.mode}
                    onChange={(e) => setConfig((p) => ({ ...p, opening: { ...p.opening, mode: e.target.value } }))}
                  >
                    <option value="random">Built-in Random Legal Plies</option>
                    <option value="book">Opening Book File (.utttn / .txt / .ut3g)</option>
                    <option value="startpos">Standard Empty Start Position</option>
                  </select>
                </div>

                {config.opening.mode === 'random' && (
                  <div className="match-grid-2">
                    <div className="field-group">
                      <label className="field-label">Random Plies</label>
                      <input
                        type="number"
                        min={1}
                        max={16}
                        className="text-input mono"
                        disabled={isLocked}
                        value={config.opening.randomPlies}
                        onChange={(e) => setConfig((p) => ({ ...p, opening: { ...p.opening, randomPlies: parseInt(e.target.value, 10) || 4 } }))}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">RNG Seed</label>
                      <input
                        type="number"
                        className="text-input mono"
                        disabled={isLocked}
                        value={config.opening.seed}
                        onChange={(e) => setConfig((p) => ({ ...p, opening: { ...p.opening, seed: parseInt(e.target.value, 10) || 1 } }))}
                      />
                    </div>
                  </div>
                )}

                {config.opening.mode === 'book' && (
                  <>
                    <div className="field-group">
                      <label className="field-label">Opening Book File</label>
                      <div className="match-path-row">
                        <input
                          type="text"
                          className="text-input mono"
                          readOnly
                          placeholder="Choose .utttn, .txt, or .ut3g file..."
                          value={config.opening.filePath}
                        />
                        <button type="button" className="btn btn-secondary" disabled={isLocked} onClick={handlePickBook}>
                          <IconUpload className="btn-icon-sm" />
                          <span>Load</span>
                        </button>
                      </div>
                      {config.opening.filePath && (
                        <div className="field-hint">
                          Loaded {config.opening.bookCount} valid opening{config.opening.bookCount === 1 ? '' : 's'}
                          {config.opening.bookSkipped > 0 ? ` (${config.opening.bookSkipped} skipped)` : ''}.
                        </div>
                      )}
                    </div>

                    <div className="match-grid-2">
                      <div className="field-group">
                        <label className="field-label">Selection Order</label>
                        <select
                          className="select-input"
                          disabled={isLocked}
                          value={config.opening.order}
                          onChange={(e) => setConfig((p) => ({ ...p, opening: { ...p.opening, order: e.target.value } }))}
                        >
                          <option value="sequential">Sequential</option>
                          <option value="random">Random (Shuffled)</option>
                        </select>
                      </div>
                      <div className="field-group">
                        <label className="field-label">Max Plies (for move/UT3G books)</label>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          className="text-input mono"
                          disabled={isLocked}
                          value={config.opening.bookPlies}
                          onChange={(e) => setConfig((p) => ({ ...p, opening: { ...p.opening, bookPlies: parseInt(e.target.value, 10) || 6 } }))}
                        />
                      </div>
                    </div>

                    {config.opening.order === 'random' && (
                      <div className="field-group">
                        <label className="field-label">Shuffle Seed</label>
                        <input
                          type="number"
                          className="text-input mono"
                          disabled={isLocked}
                          value={config.opening.seed}
                          onChange={(e) => setConfig((p) => ({ ...p, opening: { ...p.opening, seed: parseInt(e.target.value, 10) || 1 } }))}
                        />
                      </div>
                    )}
                  </>
                )}

                <p className="match-help-note">
                  Book files accept one UTTTN string per line, space-separated 1-based move lists, or multi-game .ut3g files. With side swapping enabled, each opening is played twice (A as X, then B as X).
                </p>
              </div>
            </div>
          )}

          {setupTab === 'sprt' && (
            <div className="match-form-stack">
              <div className="match-card">
                <div className="match-card-title">BayesElo Reference</div>
                <div className="field-group">
                  <label className="field-label">Baseline Elo for Engine B (optional)</label>
                  <input
                    type="number"
                    className="text-input mono"
                    disabled={isLocked}
                    placeholder="Leave blank for relative +/- estimate"
                    value={config.baseElo}
                    onChange={(e) => setConfig((p) => ({ ...p, baseElo: e.target.value }))}
                  />
                  <div className="field-hint">
                    If provided (e.g. 2000), BayesElo and Standard Elo display Engine A's estimated absolute rating. If blank, relative +/- Elo gain is shown.
                  </div>
                </div>
              </div>

              <div className="match-card">
                <div className="match-card-title">SPRT (Sequential Probability Ratio Test)</div>
                <label className="match-checkbox">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={config.sprt.enabled}
                    onChange={(e) => setConfig((p) => ({ ...p, sprt: { ...p.sprt, enabled: e.target.checked } }))}
                  />
                  <span>Enable SPRT early stopping (off = run full game count)</span>
                </label>

                <div className="field-group">
                  <label className="field-label">SPRT Statistical Model</label>
                  <select
                    className="select-input"
                    disabled={isLocked || !config.sprt.enabled}
                    value={config.sprt.model}
                    onChange={(e) => setConfig((p) => ({ ...p, sprt: { ...p.sprt, model: e.target.value } }))}
                  >
                    <option value="pentanomial">Pentanomial (Paired Games — Recommended)</option>
                    <option value="trinomial">Trinomial (Per-Game W/D/L)</option>
                  </select>
                </div>

                <div className="match-grid-2">
                  <div className="field-group">
                    <label className="field-label">Elo0 (Null Hypothesis H0)</label>
                    <input
                      type="number"
                      step="0.5"
                      className="text-input mono"
                      disabled={isLocked || !config.sprt.enabled}
                      value={config.sprt.elo0}
                      onChange={(e) => setConfig((p) => ({ ...p, sprt: { ...p.sprt, elo0: parseFloat(e.target.value) || 0 } }))}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Elo1 (Alt Hypothesis H1)</label>
                    <input
                      type="number"
                      step="0.5"
                      className="text-input mono"
                      disabled={isLocked || !config.sprt.enabled}
                      value={config.sprt.elo1}
                      onChange={(e) => setConfig((p) => ({ ...p, sprt: { ...p.sprt, elo1: parseFloat(e.target.value) || 10 } }))}
                    />
                  </div>
                </div>

                <div className="match-grid-2">
                  <div className="field-group">
                    <label className="field-label">Alpha (False Positive)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.001"
                      max="0.4"
                      className="text-input mono"
                      disabled={isLocked || !config.sprt.enabled}
                      value={config.sprt.alpha}
                      onChange={(e) => setConfig((p) => ({ ...p, sprt: { ...p.sprt, alpha: parseFloat(e.target.value) || 0.05 } }))}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Beta (False Negative)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.001"
                      max="0.4"
                      className="text-input mono"
                      disabled={isLocked || !config.sprt.enabled}
                      value={config.sprt.beta}
                      onChange={(e) => setConfig((p) => ({ ...p, sprt: { ...p.sprt, beta: parseFloat(e.target.value) || 0.05 } }))}
                    />
                  </div>
                </div>

                <div className="match-preset-row">
                  <button
                    type="button"
                    disabled={isLocked || !config.sprt.enabled}
                    className="preset-pill"
                    onClick={() => setConfig((p) => ({ ...p, sprt: { ...p.sprt, elo0: 0, elo1: 10, alpha: 0.05, beta: 0.05 } }))}
                  >
                    Gainer [0, 10]
                  </button>
                  <button
                    type="button"
                    disabled={isLocked || !config.sprt.enabled}
                    className="preset-pill"
                    onClick={() => setConfig((p) => ({ ...p, sprt: { ...p.sprt, elo0: 0, elo1: 5, alpha: 0.05, beta: 0.05 } }))}
                  >
                    Tight [0, 5]
                  </button>
                  <button
                    type="button"
                    disabled={isLocked || !config.sprt.enabled}
                    className="preset-pill"
                    onClick={() => setConfig((p) => ({ ...p, sprt: { ...p.sprt, elo0: -10, elo1: 0, alpha: 0.05, beta: 0.05 } }))}
                  >
                    Non-Regression [-10, 0]
                  </button>
                </div>
              </div>
            </div>
          )}

          {setupTab === 'rules' && (
            <div className="match-form-stack">
              <div className="match-card">
                <div className="match-card-title">Adjudication & Limits</div>
                <div className="field-group">
                  <label className="field-label">Max Plies per Game</label>
                  <input
                    type="number"
                    min={20}
                    max={500}
                    className="text-input mono"
                    disabled={isLocked}
                    value={config.maxPlies}
                    onChange={(e) => setConfig((p) => ({ ...p, maxPlies: parseInt(e.target.value, 10) || 90 }))}
                  />
                </div>

                <label className="match-checkbox">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={config.adjudication.drawEnabled}
                    onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, drawEnabled: e.target.checked } }))}
                  />
                  <span>Draw adjudication (consecutive low-eval plies)</span>
                </label>

                {config.adjudication.drawEnabled && (
                  <div className="match-grid-3">
                    <div className="field-group">
                      <label className="field-label">After Ply</label>
                      <input
                        type="number"
                        min={4}
                        className="text-input mono"
                        disabled={isLocked}
                        value={config.adjudication.drawMoveNumber}
                        onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, drawMoveNumber: parseInt(e.target.value, 10) || 30 } }))}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Plies</label>
                      <input
                        type="number"
                        min={2}
                        className="text-input mono"
                        disabled={isLocked}
                        value={config.adjudication.drawCount}
                        onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, drawCount: parseInt(e.target.value, 10) || 6 } }))}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">|Eval| &le; cb</label>
                      <input
                        type="number"
                        min={0}
                        className="text-input mono"
                        disabled={isLocked}
                        value={config.adjudication.drawScore}
                        onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, drawScore: parseInt(e.target.value, 10) || 15 } }))}
                      />
                    </div>
                  </div>
                )}

                <label className="match-checkbox">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={config.adjudication.resignEnabled}
                    onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, resignEnabled: e.target.checked } }))}
                  />
                  <span>Resign adjudication (consecutive losing evals)</span>
                </label>

                {config.adjudication.resignEnabled && (
                  <div className="match-grid-2">
                    <div className="field-group">
                      <label className="field-label">Consecutive Plies</label>
                      <input
                        type="number"
                        min={1}
                        className="text-input mono"
                        disabled={isLocked}
                        value={config.adjudication.resignCount}
                        onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, resignCount: parseInt(e.target.value, 10) || 4 } }))}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Score &le; -cb</label>
                      <input
                        type="number"
                        min={100}
                        className="text-input mono"
                        disabled={isLocked}
                        value={config.adjudication.resignScore}
                        onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, resignScore: parseInt(e.target.value, 10) || 600 } }))}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="match-card">
                <div className="match-card-title">Live UT3G Streaming Output</div>
                <div className="field-group">
                  <label className="field-label">Event Name</label>
                  <input
                    type="text"
                    className="text-input"
                    disabled={isLocked}
                    value={config.eventName}
                    onChange={(e) => setConfig((p) => ({ ...p, eventName: e.target.value }))}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Stream All Games to .ut3g File (optional)</label>
                  <div className="match-path-row">
                    <input
                      type="text"
                      className="text-input mono"
                      readOnly
                      placeholder="Not saving to disk (memory keeps last 100)"
                      value={config.outputUt3gPath}
                    />
                    <button type="button" className="btn btn-secondary" disabled={isLocked} onClick={handlePickOutput}>
                      Choose
                    </button>
                  </div>
                  {config.outputUt3gPath && !isLocked && (
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => setConfig((p) => ({ ...p, outputUt3gPath: '' }))}
                    >
                      Clear output file
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>

      <section className="match-dashboard">
        <div className="match-hero-card">
          <div className="match-hero-top">
            <div className="match-matchup">
              <div className="match-matchup-names">
                <span className="match-name-a">{matchState?.engineAName || config.engineA.name}</span>
                <span className="match-vs">vs</span>
                <span className="match-name-b">{matchState?.engineBName || config.engineB.name}</span>
              </div>
              <div className="match-matchup-meta">
                <span className={`match-badge ${badge.cls}`}>{badge.label}</span>
                <span className="mono">{config.gridSpec}</span>
                <span className="mono">{config.concurrency}x concurrency</span>
                {config.sprt.enabled && (
                  <span className="mono">SPRT [{config.sprt.elo0}, {config.sprt.elo1}]</span>
                )}
              </div>
            </div>

            <div className="match-controls-row">
              {status !== 'running' && status !== 'paused' && (
                <button type="button" className="btn btn-primary" onClick={handleStart}>
                  <IconPlay className="btn-icon-sm" />
                  <span>Start Match</span>
                </button>
              )}
              {status === 'running' && (
                <button type="button" className="btn btn-secondary" onClick={handlePause}>
                  Pause
                </button>
              )}
              {status === 'paused' && (
                <button type="button" className="btn btn-primary" onClick={handleResume}>
                  Resume
                </button>
              )}
              {(status === 'running' || status === 'paused') && (
                <button type="button" className="btn btn-danger" onClick={handleStop}>
                  <IconStop className="btn-icon-sm" />
                  <span>Stop</span>
                </button>
              )}
              {status !== 'running' && status !== 'paused' && completedGames > 0 && (
                <>
                  <button type="button" className="btn btn-secondary" onClick={() => handleExportSummary('json')}>
                    Export JSON
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => handleExportSummary('csv')}>
                    Export CSV
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={handleReset}>
                    Reset
                  </button>
                </>
              )}
            </div>
          </div>

          {errorMsg && <div className="match-error-banner">{errorMsg}</div>}

          <div className="match-progress-block">
            <div className="match-progress-labels">
              <span className="mono">
                <strong>{completedGames.toLocaleString()}</strong> / {totalGames.toLocaleString()} games ({pctComplete.toFixed(1)}%)
              </span>
              <span className="mono match-progress-speed">
                {matchState?.gamesPerSec ? `${matchState.gamesPerSec.toFixed(2)} games/s` : '0.00 games/s'}
                {' • '}
                Elapsed {formatDuration(matchState?.elapsedMs)}
                {matchState?.etaMs ? ` • ETA ${formatDuration(matchState.etaMs)}` : ''}
              </span>
            </div>
            <div className="match-progress-track">
              <div
                className={`match-progress-fill ${status === 'running' ? 'match-progress-active' : ''}`}
                style={{ width: `${pctComplete}%` }}
              />
            </div>
          </div>

          {config.sprt.enabled && (
            <div className="sprt-gauge-block">
              <div className="sprt-gauge-header">
                <span className="sprt-title">
                  SPRT LLR ({sprt?.model || config.sprt.model})
                </span>
                <span className="mono sprt-readout">
                  LLR: <strong>{sprtLlr.toFixed(3)}</strong> ({sprtLower.toFixed(2)} to {sprtUpper.toFixed(2)})
                </span>
              </div>
              <div className="sprt-track">
                <div className="sprt-zero-tick" style={{ left: `${sprtZeroPos}%` }} />
                {sprtLlr >= 0 ? (
                  <div
                    className="sprt-fill sprt-fill-pos"
                    style={{
                      left: `${sprtZeroPos}%`,
                      width: `${Math.max(0, sprtLlrPos - sprtZeroPos)}%`
                    }}
                  />
                ) : (
                  <div
                    className="sprt-fill sprt-fill-neg"
                    style={{
                      left: `${sprtLlrPos}%`,
                      width: `${Math.max(0, sprtZeroPos - sprtLlrPos)}%`
                    }}
                  />
                )}
              </div>
              <div className="sprt-axis mono">
                <span>H0 ({config.sprt.elo0}) = {sprtLower.toFixed(2)}</span>
                <span>0.00</span>
                <span>H1 ({config.sprt.elo1}) = +{sprtUpper.toFixed(2)}</span>
              </div>
            </div>
          )}
        </div>

        <div className="match-metrics-grid">
          <div className="metric-card metric-card-accent">
            <div className="metric-label">
              {hasBaseElo ? 'BayesElo (Engine A)' : 'BayesElo Estimate'}
            </div>
            <div className="metric-value mono">{bayesHeadline}</div>
            <div className="metric-sub mono">
              {bayes?.ready && bayes.error95 !== null
                ? `± ${bayes.error95.toFixed(1)} (95% CI)`
                : 'Awaiting games'}
              {bayes?.ready && bayes.drawElo !== null ? ` • DrawElo ${bayes.drawElo.toFixed(0)}` : ''}
            </div>
          </div>

          <div className="metric-card">
            <div className="metric-label">
              {hasBaseElo ? 'Logistic Elo (Engine A)' : 'Standard Elo'}
            </div>
            <div className="metric-value mono">{stdHeadline}</div>
            <div className="metric-sub mono">
              {standard?.ready && standard.error95 !== null
                ? `± ${standard.error95.toFixed(1)} • LOS ${standard.los.toFixed(1)}%`
                : 'Awaiting games'}
            </div>
          </div>

          <div className="metric-card">
            <div className="metric-label">Engine A Score</div>
            <div className="metric-value mono">{completedGames > 0 ? `${scorePct.toFixed(2)}%` : '—'}</div>
            <div className="metric-sub mono">
              +{wins} ={draws} -{losses}
            </div>
          </div>

          <div className="metric-card">
            <div className="metric-label">Pentanomial nElo</div>
            <div className="metric-value mono">
              {pentaStats?.ready ? formatSigned(pentaStats.nElo, 1) : '—'}
            </div>
            <div className="metric-sub mono">
              {pentaStats?.ready
                ? `${pentaStats.pairs} pairs${pentaStats.nEloError95 !== null ? ` • ± ${pentaStats.nEloError95.toFixed(1)}` : ''}`
                : 'Requires paired games'}
            </div>
          </div>
        </div>

        <div className="match-wdl-card">
          <div className="wdl-bar-track">
            <div className="wdl-seg wdl-win" style={{ width: `${winPct}%` }} />
            <div className="wdl-seg wdl-draw" style={{ width: `${drawPct}%` }} />
            <div className="wdl-seg wdl-loss" style={{ width: `${lossPct}%` }} />
          </div>
          <div className="wdl-legend-row mono">
            <span className="wdl-legend-win">Wins: {wins} ({winPct.toFixed(1)}%)</span>
            <span className="wdl-legend-draw">Draws: {draws} ({drawPct.toFixed(1)}%)</span>
            <span className="wdl-legend-loss">Losses: {losses} ({lossPct.toFixed(1)}%)</span>
            <span className="wdl-legend-penta">
              Penta [LL/LD/DD+WL/WD/WW]: [{penta.ll}, {penta.ld}, {penta.dd + penta.wl}, {penta.wd}, {penta.ww}]
            </span>
          </div>
          <div className="term-pills-row mono">
            <span className="term-pill">Normal: {terms.normal}</span>
            <span className="term-pill">Timeout: {terms.timeout}</span>
            <span className="term-pill">Illegal: {terms.illegal}</span>
            <span className="term-pill">Crash: {terms.crash}</span>
            <span className="term-pill">Adjudicated: {terms.adjudicated}</span>
            <span className="term-pill">Max Plies: {terms.maxPlies}</span>
          </div>
        </div>

        <div className="match-tables-card">
          <div className="match-tables-header">
            <div className="match-subtabs match-subtabs-inline">
              <button
                type="button"
                className={`match-subtab-btn ${dashTab === 'workers' ? 'match-subtab-active' : ''}`}
                onClick={() => setDashTab('workers')}
              >
                Active Workers ({workers.length})
              </button>
              <button
                type="button"
                className={`match-subtab-btn ${dashTab === 'games' ? 'match-subtab-active' : ''}`}
                onClick={() => setDashTab('games')}
              >
                Recent Games ({recentGames.length})
              </button>
            </div>
          </div>

          {dashTab === 'workers' && (
            <div className="match-table-scroll">
              {workers.length === 0 ? (
                <div className="empty-state">Start a match to monitor concurrent worker threads here.</div>
              ) : (
                <table className="match-table">
                  <thead>
                    <tr>
                      <th>Worker</th>
                      <th>Status</th>
                      <th>Game #</th>
                      <th>X Player</th>
                      <th>O Player</th>
                      <th>Opening</th>
                      <th>Ply</th>
                      <th>Eval (X)</th>
                    </tr>
                  </thead>
                  <tbody className="mono">
                    {workers.map((w) => (
                      <tr key={w.id}>
                        <td>#{w.id}</td>
                        <td>
                          <span className={`worker-dot worker-${w.status}`} />
                          {w.status}
                        </td>
                        <td>{w.gameNumber || '—'}</td>
                        <td className="sans-cell">{w.xName || '—'}</td>
                        <td className="sans-cell">{w.oName || '—'}</td>
                        <td>{w.openingIndex ? `#${w.openingIndex}` : 'Start'}</td>
                        <td>{w.ply}</td>
                        <td>{w.lastEval || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {dashTab === 'games' && (
            <div className="match-table-scroll">
              {recentGames.length === 0 ? (
                <div className="empty-state">Completed games will appear here with 1-click board inspection.</div>
              ) : (
                <table className="match-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>X Player</th>
                      <th>O Player</th>
                      <th>Result</th>
                      <th>Reason</th>
                      <th>Plies</th>
                      <th>Time</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody className="mono">
                    {recentGames.map((g) => (
                      <tr key={g.gameNumber}>
                        <td>{g.gameNumber}</td>
                        <td className="sans-cell">{g.xName}</td>
                        <td className="sans-cell">{g.oName}</td>
                        <td><strong>{g.resultStr}</strong></td>
                        <td>{g.termination}</td>
                        <td>{g.plies}</td>
                        <td>{(g.durationMs / 1000).toFixed(1)}s</td>
                        <td>
                          <button
                            type="button"
                            className="btn-link"
                            onClick={() => onInspectGame && onInspectGame(g)}
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
