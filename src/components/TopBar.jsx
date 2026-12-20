import React, { useState, useRef, useEffect } from 'react';
import { IconSun, IconMoon } from './SvgIcons';

export default function TopBar({
  appView,
  onAppViewChange,
  matchRunning,
  gameMode,
  onGameModeChange,
  humanSide,
  onHumanSideChange,
  gridSpec,
  gridChoices,
  onGridChange,
  onNewGame,
  onResetToStartPos,
  onOpenCustomUtttn,
  onToggleBoardEditor,
  editorMode,
  onOpenUt3g,
  onSaveUt3g,
  onCopyUtttn,
  onUndo,
  onOfferDraw,
  onResign,
  onImportEngine,
  onLoadDemoEngine,
  onTriggerSearch,
  onHaltSearch,
  isSearching,
  onRequestHint,
  onStaticEval,
  onShowPanelTab,
  showCoords,
  onToggleCoords,
  showSidePanel,
  onToggleSidePanel,
  showEvalBar,
  onToggleEvalBar,
  theme,
  onToggleTheme,
  statusText,
  statusTone,
  onOpenHelpModal
}) {
  const [openMenu, setOpenMenu] = useState(null);
  const barRef = useRef(null);

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e) => {
      if (barRef.current && !barRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openMenu]);

  const runAndClose = (fn) => {
    setOpenMenu(null);
    if (fn) fn();
  };

  return (
    <header className="menubar" ref={barRef}>
      <nav className="menubar-nav" aria-label="Main Menu">
        <div className="menubar-item-wrap">
          <button
            type="button"
            className={`menubar-btn ${openMenu === 'game' ? 'menubar-btn-open' : ''}`}
            onClick={() => setOpenMenu((m) => (m === 'game' ? null : 'game'))}
            onMouseEnter={() => { if (openMenu) setOpenMenu('game'); }}
          >
            Game
          </button>
          {openMenu === 'game' && (
            <div className="menu-popover menu-popover-left" role="menu">
              {appView !== 'play' && (
                <>
                  <button type="button" className="menu-item" onClick={() => runAndClose(() => onAppViewChange('play'))}>
                    <span>Return to Play Board</span>
                  </button>
                  <div className="menu-divider" />
                </>
              )}
              <button type="button" className="menu-item" onClick={() => runAndClose(() => { onAppViewChange('play'); onNewGame(); })}>
                <span>New Game</span>
                <span className="menu-kbd">startplay</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(() => { onAppViewChange('play'); onResetToStartPos(gridSpec); })}>
                <span>Reset to Start Position ({gridSpec})</span>
              </button>
              <div className="menu-divider" />
              <button type="button" className="menu-item" onClick={() => runAndClose(onOpenUt3g)}>
                <span>Open .ut3g Game...</span>
                <span className="menu-kbd">Ctrl+O</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(onSaveUt3g)}>
                <span>Save .ut3g Game...</span>
                <span className="menu-kbd">Ctrl+S</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(onCopyUtttn)}>
                <span>Copy Current UTTTN</span>
                <span className="menu-kbd">C</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(() => { onAppViewChange('play'); onOpenCustomUtttn(); })}>
                <span>Load Custom UTTTN...</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(() => { onAppViewChange('play'); onToggleBoardEditor(); })}>
                <span>{editorMode ? 'Exit Board Editor' : 'Board Editor'}</span>
              </button>

              <div className="menu-divider" />
              <div className="menu-label">Mode</div>
              {[
                { id: 'hve', label: 'Human vs Engine' },
                { id: 'hvh', label: 'Human vs Human' },
                { id: 'eve', label: 'Engine vs Engine' },
                { id: 'analysis', label: 'Analysis Mode' }
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="menu-item"
                  onClick={() => runAndClose(() => { onAppViewChange('play'); onGameModeChange(m.id); })}
                >
                  <span>{gameMode === m.id ? `✓ ${m.label}` : m.label}</span>
                </button>
              ))}

              {gameMode === 'hve' && (
                <>
                  <div className="menu-divider" />
                  <div className="menu-label">Human Side</div>
                  <div className="menu-inline-row">
                    <button
                      type="button"
                      className={`menu-pill ${humanSide === 'x' ? 'menu-pill-active-x' : ''}`}
                      onClick={() => runAndClose(() => onHumanSideChange('x'))}
                    >
                      Play as X
                    </button>
                    <button
                      type="button"
                      className={`menu-pill ${humanSide === 'o' ? 'menu-pill-active-o' : ''}`}
                      onClick={() => runAndClose(() => onHumanSideChange('o'))}
                    >
                      Play as O
                    </button>
                  </div>
                </>
              )}

              <div className="menu-divider" />
              <div className="menu-label">Grid</div>
              <div className="menu-inline-row">
                {gridChoices.map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={`menu-pill ${gridSpec === g ? 'menu-pill-active' : ''}`}
                    onClick={() => runAndClose(() => { onAppViewChange('play'); onGridChange(g); })}
                  >
                    {g}
                  </button>
                ))}
              </div>

              <div className="menu-divider" />
              <button type="button" className="menu-item" onClick={() => runAndClose(onUndo)}>
                <span>Undo Move</span>
                <span className="menu-kbd">Z</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(onOfferDraw)}>
                <span>Offer Draw</span>
              </button>
              <button type="button" className="menu-item menu-item-danger" onClick={() => runAndClose(onResign)}>
                <span>Resign</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          className={`menubar-btn menubar-qox ${appView === 'qox' ? 'menubar-btn-active' : ''}`}
          onClick={() => {
            setOpenMenu(null);
            onAppViewChange(appView === 'qox' ? 'play' : 'qox');
          }}
        >
          <span>QOXTesting</span>
          {matchRunning && <span className="live-pulse-dot" />}
        </button>

        <div className="menubar-item-wrap">
          <button
            type="button"
            className={`menubar-btn ${openMenu === 'tools' ? 'menubar-btn-open' : ''}`}
            onClick={() => setOpenMenu((m) => (m === 'tools' ? null : 'tools'))}
            onMouseEnter={() => { if (openMenu) setOpenMenu('tools'); }}
          >
            Tools
          </button>
          {openMenu === 'tools' && (
            <div className="menu-popover menu-popover-left" role="menu">
              <div className="menu-label">Engines</div>
              <button type="button" className="menu-item" onClick={() => runAndClose(() => onImportEngine('A'))}>
                <span>Import Engine A...</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(() => onImportEngine('B'))}>
                <span>Import Engine B...</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(() => onLoadDemoEngine('A'))}>
                <span>Load Built-in Demo Engine</span>
              </button>

              <div className="menu-divider" />
              <div className="menu-label">Analysis &amp; Search</div>
              {isSearching ? (
                <button type="button" className="menu-item menu-item-danger" onClick={() => runAndClose(onHaltSearch)}>
                  <span>Stop Search</span>
                  <span className="menu-kbd">Space</span>
                </button>
              ) : (
                <button type="button" className="menu-item" onClick={() => runAndClose(onTriggerSearch)}>
                  <span>Run Engine Search</span>
                  <span className="menu-kbd">Space</span>
                </button>
              )}
              <button type="button" className="menu-item" onClick={() => runAndClose(onRequestHint)}>
                <span>Request Best Move Hint</span>
                <span className="menu-kbd">H</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(onStaticEval)}>
                <span>Static Evaluation</span>
                <span className="menu-kbd">eval</span>
              </button>

              <div className="menu-divider" />
              <div className="menu-label">Panels</div>
              <button type="button" className="menu-item" onClick={() => runAndClose(() => onShowPanelTab('engine'))}>
                <span>Engine Options &amp; Bench</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(() => onShowPanelTab('search'))}>
                <span>Search &amp; Time Controls</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(() => onShowPanelTab('position'))}>
                <span>Position &amp; UTTTN Setup</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(() => onShowPanelTab('console'))}>
                <span>U3P Protocol Console</span>
              </button>
            </div>
          )}
        </div>

        <div className="menubar-item-wrap">
          <button
            type="button"
            className={`menubar-btn ${openMenu === 'view' ? 'menubar-btn-open' : ''}`}
            onClick={() => setOpenMenu((m) => (m === 'view' ? null : 'view'))}
            onMouseEnter={() => { if (openMenu) setOpenMenu('view'); }}
          >
            View
          </button>
          {openMenu === 'view' && (
            <div className="menu-popover menu-popover-left" role="menu">
              <button type="button" className="menu-item" onClick={() => runAndClose(onToggleTheme)}>
                <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
              </button>
              <div className="menu-divider" />
              <button type="button" className="menu-item" onClick={() => runAndClose(onToggleCoords)}>
                <span>{showCoords ? '✓ Show Cell Numbers (1–81)' : 'Show Cell Numbers (1–81)'}</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(onToggleEvalBar)}>
                <span>{showEvalBar ? '✓ Show Evaluation Bar' : 'Show Evaluation Bar'}</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(onToggleSidePanel)}>
                <span>{showSidePanel ? '✓ Show Side Panel' : 'Show Side Panel'}</span>
              </button>
            </div>
          )}
        </div>

        <div className="menubar-item-wrap">
          <button
            type="button"
            className={`menubar-btn ${openMenu === 'help' ? 'menubar-btn-open' : ''}`}
            onClick={() => setOpenMenu((m) => (m === 'help' ? null : 'help'))}
            onMouseEnter={() => { if (openMenu) setOpenMenu('help'); }}
          >
            Help
          </button>
          {openMenu === 'help' && (
            <div className="menu-popover menu-popover-left" role="menu">
              <button type="button" className="menu-item" onClick={() => runAndClose(() => onOpenHelpModal('shortcuts'))}>
                <span>Keyboard Shortcuts</span>
              </button>
              <button type="button" className="menu-item" onClick={() => runAndClose(() => onOpenHelpModal('about'))}>
                <span>About Ultimate3x3GUI</span>
              </button>
            </div>
          )}
        </div>
      </nav>

      <div className="menubar-right">
        <button
          type="button"
          className="menubar-icon-btn"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <IconSun className="btn-icon-sm" /> : <IconMoon className="btn-icon-sm" />}
        </button>

        <div className={`menubar-status status-pill-${appView === 'qox' ? (matchRunning ? 'play' : 'draw') : statusTone}`}>
          {(isSearching || (appView === 'qox' && matchRunning)) && <span className="pulse-dot" />}
          <span>{appView === 'qox' ? (matchRunning ? 'QOXTesting Running' : 'QOXTesting') : statusText}</span>
        </div>
      </div>
    </header>
  );
}
