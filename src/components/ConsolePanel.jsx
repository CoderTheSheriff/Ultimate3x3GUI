import React, { useState, useRef, useEffect } from 'react';
import { IconCopy } from './SvgIcons';

const QUICK_CMDS = ['hello', 'about', 'listopt', 'show', 'eval', 'bench 4'];

export default function ConsolePanel({
  logs,
  activeSlot,
  onSelectSlot,
  onSendRawCommand,
  onClearLogs,
  onCopyLogs,
  connected
}) {
  const [cmd, setCmd] = useState('');
  const [filter, setFilter] = useState('');
  const [cmdHistory, setCmdHistory] = useState([]);
  const [histIdx, setHistIdx] = useState(-1);
  const bottomRef = useRef(null);

  useEffect(() => {
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ block: 'end' });
    }
  }, [logs.length]);

  const filtered = filter.trim()
    ? logs.filter((l) => l.text.toLowerCase().includes(filter.trim().toLowerCase()))
    : logs;

  const submit = (e) => {
    e.preventDefault();
    const trimmed = cmd.trim();
    if (!trimmed) return;
    onSendRawCommand(activeSlot, trimmed);
    setCmdHistory((prev) => [trimmed, ...prev.slice(0, 49)]);
    setHistIdx(-1);
    setCmd('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowUp' && cmdHistory.length > 0) {
      e.preventDefault();
      const next = Math.min(histIdx + 1, cmdHistory.length - 1);
      setHistIdx(next);
      setCmd(cmdHistory[next]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIdx <= 0) {
        setHistIdx(-1);
        setCmd('');
      } else {
        const next = histIdx - 1;
        setHistIdx(next);
        setCmd(cmdHistory[next]);
      }
    }
  };

  return (
    <div className="panel-stack panel-full">
      <section className="card-block card-grow">
        <div className="section-head">
          <h3 className="section-title">U3P Console</h3>
          <div className="inline-actions">
            <select
              className="select-input input-xs"
              value={activeSlot}
              onChange={(e) => onSelectSlot(e.target.value)}
              aria-label="Target engine slot"
            >
              <option value="A">Slot A</option>
              <option value="B">Slot B</option>
            </select>
            <button type="button" className="btn-link" onClick={onCopyLogs} title="Copy log">
              <IconCopy className="btn-icon-sm" />
              <span>Copy</span>
            </button>
            <button type="button" className="btn-link" onClick={onClearLogs}>Clear</button>
          </div>
        </div>

        <input
          type="text"
          className="text-input input-sm"
          placeholder="Filter console output..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />

        <div className="preset-row">
          {QUICK_CMDS.map((q) => (
            <button
              key={q}
              type="button"
              className="chip-btn"
              disabled={!connected}
              onClick={() => onSendRawCommand(activeSlot, q)}
            >
              {q}
            </button>
          ))}
        </div>

        <div className="console-output">
          {filtered.length === 0 ? (
            <div className="empty-hint">No U3P traffic recorded yet.</div>
          ) : (
            filtered.map((entry) => (
              <div key={entry.id} className={`console-line console-${entry.dir}`}>
                <span className="console-slot">[{entry.slot}]</span>
                <span className="console-dir">{entry.dir === 'in' ? '<<' : entry.dir === 'out' ? '>>' : '--'}</span>
                <span className="console-text">{entry.text}</span>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        <form className="console-form" onSubmit={submit}>
          <input
            type="text"
            className="text-input form-grow"
            placeholder={connected ? `Send U3P command to Engine ${activeSlot}...` : 'Load an engine to send commands'}
            value={cmd}
            onChange={(e) => setCmd(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={!connected}
          />
          <button type="submit" className="btn btn-primary" disabled={!connected || !cmd.trim()}>
            Send
          </button>
        </form>
      </section>
    </div>
  );
}
