const path = require('path');
const fs = require('fs');
const os = require('os');
const { MatchRunner } = require('./matchRunner');
const { buildGithubBranch, cleanupBuildDir } = require('./qoxBuilder');
const { collectSystemSpecs, benchmarkEngineMnps } = require('./systemSpecs');

const DEFAULT_API_URL = process.env.QOX_API_URL || 'https://ultimate3x3gui.onrender.com/';
const WORKER_BUILD_PREFIX = 'u3p-qox-worker-';

function normalizeApiUrl(url) {
  return String(url || DEFAULT_API_URL).trim().replace(/\/+$/, '');
}

class QoxWorkerClient {
  constructor({ userDataPath, sendToRenderer }) {
    this.userDataPath = userDataPath;
    this.sendToRenderer = sendToRenderer;
    this.apiUrl = normalizeApiUrl(DEFAULT_API_URL);
    this.apiKey = '';
    this.running = false;
    this.username = '';
    this.cores = 1;
    this.specs = null;
    this.mnps = 0;
    this.state = 'offline';
    this.runningOn = 'Idle';
    this.activeTestId = null;
    this.activeBuildDir = null;
    this.cachedTestId = null;
    this.cachedBinaries = null;
    this.abortState = null;
    this.runner = null;
    this.heartbeatTimer = null;
    this.loopToken = 0;
  }

  emitStatus() {
    if (!this.sendToRenderer) return;
    this.sendToRenderer('qox:workerStatus', this.getStatus());
  }

  emitLog(text) {
    if (!this.sendToRenderer) return;
    this.sendToRenderer('qox:workerLog', { ts: Date.now(), text: String(text) });
  }

  getStatus() {
    return {
      running: this.running,
      state: this.state,
      apiUrl: this.apiUrl,
      username: this.username,
      cores: this.cores,
      mnps: this.mnps,
      runningOn: this.runningOn,
      activeTestId: this.activeTestId,
      specs: this.specs
    };
  }

