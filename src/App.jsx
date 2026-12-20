import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  createInitialState,
  getLegalMoves,
  applyMove,
  toUTTTN,
  parseUTTTN,
  replayMoves,
  buildGameState,
  createEmptyCells
} from './protocol/utttn';
import {
  parseHelloLine,
  parseAboutLine,
  parseListOptLine,
  parseGetOptLine,
  parseConfLine,
  parseSearchLine,
  parseBestLine,
  parseUndoLine,
  parseEvalLine,
  parseShowLine,
  parseBenchSummaryLine,
  buildConfCommand,
  buildSearchCommand,
  toXPerspectiveEval
} from './protocol/u3pParser';
import {
  createDefaultUt3gMeta,
  serializeUt3g,
  parseUt3g
} from './protocol/ut3g';
import TopBar from './components/TopBar';
import EvalBar from './components/EvalBar';
import Board from './components/Board';
import ClocksBar from './components/ClocksBar';
import GamePanel from './components/GamePanel';
import EnginePanel from './components/EnginePanel';
import SearchPanel from './components/SearchPanel';
import PositionPanel from './components/PositionPanel';
import Ut3gPanel from './components/Ut3gPanel';
import ConsolePanel from './components/ConsolePanel';
import QoxTestingView from './components/QoxTestingView';
import {
  IconUndo,
  IconPlay,
  IconStop,
  IconHandshake,
  IconFlag,
  IconChevronsLeft,
  IconChevronLeft,
  IconChevronRight,
  IconChevronsRight
} from './components/SvgIcons';

const DEFAULT_GRID_CHOICES = ['3x3', '4x4', '5x5', '3x3x3'];
const EMPTY_SEARCH_STATS = {
  depth: 0,
  actdepth: 0,
  nodes: 0,
  nps: 0,
  time: 0,
  usedhash: 0,
  tbhits: 0
};

function createEmptyEngineSlot() {
  return {
    connected: false,
    filePath: '',
    name: '',
    version: '',
    author: '',
    desc: '',
    options: []
  };
}

