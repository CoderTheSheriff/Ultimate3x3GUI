require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { Worker, TestRun } = require('./models');
const { evaluateStats, generateSpsaPerturbation, applySpsaUpdate } = require('./sprt');

const PORT = Number(process.env.PORT) || 8000;
const MONGODB_URI = process.env.MONGODB_URI || '';
const API_KEY = String(process.env.API_KEY || '').trim();
const AUTO_APPROVE = String(process.env.AUTO_APPROVE || 'true').toLowerCase() !== 'false';
const WORKER_TTL_MS = 65000;

const app = express();
app.use(cors({ origin: process.env.ALLOWED_ORIGINS || '*' }));
app.use(express.json({ limit: '1mb' }));

// In-memory SPSA batch tracker (maps batchId -> perturbation signs)
const pendingSpsaBatches = new Map();
// Rolling 5-minute game rate samples for dashboard Games/min KPI
const recentGameSamples = [];

function authGuard(req, res, next) {
  if (!API_KEY) return next();
  const provided = String(req.headers['x-api-key'] || '').trim();
  if (provided !== API_KEY) return res.status(401).json({ error: 'Invalid API key' });
  next();
}

function recordGameRate(games) {
  const now = Date.now();
  recentGameSamples.push({ ts: now, games });
  const cutoff = now - 5 * 60 * 1000;
  while (recentGameSamples.length && recentGameSamples[0].ts < cutoff) {
    recentGameSamples.shift();
  }
}

function getGamesPerMin() {
  const now = Date.now();
  const cutoff = now - 5 * 60 * 1000;
  while (recentGameSamples.length && recentGameSamples[0].ts < cutoff) {
    recentGameSamples.shift();
  }
  if (recentGameSamples.length === 0) return 0;
  const total = recentGameSamples.reduce((acc, s) => acc + s.games, 0);
  const spanMin = Math.max(1, (now - recentGameSamples[0].ts) / 60000);
  return total / spanMin;
}

app.get('/health', (_, res) => {
  res.json({ ok: true, db: mongoose.connection.readyState === 1 });
});

