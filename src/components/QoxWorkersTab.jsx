import React, { useState, useEffect } from 'react';
import { IconPlay, IconStop } from './SvgIcons';

const WORKER_PREFS_KEY = 'ultimate3x3gui-worker-prefs-v1';

function loadPrefs() {
  try {
    const raw = localStorage.getItem(WORKER_PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

export default function QoxWorkersTab({
  apiUrl,
  onApiUrlChange,
  apiKey,
  onApiKeyChange,
  activeWorkers = [],
  localWorkers = [],
  workerStatus,
  workerLogs = [],
  onClearWorkerLogs,
  systemSpecs,
  onStartWorker,
  onStopWorker,
  compact = false
}) {
  const saved = loadPrefs();
  const maxCores = Math.max(1, Number(systemSpecs?.cores) || 4);
  const [username, setUsername] = useState(saved.username || '');
  const [cores, setCores] = useState(saved.cores || Math.max(1, Math.floor(maxCores / 2)));
  const [expandedUuid, setExpandedUuid] = useState(null);
  const [copiedUuid, setCopiedUuid] = useState(null);
  const [showLog, setShowLog] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    if (!username && systemSpecs?.defaultUsername) {
      setUsername(systemSpecs.defaultUsername);
    }
  }, [systemSpecs?.defaultUsername, username]);

  useEffect(() => {
    try {
      localStorage.setItem(WORKER_PREFS_KEY, JSON.stringify({ username, cores }));
    } catch (_) {}
  }, [username, cores]);

  const isRunning = Boolean(workerStatus?.running);

  const handleToggleStart = async () => {
    setErrMsg('');
    if (isRunning) {
      if (onStopWorker) await onStopWorker();
      return;
    }
    if (!apiUrl || apiUrl.includes('YOUR-APP-NAME.koyeb.app')) {
      setErrMsg('Enter your Koyeb API URL first.');
      return;
    }
    if (!username.trim()) {
      setErrMsg('Enter a worker username.');
      return;
    }
    if (onStartWorker) {
      const res = await onStartWorker({
        username: username.trim(),
        cores: Math.max(1, Math.min(maxCores, Number(cores) || 1)),
        apiUrl,
        apiKey
      });
      if (!res?.ok) setErrMsg(res?.error || 'Failed to start worker.');
    }
  };

  const handleUuidClick = (uuid) => {
    if (!uuid) return;
    setExpandedUuid((prev) => (prev === uuid ? null : uuid));
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(uuid).then(() => {
        setCopiedUuid(uuid);
        setTimeout(() => setCopiedUuid((c) => (c === uuid ? null : c)), 1400);
      }).catch(() => {});
    }
  };

  return (
    <div className="qox-workers-wrap">
      {!compact && (
        <div className="qox-worker-donate-bar">
          <div className="qox-worker-fields">
            <div className="field-group qox-wf-user">
              <label className="field-label">Username</label>
              <input
                type="text"
                className="text-input mono"
                disabled={isRunning}
                placeholder="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
            <div className="field-group qox-wf-cores">
              <label className="field-label">Cores (max {maxCores})</label>
              <input
                type="number"
                min={1}
                max={maxCores}
                className="text-input mono"
                disabled={isRunning}
                value={cores}
                onChange={(e) => setCores(Math.max(1, Math.min(maxCores, parseInt(e.target.value, 10) || 1)))}
              />
            </div>
            <div className="field-group qox-wf-url">
              <label className="field-label">API Server URL</label>
              <input
                type="text"
                className="text-input mono"
                disabled={isRunning}
                placeholder="https://YOUR-APP-NAME.koyeb.app"
                value={apiUrl}
                onChange={(e) => onApiUrlChange && onApiUrlChange(e.target.value)}
              />
            </div>
            <div className="field-group qox-wf-key">
              <label className="field-label">API Key (optional)</label>
              <input
                type="password"
                className="text-input mono"
                disabled={isRunning}
                placeholder="Optional"
                value={apiKey}
                onChange={(e) => onApiKeyChange && onApiKeyChange(e.target.value)}
              />
            </div>
            <div className="qox-worker-actions">
              <button
                type="button"
                className={`btn ${isRunning ? 'btn-danger' : 'btn-primary'}`}
                onClick={handleToggleStart}
              >
                {isRunning ? <IconStop className="btn-icon-sm" /> : <IconPlay className="btn-icon-sm" />}
                <span>{isRunning ? 'Stop' : 'Start'}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowLog((v) => !v)}
              >
                {showLog ? 'Hide Log' : `Log (${workerLogs.length})`}
              </button>
            </div>
          </div>

          <div className="qox-worker-status-strip mono">
            <span>
              <span className={`worker-dot worker-${isRunning ? (workerStatus?.state === 'running' ? 'playing' : 'starting') : 'idle'}`} />
              {isRunning ? `${workerStatus?.state || 'idle'} | ${workerStatus?.runningOn || 'Idle'}` : 'offline'}
            </span>
            {systemSpecs && (
              <span className="qox-worker-spec-summary">
                {systemSpecs.system} ({systemSpecs.arch}) | {systemSpecs.ram} | {systemSpecs.compiler} | UUID: {systemSpecs.shortUuid}
              </span>
            )}
          </div>

          {errMsg && <div className="match-error-banner">{errMsg}</div>}

          {showLog && (
            <div className="qox-worker-log-box mono">
              <div className="qox-worker-log-head">
                <span>Worker Output</span>
                {onClearWorkerLogs && (
                  <button type="button" className="btn-link" onClick={onClearWorkerLogs}>Clear</button>
                )}
              </div>
              {workerLogs.length === 0 ? (
                <div className="qox-worker-log-empty">No worker events yet.</div>
              ) : (
                workerLogs.slice(-80).map((item, idx) => (
                  <div key={idx} className="qox-log-line">
                    <span className="qox-log-stage">[{new Date(item.ts).toLocaleTimeString()}]</span>
                    <span>{item.text}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      <div className="match-table-scroll">
        {activeWorkers.length === 0 ? (
          <div className="empty-state">No active workers.</div>
        ) : (
          <table className="match-table qox-workers-table">
            <thead>
              <tr>
                <th>Username</th>
                <th>Cores</th>
                <th>UUID</th>
                <th>MNPS</th>
                <th>RAM</th>
                <th>System</th>
                <th>Arch</th>
                <th>Compiler</th>
                <th>Worker</th>
                <th>Running on</th>
              </tr>
            </thead>
            <tbody className="mono">
              {activeWorkers.map((w) => {
                const fullUuid = String(w.uuid || '');
                const shortUuid = fullUuid.slice(0, 8) || '—';
                const isExpanded = expandedUuid === fullUuid;
                return (
                  <tr key={fullUuid || `${w.username}-${w.cores}`}>
                    <td className="sans-cell">
                      <span className={`worker-dot worker-${w.status === 'running' ? 'playing' : 'starting'}`} />
                      {w.username || 'worker'}
                    </td>
                    <td>{w.cores}</td>
                    <td>
                      <button
                        type="button"
                        className="qox-uuid-btn mono"
                        title="Click to toggle full UUID and copy"
                        onClick={() => handleUuidClick(fullUuid)}
                      >
                        {isExpanded ? fullUuid : shortUuid}
                        {copiedUuid === fullUuid ? ' (copied)' : ''}
                      </button>
                    </td>
                    <td>{Number(w.mnps) > 0 ? Number(w.mnps).toFixed(2) : '—'}</td>
                    <td>{w.ram || '—'}</td>
                    <td className="sans-cell">{w.system || '—'}</td>
                    <td>{w.arch || '—'}</td>
                    <td>{w.compiler || '—'}</td>
                    <td>{w.workerVersion || 'QOXWorker'}</td>
                    <td className="qox-running-on">{w.runningOn || 'Idle'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {!compact && localWorkers.length > 0 && (
        <div className="qox-local-threads-block">
          <div className="qox-local-threads-title">Local Match Threads ({localWorkers.length})</div>
          <div className="match-table-scroll">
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
                {localWorkers.map((w) => (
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
          </div>
        </div>
      )}
    </div>
  );
}
