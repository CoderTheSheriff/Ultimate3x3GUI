import React from 'react';

export function LlrChart({ history, lowerBound = -2.9444, upperBound = 2.9444 }) {
  const w = 460;
  const h = 175;
  const padL = 44;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const pts = Array.isArray(history) && history.length > 0 ? history : [];
  const maxGames = pts.length > 0 ? Math.max(10, pts[pts.length - 1].games) : 100;
  const yMin = Math.min(lowerBound * 1.15, ...pts.map((p) => p.llr));
  const yMax = Math.max(upperBound * 1.15, ...pts.map((p) => p.llr));
  const ySpan = Math.max(0.1, yMax - yMin);

  const sx = (g) => padL + (g / maxGames) * plotW;
  const sy = (v) => padT + ((yMax - v) / ySpan) * plotH;

  const linePath = pts.length > 0
    ? pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${sx(p.games).toFixed(1)},${sy(p.llr).toFixed(1)}`).join(' ')
    : '';

  const last = pts.length > 0 ? pts[pts.length - 1] : null;
  const strokeColor = last && last.llr < 0 ? '#E11D48' : '#10B981';

  return (
    <div className="qox-chart-card">
      <div className="qox-chart-header">
        <span className="qox-chart-title">SPRT LLR Trajectory</span>
        <span className="qox-chart-sub mono">
          {last ? `LLR ${last.llr.toFixed(3)} @ ${last.games} games` : 'Waiting for games'}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="qox-svg-chart" role="img" aria-label="SPRT LLR Trajectory">
        <line x1={padL} y1={sy(upperBound)} x2={w - padR} y2={sy(upperBound)} stroke="#10B981" strokeDasharray="4 4" strokeWidth="1.2" opacity="0.85" />
        <line x1={padL} y1={sy(0)} x2={w - padR} y2={sy(0)} stroke="currentColor" strokeOpacity="0.22" strokeWidth="1" />
        <line x1={padL} y1={sy(lowerBound)} x2={w - padR} y2={sy(lowerBound)} stroke="#E11D48" strokeDasharray="4 4" strokeWidth="1.2" opacity="0.85" />

        <text x={padL - 6} y={sy(upperBound) + 4} textAnchor="end" className="qox-axis-txt" fill="#10B981">+{upperBound.toFixed(2)}</text>
        <text x={padL - 6} y={sy(0) + 4} textAnchor="end" className="qox-axis-txt">0.0</text>
        <text x={padL - 6} y={sy(lowerBound) + 4} textAnchor="end" className="qox-axis-txt" fill="#E11D48">{lowerBound.toFixed(2)}</text>

        <text x={padL} y={h - 6} textAnchor="start" className="qox-axis-txt">0</text>
        <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" className="qox-axis-txt">{Math.round(maxGames / 2)}</text>
        <text x={w - padR} y={h - 6} textAnchor="end" className="qox-axis-txt">{maxGames}g</text>

        {linePath && (
          <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        )}
        {last && (
          <circle cx={sx(last.games)} cy={sy(last.llr)} r="3.8" fill={strokeColor} />
        )}
      </svg>
    </div>
  );
}

export function EloChart({ history }) {
  const w = 460;
  const h = 175;
  const padL = 44;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const pts = Array.isArray(history) && history.length > 0 ? history : [];
  const maxGames = pts.length > 0 ? Math.max(10, pts[pts.length - 1].games) : 100;

  let minV = -25;
  let maxV = 25;
  for (const p of pts) {
    const err = Math.min(180, p.err95 || 0);
    if (p.elo - err < minV) minV = p.elo - err;
    if (p.elo + err > maxV) maxV = p.elo + err;
  }
  const bound = Math.max(25, Math.min(240, Math.max(Math.abs(minV), Math.abs(maxV)) * 1.1));
  const yMin = -bound;
  const yMax = bound;
  const ySpan = yMax - yMin;

  const sx = (g) => padL + (g / maxGames) * plotW;
  const sy = (v) => padT + ((yMax - Math.max(yMin, Math.min(yMax, v))) / ySpan) * plotH;

  let bandPath = '';
  if (pts.length > 1) {
    const upper = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.games).toFixed(1)},${sy(p.elo + Math.min(180, p.err95 || 0)).toFixed(1)}`).join(' ');
    const lower = [...pts].reverse().map((p) => `L${sx(p.games).toFixed(1)},${sy(p.elo - Math.min(180, p.err95 || 0)).toFixed(1)}`).join(' ');
    bandPath = `${upper} ${lower} Z`;
  }

  const linePath = pts.length > 0
    ? pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${sx(p.games).toFixed(1)},${sy(p.elo).toFixed(1)}`).join(' ')
    : '';

  const last = pts.length > 0 ? pts[pts.length - 1] : null;

  return (
    <div className="qox-chart-card">
      <div className="qox-chart-header">
        <span className="qox-chart-title">Elo Convergence (± 95% CI)</span>
        <span className="qox-chart-sub mono">
          {last ? `${last.elo >= 0 ? '+' : ''}${last.elo.toFixed(1)}${last.err95 !== null ? ` ± ${last.err95.toFixed(1)}` : ''}` : 'Waiting for games'}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="qox-svg-chart" role="img" aria-label="Elo Convergence">
        <line x1={padL} y1={sy(bound * 0.6)} x2={w - padR} y2={sy(bound * 0.6)} stroke="currentColor" strokeOpacity="0.1" strokeWidth="1" />
        <line x1={padL} y1={sy(0)} x2={w - padR} y2={sy(0)} stroke="currentColor" strokeOpacity="0.28" strokeDasharray="3 3" strokeWidth="1.2" />
        <line x1={padL} y1={sy(-bound * 0.6)} x2={w - padR} y2={sy(-bound * 0.6)} stroke="currentColor" strokeOpacity="0.1" strokeWidth="1" />

        <text x={padL - 6} y={sy(bound * 0.6) + 4} textAnchor="end" className="qox-axis-txt">+{Math.round(bound * 0.6)}</text>
        <text x={padL - 6} y={sy(0) + 4} textAnchor="end" className="qox-axis-txt">0</text>
        <text x={padL - 6} y={sy(-bound * 0.6) + 4} textAnchor="end" className="qox-axis-txt">-{Math.round(bound * 0.6)}</text>

        <text x={padL} y={h - 6} textAnchor="start" className="qox-axis-txt">0</text>
        <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" className="qox-axis-txt">{Math.round(maxGames / 2)}</text>
        <text x={w - padR} y={h - 6} textAnchor="end" className="qox-axis-txt">{maxGames}g</text>

        {bandPath && (
          <path d={bandPath} fill="#3B82F6" fillOpacity="0.18" />
        )}
        {linePath && (
          <path d={linePath} fill="none" stroke="#3B82F6" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        )}
        {last && (
          <circle cx={sx(last.games)} cy={sy(last.elo)} r="3.8" fill="#3B82F6" />
        )}
      </svg>
    </div>
  );
}

export function PentaChart({ penta }) {
  const items = [
    { key: 'LL', count: penta?.ll || 0, color: '#E11D48' },
    { key: 'LD', count: penta?.ld || 0, color: '#F97316' },
    { key: 'DD/WL', count: (penta?.dd || 0) + (penta?.wl || 0), color: '#64748B' },
    { key: 'WD', count: penta?.wd || 0, color: '#38BDF8' },
    { key: 'WW', count: penta?.ww || 0, color: '#10B981' }
  ];
  const total = items.reduce((a, b) => a + b.count, 0);
  const maxC = Math.max(1, ...items.map((i) => i.count));

  return (
    <div className="qox-chart-card">
      <div className="qox-chart-header">
        <span className="qox-chart-title">Pentanomial Pair Distribution</span>
        <span className="qox-chart-sub mono">{total} pairs</span>
      </div>
      <div className="penta-bars-grid">
        {items.map((it) => {
          const pct = total > 0 ? (it.count / total) * 100 : 0;
          const heightPct = total > 0 ? Math.max(6, (it.count / maxC) * 100) : 4;
          return (
            <div key={it.key} className="penta-bar-col">
              <span className="penta-bar-count mono">{it.count}</span>
              <div className="penta-bar-track">
                <div
                  className="penta-bar-fill"
                  style={{ height: `${heightPct}%`, backgroundColor: it.color }}
                />
              </div>
              <span className="penta-bar-label mono">{it.key}</span>
              <span className="penta-bar-pct mono">{pct.toFixed(0)}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