app.get('/api/dashboard', authGuard, async (_, res) => {
  try {
    const cutoff = new Date(Date.now() - WORKER_TTL_MS);
    const workers = await Worker.find({ lastSeen: { $gte: cutoff } }).sort({ cores: -1 }).lean();
    const tests = await TestRun.find().sort({ createdAt: -1 }).limit(120).lean();

    const workerMap = new Map();
    for (const w of workers) {
      if (!w.activeTestId) continue;
      const key = String(w.activeTestId);
      const cur = workerMap.get(key) || { cores: 0, count: 0 };
      cur.cores += Number(w.cores) || 0;
      cur.count += 1;
      workerMap.set(key, cur);
    }

    const enriched = tests.map((t) => {
      const wm = workerMap.get(String(t._id)) || { cores: 0, count: 0 };
      return { ...t, activeCores: wm.cores, activeWorkerCount: wm.count };
    });

    const pending = enriched.filter((t) => t.status === 'pending');
    const paused = enriched.filter((t) => t.status === 'paused');
    const failed = enriched.filter((t) => t.status === 'failed');
    const active = enriched.filter((t) => t.status === 'active');
    const finished = enriched.filter((t) => t.status === 'finished');

    const totalCores = workers.reduce((acc, w) => acc + (Number(w.cores) || 0), 0);
    const totalMnps = workers.reduce((acc, w) => acc + (Number(w.mnps) || 0) * (Number(w.cores) || 1), 0);
    const gamesPerMin = getGamesPerMin();

    let remainingFixedGames = 0;
    for (const t of active) {
      if (t.testType !== 'SPRT' && Number(t.numGames) > 0) {
        const played = (t.wins || 0) + (t.draws || 0) + (t.losses || 0);
        remainingFixedGames += Math.max(0, Number(t.numGames) - played);
      }
    }
    const timeRemainingHours = gamesPerMin > 0.1 && remainingFixedGames > 0
      ? (remainingFixedGames / gamesPerMin) / 60
      : null;

    res.json({
      summary: {
        cores: totalCores,
        mnps: totalMnps,
        gamesPerMin,
        timeRemainingHours
      },
      workers,
      pending,
      paused,
      failed,
      active,
      finished
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/workers/register', authGuard, async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.uuid) return res.status(400).json({ error: 'uuid is required' });
    const doc = await Worker.findOneAndUpdate(
      { uuid: String(b.uuid) },
      {
        username: String(b.username || 'worker').trim(),
        cores: Math.max(1, Number(b.cores) || 1),
        mnps: Number(b.mnps) || 0,
        ram: String(b.ram || ''),
        system: String(b.system || ''),
        arch: String(b.arch || ''),
        compiler: String(b.compiler || ''),
        workerVersion: String(b.workerVersion || 'QOXWorker 1.0.0'),
        runningOn: String(b.runningOn || 'Idle'),
        activeTestId: null,
        status: 'idle',
        lastSeen: new Date()
      },
      { upsert: true, new: true }
    );
    res.json({ ok: true, worker: doc });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/workers/heartbeat', authGuard, async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.uuid) return res.status(400).json({ error: 'uuid is required' });
    await Worker.findOneAndUpdate(
      { uuid: String(b.uuid) },
      {
        cores: Math.max(1, Number(b.cores) || 1),
        mnps: Number(b.mnps) || 0,
        runningOn: String(b.runningOn || 'Idle'),
        activeTestId: b.activeTestId || null,
        status: String(b.status || 'idle'),
        lastSeen: new Date()
      }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/workers/stop', authGuard, async (req, res) => {
  try {
    const uuid = String(req.body?.uuid || '');
    if (uuid) await Worker.deleteOne({ uuid });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tests', authGuard, async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.repo || !b.branch) return res.status(400).json({ error: 'repo and branch are required' });
    const testType = ['SPRT', 'SPSA', 'NumGames'].includes(b.testType) ? b.testType : 'SPRT';
    const sprtIn = b.sprt || { elo0: 0, elo1: 2, alpha: 0.05, beta: 0.05 };
    const alpha = Math.max(1e-5, Math.min(0.49, Number(sprtIn.alpha) || 0.05));
    const beta = Math.max(1e-5, Math.min(0.49, Number(sprtIn.beta) || 0.05));

    const test = await TestRun.create({
      author: String(b.author || 'dev').trim(),
      repo: String(b.repo).trim(),
      branch: String(b.branch).trim(),
      baseRepo: String(b.baseRepo || 'https://github.com/official-quantumox/QuantumOX').trim(),
      baseBranch: String(b.baseBranch || 'master').trim(),
      customBuildCmd: String(b.customBuildCmd || '').trim(),
      gridSpec: String(b.gridSpec || '3x3'),
      testType,
      tcType: b.tcType === 'LTC' ? 'LTC' : 'STC',
      tcBaseMs: Math.max(100, Number(b.tcBaseMs) || 10000),
      tcIncMs: Math.max(0, Number(b.tcIncMs) || 100),
      threads: Math.max(1, Number(b.threads) || 1),
      numGames: testType === 'SPRT' ? null : Math.max(20, Number(b.numGames) || 20000),
      prevStcPassed: Boolean(b.prevStcPassed),
      info: String(b.info || '').trim(),
      status: AUTO_APPROVE ? 'active' : 'pending',
      sprt: {
        elo0: Number(sprtIn.elo0 ?? 0),
        elo1: Number(sprtIn.elo1 ?? 2),
        alpha,
        beta,
        llr: 0,
        lowerBound: Math.log(beta / (1 - alpha)),
        upperBound: Math.log((1 - beta) / alpha)
      },
      spsaParams: Array.isArray(b.spsaParams) ? b.spsaParams : []
    });

    res.status(201).json({ ok: true, test });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tests/:id/:action', authGuard, async (req, res) => {
  try {
    const { id, action } = req.params;
    const test = await TestRun.findById(id);
    if (!test) return res.status(404).json({ error: 'Test not found' });

    if (action === 'approve') test.status = 'active';
    else if (action === 'pause') test.status = 'paused';
    else if (action === 'resume') test.status = 'active';
    else if (action === 'stop') {
      test.status = 'finished';
      if (!test.verdict) test.verdict = 'stopped';
    } else if (action === 'purge') {
      await TestRun.deleteOne({ _id: id });
      return res.json({ ok: true });
    } else {
      return res.status(400).json({ error: 'Unknown action' });
    }

    await test.save();
    res.json({ ok: true, test });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/jobs/claim', authGuard, async (req, res) => {
  try {
    const uuid = String(req.body?.uuid || '');
    const test = await TestRun.findOne({ status: 'active' }).sort({ createdAt: 1 });
    if (!test) return res.json({ test: null });

    const batchSize = test.tcType === 'LTC' ? 12 : 24;
    let spsaPair = null;

    if (test.testType === 'SPSA' && test.spsaParams.length > 0) {
      const batchId = crypto.randomUUID();
      const pert = generateSpsaPerturbation(test.spsaParams, test.spsaIter + 1, test.numGames || 20000);
      pendingSpsaBatches.set(batchId, { signs: pert.signs, ts: Date.now() });
      spsaPair = { batchId, plus: pert.plus, minus: pert.minus };
    }

    if (uuid) {
      await Worker.findOneAndUpdate(
        { uuid },
        { activeTestId: test._id, status: 'running', lastSeen: new Date() }
      );
    }

    res.json({ test, batchSize, spsaPair });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/jobs/:id/report', authGuard, async (req, res) => {
  try {
    const b = req.body || {};
    const test = await TestRun.findById(req.params.id);
    if (!test) return res.status(404).json({ error: 'Test not found', continue: false });

    const w = Math.max(0, Number(b.wins) || 0);
    const d = Math.max(0, Number(b.draws) || 0);
    const l = Math.max(0, Number(b.losses) || 0);
    const p = b.penta || {};

    test.wins += w;
    test.draws += d;
    test.losses += l;
    test.penta.ll += Number(p.ll) || 0;
    test.penta.ld += Number(p.ld) || 0;
    test.penta.dd += Number(p.dd) || 0;
    test.penta.wl += Number(p.wl) || 0;
    test.penta.wd += Number(p.wd) || 0;
    test.penta.ww += Number(p.ww) || 0;
    test.totalNodes += Number(b.nodes) || 0;
    test.totalElapsedMs += Number(b.elapsedMs) || 0;
    if (b.commitSha && !test.commitSha) test.commitSha = String(b.commitSha);

    const playedDelta = w + d + l;
    if (playedDelta > 0) recordGameRate(playedDelta);

    const evalRes = evaluateStats(
      test.wins,
      test.draws,
      test.losses,
      test.penta,
      test.testType === 'SPRT' ? test.sprt : null
    );
    test.elo = evalRes.elo;
    test.eloError95 = evalRes.eloError95;
    test.pairsRatio = Number.isFinite(evalRes.pairsRatio) ? evalRes.pairsRatio : null;

    const totalPlayed = test.wins + test.draws + test.losses;
    let shouldContinue = test.status === 'active';

    if (test.testType === 'SPRT' && evalRes.sprt) {
      test.sprt.llr = evalRes.sprt.llr;
      test.sprt.lowerBound = evalRes.sprt.lowerBound;
      test.sprt.upperBound = evalRes.sprt.upperBound;
      if (evalRes.sprt.verdict === 'H1' || evalRes.sprt.verdict === 'H0') {
        test.verdict = evalRes.sprt.verdict;
        test.status = 'finished';
        shouldContinue = false;
      }
    } else if (test.testType === 'NumGames' && Number(test.numGames) > 0 && totalPlayed >= Number(test.numGames)) {
      test.verdict = (test.elo || 0) >= 0 ? 'passed' : 'failed';
      test.status = 'finished';
      shouldContinue = false;
    } else if (test.testType === 'SPSA') {
      test.spsaIter += 1;
      const batch = b.spsaBatchId ? pendingSpsaBatches.get(b.spsaBatchId) : null;
      if (batch) {
        pendingSpsaBatches.delete(b.spsaBatchId);
        const diff = playedDelta > 0 ? (w - l) / playedDelta : 0;
        applySpsaUpdate(test.spsaParams, batch.signs, diff);
        test.markModified('spsaParams');
      }
      if (Number(test.numGames) > 0 && totalPlayed >= Number(test.numGames)) {
        test.verdict = 'passed';
        test.status = 'finished';
        shouldContinue = false;
      }
    }

    await test.save();

    if (b.uuid) {
      await Worker.findOneAndUpdate(
        { uuid: String(b.uuid) },
        {
          mnps: Number(b.mnps) || 0,
          lastSeen: new Date(),
          ...(shouldContinue ? {} : { activeTestId: null, runningOn: 'Idle', status: 'idle' })
        }
      );
    }

    res.json({ ok: true, continue: shouldContinue, status: test.status, verdict: test.verdict });
  } catch (err) {
    res.status(500).json({ error: err.message, continue: false });
  }
});

async function boot() {
  if (!MONGODB_URI) {
    console.error('MONGODB_URI is not set. Add it in .env or Render environment variables.');
    process.exit(1);
  }
  await mongoose.connect(MONGODB_URI);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`QOXTesting API listening on port ${PORT}`);
  });
}

boot().catch((err) => {
  console.error(err);
  process.exit(1);
});
