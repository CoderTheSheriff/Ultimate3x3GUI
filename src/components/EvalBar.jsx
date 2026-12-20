import React from 'react';
import { formatEvalLabel } from '../protocol/u3pParser';

function computeXFillPercent(evalX) {
  if (!evalX) return 50;
  if (evalX.type === 'win') return 100;
  if (evalX.type === '-win') return 0;
  const scaled = 50 + 50 * Math.tanh(evalX.value / 250);
  return Math.max(3, Math.min(97, scaled));
}

export default function EvalBar({ evalX, depth, isSearching }) {
  const xPercent = computeXFillPercent(evalX);
  const label = formatEvalLabel(evalX);
  const xLeading = !evalX || evalX.type === 'win' || (evalX.type === 'cb' && evalX.value >= 0);

  return (
    <div
      className="eval-bar-shell"
      title={`Evaluation (X perspective): ${label}${depth ? ` | Depth ${depth}` : ''}`}
      aria-label={`Evaluation ${label}`}
    >
      <div className="eval-bar-track">
        <div className="eval-bar-o-zone" style={{ height: `${100 - xPercent}%` }} />
        <div className="eval-bar-x-zone" style={{ height: `${xPercent}%` }} />
        <div className="eval-bar-midline" />
        <span className={`eval-bar-label ${xLeading ? 'eval-bar-label-bottom' : 'eval-bar-label-top'}`}>
          {label}
        </span>
      </div>
      <div className="eval-bar-meta">
        <span className="eval-bar-side-tag">{isSearching ? `d${depth || 0}` : 'EVAL'}</span>
      </div>
    </div>
  );
}
