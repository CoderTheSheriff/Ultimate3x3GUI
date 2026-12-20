import React, { useState, useEffect, useRef } from 'react';
import { IconPlay, IconStop, IconUpload } from './SvgIcons';
import { LlrChart, EloChart, PentaChart } from './QoxCharts';

const STORAGE_KEY = 'ultimate3x3gui-qox-state-v2';

const DEFAULT_GITHUB = {
  username: '',
  branch: '',
  baseRepo: 'https://github.com/official-quantumox/QuantumOX',
  baseBranch: 'master',
  compiler: 'auto',
  customBuildCmd: ''
};

const DEFAULT_CONFIG = {
  eventName: 'QOXTesting',
  gridSpec: '3x3',
  totalGames: 10000,
  concurrency: 4,
  swapSides: true,
  baseElo: '',
  maxPlies: 90,
  outputUt3gPath: '',
  engineA: { name: 'Test Branch', filePath: '', optionsText: '' },
  engineB: { name: 'QuantumOX master', filePath: '', optionsText: '' },
  timeControl: { mode: 'clock', baseMs: 10000, incMs: 100, marginMs: 150, movetimeMs: 50, depth: 4, nodes: 10000 },
  opening: { mode: 'random', order: 'random', randomPlies: 4, bookPlies: 6, seed: 1, filePath: '', bookCount: 0, bookSkipped: 0 },
  sprt: { enabled: true, model: 'pentanomial', elo0: 0, elo1: 10, alpha: 0.05, beta: 0.05 },
  adjudication: { drawEnabled: false, drawMoveNumber: 30, drawCount: 6, drawScore: 15, resignEnabled: false, resignCount: 4, resignScore: 600 }
};

function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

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
  return `${val > 0 ? '+' : ''}${val.toFixed(digits)}`;
}

function formatBaseName(filePath) {
  if (!filePath) return '';
  return String(filePath).split(/[\\/]/).pop() || filePath;
}

