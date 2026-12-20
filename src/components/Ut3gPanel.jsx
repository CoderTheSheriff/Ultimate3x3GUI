import React from 'react';
import { IconCopy, IconFolder, IconUpload } from './SvgIcons';

export default function Ut3gPanel({
  ut3gMeta,
  onChangeMeta,
  computedResult,
  viewIndex,
  moveHistory,
  moveComments,
  onChangeMoveComment,
  postComment,
  onChangePostComment,
  previewText,
  onSaveUt3g,
  onOpenUt3g,
  onCopyUt3g
}) {
  const update = (patch) => onChangeMeta({ ...ut3gMeta, ...patch });
  const currentMove = viewIndex > 0 ? moveHistory[viewIndex - 1] : null;
  const currentPlyComment = viewIndex > 0 ? (moveComments[viewIndex] || '') : '';

  return (
    <div className="panel-stack">
      <section className="card-block">
        <div className="section-head">
          <h3 className="section-title">UT3G Game Details</h3>
          <div className="inline-actions">
            <button type="button" className="btn-link" onClick={onCopyUt3g} title="Copy UT3G text">
              <IconCopy className="btn-icon-sm" />
              <span>Copy</span>
            </button>
          </div>
        </div>

        <div className="form-grid-2">
          <div className="form-group">
            <label className="form-label">Event</label>
            <input
              type="text"
              className="text-input input-sm"
              value={ut3gMeta.event}
              onChange={(e) => update({ event: e.target.value })}
              placeholder="?"
            />
          </div>
          <div className="form-group">
            <label className="form-label">Site</label>
            <input
              type="text"
              className="text-input input-sm"
              value={ut3gMeta.site}
              onChange={(e) => update({ site: e.target.value })}
              placeholder="?"
            />
          </div>
          <div className="form-group">
            <label className="form-label">Date</label>
            <input
              type="text"
              className="text-input input-sm"
              value={ut3gMeta.date}
              onChange={(e) => update({ date: e.target.value })}
              placeholder="YYYY.MM.DD"
            />
          </div>
          <div className="form-group">
            <label className="form-label">Round</label>
            <input
              type="text"
              className="text-input input-sm"
              value={ut3gMeta.round}
              onChange={(e) => update({ round: e.target.value })}
              placeholder="?"
            />
          </div>
        </div>

        <div className="form-grid-2">
          <div className="form-group">
            <label className="form-label">X Player / Engine</label>
            <input
              type="text"
              className="text-input input-sm"
              value={ut3gMeta.x}
              onChange={(e) => update({ x: e.target.value })}
              placeholder="Auto"
            />
          </div>
          <div className="form-group">
            <label className="form-label">X Elo (optional)</label>
            <input
              type="text"
              className="text-input input-sm"
              value={ut3gMeta.xElo}
              onChange={(e) => update({ xElo: e.target.value })}
              placeholder="e.g. 2400"
            />
          </div>
          <div className="form-group">
            <label className="form-label">O Player / Engine</label>
            <input
              type="text"
              className="text-input input-sm"
              value={ut3gMeta.o}
              onChange={(e) => update({ o: e.target.value })}
              placeholder="Auto"
            />
          </div>
          <div className="form-group">
            <label className="form-label">O Elo (optional)</label>
            <input
              type="text"
              className="text-input input-sm"
              value={ut3gMeta.oElo}
              onChange={(e) => update({ oElo: e.target.value })}
              placeholder="e.g. 2400"
            />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">Result</label>
          <select
            className="select-input input-sm"
            value={ut3gMeta.result}
            onChange={(e) => update({ result: e.target.value })}
          >
            <option value="">Auto ({computedResult})</option>
            <option value="1-0">1-0 (X wins)</option>
            <option value="0-1">0-1 (O wins)</option>
            <option value="1/2-1/2">1/2-1/2 (Draw)</option>
            <option value="*">* (In progress)</option>
          </select>
        </div>

        <div className="button-row">
          <button type="button" className="btn btn-primary btn-flex" onClick={onSaveUt3g}>
            <IconUpload className="btn-icon-sm" />
            <span>Save .ut3g (Ctrl+S)</span>
          </button>
          <button type="button" className="btn btn-secondary" onClick={onOpenUt3g}>
            <IconFolder className="btn-icon-sm" />
            <span>Open</span>
          </button>
        </div>
      </section>

      <section className="card-block">
        <div className="section-head">
          <h3 className="section-title">Move &amp; Game Comments</h3>
          {currentMove !== null && (
            <span className="badge badge-neutral">Ply {viewIndex} (Move {currentMove})</span>
          )}
        </div>

        {currentMove !== null && (
          <div className="form-group">
            <label className="form-label">Comment after Ply {viewIndex}</label>
            <input
              type="text"
              className="text-input input-sm"
              value={currentPlyComment}
              onChange={(e) => onChangeMoveComment(viewIndex, e.target.value)}
              placeholder="Saved as { comment } after this move"
            />
          </div>
        )}

        <div className="form-group">
          <label className="form-label">End-of-Movelist Comment</label>
          <input
            type="text"
            className="text-input input-sm"
            value={postComment}
            onChange={(e) => onChangePostComment(e.target.value)}
            placeholder="Saved as { comment } at the end of moves"
          />
        </div>

        <pre className="ut3g-preview">{previewText}</pre>
      </section>
    </div>
  );
}