function getInitialTheme() {
  try {
    const saved = localStorage.getItem('ultimate3x3gui-theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch (_) {}
  return 'dark';
}

function formatNameWithElo(name, elo) {
  const cleanElo = String(elo || '').trim();
  return cleanElo ? `${name} (${cleanElo})` : name;
}

export default function App() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [appView, setAppView] = useState('play');
  const [matchState, setMatchState] = useState(null);
  const [buildStage, setBuildStage] = useState('idle');
  const [buildMessage, setBuildMessage] = useState('');
  const [buildLogs, setBuildLogs] = useState([]);
  const [showSidePanel, setShowSidePanel] = useState(true);
  const [showEvalBar, setShowEvalBar] = useState(true);
  const [helpModal, setHelpModal] = useState(null);
  const [gridSpec, setGridSpec] = useState('3x3');
  const [game, setGame] = useState(() => ({
    baseUtttn: null,
    states: [createInitialState('3x3')],
    moveHistory: [],
    viewIndex: 0
  }));
  const [activeLayer, setActiveLayer] = useState(1);

  const [gameMode, setGameMode] = useState('hve');
  const [humanSide, setHumanSide] = useState('x');
  const [activeTab, setActiveTab] = useState('play');
  const [activeEngineSlot, setActiveEngineSlot] = useState('A');

  const [engines, setEngines] = useState({
    A: createEmptyEngineSlot(),
    B: createEmptyEngineSlot()
  });

  const [ut3gMeta, setUt3gMeta] = useState(createDefaultUt3gMeta);
  const [moveComments, setMoveComments] = useState({});
  const [postComment, setPostComment] = useState('');

  const [searchConfig, setSearchConfig] = useState({
    mode: 'depth',
    xtime: 180000,
    otime: 180000,
    xinc: 2000,
    oinc: 2000,
    mtg: 0,
    movetime: 1000,
    depth: 8,
    nodes: 100000,
    winMoves: 5,
    perftDepth: 1,
    restrictMoves: ''
  });

  const [clocks, setClocks] = useState({ xTimeMs: 180000, oTimeMs: 180000 });
  const [clockFlagWinner, setClockFlagWinner] = useState('');
  const [resignedWinner, setResignedWinner] = useState('');
  const [agreedDraw, setAgreedDraw] = useState(false);

  const [isSearching, setIsSearching] = useState(false);
  const [searchingSlot, setSearchingSlot] = useState(null);
  const [evalX, setEvalX] = useState({ type: 'cb', value: 0 });
  const [searchBaseState, setSearchBaseState] = useState(null);
  const [searchStats, setSearchStats] = useState(EMPTY_SEARCH_STATS);
  const [multiPvMap, setMultiPvMap] = useState({});
  const [bestHint, setBestHint] = useState({ best: null, pred: null });
  const [plyEvals, setPlyEvals] = useState({});
  const [hashKey, setHashKey] = useState('');
  const [benchResult, setBenchResult] = useState(null);

  const [showCoords, setShowCoords] = useState(false);
  const [editorMode, setEditorMode] = useState(false);
  const [editorBrush, setEditorBrush] = useState('X');
  const [editorMeta, setEditorMeta] = useState({ activePlayer: 'x', targetMacro: null, fullmove: 1 });

  const [logs, setLogs] = useState([]);
  const [lastNotice, setLastNotice] = useState('');

  const { baseUtttn, states, moveHistory, viewIndex } = game;
  const latestState = states[states.length - 1];
  const displayState = states[Math.min(viewIndex, states.length - 1)] || latestState;
  const isViewingLatest = viewIndex === states.length - 1;
  const currentUtttn = useMemo(() => toUTTTN(displayState), [displayState]);
  const latestUtttn = useMemo(() => toUTTTN(latestState), [latestState]);

  const latestStateRef = useRef(latestState);
  latestStateRef.current = latestState;
  const latestUtttnRef = useRef(latestUtttn);
  latestUtttnRef.current = latestUtttn;

  const logIdRef = useRef(1);
  const optBufferRef = useRef({ A: [], B: [] });
  const collectingOptsRef = useRef({ A: false, B: false });
  const latestPlyRef = useRef(0);
  latestPlyRef.current = states.length - 1;
  const searchContextRef = useRef({
    slot: null,
    sideToMove: 'x',
    autoPlay: false,
    expectedUtttn: '',
    ply: 0
  });
  const noticeTimerRef = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('ultimate3x3gui-theme', theme);
    } catch (_) {}
  }, [theme]);

  const effectiveWinner = latestState.winner || resignedWinner || clockFlagWinner;
  const effectiveDraw = !effectiveWinner && (latestState.draw || agreedDraw);
  const isGameOver = Boolean(effectiveWinner || effectiveDraw);

  const computedResult = useMemo(() => {
    if (effectiveWinner === 'X') return '1-0';
    if (effectiveWinner === 'O') return '0-1';
    if (effectiveDraw) return '1/2-1/2';
    return '*';
  }, [effectiveWinner, effectiveDraw]);

  const legalMovesSet = useMemo(() => {
    if (!isViewingLatest || isGameOver) return new Set();
    return new Set(getLegalMoves(latestState));
  }, [latestState, isViewingLatest, isGameOver]);

  const gridChoices = useMemo(() => {
    const optA = engines.A.options.find((o) => o.name.toLowerCase() === 'gridsupport' && o.type === 'list');
    if (optA && optA.choices.length > 0) return optA.choices;
    return DEFAULT_GRID_CHOICES;
  }, [engines.A.options]);

  const baseXName = useMemo(() => {
    if (ut3gMeta.x && ut3gMeta.x.trim()) return ut3gMeta.x.trim();
    if (gameMode === 'hvh') return 'Player X';
    if (gameMode === 'hve') return humanSide === 'x' ? 'You (X)' : (engines.A.name || 'Engine A');
    if (gameMode === 'eve') return engines.A.name || 'Engine A';
    return 'X Side';
  }, [ut3gMeta.x, gameMode, humanSide, engines.A.name]);

  const baseOName = useMemo(() => {
    if (ut3gMeta.o && ut3gMeta.o.trim()) return ut3gMeta.o.trim();
    if (gameMode === 'hvh') return 'Player O';
    if (gameMode === 'hve') return humanSide === 'o' ? 'You (O)' : (engines.A.name || 'Engine A');
    if (gameMode === 'eve') return engines.B.name || engines.A.name || 'Engine B';
    return 'O Side';
  }, [ut3gMeta.o, gameMode, humanSide, engines.A.name, engines.B.name]);

  const xLabel = useMemo(() => formatNameWithElo(baseXName, ut3gMeta.xElo), [baseXName, ut3gMeta.xElo]);
  const oLabel = useMemo(() => formatNameWithElo(baseOName, ut3gMeta.oElo), [baseOName, ut3gMeta.oElo]);

  const ut3gPreview = useMemo(() => {
    return serializeUt3g({
      meta: ut3gMeta,
      xDisplayName: baseXName,
      oDisplayName: baseOName,
      computedResult,
      moves: moveHistory,
      moveComments,
      postComment,
      gridSpec,
      baseUtttn
    });
  }, [ut3gMeta, baseXName, baseOName, computedResult, moveHistory, moveComments, postComment, gridSpec, baseUtttn]);

  const showNotice = useCallback((msg) => {
    setLastNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setLastNotice(''), 3600);
  }, []);

  const appendLog = useCallback((slot, dir, text) => {
    const id = logIdRef.current++;
    setLogs((prev) => {
      const next = [...prev, { id, slot, dir, text }];
      return next.length > 600 ? next.slice(next.length - 600) : next;
    });
  }, []);

  const sendCommand = useCallback((slot, command) => {
    if (!window.u3pBridge) return;
    appendLog(slot, 'out', command);
    window.u3pBridge.sendCommand(slot, command);
  }, [appendLog]);

  const syncPositionToSlot = useCallback((slot, targetState, movesArr, customBase, force = false) => {
    if (!force && !engines[slot]?.connected) return;
    if (!customBase) {
      if (movesArr.length === 0) {
        sendCommand(slot, 'startplay');
      } else {
        sendCommand(slot, `startplay place ${movesArr.join(' ')}`);
      }
    } else {
      sendCommand(slot, `startplay utttn ${toUTTTN(targetState)}`);
    }
  }, [engines, sendCommand]);

  const syncPositionAll = useCallback((targetState, movesArr, customBase) => {
    syncPositionToSlot('A', targetState, movesArr, customBase);
    syncPositionToSlot('B', targetState, movesArr, customBase);
  }, [syncPositionToSlot]);

  const haltActiveSearch = useCallback(() => {
    const slot = searchContextRef.current.slot;
    searchContextRef.current.autoPlay = false;
    searchContextRef.current.expectedUtttn = '';
    if (slot && engines[slot]?.connected) {
      sendCommand(slot, 'halt');
    }
    setIsSearching(false);
    setSearchingSlot(null);
  }, [engines, sendCommand]);

  const getSlotForTurn = useCallback((turnPlayer) => {
    if (gameMode === 'eve') {
      if (turnPlayer === 'x') return engines.A.connected ? 'A' : (engines.B.connected ? 'B' : null);
      return engines.B.connected ? 'B' : (engines.A.connected ? 'A' : null);
    }
    if (gameMode === 'hve') {
      if (turnPlayer !== humanSide && engines.A.connected) return 'A';
      return null;
    }
    if (gameMode === 'analysis') {
      return engines.A.connected ? 'A' : null;
    }
    return null;
  }, [gameMode, humanSide, engines.A.connected, engines.B.connected]);

  const triggerEngineSearch = useCallback((slot, targetState, movesArr, customBase, overrideMode = null, autoPlay = false) => {
    if (!slot || !engines[slot]?.connected) return;
    syncPositionToSlot(slot, targetState, movesArr, customBase);
    const effectiveConfig = overrideMode ? { ...searchConfig, mode: overrideMode } : searchConfig;
    const cmd = buildSearchCommand(effectiveConfig, clocks);
    searchContextRef.current = {
      slot,
      sideToMove: targetState.activePlayer,
      autoPlay,
      expectedUtttn: toUTTTN(targetState),
      ply: Array.isArray(movesArr) ? movesArr.length : latestPlyRef.current
    };
    setSearchBaseState(targetState);
    setMultiPvMap({});
    setIsSearching(true);
    setSearchingSlot(slot);
    sendCommand(slot, cmd);
  }, [engines, syncPositionToSlot, searchConfig, clocks, sendCommand]);

  const commitMove = useCallback((moveIndex, nextHint = { best: null, pred: null }) => {
    const current = latestStateRef.current;
    const res = applyMove(current, moveIndex);
    if (!res.ok) return false;

    setGame((prev) => {
      const cur = prev.states[prev.states.length - 1];
      const applied = applyMove(cur, moveIndex);
      if (!applied.ok) return prev;
      const nextStates = [...prev.states, applied.state];
      return {
        ...prev,
        states: nextStates,
        moveHistory: [...prev.moveHistory, moveIndex],
        viewIndex: nextStates.length - 1
      };
    });

    if (res.state.grid.layers > 1 && res.state.targetMacro !== null) {
      const targetLayer = Math.floor((res.state.targetMacro - 1) / res.state.grid.macrosPerLayer) + 1;
      setActiveLayer(targetLayer);
    }

    if (searchConfig.mode === 'clock') {
      const mover = current.activePlayer;
      setClocks((prev) => ({
        xTimeMs: mover === 'x' ? prev.xTimeMs + searchConfig.xinc : prev.xTimeMs,
        oTimeMs: mover === 'o' ? prev.oTimeMs + searchConfig.oinc : prev.oTimeMs
      }));
    }

    setBestHint(nextHint);
    return true;
  }, [searchConfig.mode, searchConfig.xinc, searchConfig.oinc]);

  const handleEngineLine = useCallback(({ slot, line, stream }) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    appendLog(slot, stream === 'stderr' ? 'err' : 'in', trimmed);

    const hello = parseHelloLine(trimmed);
    if (hello) {
      setEngines((prev) => ({
        ...prev,
        [slot]: {
          ...prev[slot],
          name: hello.name,
          version: hello.version || prev[slot].version,
          author: hello.author || prev[slot].author
        }
      }));
      return;
    }

    const about = parseAboutLine(trimmed);
    if (about) {
      if (about.type === 'author') {
        setEngines((prev) => ({ ...prev, [slot]: { ...prev[slot], author: about.value } }));
      } else if (about.type === 'desc') {
        setEngines((prev) => ({ ...prev, [slot]: { ...prev[slot], desc: about.value } }));
      }
      return;
    }

    const opt = parseListOptLine(trimmed);
    if (opt) {
      if (opt.type === 'end') {
        const collected = optBufferRef.current[slot] || [];
        collectingOptsRef.current[slot] = false;
        optBufferRef.current[slot] = [];
        setEngines((prev) => ({
          ...prev,
          [slot]: { ...prev[slot], options: collected }
        }));
        const gridOpt = collected.find((o) => o.name.toLowerCase() === 'gridsupport' && o.type === 'list');
        if (slot === 'A' && gridOpt && gridOpt.def) {
          setGridSpec(gridOpt.def);
        }
      } else {
        collectingOptsRef.current[slot] = true;
        optBufferRef.current[slot] = [...(optBufferRef.current[slot] || []), opt];
      }
      return;
    }

    const getOpt = parseGetOptLine(trimmed);
    if (getOpt && getOpt.ok) {
      setEngines((prev) => ({
        ...prev,
        [slot]: {
          ...prev[slot],
          options: prev[slot].options.map((o) => {
            if (o.name !== getOpt.name) return o;
            if (o.type === 'int') return { ...o, value: parseInt(getOpt.value, 10) };
            if (o.type === 'bool') return { ...o, value: getOpt.value.toLowerCase() === 'true' };
            return { ...o, value: getOpt.value };
          })
        }
      }));
      return;
    }

    const conf = parseConfLine(trimmed);
    if (conf) {
      if (!conf.ok) showNotice(`Option error: ${conf.reason}`);
      return;
    }

    if (trimmed.startsWith('info ')) {
      return;
    }

    const srch = parseSearchLine(trimmed);
    if (srch) {
      const normalized = toXPerspectiveEval(srch.scoreType, srch.scoreValue);
      const targetPly = Number.isFinite(searchContextRef.current.ply) ? searchContextRef.current.ply : latestPlyRef.current;
      const pvEntry = {
        multipv: srch.multipv,
        depth: srch.depth,
        evalX: normalized,
        moves: srch.moves
      };
      const nextStats = srch.multipv === 1 ? {
        depth: srch.depth,
        actdepth: srch.actdepth,
        nodes: srch.nodes,
        nps: srch.nps,
        time: srch.time,
        usedhash: srch.usedhash,
        tbhits: srch.tbhits
      } : null;

      if (srch.multipv === 1) {
        setEvalX(normalized);
        setSearchStats(nextStats);
        if (!searchContextRef.current.autoPlay && srch.moves.length > 0) {
          setBestHint({
            best: srch.moves[0] || null,
            pred: srch.moves[1] || null
          });
        }
      }
      setMultiPvMap((prev) => ({ ...prev, [srch.multipv]: pvEntry }));
      setPlyEvals((prev) => {
        const existing = prev[targetPly] || { evalX: normalized, searchStats: EMPTY_SEARCH_STATS, multiPvMap: {}, bestHint: { best: null, pred: null } };
        return {
          ...prev,
          [targetPly]: {
            ...existing,
            evalX: srch.multipv === 1 ? normalized : existing.evalX,
            searchStats: nextStats || existing.searchStats,
            multiPvMap: { ...existing.multiPvMap, [srch.multipv]: pvEntry },
            bestHint: (!searchContextRef.current.autoPlay && srch.multipv === 1 && srch.moves.length > 0)
              ? { best: srch.moves[0] || null, pred: srch.moves[1] || null }
              : existing.bestHint
          }
        };
      });
      return;
    }

    const best = parseBestLine(trimmed);
    if (best) {
      const ctx = searchContextRef.current;
      if (ctx.slot === slot) {
        setIsSearching(false);
        setSearchingSlot(null);
      }
      if (best.best !== '0000') {
        const moveNum = parseInt(best.best, 10);
        const predNum = best.pred ? parseInt(best.pred, 10) : null;
        if (
          ctx.slot === slot &&
          ctx.autoPlay &&
          ctx.expectedUtttn === latestUtttnRef.current &&
          Number.isFinite(moveNum)
        ) {
          const playedFromPly = Number.isFinite(ctx.ply) ? ctx.ply : latestPlyRef.current;
          const nextHint = {
            best: Number.isFinite(predNum) ? predNum : null,
            pred: null
          };
          ctx.autoPlay = false;
          ctx.expectedUtttn = '';
          commitMove(moveNum, nextHint);
          setPlyEvals((prev) => {
            const fromSnap = prev[playedFromPly];
            if (!fromSnap) return prev;
            const afterPly = playedFromPly + 1;
            return {
              ...prev,
              [afterPly]: {
                evalX: fromSnap.evalX,
                searchStats: fromSnap.searchStats,
                multiPvMap: prev[afterPly]?.multiPvMap || {},
                bestHint: nextHint
              }
            };
          });
        } else if (ctx.slot === slot && ctx.expectedUtttn === latestUtttnRef.current) {
          const hintObj = {
            best: Number.isFinite(moveNum) ? moveNum : null,
            pred: Number.isFinite(predNum) ? predNum : null
          };
          const targetPly = Number.isFinite(ctx.ply) ? ctx.ply : latestPlyRef.current;
          setBestHint(hintObj);
          setPlyEvals((prev) => {
            const existing = prev[targetPly] || { evalX: { type: 'cb', value: 0 }, searchStats: EMPTY_SEARCH_STATS, multiPvMap: {}, bestHint: hintObj };
            return { ...prev, [targetPly]: { ...existing, bestHint: hintObj } };
          });
        }
      }
      return;
    }

    const evalRes = parseEvalLine(trimmed);
    if (evalRes) {
      const staticEval = { type: 'cb', value: evalRes.scoreValueX };
      const ply = latestPlyRef.current;
      setEvalX(staticEval);
      setPlyEvals((prev) => {
        const existing = prev[ply] || { evalX: staticEval, searchStats: EMPTY_SEARCH_STATS, multiPvMap: {}, bestHint: { best: null, pred: null } };
        return { ...prev, [ply]: { ...existing, evalX: staticEval } };
      });
      showNotice(`Static eval: ${(evalRes.scoreValueX / 100).toFixed(2)} (X side)`);
      return;
    }

    const showRes = parseShowLine(trimmed);
    if (showRes) {
      if (showRes.type === 'key') setHashKey(showRes.value);
      return;
    }

    const undoRes = parseUndoLine(trimmed);
    if (undoRes) {
      if (!undoRes.ok) showNotice(`Undo rejected: ${undoRes.reason}`);
      return;
    }

    if (trimmed === 'Draw offer accepted') {
      setAgreedDraw(true);
      showNotice('Engine accepted the draw offer.');
      return;
    }
    if (trimmed === 'Draw offer rejected') {
      showNotice('Engine rejected the draw offer.');
      return;
    }
    if (trimmed.startsWith('Opponent resigned')) {
      const m = trimmed.match(/player\s+([XO])\s+won/i);
      if (m) setResignedWinner(m[1].toUpperCase());
      showNotice(trimmed);
      return;
    }

    const benchLine = parseBenchSummaryLine(trimmed);
    if (benchLine) {
      setBenchResult((prev) => ({ ...(prev || {}), [benchLine.field]: benchLine.value }));
      return;
    }

    if (/^(startplay|srch|draw|resign)\s+bad\s+/.test(trimmed)) {
      showNotice(`Engine error: ${trimmed}`);
      setIsSearching(false);
      setSearchingSlot(null);
    }
  }, [appendLog, commitMove, showNotice]);

  useEffect(() => {
    if (!window.u3pBridge) return;
    const unsubLine = window.u3pBridge.onLine(handleEngineLine);
    const unsubErr = window.u3pBridge.onError(({ slot, message }) => {
      appendLog(slot, 'err', `Process error: ${message}`);
      showNotice(`Engine ${slot} error: ${message}`);
    });
    const unsubExit = window.u3pBridge.onExit(({ slot, code }) => {
      appendLog(slot, 'sys', `Engine ${slot} exited (code ${code ?? 'null'})`);
      setEngines((prev) => ({ ...prev, [slot]: createEmptyEngineSlot() }));
      if (searchContextRef.current.slot === slot) {
        setIsSearching(false);
        setSearchingSlot(null);
      }
    });
    return () => {
      unsubLine();
      unsubErr();
      unsubExit();
    };
  }, [handleEngineLine, appendLog, showNotice]);

  useEffect(() => {
    if (isGameOver || editorMode || !isViewingLatest) return;
    if (gameMode === 'hvh') return;

    if (gameMode === 'analysis') {
      if (engines.A.connected) {
        triggerEngineSearch('A', latestState, moveHistory, baseUtttn, 'infinite', false);
      }
      return;
    }

    const turnSlot = getSlotForTurn(latestState.activePlayer);
    if (turnSlot && engines[turnSlot]?.connected && !isSearching) {
      const timer = setTimeout(() => {
        triggerEngineSearch(turnSlot, latestState, moveHistory, baseUtttn, null, true);
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [
    latestUtttn,
    gameMode,
    humanSide,
    isGameOver,
    editorMode,
    isViewingLatest,
    engines.A.connected,
    engines.B.connected
  ]);

  useEffect(() => {
    if (searchConfig.mode !== 'clock' || isGameOver || editorMode || gameMode === 'analysis') return;
    if (moveHistory.length === 0 && !isSearching) return;
    let lastTick = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const dt = now - lastTick;
      lastTick = now;
      setClocks((prev) => {
        if (latestState.activePlayer === 'x') {
          return { ...prev, xTimeMs: Math.max(0, prev.xTimeMs - dt) };
        }
        return { ...prev, oTimeMs: Math.max(0, prev.oTimeMs - dt) };
      });
    }, 100);
    return () => clearInterval(id);
  }, [searchConfig.mode, isGameOver, editorMode, gameMode, latestState.activePlayer, moveHistory.length, isSearching]);

  useEffect(() => {
    if (searchConfig.mode !== 'clock' || isGameOver) return;
    if (clocks.xTimeMs <= 0) setClockFlagWinner('O');
    else if (clocks.oTimeMs <= 0) setClockFlagWinner('X');
  }, [searchConfig.mode, isGameOver, clocks.xTimeMs, clocks.oTimeMs]);

  const setViewIndex = useCallback((nextIdxOrFn) => {
    setGame((prev) => {
      const maxIdx = prev.states.length - 1;
      const raw = typeof nextIdxOrFn === 'function' ? nextIdxOrFn(prev.viewIndex) : nextIdxOrFn;
      const clamped = Math.max(0, Math.min(maxIdx, raw));
      if (clamped === prev.viewIndex) return prev;
      return { ...prev, viewIndex: clamped };
    });
  }, []);

  const startEngineFromPath = useCallback(async (slot, filePath) => {
    if (!window.u3pBridge || !filePath) return;
    optBufferRef.current[slot] = [];
    collectingOptsRef.current[slot] = false;
    const res = await window.u3pBridge.startEngine(slot, filePath, []);
    if (!res.ok) {
      showNotice(`Failed to launch engine: ${res.error}`);
      appendLog(slot, 'err', res.error);
      return;
    }
    setEngines((prev) => ({
      ...prev,
      [slot]: { ...createEmptyEngineSlot(), connected: true, filePath }
    }));
    appendLog(slot, 'sys', `Loaded ${filePath}`);
    sendCommand(slot, 'hello');
    sendCommand(slot, 'about');
    sendCommand(slot, 'listopt');
    sendCommand(slot, 'newgame');
    syncPositionToSlot(slot, latestState, moveHistory, baseUtttn, true);
  }, [appendLog, sendCommand, showNotice, syncPositionToSlot, latestState, moveHistory, baseUtttn]);

  const handleImportEngine = useCallback(async (slot = activeEngineSlot) => {
    if (!window.u3pBridge) {
      showNotice('Electron bridge unavailable. Launch via npm start.');
      return;
    }
    const filePath = await window.u3pBridge.pickEngine();
    if (filePath) {
      await startEngineFromPath(slot, filePath);
      setActiveTab('engine');
      setActiveEngineSlot(slot);
    }
  }, [activeEngineSlot, startEngineFromPath, showNotice]);

  const handleLoadDemoEngine = useCallback(async (slot = activeEngineSlot) => {
    if (!window.u3pBridge) {
      showNotice('Electron bridge unavailable. Launch via npm start.');
      return;
    }
    const demoPath = await window.u3pBridge.getBuiltinDemoPath();
    if (demoPath) {
      await startEngineFromPath(slot, demoPath);
    }
  }, [activeEngineSlot, startEngineFromPath, showNotice]);

  const handleDisconnectEngine = useCallback(async (slot) => {
    if (!window.u3pBridge) return;
    await window.u3pBridge.stopEngine(slot);
    setEngines((prev) => ({ ...prev, [slot]: createEmptyEngineSlot() }));
  }, []);

  const handleNewGame = useCallback((overrideGrid = null) => {
    haltActiveSearch();
    const spec = overrideGrid || gridSpec;
    setGridSpec(spec);
    const initial = createInitialState(spec);
    setGame({
      baseUtttn: null,
      states: [initial],
      moveHistory: [],
      viewIndex: 0
    });
    setMoveComments({});
    setPostComment('');
    setActiveLayer(1);
    setEditorMode(false);
    setClockFlagWinner('');
    setResignedWinner('');
    setAgreedDraw(false);
    setEvalX({ type: 'cb', value: 0 });
    setSearchBaseState(initial);
    setMultiPvMap({});
    setPlyEvals({});
    setBestHint({ best: null, pred: null });
    setPlyEvals((prev) => {
      const next = {};
      for (const k of Object.keys(prev)) {
        if (Number(k) < states.length - 1) next[k] = prev[k];
      }
      return next;
    });
    setHashKey('');
    setClocks({ xTimeMs: searchConfig.xtime, oTimeMs: searchConfig.otime });
    if (engines.A.connected) {
      sendCommand('A', 'newgame');
      sendCommand('A', 'startplay');
    }
    if (engines.B.connected) {
      sendCommand('B', 'newgame');
      sendCommand('B', 'startplay');
    }
  }, [haltActiveSearch, gridSpec, searchConfig.xtime, searchConfig.otime, engines.A.connected, engines.B.connected, sendCommand]);

  const handleGridChange = useCallback((nextGrid) => {
    setGridSpec(nextGrid);
    ['A', 'B'].forEach((slot) => {
      const opt = engines[slot].options.find((o) => o.name.toLowerCase() === 'gridsupport');
      if (engines[slot].connected && opt) {
        sendCommand(slot, buildConfCommand(opt, nextGrid));
        setEngines((prev) => ({
          ...prev,
          [slot]: {
            ...prev[slot],
            options: prev[slot].options.map((o) => (o.name === opt.name ? { ...o, value: nextGrid } : o))
          }
        }));
      }
    });
    handleNewGame(nextGrid);
  }, [engines, sendCommand, handleNewGame]);

  const handleUpdateOption = useCallback((slot, opt, newValue) => {
    setEngines((prev) => ({
      ...prev,
      [slot]: {
        ...prev[slot],
        options: prev[slot].options.map((o) => (o.name === opt.name ? { ...o, value: newValue } : o))
      }
    }));
    sendCommand(slot, buildConfCommand(opt, newValue));
    if (opt.name.toLowerCase() === 'gridsupport') {
      setGridSpec(String(newValue));
      handleNewGame(String(newValue));
    }
  }, [sendCommand, handleNewGame]);

  const handlePickOptionPath = useCallback(async (slot, opt) => {
    if (!window.u3pBridge) return;
    const isDir = opt.name.toLowerCase().includes('path') || opt.name.toLowerCase().includes('dir');
    const picked = await window.u3pBridge.pickPath(isDir ? 'directory' : 'file');
    if (picked) {
      handleUpdateOption(slot, opt, picked);
    }
  }, [handleUpdateOption]);

  const handleCellClick = useCallback((flatIdx) => {
    if (editorMode) {
      const nextCells = latestState.cells.slice();
      nextCells[flatIdx - 1] = editorBrush;
      const rebuilt = buildGameState(
        nextCells,
        editorMeta.activePlayer,
        editorMeta.targetMacro,
        editorMeta.fullmove,
        latestState.grid
      );
      setGame({
        baseUtttn: toUTTTN(rebuilt),
        states: [rebuilt],
        moveHistory: [],
        viewIndex: 0
      });
      return;
    }

    if (!isViewingLatest || isGameOver) return;
    if (gameMode === 'eve') return;
    if (gameMode === 'hve' && latestState.activePlayer !== humanSide) return;

    if (isSearching) haltActiveSearch();
    commitMove(flatIdx);
  }, [
    editorMode,
    editorBrush,
    editorMeta,
    latestState,
    isViewingLatest,
    isGameOver,
    gameMode,
    humanSide,
    isSearching,
    haltActiveSearch,
    commitMove
  ]);

  const handleUndo = useCallback(() => {
    if (states.length <= 1) return;
    haltActiveSearch();
    const steps = gameMode === 'hve' && latestState.activePlayer === humanSide && states.length >= 3 ? 2 : 1;
    const nextStates = states.slice(0, states.length - steps);
    const nextMoves = moveHistory.slice(0, moveHistory.length - steps);
    const target = nextStates[nextStates.length - 1];
    setGame((prev) => ({
      ...prev,
      states: nextStates,
      moveHistory: nextMoves,
      viewIndex: nextStates.length - 1
    }));
    setResignedWinner('');
    setClockFlagWinner('');
    setAgreedDraw(false);
    setBestHint({ best: null, pred: null });
    syncPositionAll(target, nextMoves, baseUtttn);
  }, [states, moveHistory, haltActiveSearch, gameMode, latestState.activePlayer, humanSide, syncPositionAll, baseUtttn]);

  const handleRequestHint = useCallback(() => {
    if (isGameOver || !isViewingLatest) return;
    const slot = engines.A.connected ? 'A' : (engines.B.connected ? 'B' : null);
    if (!slot) {
      showNotice('Import an engine first to get a hint.');
      return;
    }
    if (isSearching) haltActiveSearch();
    triggerEngineSearch(slot, latestState, moveHistory, baseUtttn, null, false);
  }, [isGameOver, isViewingLatest, engines.A.connected, engines.B.connected, isSearching, haltActiveSearch, triggerEngineSearch, latestState, moveHistory, baseUtttn, showNotice]);

  const handleSaveUt3g = useCallback(async () => {
    if (window.u3pBridge && window.u3pBridge.saveUt3g) {
      const res = await window.u3pBridge.saveUt3g(ut3gPreview, 'game.ut3g');
      if (res && res.ok) {
        showNotice(`Saved ${res.filePath}`);
      } else if (res && !res.canceled) {
        showNotice(`Save failed: ${res.error || 'Unknown error'}`);
      }
      return;
    }
    const blob = new Blob([ut3gPreview], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'game.ut3g';
    a.click();
    URL.revokeObjectURL(url);
    showNotice('Downloaded game.ut3g');
  }, [ut3gPreview, showNotice]);

  const applyLoadedUt3gText = useCallback((content) => {
    const parsed = parseUt3g(content);
    if (!parsed.ok) {
      showNotice('Invalid UT3G file.');
      return;
    }
    haltActiveSearch();
    let initial = createInitialState(parsed.gridSpec || '3x3');
    let customBase = null;
    if (parsed.baseUtttn) {
      const u = parseUTTTN(parsed.baseUtttn);
      if (u.ok) {
        initial = u.state;
        customBase = parsed.baseUtttn;
      }
    }
    const builtStates = [initial];
    const validMoves = [];
    let cur = initial;
    for (const mv of parsed.moves) {
      const res = applyMove(cur, mv);
      if (!res.ok) {
        showNotice(`Stopped loading UT3G at illegal move ${mv}.`);
        break;
      }
      cur = res.state;
      builtStates.push(cur);
      validMoves.push(mv);
    }

    setGridSpec(initial.grid.label);
    setGame({
      baseUtttn: customBase,
      states: builtStates,
      moveHistory: validMoves,
      viewIndex: builtStates.length - 1
    });
    setActiveLayer(1);
    setEditorMode(false);
    setUt3gMeta(parsed.meta);
    setMoveComments(parsed.moveComments);
    setPostComment(parsed.postComment);
    setSearchBaseState(cur);
    setBestHint({ best: null, pred: null });
    setMultiPvMap({});
    setPlyEvals({});
    setClockFlagWinner('');
    setResignedWinner('');
    setAgreedDraw(parsed.meta.result === '1/2-1/2');
    if (!cur.winner && parsed.meta.result === '1-0') setResignedWinner('X');
    if (!cur.winner && parsed.meta.result === '0-1') setResignedWinner('O');
    setGameMode('hvh');
    syncPositionAll(cur, validMoves, customBase);
    showNotice(`Loaded UT3G (${validMoves.length} moves).`);
  }, [haltActiveSearch, syncPositionAll, showNotice]);

  const handleOpenUt3g = useCallback(async () => {
    if (window.u3pBridge && window.u3pBridge.openUt3g) {
      const res = await window.u3pBridge.openUt3g();
      if (res && res.ok) {
        applyLoadedUt3gText(res.content);
      } else if (res && !res.canceled) {
        showNotice(`Open failed: ${res.error || 'Unknown error'}`);
      }
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.ut3g,text/plain';
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => applyLoadedUt3gText(String(reader.result || ''));
      reader.readAsText(file);
    };
    input.click();
  }, [applyLoadedUt3gText, showNotice]);

  const handleLoadUtttn = useCallback((utttnStr) => {
    const parsed = parseUTTTN(utttnStr);
    if (!parsed.ok) return;
    haltActiveSearch();
    setGridSpec(parsed.state.grid.label);
    setGame({
      baseUtttn: utttnStr,
      states: [parsed.state],
      moveHistory: [],
      viewIndex: 0
    });
    setMoveComments({});
    setPostComment('');
    setActiveLayer(1);
    setEditorMode(false);
    setResignedWinner('');
    setClockFlagWinner('');
    setAgreedDraw(false);
    setSearchBaseState(parsed.state);
    setBestHint({ best: null, pred: null });
    setMultiPvMap({});
    setPlyEvals({});
    setEditorMeta({
      activePlayer: parsed.state.activePlayer,
      targetMacro: parsed.state.targetMacro,
      fullmove: parsed.state.fullmove
    });
    syncPositionAll(parsed.state, [], utttnStr);
    showNotice('Loaded custom UTTTN position.');
  }, [haltActiveSearch, syncPositionAll, showNotice]);

  const handleLoadMoveSequence = useCallback((movesArr) => {
    const initial = createInitialState(gridSpec);
    const res = replayMoves(initial, movesArr);
    if (!res.ok) return `Illegal move ${res.failedMove}: ${res.error}`;
    haltActiveSearch();
    const builtStates = [initial];
    let cur = initial;
    for (const m of movesArr) {
      cur = applyMove(cur, m).state;
      builtStates.push(cur);
    }
    setGame({
      baseUtttn: null,
      states: builtStates,
      moveHistory: movesArr,
      viewIndex: builtStates.length - 1
    });
    setMoveComments({});
    setPostComment('');
    setSearchBaseState(cur);
    setResignedWinner('');
    setClockFlagWinner('');
    setAgreedDraw(false);
    syncPositionAll(cur, movesArr, null);
    showNotice(`Loaded ${movesArr.length} moves.`);
    return '';
  }, [gridSpec, haltActiveSearch, syncPositionAll, showNotice]);

  const handleApplyEditorPosition = useCallback(() => {
    const rebuilt = buildGameState(
      latestState.cells,
      editorMeta.activePlayer,
      editorMeta.targetMacro,
      editorMeta.fullmove,
      latestState.grid
    );
    const utttn = toUTTTN(rebuilt);
    setGame({
      baseUtttn: utttn,
      states: [rebuilt],
      moveHistory: [],
      viewIndex: 0
    });
    setMoveComments({});
    setPostComment('');
    setSearchBaseState(rebuilt);
    setEditorMode(false);
    syncPositionAll(rebuilt, [], utttn);
    showNotice('Synced edited board to engine.');
  }, [latestState, editorMeta, syncPositionAll, showNotice]);

  const handleClearEditorBoard = useCallback(() => {
    const empty = buildGameState(
      createEmptyCells(latestState.grid),
      editorMeta.activePlayer,
      null,
      1,
      latestState.grid
    );
    setGame({
      baseUtttn: toUTTTN(empty),
      states: [empty],
      moveHistory: [],
      viewIndex: 0
    });
  }, [latestState.grid, editorMeta.activePlayer]);

  const handleOfferDraw = useCallback(() => {
    if (isGameOver) return;
    if (engines.A.connected) {
      syncPositionToSlot('A', latestState, moveHistory, baseUtttn);
      sendCommand('A', 'draw');
    } else {
      setAgreedDraw(true);
      showNotice('Game drawn by agreement.');
    }
  }, [isGameOver, engines.A.connected, syncPositionToSlot, latestState, moveHistory, baseUtttn, sendCommand, showNotice]);

  const handleResign = useCallback(() => {
    if (isGameOver) return;
    haltActiveSearch();
    if (engines.A.connected && gameMode === 'hve') {
      syncPositionToSlot('A', latestState, moveHistory, baseUtttn);
      sendCommand('A', 'resign');
    } else {
      const winner = latestState.activePlayer === 'x' ? 'O' : 'X';
      setResignedWinner(winner);
      showNotice(`Player ${latestState.activePlayer.toUpperCase()} resigned. ${winner} wins.`);
    }
  }, [isGameOver, haltActiveSearch, engines.A.connected, gameMode, syncPositionToSlot, latestState, moveHistory, baseUtttn, sendCommand, showNotice]);

  const handleCopyText = useCallback((text, msg) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showNotice(msg)).catch(() => {});
    }
  }, [showNotice]);

  const handleToggleBoardEditor = useCallback(() => {
    if (!editorMode) {
      haltActiveSearch();
      setEditorMeta({
        activePlayer: latestState.activePlayer,
        targetMacro: latestState.targetMacro,
        fullmove: latestState.fullmove
      });
      setActiveTab('position');
      setEditorMode(true);
    } else {
      setEditorMode(false);
    }
  }, [editorMode, haltActiveSearch, latestState.activePlayer, latestState.targetMacro, latestState.fullmove]);

  useEffect(() => {
    if (!window.u3pBridge?.onMatchUpdate) return;
    if (window.u3pBridge.getMatchState) {
      window.u3pBridge.getMatchState().then((snap) => {
        if (snap) setMatchState(snap);
      }).catch(() => {});
    }
    const offUpdate = window.u3pBridge.onMatchUpdate((snap) => {
      setMatchState(snap);
    });
    const offDone = window.u3pBridge.onMatchDone ? window.u3pBridge.onMatchDone((snap) => {
      setMatchState(snap);
      if (snap?.stopReason === 'sprt_H1') {
        showNotice('SPRT complete: H1 accepted (Engine A passed).');
      } else if (snap?.stopReason === 'sprt_H0') {
        showNotice('SPRT complete: H0 accepted (Engine A rejected).');
      } else if (snap?.stopReason === 'completed') {
        showNotice(`Match completed (${snap.completedGames} games).`);
      }
    }) : () => {};
    const offBuildLog = window.u3pBridge.onQoxBuildLog ? window.u3pBridge.onQoxBuildLog((entry) => {
      setBuildLogs((prev) => {
        const next = [...prev, entry];
        return next.length > 400 ? next.slice(next.length - 400) : next;
      });
    }) : () => {};
    const offBuildStage = window.u3pBridge.onQoxBuildStage ? window.u3pBridge.onQoxBuildStage((ev) => {
      setBuildStage(ev?.stage || 'idle');
      setBuildMessage(ev?.message || '');
    }) : () => {};
    return () => {
      offUpdate();
      offDone();
      offBuildLog();
      offBuildStage();
    };
  }, [showNotice]);

  const handleInspectMatchGame = useCallback((record) => {
    if (!record) return;
    haltActiveSearch();
    let initial = createInitialState(matchState?.gridSpec || gridSpec);
    let customBase = null;
    if (record.startUtttn) {
      const parsed = parseUTTTN(record.startUtttn);
      if (parsed.ok) {
        initial = parsed.state;
        customBase = record.startUtttn;
      }
    }
    const builtStates = [initial];
    const appliedMoves = [];
    let cur = initial;
    for (const m of record.moves || []) {
      const res = applyMove(cur, m);
      if (!res.ok) break;
      cur = res.state;
      builtStates.push(cur);
      appliedMoves.push(m);
    }
    setGridSpec(initial.grid.label);
    setGame({
      baseUtttn: customBase,
      states: builtStates,
      moveHistory: appliedMoves,
      viewIndex: builtStates.length - 1
    });
    setActiveLayer(1);
    setUt3gMeta((prev) => ({
      ...prev,
      event: 'Tournament Game',
      round: String(record.gameNumber || '?'),
      xPlayer: record.xName || 'X',
      oPlayer: record.oName || 'O',
      result: record.resultStr || '*'
    }));
    setMoveComments({});
    setPostComment(record.termination ? `Termination: ${record.termination}` : '');
    setSearchBaseState(cur);
    setResignedWinner('');
    setClockFlagWinner('');
    setAgreedDraw(false);
    setGameMode('analysis');
    setAppView('play');
    setActiveTab('play');
    syncPositionAll(cur, appliedMoves, customBase);
    showNotice(`Inspecting Match Game #${record.gameNumber} (${record.xName} vs ${record.oName}).`);
  }, [gridSpec, matchState?.gridSpec, haltActiveSearch, syncPositionAll, showNotice]);

  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key !== 'Escape') return;
      if (helpModal) {
        e.preventDefault();
        setHelpModal(null);
        return;
      }
      const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      const isEditing = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable);
      if (isEditing) return;
      if (document.querySelector('.modal-backdrop')) return;
      e.preventDefault();
      setHelpModal('shortcuts');
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [helpModal]);

  useEffect(() => {
    if (appView !== 'play') return;
    const handleKeyDown = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 's') {
        e.preventDefault();
        handleSaveUt3g();
        return;
      }
      if (mod && key === 'o') {
        e.preventDefault();
        handleOpenUt3g();
        return;
      }

      const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      const isEditing = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable);
      if (isEditing) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setViewIndex((v) => v - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewIndex((v) => v + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setViewIndex(0);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setViewIndex(states.length - 1);
      } else if (!mod && key === 'c') {
        e.preventDefault();
        handleCopyText(currentUtttn, 'UTTTN copied');
      } else if (!mod && key === 'h') {
        e.preventDefault();
        handleRequestHint();
      } else if (key === 'z') {
        e.preventDefault();
        handleUndo();
      } else if (!mod && e.code === 'Space') {
        e.preventDefault();
        if (isSearching) {
          haltActiveSearch();
        } else if (engines.A.connected && !isGameOver) {
          triggerEngineSearch('A', latestState, moveHistory, baseUtttn, null, gameMode !== 'analysis');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    states.length,
    currentUtttn,
    setViewIndex,
    handleCopyText,
    handleRequestHint,
    handleUndo,
    handleSaveUt3g,
    handleOpenUt3g,
    isSearching,
    haltActiveSearch,
    engines.A.connected,
    isGameOver,
    triggerEngineSearch,
    latestState,
    moveHistory,
    baseUtttn,
    gameMode,
    appView
  ]);

  const viewedPlySnap = plyEvals[viewIndex] || null;
  const displayEvalX = (isViewingLatest && isSearching)
    ? evalX
    : (viewedPlySnap?.evalX || (isViewingLatest ? evalX : { type: 'cb', value: 0 }));
  const displaySearchStats = (isViewingLatest && isSearching)
    ? searchStats
    : (viewedPlySnap?.searchStats || (isViewingLatest ? searchStats : EMPTY_SEARCH_STATS));
  const displayMultiPvLines = useMemo(() => {
    const map = (isViewingLatest && isSearching)
      ? multiPvMap
      : (viewedPlySnap?.multiPvMap || (isViewingLatest ? multiPvMap : {}));
    return Object.values(map).sort((a, b) => a.multipv - b.multipv);
  }, [isViewingLatest, isSearching, multiPvMap, viewedPlySnap]);
  const displayHint = isViewingLatest
    ? bestHint
    : (viewedPlySnap?.bestHint || { best: null, pred: null });

  let statusText = `${displayState.activePlayer.toUpperCase()} to move`;
  let statusTone = 'play';
  if (editorMode) {
    statusText = 'Board Editor';
    statusTone = 'editor';
  } else if (effectiveWinner) {
    statusText = `${effectiveWinner} Wins`;
    statusTone = effectiveWinner === 'X' ? 'win-x' : 'win-o';
  } else if (effectiveDraw) {
    statusText = 'Draw';
    statusTone = 'draw';
  } else if (!isViewingLatest) {
    statusText = `Viewing Ply ${viewIndex}/${states.length - 1}`;
    statusTone = 'review';
  } else if (isSearching) {
    statusText = `Engine ${searchingSlot || 'A'} Thinking`;
    statusTone = 'play';
  }

  const lastMove = viewIndex > 0 ? moveHistory[viewIndex - 1] : null;
  const anyEngineConnected = engines.A.connected || engines.B.connected;

  const tabTitleMap = {
    play: 'Moves & Lines',
    ut3g: 'Tags & UT3G',
    engine: 'Engine Options',
    search: 'Search & Clocks',
    position: 'Position & UTTTN',
    console: 'Protocol Console'
  };

  const isQoxActive = matchState?.status === 'running' || matchState?.status === 'paused' || buildStage === 'building_test' || buildStage === 'building_base';

  return (
    <div className="app-shell" data-theme={theme}>
      <TopBar
        appView={appView}
        onAppViewChange={setAppView}
        matchRunning={isQoxActive}
        gameMode={gameMode}
        onGameModeChange={(m) => {
          haltActiveSearch();
          setGameMode(m);
        }}
        humanSide={humanSide}
        onHumanSideChange={(s) => {
          haltActiveSearch();
          setHumanSide(s);
        }}
        gridSpec={gridSpec}
        gridChoices={gridChoices}
        onGridChange={handleGridChange}
        onNewGame={() => handleNewGame()}
        onResetToStartPos={(spec) => {
          handleGridChange(spec);
          showNotice(`Reset to ${spec} start position.`);
        }}
        onOpenCustomUtttn={() => {
          setShowSidePanel(true);
          setActiveTab('position');
        }}
        onToggleBoardEditor={handleToggleBoardEditor}
        editorMode={editorMode}
        onOpenUt3g={handleOpenUt3g}
        onSaveUt3g={handleSaveUt3g}
        onCopyUtttn={() => handleCopyText(currentUtttn, 'UTTTN copied')}
        onUndo={handleUndo}
        onOfferDraw={handleOfferDraw}
        onResign={handleResign}
        onImportEngine={(slot) => handleImportEngine(slot || 'A')}
        onLoadDemoEngine={(slot) => handleLoadDemoEngine(slot || 'A')}
        onTriggerSearch={() => triggerEngineSearch('A', latestState, moveHistory, baseUtttn, null, gameMode !== 'analysis')}
        onHaltSearch={haltActiveSearch}
        isSearching={isSearching}
        onRequestHint={handleRequestHint}
        onStaticEval={() => {
          if (engines.A.connected) {
            syncPositionToSlot('A', latestState, moveHistory, baseUtttn);
            sendCommand('A', 'eval');
          } else {
            showNotice('Load an engine first to run static eval.');
          }
        }}
        onShowPanelTab={(tabId) => {
          setAppView('play');
          setShowSidePanel(true);
          setActiveTab(tabId);
        }}
        showCoords={showCoords}
        onToggleCoords={() => setShowCoords((v) => !v)}
        showSidePanel={showSidePanel}
        onToggleSidePanel={() => setShowSidePanel((v) => !v)}
        showEvalBar={showEvalBar}
        onToggleEvalBar={() => setShowEvalBar((v) => !v)}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        statusText={statusText}
        statusTone={statusTone}
        onOpenHelpModal={setHelpModal}
      />

      {appView === 'qox' ? (
        <main className="workspace workspace-matches">
          <QoxTestingView
            engines={engines}
            gridChoices={gridChoices}
            matchState={matchState}
            buildStage={buildStage}
            buildMessage={buildMessage}
            buildLogs={buildLogs}
            onClearBuildLogs={() => setBuildLogs([])}
            onInspectGame={handleInspectMatchGame}
            onBackToBoard={() => setAppView('play')}
            onNotify={showNotice}
          />
        </main>
      ) : (
        <main className={`workspace workspace-clean ${showSidePanel ? '' : 'workspace-no-side'}`}>
          <section className="stage-pane stage-pane-clean">
            <div className="stage-inner stage-inner-clean">
              <ClocksBar
                xLabel={xLabel}
                oLabel={oLabel}
                xTimeMs={clocks.xTimeMs}
                oTimeMs={clocks.oTimeMs}
                showClocks={searchConfig.mode === 'clock'}
                activePlayer={displayState.activePlayer}
                statusTone={statusTone}
              />

              <div className="board-eval-row">
                {showEvalBar && (
                  <EvalBar
                    evalX={displayEvalX}
                    depth={displaySearchStats.depth}
                    isSearching={isSearching}
                  />
                )}

                <Board
                  state={displayState}
                  legalMovesSet={legalMovesSet}
                  lastMove={lastMove}
                  bestMove={displayHint.best}
                  predMove={displayHint.pred}
                  activeLayer={activeLayer}
                  onSelectLayer={setActiveLayer}
                  showCoords={showCoords}
                  showHints={true}
                  editorMode={editorMode}
                  disabled={gameMode === 'eve' || (gameMode === 'hve' && latestState.activePlayer !== humanSide)}
                  onCellClick={handleCellClick}
                />
              </div>

              <div className="scrubber-bar">
                <div className="scrubber-nav">
                  <button
                    type="button"
                    className="scrubber-btn"
                    disabled={viewIndex <= 0}
                    onClick={() => setViewIndex(0)}
                    title="Start position (Up Arrow)"
                  >
                    <IconChevronsLeft className="btn-icon-sm" />
                  </button>
                  <button
                    type="button"
                    className="scrubber-btn"
                    disabled={viewIndex <= 0}
                    onClick={() => setViewIndex((v) => v - 1)}
                    title="Previous move (Left Arrow)"
                  >
                    <IconChevronLeft className="btn-icon-sm" />
                  </button>
                  <button
                    type="button"
                    className="scrubber-btn"
                    disabled={viewIndex >= states.length - 1}
                    onClick={() => setViewIndex((v) => v + 1)}
                    title="Next move (Right Arrow)"
                  >
                    <IconChevronRight className="btn-icon-sm" />
                  </button>
                  <button
                    type="button"
                    className="scrubber-btn"
                    disabled={viewIndex >= states.length - 1}
                    onClick={() => setViewIndex(states.length - 1)}
                    title="Latest position (Down Arrow)"
                  >
                    <IconChevronsRight className="btn-icon-sm" />
                  </button>
                </div>

                <input
                  type="range"
                  className="scrubber-slider"
                  min={0}
                  max={Math.max(0, states.length - 1)}
                  value={viewIndex}
                  disabled={states.length <= 1}
                  onChange={(e) => setViewIndex(parseInt(e.target.value, 10) || 0)}
                  aria-label="Game move timeline"
                />

                <span className="scrubber-ply mono">
                  {viewIndex}/{states.length - 1}
                </span>

                <div className="scrubber-quick-actions">
                  <button
                    type="button"
                    className="scrubber-pill"
                    disabled={!anyEngineConnected || isGameOver}
                    onClick={handleRequestHint}
                    title="Request best move hint (H)"
                  >
                    Hint
                  </button>
                  {isSearching ? (
                    <button
                      type="button"
                      className="scrubber-pill scrubber-pill-danger"
                      onClick={haltActiveSearch}
                      title="Stop search (Space)"
                    >
                      Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="scrubber-pill"
                      disabled={!engines.A.connected || isGameOver}
                      onClick={() => triggerEngineSearch('A', latestState, moveHistory, baseUtttn, null, gameMode !== 'analysis')}
                      title="Run engine search (Space)"
                    >
                      Search
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {showSidePanel && (
            <aside className="sidebar-pane sidebar-dock">
              <div className="sidebar-dock-header">
                <span className="sidebar-dock-title">{tabTitleMap[activeTab] || 'Moves'}</span>
                <button
                  type="button"
                  className="sidebar-close-btn"
                  onClick={() => setShowSidePanel(false)}
                  title="Hide side panel (reopen from View menu)"
                  aria-label="Close side panel"
                >
                  &times;
                </button>
              </div>

              <div className="sidebar-body">
                {activeTab === 'play' && (
                  <GamePanel
                    searchStats={displaySearchStats}
                    multiPvLines={displayMultiPvLines}
                    pvBaseState={isViewingLatest && isSearching && searchBaseState ? searchBaseState : displayState}
                    moveHistory={moveHistory}
                    viewIndex={viewIndex}
                    onSelectPly={(ply) => setViewIndex(ply)}
                    currentUtttn={currentUtttn}
                    hashKey={hashKey}
                    onCopyText={handleCopyText}
                    lastNotice={lastNotice}
                  />
                )}

                {activeTab === 'ut3g' && (
                  <Ut3gPanel
                    ut3gMeta={ut3gMeta}
                    onChangeMeta={setUt3gMeta}
                    computedResult={computedResult}
                    viewIndex={viewIndex}
                    moveHistory={moveHistory}
                    moveComments={moveComments}
                    onChangeMoveComment={(ply, text) => {
                      setMoveComments((prev) => ({ ...prev, [ply]: text }));
                    }}
                    postComment={postComment}
                    onChangePostComment={setPostComment}
                    previewText={ut3gPreview}
                    onSaveUt3g={handleSaveUt3g}
                    onOpenUt3g={handleOpenUt3g}
                    onCopyUt3g={() => handleCopyText(ut3gPreview, 'UT3G copied')}
                  />
                )}

                {activeTab === 'engine' && (
                  <EnginePanel
                    engines={engines}
                    activeSlot={activeEngineSlot}
                    onSelectSlot={setActiveEngineSlot}
                    onImportEngine={handleImportEngine}
                    onLoadDemoEngine={handleLoadDemoEngine}
                    onDisconnectEngine={handleDisconnectEngine}
                    onRefreshOptions={(slot) => {
                      optBufferRef.current[slot] = [];
                      sendCommand(slot, 'listopt');
                    }}
                    onUpdateOption={handleUpdateOption}
                    onPickOptionPath={handlePickOptionPath}
                    onRunBench={(slot, depth) => {
                      setBenchResult({});
                      sendCommand(slot, `bench ${depth}`);
                    }}
                    benchResult={benchResult}
                  />
                )}

                {activeTab === 'search' && (
                  <SearchPanel
                    searchConfig={searchConfig}
                    onChangeConfig={setSearchConfig}
                    onApplyClockPreset={(baseMs, incMs, mtg) => {
                      setSearchConfig((prev) => ({
                        ...prev,
                        mode: 'clock',
                        xtime: baseMs,
                        otime: baseMs,
                        xinc: incMs,
                        oinc: incMs,
                        mtg
                      }));
                      setClocks({ xTimeMs: baseMs, oTimeMs: baseMs });
                    }}
                    onResetClocks={() => {
                      setClocks({ xTimeMs: searchConfig.xtime, oTimeMs: searchConfig.otime });
                      setClockFlagWinner('');
                    }}
                    onStartSearch={() => triggerEngineSearch(
                      activeEngineSlot,
                      latestState,
                      moveHistory,
                      baseUtttn,
                      null,
                      false
                    )}
                    onHaltSearch={haltActiveSearch}
                    isSearching={isSearching}
                    engineReady={engines[activeEngineSlot]?.connected}
                  />
                )}

                {activeTab === 'position' && (
                  <PositionPanel
                    currentUtttn={currentUtttn}
                    grid={displayState.grid}
                    onLoadUtttn={handleLoadUtttn}
                    onLoadMoveSequence={handleLoadMoveSequence}
                    editorMode={editorMode}
                    onToggleEditorMode={(enabled) => {
                      if (enabled) {
                        haltActiveSearch();
                        setEditorMeta({
                          activePlayer: latestState.activePlayer,
                          targetMacro: latestState.targetMacro,
                          fullmove: latestState.fullmove
                        });
                      }
                      setEditorMode(enabled);
                    }}
                    editorBrush={editorBrush}
                    onChangeBrush={setEditorBrush}
                    editorMeta={editorMeta}
                    onChangeEditorMeta={setEditorMeta}
                    onApplyEditorPosition={handleApplyEditorPosition}
                    onClearBoard={handleClearEditorBoard}
                  />
                )}

                {activeTab === 'console' && (
                  <ConsolePanel
                    logs={logs}
                    activeSlot={activeEngineSlot}
                    onSelectSlot={setActiveEngineSlot}
                    onSendRawCommand={sendCommand}
                    onClearLogs={() => setLogs([])}
                    onCopyLogs={() => handleCopyText(
                      logs.map((l) => `[${l.slot}] ${l.dir === 'in' ? '<<' : l.dir === 'out' ? '>>' : '--'} ${l.text}`).join('\n'),
                      'Console log copied'
                    )}
                    connected={engines[activeEngineSlot]?.connected}
                  />
                )}
              </div>

              <nav className="dock-tab-strip" role="tablist">
                {[
                  { id: 'ut3g', label: 'Tags' },
                  { id: 'play', label: 'Moves' },
                  { id: 'engine', label: 'Engine' },
                  { id: 'search', label: 'Search' },
                  { id: 'position', label: 'Pos' },
                  { id: 'console', label: 'Log' }
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === t.id}
                    className={`dock-tab-btn ${activeTab === t.id ? 'dock-tab-active' : ''}`}
                    onClick={() => setActiveTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </nav>
            </aside>
          )}
        </main>
      )}

      {helpModal && (
        <div className="modal-backdrop" onClick={() => setHelpModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{helpModal === 'shortcuts' ? 'Keyboard Shortcuts' : 'About Ultimate3x3GUI'}</h3>
              <button type="button" className="sidebar-close-btn" onClick={() => setHelpModal(null)}>&times;</button>
            </div>
            {helpModal === 'shortcuts' ? (
              <div className="shortcuts-grid mono">
                <div><span>Left / Right Arrow</span><span>Previous / Next move</span></div>
                <div><span>Up / Down Arrow</span><span>First / Latest move</span></div>
                <div><span>C</span><span>Copy current UTTTN</span></div>
                <div><span>H</span><span>Request engine hint</span></div>
                <div><span>Z</span><span>Undo last move</span></div>
                <div><span>Space</span><span>Start / Stop search</span></div>
                <div><span>Ctrl+S</span><span>Save .ut3g file</span></div>
                <div><span>Ctrl+O</span><span>Open .ut3g file</span></div>
                <div><span>Esc</span><span>Keyboard Shortcuts</span></div>
              </div>
            ) : (
              <div className="modal-body-text">
                <p>
                  <strong>Ultimate3x3GUI</strong> is a desktop GUI for{' '}
                  <a
                    href="https://github.com/CoderTheSheriff/u3p"
                    className="modal-link"
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => {
                      if (window.u3pBridge?.openExternal) {
                        e.preventDefault();
                        window.u3pBridge.openExternal('https://github.com/CoderTheSheriff/u3p');
                      }
                    }}
                  >
                    Ultimate 3x3 Protocol (U3P v1.0)
                  </a>{' '}
                  engines featuring full board analysis, hover PV previews, UT3G game editing, and the built-in <strong>QOXTesting</strong> automated GitHub branch compiler and SPRT suite.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