  async apiRequest(endpoint, { method = 'GET', body = null, apiUrl = null, apiKey = null } = {}) {
    const base = normalizeApiUrl(apiUrl || this.apiUrl);
    const key = apiKey !== null ? apiKey : this.apiKey;
    if (!base || base.includes('ultimate3x3gui.')) {
      throw new Error('Set your API Server URL before connecting.');
    }
    const headers = { 'Content-Type': 'application/json' };
    if (key) headers['x-api-key'] = key;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 65000);
    try {
      const res = await fetch(`${base}${endpoint}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal
      });
      const text = await res.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch (_) { data = { raw: text }; }
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async getDashboard({ apiUrl, apiKey } = {}) {
    return this.apiRequest('/api/dashboard', { apiUrl, apiKey });
  }

  async submitTest(payload, { apiUrl, apiKey } = {}) {
    return this.apiRequest('/api/tests', { method: 'POST', body: payload, apiUrl, apiKey });
  }

  async testAction(testId, action, { apiUrl, apiKey } = {}) {
    return this.apiRequest(`/api/tests/${encodeURIComponent(testId)}/${encodeURIComponent(action)}`, {
      method: 'POST',
      apiUrl,
      apiKey
    });
  }

  cleanupWorkerBuild() {
    if (this.activeBuildDir) {
      cleanupBuildDir(this.activeBuildDir);
      this.activeBuildDir = null;
    }
    this.cachedTestId = null;
    this.cachedBinaries = null;
  }

  async start({ username, cores, apiUrl, apiKey }) {
    if (this.running) return { ok: false, error: 'Worker is already running.' };
    this.apiUrl = normalizeApiUrl(apiUrl || this.apiUrl);
    this.apiKey = String(apiKey || '').trim();
    this.specs = await collectSystemSpecs(this.userDataPath);
    this.username = String(username || this.specs.defaultUsername || 'worker').trim();
    this.cores = Math.max(1, Math.min(this.specs.cores, parseInt(cores, 10) || 1));
    this.running = true;
    this.state = 'idle';
    this.runningOn = 'Idle';
    this.activeTestId = null;
    this.loopToken += 1;
    const token = this.loopToken;

    try {
      await this.apiRequest('/api/workers/register', {
        method: 'POST',
        body: {
          uuid: this.specs.uuid,
          username: this.username,
          cores: this.cores,
          mnps: this.mnps,
          ram: this.specs.ram,
          system: this.specs.system,
          arch: this.specs.arch,
          compiler: this.specs.compiler,
          workerVersion: this.specs.workerVersion,
          runningOn: 'Idle'
        }
      });
    } catch (err) {
      this.running = false;
      this.state = 'offline';
      this.emitStatus();
      return { ok: false, error: err.message };
    }

    this.emitLog(`Registered worker ${this.username} (${this.specs.shortUuid}) with ${this.cores} cores.`);
    this.emitStatus();

    this.heartbeatTimer = setInterval(() => {
      if (!this.running) return;
      this.apiRequest('/api/workers/heartbeat', {
        method: 'POST',
        body: {
          uuid: this.specs.uuid,
          cores: this.cores,
          mnps: this.mnps,
          runningOn: this.runningOn,
          activeTestId: this.activeTestId,
          status: this.state
        }
      }).catch(() => {});
    }, 15000);

    this.runLoop(token);
    return { ok: true, status: this.getStatus() };
  }

  async stop() {
    this.loopToken += 1;
    const wasRunning = this.running;
    this.running = false;
    this.state = 'offline';
    this.runningOn = 'Idle';
    this.activeTestId = null;

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.abortState) {
      this.abortState.aborted = true;
      if (this.abortState.currentChild) {
        try { this.abortState.currentChild.kill(); } catch (_) {}
      }
      this.abortState = null;
    }
    if (this.runner) {
      try { this.runner.stop(); } catch (_) {}
      this.runner = null;
    }
    this.cleanupWorkerBuild();

    if (wasRunning && this.specs?.uuid) {
      this.apiRequest('/api/workers/stop', {
        method: 'POST',
        body: { uuid: this.specs.uuid }
      }).catch(() => {});
      this.emitLog('Worker stopped.');
    }
    this.emitStatus();
    return { ok: true };
  }

  async ensureCompiledForTest(test) {
    if (this.cachedTestId === test._id && this.cachedBinaries) {
      return this.cachedBinaries;
    }
    this.cleanupWorkerBuild();
    const buildDir = fs.mkdtempSync(path.join(os.tmpdir(), WORKER_BUILD_PREFIX));
    this.activeBuildDir = buildDir;
    const abortState = { aborted: false, currentChild: null };
    this.abortState = abortState;
    const onLog = (entry) => this.emitLog(`[${entry.stage}] ${entry.text}`);

    this.state = 'building';
    this.runningOn = `${test.branch} (compiling)`;
    this.emitStatus();

    const testBuild = await buildGithubBranch({
      repoInput: test.repo,
      branch: test.branch,
      slug: 'test_branch',
      compiler: 'auto',
      customBuildCmd: test.customBuildCmd || '',
      buildRoot: buildDir,
      onLog,
      abortState
    });

    const baseBuild = await buildGithubBranch({
      repoInput: test.baseRepo,
      branch: test.baseBranch || 'master',
      slug: 'base_branch',
      compiler: 'auto',
      customBuildCmd: test.customBuildCmd || '',
      buildRoot: buildDir,
      onLog,
      abortState
    });

    this.abortState = null;
    const measured = await benchmarkEngineMnps(testBuild.binaryPath);
    if (measured > 0) this.mnps = measured;

    this.cachedTestId = test._id;
    this.cachedBinaries = {
      testPath: testBuild.binaryPath,
      basePath: baseBuild.binaryPath,
      commitSha: testBuild.commitSha || '',
      baseSha: baseBuild.commitSha || ''
    };
    return this.cachedBinaries;
  }

  runBatchMatch(test, binaries, batchSize, spsaPair) {
    return new Promise((resolve, reject) => {
      let finished = false;
      const runner = new MatchRunner((channel, payload) => {
        if (channel === 'match:done' && !finished) {
          finished = true;
          this.runner = null;
          resolve(payload);
        }
      });
      this.runner = runner;

      const optionsLines = [];
      if (test.threads && Number(test.threads) > 1) {
        optionsLines.push(`Threads = ${Number(test.threads)}`);
      }
      let optsA = optionsLines.join('\n');
      let optsB = optionsLines.join('\n');

      if (spsaPair && spsaPair.plus && spsaPair.minus) {
        const plusLines = Object.entries(spsaPair.plus).map(([k, v]) => `${k} = ${v}`);
        const minusLines = Object.entries(spsaPair.minus).map(([k, v]) => `${k} = ${v}`);
        optsA = [...optionsLines, ...plusLines].join('\n');
        optsB = [...optionsLines, ...minusLines].join('\n');
      }

      const concurrency = Math.max(1, Math.floor(this.cores / Math.max(1, Number(test.threads) || 1)));
      const cfg = {
        eventName: test.branch,
        gridSpec: test.gridSpec || '3x3',
        totalGames: batchSize,
        concurrency,
        swapSides: true,
        maxPlies: 90,
        engineA: {
          name: test.branch,
          filePath: binaries.testPath,
          optionsText: optsA
        },
        engineB: {
          name: test.testType === 'SPSA' ? `${test.branch}-minus` : (test.baseBranch || 'master'),
          filePath: test.testType === 'SPSA' ? binaries.testPath : binaries.basePath,
          optionsText: optsB
        },
        timeControl: {
          mode: 'clock',
          baseMs: Number(test.tcBaseMs) || 10000,
          incMs: Number(test.tcIncMs) || 100,
          marginMs: 150
        },
        opening: {
          mode: 'random',
          randomPlies: 4,
          seed: Math.floor(Math.random() * 1e9)
        },
        sprt: { enabled: false },
        adjudication: {
          drawEnabled: true,
          drawMoveNumber: 30,
          drawCount: 6,
          drawScore: 15,
          resignEnabled: true,
          resignCount: 4,
          resignScore: 600
        }
      };

      runner.start(cfg).then((res) => {
        if (!res?.ok && !finished) {
          finished = true;
          this.runner = null;
          reject(new Error(res?.error || 'Batch match failed to start'));
        }
      }).catch((err) => {
        if (!finished) {
          finished = true;
          this.runner = null;
          reject(err);
        }
      });
    });
  }

  async runLoop(token) {
    while (this.running && token === this.loopToken) {
      try {
        const claim = await this.apiRequest('/api/jobs/claim', {
          method: 'POST',
          body: { uuid: this.specs.uuid, cores: this.cores }
        });

        if (!claim || !claim.test) {
          this.state = 'idle';
          this.runningOn = 'Idle';
          this.activeTestId = null;
          this.emitStatus();
          await new Promise((r) => setTimeout(r, 5000));
          continue;
        }

        const test = claim.test;
        const batchSize = Math.max(4, Number(claim.batchSize) || 20);
        this.activeTestId = test._id;

        const binaries = await this.ensureCompiledForTest(test);
        if (!this.running || token !== this.loopToken) break;

        const commitLabel = binaries.commitSha ? `${test.branch} @${binaries.commitSha}` : test.branch;
        this.state = 'running';
        this.runningOn = commitLabel;
        this.emitStatus();
        this.emitLog(`Running ${batchSize} games on ${commitLabel}...`);

        const snap = await this.runBatchMatch(test, binaries, batchSize, claim.spsaPair || null);
        if (!this.running || token !== this.loopToken) break;

        if (snap.mnps > 0) this.mnps = snap.mnps;
        const stats = snap.stats || {};
        const report = await this.apiRequest(`/api/jobs/${encodeURIComponent(test._id)}/report`, {
          method: 'POST',
          body: {
            uuid: this.specs.uuid,
            commitSha: binaries.commitSha,
            wins: stats.wins || 0,
            draws: stats.draws || 0,
            losses: stats.losses || 0,
            penta: stats.penta || { ww: 0, wd: 0, wl: 0, dd: 0, ld: 0, ll: 0 },
            nodes: snap.totalNodes || 0,
            elapsedMs: snap.elapsedMs || 0,
            mnps: this.mnps,
            spsaBatchId: claim.spsaPair?.batchId || null
          }
        });

        this.emitLog(`Reported ${snap.completedGames} games (+${stats.wins || 0} =${stats.draws || 0} -${stats.losses || 0}).`);
        if (report && report.continue === false) {
          this.emitLog(`Test ${test.branch} concluded (${report.status || 'done'}). Cleaning local build.`);
          this.cleanupWorkerBuild();
          this.activeTestId = null;
          this.runningOn = 'Idle';
          this.state = 'idle';
          this.emitStatus();
        }
      } catch (err) {
        if (!this.running || token !== this.loopToken) break;
        this.emitLog(`Worker error: ${err.message}`);
        this.state = 'idle';
        this.runningOn = 'Idle';
        this.emitStatus();
        await new Promise((r) => setTimeout(r, 6000));
      }
    }
  }
}

module.exports = {
  QoxWorkerClient,
  DEFAULT_API_URL
};