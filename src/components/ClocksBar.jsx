import React from 'react';
import { IconX, IconO } from './SvgIcons';

function formatClock(ms) {
  const safe = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((safe % 1000) / 100);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (safe < 20000) {
    return `${mm}:${ss}.${tenths}`;
  }
  return `${mm}:${ss}`;
}

export default function ClocksBar({
  xLabel,
  oLabel,
  xTimeMs,
  oTimeMs,
  showClocks,
  activePlayer,
  statusTone
}) {
  const xActive = activePlayer === 'x' && statusTone === 'play';
  const oActive = activePlayer === 'o' && statusTone === 'play';

  return (
    <div className="player-cards-row">
      <div className={`player-card ${xActive ? 'player-card-active-x' : ''}`}>
        <div className="player-card-header">
          <span className="player-mark player-mark-x">
            <IconX className="player-mark-svg" />
          </span>
          <span className="player-card-name" title={xLabel}>{xLabel}</span>
        </div>
        <div className={`player-card-clock mono ${showClocks && xTimeMs < 15000 ? 'clock-low' : ''}`}>
          {showClocks ? formatClock(xTimeMs) : '∞'}
        </div>
      </div>

      <div className={`player-card ${oActive ? 'player-card-active-o' : ''}`}>
        <div className="player-card-header">
          <span className="player-mark player-mark-o">
            <IconO className="player-mark-svg" />
          </span>
          <span className="player-card-name" title={oLabel}>{oLabel}</span>
        </div>
        <div className={`player-card-clock mono ${showClocks && oTimeMs < 15000 ? 'clock-low' : ''}`}>
          {showClocks ? formatClock(oTimeMs) : '∞'}
        </div>
      </div>
    </div>
  );
}