function parseNumOrKeep(raw, fallback) {
  if (raw === '' || raw === '-' || raw === '.' || raw === '-.') return raw;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function toFiniteNum(val, fallback) {
  const n = Number(val);
  return val !== '' && Number.isFinite(n) ? n : fallback;
}

function verdictMeta(status, stopReason, buildStage) {
  if (buildStage === 'building_test') return { label: 'Compiling Branch', cls: 'match-badge-building' };
  if (buildStage === 'building_base') return { label: 'Compiling Master', cls: 'match-badge-building' };
  if (status === 'running') return { label: 'Testing', cls: 'match-badge-running' };
  if (status === 'paused') return { label: 'Paused', cls: 'match-badge-paused' };
  if (stopReason === 'sprt_H1') return { label: 'PASSED (H1)', cls: 'match-badge-pass' };
  if (stopReason === 'sprt_H0') return { label: 'FAILED (H0)', cls: 'match-badge-fail' };
  if (status === 'completed') return { label: 'Completed', cls: 'match-badge-pass' };
  if (status === 'stopped') return { label: 'Stopped', cls: 'match-badge-stopped' };
  return { label: 'Ready', cls: 'match-badge-idle' };
}

const SPRT_PRESETS = [
  { id: 'gainer', label: 'Gainer [0, 10]', elo0: 0, elo1: 10 },
  { id: 'stc', label: 'STC [0, 5]', elo0: 0, elo1: 5 },
  { id: 'nonreg', label: 'Non-Reg [-10, 0]', elo0: -10, elo1: 0 },
  { id: 'tight', label: 'Tight [-5, 0]', elo0: -5, elo1: 0 }
];

export default function QoxTestingView({
  engines,
  gridChoices,
  matchState,
  buildStage,
  buildMessage,
  buildLogs,
  onClearBuildLogs,
  onInspectGame,
  onBackToBoard,
  onNotify
}) {
  const saved = useRef(loadSavedState()).current;
  const [cpuCount, setCpuCount] = useState(4);
  const [toolchain, setToolchain] = useState(null);
  const [sourceMode, setSourceMode] = useState(saved?.sourceMode || 'github');
  const [setupTab, setSetupTab] = useState('source');
  const [dashTab, setDashTab] = useState('graphs');
  const [tcPreset, setTcPreset] = useState(saved?.tcPreset || 'stc');
  const [errorMsg, setErrorMsg] = useState('');
  const [adjModalOpen, setAdjModalOpen] = useState(false);
  const buildLogEndRef = useRef(null);

  const [github, setGithub] = useState(() => ({ ...DEFAULT_GITHUB, ...(saved?.github || {}) }));
  const [config, setConfig] = useState(() => ({
    ...DEFAULT_CONFIG,
    ...(saved?.config || {}),
    engineA: { ...DEFAULT_CONFIG.engineA, ...(saved?.config?.engineA || {}) },
    engineB: { ...DEFAULT_CONFIG.engineB, ...(saved?.config?.engineB || {}) },
    timeControl: { ...DEFAULT_CONFIG.timeControl, ...(saved?.config?.timeControl || {}) },
    opening: { ...DEFAULT_CONFIG.opening, ...(saved?.config?.opening || {}) },
    sprt: { ...DEFAULT_CONFIG.sprt, ...(saved?.config?.sprt || {}) },
    adjudication: { ...DEFAULT_CONFIG.adjudication, ...(saved?.config?.adjudication || {}) }
  }));

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ sourceMode, tcPreset, github, config }));
    } catch (_) {}
  }, [sourceMode, tcPreset, github, config]);

  useEffect(() => {
    if (window.u3pBridge?.getCpuCount) {
      window.u3pBridge.getCpuCount().then((n) => {
        const detected = Math.max(1, Number(n) || 4);
        setCpuCount(detected);
        if (!saved?.config?.concurrency) {
          setConfig((prev) => ({
            ...prev,
            concurrency: Math.min(detected, Math.max(1, Math.floor(detected / 2) || 1))
          }));
        }
      }).catch(() => {});
    }
    if (window.u3pBridge?.detectToolchain) {
      window.u3pBridge.detectToolchain().then(setToolchain).catch(() => {});
    }
  }, [saved]);

  useEffect(() => {
    if (buildStage === 'building_test' || buildStage === 'building_base') {
      setDashTab('build');
    } else if (buildStage === 'testing') {
      setDashTab('graphs');
    }
  }, [buildStage]);

  useEffect(() => {
    if (dashTab === 'build' && buildLogEndRef.current) {
      buildLogEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [buildLogs, dashTab]);

  useEffect(() => {
    setConfig((prev) => {
      let next = prev;
      if (!prev.engineA.filePath && engines?.A?.filePath) {
        next = { ...next, engineA: { ...next.engineA, filePath: engines.A.filePath, name: engines.A.name || formatBaseName(engines.A.filePath) } };
      }
      if (!prev.engineB.filePath && engines?.B?.filePath) {
        next = { ...next, engineB: { ...next.engineB, filePath: engines.B.filePath, name: engines.B.name || formatBaseName(engines.B.filePath) } };
      }
      return next;
    });
  }, [engines?.A?.filePath, engines?.A?.name, engines?.B?.filePath, engines?.B?.name]);

  const status = matchState?.status || 'idle';
  const isBuilding = buildStage === 'building_test' || buildStage === 'building_base';
  const isLocked = status === 'running' || status === 'paused' || isBuilding;
  const stats = matchState?.stats;
  const completedGames = matchState?.completedGames || 0;
  const totalGames = matchState?.totalGames || toFiniteNum(config.totalGames, 10000);
  const wins = stats?.wins || 0;
  const draws = stats?.draws || 0;
  const losses = stats?.losses || 0;
  const penta = stats?.penta || { ww: 0, wd: 0, wl: 0, dd: 0, ld: 0, ll: 0 };
  const terms = matchState?.terminations || { normal: 0, timeout: 0, illegal: 0, crash: 0, adjudicated: 0, maxPlies: 0 };
  const workers = matchState?.workers || [];
  const recentGames = matchState?.recentGames || [];
  const history = matchState?.history || [];
  const sprt = stats?.sprt;
  const bayes = stats?.bayes;
  const standard = stats?.standard;
  const pentaStats = stats?.pentanomial;

  const elo0Val = toFiniteNum(config.sprt.elo0, 0);
  const elo1Val = toFiniteNum(config.sprt.elo1, 10);
  const alphaVal = toFiniteNum(config.sprt.alpha, 0.05);
  const betaVal = toFiniteNum(config.sprt.beta, 0.05);

  const badge = verdictMeta(status, matchState?.stopReason, buildStage);

  const applyTcPreset = (preset) => {
    setTcPreset(preset);
    if (preset === 'stc') {
      setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, mode: 'clock', baseMs: 10000, incMs: 100, marginMs: 150 } }));
    } else if (preset === 'ltc') {
      setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, mode: 'clock', baseMs: 60000, incMs: 600, marginMs: 200 } }));
    } else if (preset === 'ustc') {
      setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, mode: 'clock', baseMs: 2000, incMs: 20, marginMs: 100 } }));
    }
  };

  const pickEngineFor = async (key) => {
    if (!window.u3pBridge?.pickEngine) return;
    const fp = await window.u3pBridge.pickEngine();
    if (!fp) return;
    setConfig((prev) => ({ ...prev, [key]: { ...prev[key], filePath: fp, name: formatBaseName(fp) } }));
  };

  const useDemoFor = async (key) => {
    if (!window.u3pBridge?.getBuiltinDemoPath) return;
    const fp = await window.u3pBridge.getBuiltinDemoPath();
    if (!fp) return;
    setConfig((prev) => ({ ...prev, [key]: { ...prev[key], filePath: fp, name: key === 'engineA' ? 'Demo A' : 'Demo B' } }));
  };

  const handlePickBook = async () => {
    if (!window.u3pBridge?.pickOpeningBook) return;
    const res = await window.u3pBridge.pickOpeningBook(config.gridSpec, toFiniteNum(config.opening.bookPlies, 6));
    if (!res || res.canceled) return;
    if (!res.ok) {
      setErrorMsg(res.error || 'Failed to read opening book.');
      return;
    }
    setErrorMsg('');
    setConfig((prev) => ({
      ...prev,
      opening: { ...prev.opening, mode: 'book', filePath: res.filePath, bookCount: res.count, bookSkipped: res.skipped }
    }));
  };

  const handlePickOutput = async () => {
    if (!window.u3pBridge?.pickMatchOutput) return;
    const fp = await window.u3pBridge.pickMatchOutput();
    if (!fp) return;
    setConfig((prev) => ({ ...prev, outputUt3gPath: fp }));
  };

  const buildSanitizedConfig = () => ({
    ...config,
    totalGames: Math.max(2, Math.round(toFiniteNum(config.totalGames, 10000))),
    concurrency: Math.max(1, Math.min(32, Math.round(toFiniteNum(config.concurrency, 4)))),
    maxPlies: Math.max(20, Math.round(toFiniteNum(config.maxPlies, 90))),
    timeControl: {
      ...config.timeControl,
      baseMs: Math.max(100, Math.round(toFiniteNum(config.timeControl.baseMs, 10000))),
      incMs: Math.max(0, Math.round(toFiniteNum(config.timeControl.incMs, 100))),
      marginMs: Math.max(0, Math.round(toFiniteNum(config.timeControl.marginMs, 150))),
      movetimeMs: Math.max(5, Math.round(toFiniteNum(config.timeControl.movetimeMs, 50))),
      depth: Math.max(1, Math.round(toFiniteNum(config.timeControl.depth, 4))),
      nodes: Math.max(100, Math.round(toFiniteNum(config.timeControl.nodes, 10000)))
    },
    sprt: {
      ...config.sprt,
      elo0: elo0Val,
      elo1: elo1Val,
      alpha: alphaVal,
      beta: betaVal
    }
  });

  const handleStart = async () => {
    setErrorMsg('');
    if (config.sprt.enabled && elo0Val >= elo1Val) {
      setErrorMsg('SPRT Elo0 must be strictly less than Elo1.');
      return;
    }
    const cleanConfig = buildSanitizedConfig();
    if (sourceMode === 'github') {
      if (!github.username.trim() || !github.branch.trim()) {
        setErrorMsg('Enter both GitHub username and branch.');
        return;
      }
      if (onClearBuildLogs) onClearBuildLogs();
      setDashTab('build');
      if (!window.u3pBridge?.qoxBuildAndRun) return;
      const res = await window.u3pBridge.qoxBuildAndRun({ github, matchConfig: cleanConfig });
      if (!res?.ok) setErrorMsg(res?.error || 'Build or match startup failed.');
      else if (onNotify) onNotify('QOXTesting started.');
    } else {
      if (!window.u3pBridge?.startMatch) return;
      const res = await window.u3pBridge.startMatch(cleanConfig);
      if (!res?.ok) setErrorMsg(res?.error || 'Could not start match.');
      else if (onNotify) onNotify('Match started.');
    }
  };

  const handleStop = async () => {
    if (isBuilding && window.u3pBridge?.qoxCancelBuild) await window.u3pBridge.qoxCancelBuild();
    if (window.u3pBridge?.stopMatch) await window.u3pBridge.stopMatch();
  };

  const handlePause = async () => {
    if (window.u3pBridge?.pauseMatch) await window.u3pBridge.pauseMatch();
  };

  const handleResume = async () => {
    if (window.u3pBridge?.resumeMatch) await window.u3pBridge.resumeMatch();
  };

  const handleReset = async () => {
    setErrorMsg('');
    if (onClearBuildLogs) onClearBuildLogs();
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
        sourceMode,
        github: sourceMode === 'github' ? github : null,
        engineA: matchState.engineAName,
        engineB: matchState.engineBName,
        gridSpec: config.gridSpec,
        timeControl: config.timeControl,
        completedGames,
        totalGames,
        status,
        stopReason: matchState.stopReason,
        stats,
        terminations: terms
      }, null, 2);
    }
    const res = await window.u3pBridge.saveMatchSummary(content, `qox_testing.${ext}`, ext);
    if (res?.ok && onNotify) onNotify(`Saved ${formatBaseName(res.filePath)}`);
  };

  const pctComplete = totalGames > 0 ? Math.min(100, (completedGames / totalGames) * 100) : 0;
  const winPct = completedGames > 0 ? (wins / completedGames) * 100 : 0;
  const drawPct = completedGames > 0 ? (draws / completedGames) * 100 : 0;
  const lossPct = completedGames > 0 ? (losses / completedGames) * 100 : 0;
  const scorePct = completedGames > 0 ? ((wins + 0.5 * draws) / completedGames) * 100 : 0;

  const sprtLower = sprt?.lowerBound ?? Math.log(betaVal / Math.max(1e-5, 1 - alphaVal));
  const sprtUpper = sprt?.upperBound ?? Math.log((1 - betaVal) / Math.max(1e-5, alphaVal));
  const sprtLlr = sprt?.llr ?? 0;
  const sprtSpan = Math.max(0.001, sprtUpper - sprtLower);
  const sprtZeroPos = ((0 - sprtLower) / sprtSpan) * 100;
  const sprtLlrPos = Math.max(0, Math.min(100, ((sprtLlr - sprtLower) / sprtSpan) * 100));

  const hasBaseElo = config.baseElo !== '' && Number.isFinite(Number(config.baseElo));
  const bayesHeadline = bayes?.ready
    ? (hasBaseElo && bayes.absoluteElo !== null ? bayes.absoluteElo.toFixed(1) : formatSigned(bayes.diff, 1))
    : '—';
  const stdHeadline = standard?.ready
    ? (hasBaseElo && standard.absoluteElo !== null ? standard.absoluteElo.toFixed(1) : formatSigned(standard.elo, 1))
    : '—';

  const displayNameA = matchState?.engineAName || (sourceMode === 'github' && github.branch ? `${github.username || 'user'}/${github.branch}` : config.engineA.name);
  const displayNameB = matchState?.engineBName || (sourceMode === 'github' ? `QuantumOX/${github.baseBranch || 'master'}` : config.engineB.name);

  const step1Done = buildStage === 'building_base' || buildStage === 'testing' || status === 'running' || status === 'completed';
  const step2Done = buildStage === 'testing' || status === 'running' || status === 'completed';
  const step3Done = status === 'completed';

  return (
    <div className="match-workspace">
      <aside className="match-config-pane">
        <div className="match-pane-header qox-pane-header-row">
          <h2 className="match-pane-title">QOXTesting</h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToBoard}>
            &larr; Board
          </button>
        </div>

        <div className="qox-source-switch">
          <button
            type="button"
            disabled={isLocked}
            className={`qox-source-btn ${sourceMode === 'github' ? 'qox-source-active' : ''}`}
            onClick={() => setSourceMode('github')}
          >
            GitHub Branch
          </button>
          <button
            type="button"
            disabled={isLocked}
            className={`qox-source-btn ${sourceMode === 'local' ? 'qox-source-active' : ''}`}
            onClick={() => setSourceMode('local')}
          >
            Local Binaries
          </button>
        </div>

        <nav className="match-subtabs" role="tablist">
          {[
            { id: 'source', label: sourceMode === 'github' ? 'Repo' : 'Engines' },
            { id: 'tc', label: 'TC & Scale' },
            { id: 'sprt', label: 'SPRT' },
            { id: 'openings', label: 'Books' }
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
          {setupTab === 'source' && sourceMode === 'github' && (
            <div className="match-form-stack">
              <div className="match-card">
                <div className="match-card-title">Test Branch</div>
                <div className="field-group">
                  <label className="field-label">GitHub Username or Repo</label>
                  <input
                    type="text"
                    className="text-input mono"
                    disabled={isLocked}
                    placeholder="username"
                    value={github.username}
                    onChange={(e) => setGithub((p) => ({ ...p, username: e.target.value }))}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Branch</label>
                  <input
                    type="text"
                    className="text-input mono"
                    disabled={isLocked}
                    placeholder="patch-branch"
                    value={github.branch}
                    onChange={(e) => setGithub((p) => ({ ...p, branch: e.target.value }))}
                  />
                </div>
              </div>

              <div className="match-card">
                <div className="match-card-title">Baseline</div>
                <div className="field-group">
                  <label className="field-label">Repository</label>
                  <input
                    type="text"
                    className="text-input mono"
                    disabled={isLocked}
                    value={github.baseRepo}
                    onChange={(e) => setGithub((p) => ({ ...p, baseRepo: e.target.value }))}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Branch</label>
                  <input
                    type="text"
                    className="text-input mono"
                    disabled={isLocked}
                    value={github.baseBranch}
                    onChange={(e) => setGithub((p) => ({ ...p, baseBranch: e.target.value }))}
                  />
                </div>
              </div>

              <div className="match-card">
                <div className="match-card-title">Compiler</div>
                {toolchain && (
                  <div className="toolchain-badges mono">
                    <span className={`tc-pill ${toolchain.git ? 'tc-pill-ok' : 'tc-pill-miss'}`}>git {toolchain.git ? '✓' : '✕'}</span>
                    <span className={`tc-pill ${toolchain.compilers.some((c) => c.id === 'g++') ? 'tc-pill-ok' : 'tc-pill-miss'}`}>g++ {toolchain.compilers.some((c) => c.id === 'g++') ? '✓' : '✕'}</span>
                    <span className={`tc-pill ${toolchain.compilers.some((c) => c.id === 'clang++') ? 'tc-pill-ok' : 'tc-pill-miss'}`}>clang++ {toolchain.compilers.some((c) => c.id === 'clang++') ? '✓' : '✕'}</span>
                    <span className={`tc-pill ${toolchain.buildTools.make || toolchain.buildTools.mingw32Make ? 'tc-pill-ok' : 'tc-pill-miss'}`}>make {toolchain.buildTools.make || toolchain.buildTools.mingw32Make ? '✓' : '✕'}</span>
                  </div>
                )}
                <div className="field-group">
                  <label className="field-label">C++ Compiler</label>
                  <select
                    className="select-input"
                    disabled={isLocked}
                    value={github.compiler}
                    onChange={(e) => setGithub((p) => ({ ...p, compiler: e.target.value }))}
                  >
                    <option value="auto">Auto (G++ / Clang++)</option>
                    <option value="g++">G++</option>
                    <option value="clang++">Clang++</option>
                  </select>
                </div>
                <div className="field-group">
                  <label className="field-label">Custom Build Command</label>
                  <input
                    type="text"
                    className="text-input mono"
                    disabled={isLocked}
                    placeholder="Default: make profile-build ARCH=native"
                    value={github.customBuildCmd}
                    onChange={(e) => setGithub((p) => ({ ...p, customBuildCmd: e.target.value }))}
                  />
                </div>
              </div>
            </div>
          )}

          {setupTab === 'source' && sourceMode === 'local' && (
            <div className="match-form-stack">
              {['engineA', 'engineB'].map((key, idx) => (
                <div className="match-card" key={key}>
                  <div className="match-card-title">{idx === 0 ? 'Engine A (Test)' : 'Engine B (Baseline)'}</div>
                  <div className="field-group">
                    <label className="field-label">Name</label>
                    <input
                      type="text"
                      className="text-input"
                      disabled={isLocked}
                      value={config[key].name}
                      onChange={(e) => setConfig((p) => ({ ...p, [key]: { ...p[key], name: e.target.value } }))}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Executable</label>
                    <div className="match-path-row">
                      <input type="text" className="text-input mono" readOnly placeholder="Select binary..." value={config[key].filePath} />
                      <button type="button" className="btn btn-secondary" disabled={isLocked} onClick={() => pickEngineFor(key)}>
                        <IconUpload className="btn-icon-sm" />
                        <span>Browse</span>
                      </button>
                    </div>
                    <div className="match-quick-links">
                      <button type="button" className="btn-link" disabled={isLocked} onClick={() => useDemoFor(key)}>Use Demo</button>
                    </div>
                  </div>
                  <div className="field-group">
                    <label className="field-label">U3P Options</label>
                    <textarea
                      className="text-area mono"
                      rows={2}
                      disabled={isLocked}
                      placeholder={'Threads = 1\nHash = 64'}
                      value={config[key].optionsText}
                      onChange={(e) => setConfig((p) => ({ ...p, [key]: { ...p[key], optionsText: e.target.value } }))}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {setupTab === 'tc' && (
            <div className="match-form-stack">
              <div className="match-card">
                <div className="match-card-title">Time Control</div>
                <div className="match-preset-row">
                  <button type="button" disabled={isLocked} className={`preset-pill ${tcPreset === 'stc' ? 'preset-pill-active' : ''}`} onClick={() => applyTcPreset('stc')}>STC 10+0.1</button>
                  <button type="button" disabled={isLocked} className={`preset-pill ${tcPreset === 'ltc' ? 'preset-pill-active' : ''}`} onClick={() => applyTcPreset('ltc')}>LTC 60+0.6</button>
                  <button type="button" disabled={isLocked} className={`preset-pill ${tcPreset === 'ustc' ? 'preset-pill-active' : ''}`} onClick={() => applyTcPreset('ustc')}>2+0.02</button>
                  <button type="button" disabled={isLocked} className={`preset-pill ${tcPreset === 'custom' ? 'preset-pill-active' : ''}`} onClick={() => setTcPreset('custom')}>Custom</button>
                </div>

                <div className="field-group">
                  <label className="field-label">Mode</label>
                  <select
                    className="select-input"
                    disabled={isLocked}
                    value={config.timeControl.mode}
                    onChange={(e) => {
                      setTcPreset('custom');
                      setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, mode: e.target.value } }));
                    }}
                  >
                    <option value="clock">Clock (Base + Inc)</option>
                    <option value="movetime">Movetime (ms)</option>
                    <option value="depth">Fixed Depth</option>
                    <option value="nodes">Fixed Nodes</option>
                  </select>
                </div>

                {config.timeControl.mode === 'clock' && (
                  <div className="match-grid-3">
                    <div className="field-group">
                      <label className="field-label">Base ms</label>
                      <input type="number" min={100} step={500} className="text-input mono" disabled={isLocked} value={config.timeControl.baseMs} onChange={(e) => { setTcPreset('custom'); setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, baseMs: parseNumOrKeep(e.target.value, p.timeControl.baseMs) } })); }} />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Inc ms</label>
                      <input type="number" min={0} step={50} className="text-input mono" disabled={isLocked} value={config.timeControl.incMs} onChange={(e) => { setTcPreset('custom'); setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, incMs: parseNumOrKeep(e.target.value, p.timeControl.incMs) } })); }} />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Margin ms</label>
                      <input type="number" min={0} step={50} className="text-input mono" disabled={isLocked} value={config.timeControl.marginMs} onChange={(e) => setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, marginMs: parseNumOrKeep(e.target.value, p.timeControl.marginMs) } }))} />
                    </div>
                  </div>
                )}

                {config.timeControl.mode === 'movetime' && (
                  <div className="field-group">
                    <label className="field-label">Movetime (ms)</label>
                    <input type="number" min={5} className="text-input mono" disabled={isLocked} value={config.timeControl.movetimeMs} onChange={(e) => setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, movetimeMs: parseNumOrKeep(e.target.value, p.timeControl.movetimeMs) } }))} />
                  </div>
                )}

                {config.timeControl.mode === 'depth' && (
                  <div className="field-group">
                    <label className="field-label">Depth</label>
                    <input type="number" min={1} max={64} className="text-input mono" disabled={isLocked} value={config.timeControl.depth} onChange={(e) => setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, depth: parseNumOrKeep(e.target.value, p.timeControl.depth) } }))} />
                  </div>
                )}

                {config.timeControl.mode === 'nodes' && (
                  <div className="field-group">
                    <label className="field-label">Nodes</label>
                    <input type="number" min={100} step={1000} className="text-input mono" disabled={isLocked} value={config.timeControl.nodes} onChange={(e) => setConfig((p) => ({ ...p, timeControl: { ...p.timeControl, nodes: parseNumOrKeep(e.target.value, p.timeControl.nodes) } }))} />
                  </div>
                )}
              </div>

              <div className="match-card">
                <div className="match-card-title">Games &amp; Concurrency</div>
                <div className="match-grid-2">
                  <div className="field-group">
                    <label className="field-label">{config.sprt.enabled ? 'Max Games' : 'Total Games'}</label>
                    <input type="number" min={2} max={100000} className="text-input mono" disabled={isLocked} value={config.totalGames} onChange={(e) => setConfig((p) => ({ ...p, totalGames: parseNumOrKeep(e.target.value, p.totalGames) }))} />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Grid</label>
                    <select className="select-input" disabled={isLocked} value={config.gridSpec} onChange={(e) => setConfig((p) => ({ ...p, gridSpec: e.target.value }))}>
                      {gridChoices.map((g) => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </div>
                </div>

                <div className="match-preset-row">
                  {[500, 1000, 5000, 10000, 25000, 50000].map((n) => (
                    <button key={n} type="button" disabled={isLocked} className={`preset-pill ${Number(config.totalGames) === n ? 'preset-pill-active' : ''}`} onClick={() => setConfig((p) => ({ ...p, totalGames: n }))}>
                      {n >= 1000 ? `${n / 1000}k` : n}
                    </button>
                  ))}
                </div>

                <div className="field-group">
                  <div className="field-label-row">
                    <label className="field-label">Concurrency</label>
                    <span className="field-hint mono">{config.concurrency} / {cpuCount} threads</span>
                  </div>
                  <div className="match-slider-row">
                    <input type="range" min={1} max={Math.max(16, cpuCount)} disabled={isLocked} value={toFiniteNum(config.concurrency, 1)} onChange={(e) => setConfig((p) => ({ ...p, concurrency: parseInt(e.target.value, 10) || 1 }))} />
                    <input type="number" min={1} max={32} className="text-input mono match-num-sm" disabled={isLocked} value={config.concurrency} onChange={(e) => setConfig((p) => ({ ...p, concurrency: parseNumOrKeep(e.target.value, p.concurrency) }))} />
                  </div>
                </div>

                <label className="match-checkbox">
                  <input type="checkbox" disabled={isLocked} checked={config.swapSides} onChange={(e) => setConfig((p) => ({ ...p, swapSides: e.target.checked }))} />
                  <span>Swap sides (paired games)</span>
                </label>
              </div>
            </div>
          )}

          {setupTab === 'sprt' && (
            <div className="match-form-stack">
              <div className="match-card">
                <div className="match-card-title">SPRT</div>
                <label className="match-checkbox">
                  <input type="checkbox" disabled={isLocked} checked={config.sprt.enabled} onChange={(e) => setConfig((p) => ({ ...p, sprt: { ...p.sprt, enabled: e.target.checked } }))} />
                  <span>Enable SPRT</span>
                </label>

                <div className="match-preset-row">
                  {SPRT_PRESETS.map((pr) => (
                    <button
                      key={pr.id}
                      type="button"
                      disabled={isLocked || !config.sprt.enabled}
                      className={`preset-pill ${elo0Val === pr.elo0 && elo1Val === pr.elo1 ? 'preset-pill-active' : ''}`}
                      onClick={() => setConfig((p) => ({ ...p, sprt: { ...p.sprt, elo0: pr.elo0, elo1: pr.elo1, alpha: 0.05, beta: 0.05 } }))}
                    >
                      {pr.label}
                    </button>
                  ))}
                </div>

                <div className="field-group">
                  <label className="field-label">Model</label>
                  <select className="select-input" disabled={isLocked || !config.sprt.enabled} value={config.sprt.model} onChange={(e) => setConfig((p) => ({ ...p, sprt: { ...p.sprt, model: e.target.value } }))}>
                    <option value="pentanomial">Pentanomial</option>
                    <option value="trinomial">Trinomial</option>
                  </select>
                </div>

                <div className="match-grid-2">
                  <div className="field-group">
                    <label className="field-label">Elo0 (H0)</label>
                    <input
                      type="number"
                      step="0.5"
                      className="text-input mono"
                      disabled={isLocked || !config.sprt.enabled}
                      value={config.sprt.elo0}
                      onChange={(e) => setConfig((p) => ({ ...p, sprt: { ...p.sprt, elo0: parseNumOrKeep(e.target.value, p.sprt.elo0) } }))}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Elo1 (H1)</label>
                    <input
                      type="number"
                      step="0.5"
                      className="text-input mono"
                      disabled={isLocked || !config.sprt.enabled}
                      value={config.sprt.elo1}
                      onChange={(e) => setConfig((p) => ({ ...p, sprt: { ...p.sprt, elo1: parseNumOrKeep(e.target.value, p.sprt.elo1) } }))}
                    />
                  </div>
                </div>

                <div className="match-grid-2">
                  <div className="field-group">
                    <label className="field-label">Alpha</label>
                    <input
                      type="number"
                      step="0.01"
                      className="text-input mono"
                      disabled={isLocked || !config.sprt.enabled}
                      value={config.sprt.alpha}
                      onChange={(e) => setConfig((p) => ({ ...p, sprt: { ...p.sprt, alpha: parseNumOrKeep(e.target.value, p.sprt.alpha) } }))}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Beta</label>
                    <input
                      type="number"
                      step="0.01"
                      className="text-input mono"
                      disabled={isLocked || !config.sprt.enabled}
                      value={config.sprt.beta}
                      onChange={(e) => setConfig((p) => ({ ...p, sprt: { ...p.sprt, beta: parseNumOrKeep(e.target.value, p.sprt.beta) } }))}
                    />
                  </div>
                </div>
              </div>

              <div className="match-card">
                <div className="match-card-title">BayesElo</div>
                <div className="field-group">
                  <label className="field-label">Base Elo (optional)</label>
                  <input
                    type="number"
                    className="text-input mono"
                    disabled={isLocked}
                    placeholder="Blank = +/- estimate"
                    value={config.baseElo}
                    onChange={(e) => setConfig((p) => ({ ...p, baseElo: e.target.value }))}
                  />
                </div>
              </div>
            </div>
          )}

          {setupTab === 'openings' && (
            <div className="match-form-stack">
              <div className="match-card">
                <div className="match-card-title">Opening Book</div>
                <div className="field-group">
                  <label className="field-label">Source</label>
                  <select className="select-input" disabled={isLocked} value={config.opening.mode} onChange={(e) => setConfig((p) => ({ ...p, opening: { ...p.opening, mode: e.target.value } }))}>
                    <option value="random">Random Plies</option>
                    <option value="book">Book File (.utttn / .txt / .ut3g)</option>
                    <option value="startpos">Start Position</option>
                  </select>
                </div>

                {config.opening.mode === 'random' && (
                  <div className="match-grid-2">
                    <div className="field-group">
                      <label className="field-label">Plies</label>
                      <input type="number" min={1} max={16} className="text-input mono" disabled={isLocked} value={config.opening.randomPlies} onChange={(e) => setConfig((p) => ({ ...p, opening: { ...p.opening, randomPlies: parseNumOrKeep(e.target.value, p.opening.randomPlies) } }))} />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Seed</label>
                      <input type="number" className="text-input mono" disabled={isLocked} value={config.opening.seed} onChange={(e) => setConfig((p) => ({ ...p, opening: { ...p.opening, seed: parseNumOrKeep(e.target.value, p.opening.seed) } }))} />
                    </div>
                  </div>
                )}

                {config.opening.mode === 'book' && (
                  <>
                    <div className="field-group">
                      <label className="field-label">File</label>
                      <div className="match-path-row">
                        <input type="text" className="text-input mono" readOnly placeholder="Select book..." value={config.opening.filePath} />
                        <button type="button" className="btn btn-secondary" disabled={isLocked} onClick={handlePickBook}>Load</button>
                      </div>
                      {config.opening.filePath && (
                        <div className="field-hint mono">{config.opening.bookCount} loaded{config.opening.bookSkipped > 0 ? ` (${config.opening.bookSkipped} skipped)` : ''}</div>
                      )}
                    </div>
                    <div className="match-grid-2">
                      <div className="field-group">
                        <label className="field-label">Order</label>
                        <select className="select-input" disabled={isLocked} value={config.opening.order} onChange={(e) => setConfig((p) => ({ ...p, opening: { ...p.opening, order: e.target.value } }))}>
                          <option value="sequential">Sequential</option>
                          <option value="random">Random</option>
                        </select>
                      </div>
                      <div className="field-group">
                        <label className="field-label">Max Plies</label>
                        <input type="number" min={1} max={30} className="text-input mono" disabled={isLocked} value={config.opening.bookPlies} onChange={(e) => setConfig((p) => ({ ...p, opening: { ...p.opening, bookPlies: parseNumOrKeep(e.target.value, p.opening.bookPlies) } }))} />
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="match-card">
                <div className="match-card-title">Adjudication &amp; Output</div>
                <div className="adj-action-block">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={isLocked}
                    onClick={() => setAdjModalOpen(true)}
                  >
                    Adjudication Settings...
                  </button>
                  <div className="adj-summary-chip mono">
                    <span>Draw: {config.adjudication.drawEnabled ? `${config.adjudication.drawMoveNumber}+ / ${config.adjudication.drawCount}p / ${config.adjudication.drawScore}cb` : 'off'}</span>
                    <span>Resign: {config.adjudication.resignEnabled ? `${config.adjudication.resignCount}p / -${config.adjudication.resignScore}cb` : 'off'}</span>
                    <span>Cap: {config.maxPlies}p</span>
                  </div>
                </div>
                <div className="field-group">
                  <label className="field-label">Stream .ut3g Output</label>
                  <div className="match-path-row">
                    <input type="text" className="text-input mono" readOnly placeholder="None" value={config.outputUt3gPath} />
                    <button type="button" className="btn btn-secondary" disabled={isLocked} onClick={handlePickOutput}>Choose</button>
                  </div>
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
                <span className="match-name-a">{displayNameA}</span>
                <span className="match-vs">vs</span>
                <span className="match-name-b">{displayNameB}</span>
              </div>
              <div className="match-matchup-meta">
                <span className={`match-badge ${badge.cls}`}>{badge.label}</span>
                <span className="mono">{config.gridSpec}</span>
                <span className="mono">
                  {config.timeControl.mode === 'clock'
                    ? `${(toFiniteNum(config.timeControl.baseMs, 10000) / 1000).toFixed(0)}s+${(toFiniteNum(config.timeControl.incMs, 100) / 1000).toFixed(2)}s`
                    : config.timeControl.mode}
                </span>
                <span className="mono">{config.concurrency}x</span>
                {config.sprt.enabled && <span className="mono">SPRT [{elo0Val}, {elo1Val}]</span>}
              </div>
            </div>

            <div className="match-controls-row">
              {!isLocked && (
                <button type="button" className="btn btn-primary" onClick={handleStart}>
                  <IconPlay className="btn-icon-sm" />
                  <span>{sourceMode === 'github' ? 'Compile & Run' : 'Start'}</span>
                </button>
              )}
              {status === 'running' && (
                <button type="button" className="btn btn-secondary" onClick={handlePause}>Pause</button>
              )}
              {status === 'paused' && (
                <button type="button" className="btn btn-primary" onClick={handleResume}>Resume</button>
              )}
              {isLocked && (
                <button type="button" className="btn btn-danger" onClick={handleStop}>
                  <IconStop className="btn-icon-sm" />
                  <span>{isBuilding ? 'Cancel' : 'Stop'}</span>
                </button>
              )}
              {!isLocked && completedGames > 0 && (
                <>
                  <button type="button" className="btn btn-secondary" onClick={() => handleExportSummary('json')}>JSON</button>
                  <button type="button" className="btn btn-secondary" onClick={() => handleExportSummary('csv')}>CSV</button>
                  <button type="button" className="btn btn-ghost" onClick={handleReset}>Reset</button>
                </>
              )}
            </div>
          </div>

          {sourceMode === 'github' && (
            <div className="qox-pipeline">
              <div className={`qox-step ${buildStage === 'building_test' ? 'qox-step-active' : (step1Done ? 'qox-step-done' : '')}`}>
                <span className="qox-step-num">1</span>
                <span>Branch</span>
              </div>
              <div className="qox-step-line" />
              <div className={`qox-step ${buildStage === 'building_base' ? 'qox-step-active' : (step2Done ? 'qox-step-done' : '')}`}>
                <span className="qox-step-num">2</span>
                <span>Master</span>
              </div>
              <div className="qox-step-line" />
              <div className={`qox-step ${status === 'running' ? 'qox-step-active' : (step3Done ? 'qox-step-done' : '')}`}>
                <span className="qox-step-num">3</span>
                <span>Match</span>
              </div>
              <div className="qox-step-line" />
              <div className={`qox-step ${step3Done ? 'qox-step-done' : ''}`}>
                <span className="qox-step-num">4</span>
                <span>Verdict</span>
              </div>
            </div>
          )}

          {buildMessage && isBuilding && <div className="qox-build-status mono">{buildMessage}</div>}
          {errorMsg && <div className="match-error-banner">{errorMsg}</div>}

          <div className="match-progress-block">
            <div className="match-progress-labels">
              <span className="mono">
                <strong>{completedGames.toLocaleString()}</strong> / {totalGames.toLocaleString()} ({pctComplete.toFixed(1)}%)
              </span>
              <span className="mono match-progress-speed">
                {matchState?.gamesPerSec ? `${matchState.gamesPerSec.toFixed(2)} g/s` : '0.00 g/s'}
                {' • '}
                {formatDuration(matchState?.elapsedMs)}
                {matchState?.etaMs ? ` • ETA ${formatDuration(matchState.etaMs)}` : ''}
              </span>
            </div>
            <div className="match-progress-track">
              <div className="match-progress-fill" style={{ width: `${pctComplete}%` }} />
            </div>
          </div>

          {config.sprt.enabled && (
            <div className="sprt-gauge-block">
              <div className="sprt-gauge-header">
                <span className="sprt-title">LLR ({sprt?.model || config.sprt.model})</span>
                <span className="mono sprt-readout">
                  <strong>{sprtLlr.toFixed(3)}</strong> ({sprtLower.toFixed(2)} .. +{sprtUpper.toFixed(2)})
                </span>
              </div>
              <div className="sprt-track">
                <div className="sprt-zero-tick" style={{ left: `${sprtZeroPos}%` }} />
                {sprtLlr >= 0 ? (
                  <div className="sprt-fill sprt-fill-pos" style={{ left: `${sprtZeroPos}%`, width: `${Math.max(0, sprtLlrPos - sprtZeroPos)}%` }} />
                ) : (
                  <div className="sprt-fill sprt-fill-neg" style={{ left: `${sprtLlrPos}%`, width: `${Math.max(0, sprtZeroPos - sprtLlrPos)}%` }} />
                )}
              </div>
              <div className="sprt-axis mono">
                <span>H0 ({elo0Val}) = {sprtLower.toFixed(2)}</span>
                <span>0.00</span>
                <span>H1 ({elo1Val}) = +{sprtUpper.toFixed(2)}</span>
              </div>
            </div>
          )}
        </div>

        <div className="match-metrics-grid">
          <div className="metric-card metric-card-accent">
            <div className="metric-label">{hasBaseElo ? 'BayesElo' : 'BayesElo Diff'}</div>
            <div className="metric-value mono">{bayesHeadline}</div>
            <div className="metric-sub mono">
              {bayes?.ready && bayes.error95 !== null ? `± ${bayes.error95.toFixed(1)}` : '—'}
              {bayes?.ready && bayes.drawElo !== null ? ` • Draw ${bayes.drawElo.toFixed(0)}` : ''}
            </div>
          </div>

          <div className="metric-card">
            <div className="metric-label">{hasBaseElo ? 'Logistic Elo' : 'Elo Diff'}</div>
            <div className="metric-value mono">{stdHeadline}</div>
            <div className="metric-sub mono">
              {standard?.ready && standard.error95 !== null ? `± ${standard.error95.toFixed(1)} (95% CI)` : '—'}
            </div>
          </div>

          <div className="metric-card">
            <div className="metric-label">LOS</div>
            <div className="metric-value mono">
              {standard?.ready && standard.los !== null ? `${standard.los.toFixed(1)}%` : '—'}
            </div>
            <div className="metric-sub mono">
              {completedGames > 0 ? `${scorePct.toFixed(2)}% (+${wins} =${draws} -${losses})` : '—'}
            </div>
          </div>

          <div className="metric-card">
            <div className="metric-label">nElo (Penta)</div>
            <div className="metric-value mono">{pentaStats?.ready ? formatSigned(pentaStats.nElo, 1) : '—'}</div>
            <div className="metric-sub mono">
              {pentaStats?.ready ? `${pentaStats.pairs}p${pentaStats.nEloError95 !== null ? ` • ± ${pentaStats.nEloError95.toFixed(1)}` : ''}` : '—'}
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
            <span className="wdl-legend-win">W {wins} ({winPct.toFixed(1)}%)</span>
            <span className="wdl-legend-draw">D {draws} ({drawPct.toFixed(1)}%)</span>
            <span className="wdl-legend-loss">L {losses} ({lossPct.toFixed(1)}%)</span>
            <span className="wdl-legend-penta">
              Penta [{penta.ll}, {penta.ld}, {penta.dd + penta.wl}, {penta.wd}, {penta.ww}]
            </span>
          </div>
          <div className="term-pills-row mono">
            <span className="term-pill">Normal {terms.normal}</span>
            <span className="term-pill">Timeout {terms.timeout}</span>
            <span className="term-pill">Illegal {terms.illegal}</span>
            <span className="term-pill">Crash {terms.crash}</span>
            <span className="term-pill">Adj {terms.adjudicated}</span>
            <span className="term-pill">Cap {terms.maxPlies}</span>
          </div>
        </div>

        <div className="match-tables-card">
          <div className="match-tables-header">
            <div className="match-subtabs match-subtabs-inline">
              <button type="button" className={`match-subtab-btn ${dashTab === 'graphs' ? 'match-subtab-active' : ''}`} onClick={() => setDashTab('graphs')}>Graphs</button>
              <button type="button" className={`match-subtab-btn ${dashTab === 'workers' ? 'match-subtab-active' : ''}`} onClick={() => setDashTab('workers')}>Workers ({workers.length})</button>
              <button type="button" className={`match-subtab-btn ${dashTab === 'games' ? 'match-subtab-active' : ''}`} onClick={() => setDashTab('games')}>Games ({recentGames.length})</button>
              <button type="button" className={`match-subtab-btn ${dashTab === 'build' ? 'match-subtab-active' : ''}`} onClick={() => setDashTab('build')}>Build ({buildLogs.length})</button>
            </div>
          </div>

          {dashTab === 'graphs' && (
            <div className="qox-charts-grid">
              <LlrChart history={history} lowerBound={sprtLower} upperBound={sprtUpper} />
              <EloChart history={history} />
              <PentaChart penta={penta} />
            </div>
          )}

          {dashTab === 'workers' && (
            <div className="match-table-scroll">
              {workers.length === 0 ? (
                <div className="empty-state">No active workers.</div>
              ) : (
                <table className="match-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Status</th>
                      <th>Game</th>
                      <th>X</th>
                      <th>O</th>
                      <th>Open</th>
                      <th>Ply</th>
                      <th>Eval</th>
                    </tr>
                  </thead>
                  <tbody className="mono">
                    {workers.map((w) => (
                      <tr key={w.id}>
                        <td>{w.id}</td>
                        <td><span className={`worker-dot worker-${w.status}`} />{w.status}</td>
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
                <div className="empty-state">No completed games yet.</div>
              ) : (
                <table className="match-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>X</th>
                      <th>O</th>
                      <th>Result</th>
                      <th>Reason</th>
                      <th>Plies</th>
                      <th>Time</th>
                      <th />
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
                          <button type="button" className="btn-link" onClick={() => onInspectGame && onInspectGame(g)}>Inspect</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {dashTab === 'build' && (
            <div className="qox-build-log mono">
              {buildLogs.length === 0 ? (
                <div className="empty-state">Compiler output appears here.</div>
              ) : (
                buildLogs.map((entry, idx) => (
                  <div key={idx} className="qox-log-line">
                    <span className="qox-log-stage">[{entry.stage}]</span>
                    <span>{entry.text}</span>
                  </div>
                ))
              )}
              <div ref={buildLogEndRef} />
            </div>
          )}
        </div>
      </section>

      {adjModalOpen && (
        <div className="modal-backdrop" onClick={() => setAdjModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Adjudication Settings</h3>
              <button type="button" className="sidebar-close-btn" onClick={() => setAdjModalOpen(false)} aria-label="Close">&times;</button>
            </div>
            <div className="modal-form-body">
              <div className="field-group">
                <label className="field-label">Max Plies</label>
                <input
                  type="number"
                  min={20}
                  max={500}
                  className="text-input mono"
                  disabled={isLocked}
                  value={config.maxPlies}
                  onChange={(e) => setConfig((p) => ({ ...p, maxPlies: parseNumOrKeep(e.target.value, p.maxPlies) }))}
                />
              </div>

              <div className="match-card">
                <label className="match-checkbox">
                  <input type="checkbox" disabled={isLocked} checked={config.adjudication.drawEnabled} onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, drawEnabled: e.target.checked } }))} />
                  <span>Draw Adjudication</span>
                </label>
                <div className="match-grid-3">
                  <div className="field-group">
                    <label className="field-label">After Ply</label>
                    <input type="number" min={2} className="text-input mono" disabled={isLocked || !config.adjudication.drawEnabled} value={config.adjudication.drawMoveNumber} onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, drawMoveNumber: parseNumOrKeep(e.target.value, p.adjudication.drawMoveNumber) } }))} />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Plies</label>
                    <input type="number" min={2} className="text-input mono" disabled={isLocked || !config.adjudication.drawEnabled} value={config.adjudication.drawCount} onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, drawCount: parseNumOrKeep(e.target.value, p.adjudication.drawCount) } }))} />
                  </div>
                  <div className="field-group">
                    <label className="field-label">|Eval| &le; cb</label>
                    <input type="number" min={0} className="text-input mono" disabled={isLocked || !config.adjudication.drawEnabled} value={config.adjudication.drawScore} onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, drawScore: parseNumOrKeep(e.target.value, p.adjudication.drawScore) } }))} />
                  </div>
                </div>
              </div>

              <div className="match-card">
                <label className="match-checkbox">
                  <input type="checkbox" disabled={isLocked} checked={config.adjudication.resignEnabled} onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, resignEnabled: e.target.checked } }))} />
                  <span>Resign Adjudication</span>
                </label>
                <div className="match-grid-2">
                  <div className="field-group">
                    <label className="field-label">Plies</label>
                    <input type="number" min={1} className="text-input mono" disabled={isLocked || !config.adjudication.resignEnabled} value={config.adjudication.resignCount} onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, resignCount: parseNumOrKeep(e.target.value, p.adjudication.resignCount) } }))} />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Score &le; -cb</label>
                    <input type="number" min={50} className="text-input mono" disabled={isLocked || !config.adjudication.resignEnabled} value={config.adjudication.resignScore} onChange={(e) => setConfig((p) => ({ ...p, adjudication: { ...p.adjudication, resignScore: parseNumOrKeep(e.target.value, p.adjudication.resignScore) } }))} />
                  </div>
                </div>
              </div>

              <div className="modal-footer-row">
                <button type="button" className="btn btn-primary" onClick={() => setAdjModalOpen(false)}>Done</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
