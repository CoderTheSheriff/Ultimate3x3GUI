const { app, BrowserWindow, ipcMain, dialog, shell, powerSaveBlocker, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const EngineManager = require('./engineManager');
const { MatchRunner, parseOpeningBookFile } = require('./matchRunner');
const {
  detectToolchain,
  buildGithubBranch,
  cleanupBuildDir,
  cleanupStaleQoxDirs,
  createTempBuildRoot
} = require('./qoxBuilder');
const { collectSystemSpecs } = require('./systemSpecs');
const { QoxWorkerClient } = require('./qoxWorkerClient');

let mainWindow = null;
let engineManager = null;
let matchRunner = null;
let workerClient = null;
let activeBuildAbort = null;
let sleepBlockerId = null;
let activeQoxBuildRoot = null;

function enablePowerSaveBlocker() {
  if (sleepBlockerId !== null && powerSaveBlocker.isStarted(sleepBlockerId)) return;
  sleepBlockerId = powerSaveBlocker.start('prevent-app-suspension');
}

function releasePowerSaveBlocker() {
  if (workerClient?.running) return;
  if (sleepBlockerId !== null && powerSaveBlocker.isStarted(sleepBlockerId)) {
    powerSaveBlocker.stop(sleepBlockerId);
  }
  sleepBlockerId = null;
}

function scheduleQoxCleanup(delayMs = 0) {
  const dir = activeQoxBuildRoot;
  activeQoxBuildRoot = null;
  if (!dir) return;
  if (delayMs > 0) {
    setTimeout(() => cleanupBuildDir(dir), delayMs);
  } else {
    cleanupBuildDir(dir);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1420,
    height: 900,
    minWidth: 1120,
    minHeight: 740,
    backgroundColor: '#121417',
    title: 'Ultimate3x3GUI',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.setMenuBarVisibility(false);

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  cleanupStaleQoxDirs(app.getPath('userData'));

  const sendToRenderer = (channel, payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(channel, payload);
    }
  };

  engineManager = new EngineManager(sendToRenderer);
  matchRunner = new MatchRunner((channel, payload) => {
    if (channel === 'match:done') {
      if (!activeBuildAbort) releasePowerSaveBlocker();
      scheduleQoxCleanup(400);
    }
    sendToRenderer(channel, payload);
  });

  workerClient = new QoxWorkerClient({
    userDataPath: app.getPath('userData'),
    sendToRenderer
  });

  powerMonitor.on('suspend', () => {
    if (matchRunner) matchRunner.handleSystemSuspend();
    if (workerClient?.runner) workerClient.runner.handleSystemSuspend();
  });

  powerMonitor.on('resume', () => {
    if (matchRunner) matchRunner.handleSystemResume();
    if (workerClient?.runner) workerClient.runner.handleSystemResume();
  });

  ipcMain.handle('dialog:pickEngine', async () => {
    const filters = process.platform === 'win32'
      ? [
          { name: 'Engine Executables', extensions: ['exe', 'bat', 'cmd', 'py', 'js'] },
          { name: 'All Files', extensions: ['*'] }
        ]
      : [
          { name: 'All Files', extensions: ['*'] },
          { name: 'Scripts & Binaries', extensions: ['sh', 'py', 'js', 'out', 'bin'] }
        ];
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import U3P Engine Executable',
      properties: ['openFile'],
      filters
    });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('dialog:pickPath', async (_, mode) => {
    const properties = mode === 'directory' ? ['openDirectory'] : ['openFile'];
    const result = await dialog.showOpenDialog(mainWindow, {
      title: mode === 'directory' ? 'Select Folder' : 'Select File',
      properties
    });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('dialog:pickOpeningBook', async (_, { gridSpec, bookPlies }) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Opening Book (UTTTN / Move List / UT3G)',
      properties: ['openFile'],
      filters: [
        { name: 'Opening Books', extensions: ['utttn', 'txt', 'epd', 'ut3g', 'moves'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
    const filePath = result.filePaths[0];
    try {
      const parsed = parseOpeningBookFile(filePath, gridSpec || '3x3', bookPlies || 6);
      return {
        ok: true,
        filePath,
        count: parsed.openings.length,
        skipped: parsed.skipped
      };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('dialog:pickMatchOutput', async () => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Match Games Stream (.ut3g)',
      defaultPath: 'qox_match.ut3g',
      filters: [
        { name: 'Ultimate 3x3 Game', extensions: ['ut3g'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePath) return null;
    return result.filePath;
  });

  ipcMain.handle('dialog:saveMatchSummary', async (_, { content, defaultName, ext }) => {
    const extension = ext === 'csv' ? 'csv' : 'json';
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Match Summary',
      defaultPath: defaultName || `qox_summary.${extension}`,
      filters: [
        { name: extension.toUpperCase(), extensions: [extension] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    try {
      fs.writeFileSync(result.filePath, content, 'utf8');
      return { ok: true, filePath: result.filePath };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('dialog:saveUt3g', async (_, { content, defaultName }) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save UT3G Game File',
      defaultPath: defaultName || 'game.ut3g',
      filters: [
        { name: 'Ultimate 3x3 Game', extensions: ['ut3g'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    try {
      fs.writeFileSync(result.filePath, content, 'utf8');
      return { ok: true, filePath: result.filePath };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('dialog:openUt3g', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open UT3G Game File',
      properties: ['openFile'],
      filters: [
        { name: 'Ultimate 3x3 Game', extensions: ['ut3g'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
    const filePath = result.filePaths[0];
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      return { ok: true, filePath, content };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('u3p:start', (_, { slot, filePath, args }) => {
    return engineManager.startEngine(slot, filePath, args);
  });

  ipcMain.handle('u3p:send', (_, { slot, command }) => {
    return engineManager.sendCommand(slot, command);
  });

  ipcMain.handle('u3p:stop', (_, { slot }) => {
    return engineManager.stopEngine(slot);
  });

  ipcMain.handle('u3p:getBuiltinDemoPath', () => {
    if (app.isPackaged) {
      return path.join(process.resourcesPath, 'app.asar.unpacked', 'demo-engine', 'demo-u3p-engine.js');
    }
    return path.join(__dirname, '..', 'demo-engine', 'demo-u3p-engine.js');
  });

  ipcMain.handle('system:cpuCount', () => {
    return Math.max(1, (os.cpus() || []).length);
  });

  ipcMain.handle('system:openExternal', async (_, url) => {
    const str = String(url || '').trim();
    if (!/^https?:\/\//i.test(str)) return { ok: false };
    await shell.openExternal(str);
    return { ok: true };
  });

  ipcMain.handle('qox:detectToolchain', async () => {
    return detectToolchain();
  });

  ipcMain.handle('qox:fetchCommitInfo', async (_, { repo, branch }) => {
    const raw = String(repo || '').trim().replace(/\.git$/i, '').replace(/\/+$/, '');
    const br = String(branch || '').trim();
    if (!raw || !br) return { ok: false, error: 'Repository and branch required' };
    let slug = raw;
    if (/^https?:\/\/github\.com\//i.test(raw)) {
      slug = raw.replace(/^https?:\/\/github\.com\//i, '').replace(/\/tree\/.*$/, '');
    } else if (!raw.includes('/')) {
      slug = `${raw}/QuantumOX`;
    }
    const parts = slug.split('/').filter(Boolean);
    if (parts.length < 2) return { ok: false, error: 'Invalid GitHub repo' };
    const url = `https://api.github.com/repos/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}/commits/${encodeURIComponent(br)}`;
    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Ultimate3x3GUI'
        }
      });
      if (!res.ok) return { ok: false, error: `GitHub HTTP ${res.status}` };
      const data = await res.json();
      const message = String(data?.commit?.message || '').trim();
      const sha = String(data?.sha || '').slice(0, 7);
      return { ok: true, message, sha };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('qox:getSystemSpecs', async () => {
    return collectSystemSpecs(app.getPath('userData'));
  });

  ipcMain.handle('qox:workerStart', async (_, opts) => {
    const res = await workerClient.start(opts || {});
    if (res?.ok) enablePowerSaveBlocker();
    return res;
  });

  ipcMain.handle('qox:workerStop', async () => {
    const res = await workerClient.stop();
    if (matchRunner?.status !== 'running' && !activeBuildAbort) releasePowerSaveBlocker();
    return res;
  });

  ipcMain.handle('qox:workerStatus', () => {
    return workerClient.getStatus();
  });

  ipcMain.handle('qox:apiDashboard', async (_, opts) => {
    try {
      const data = await workerClient.getDashboard(opts || {});
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('qox:apiSubmitTest', async (_, { payload, apiUrl, apiKey }) => {
    try {
      const data = await workerClient.submitTest(payload, { apiUrl, apiKey });
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('qox:apiTestAction', async (_, { testId, action, apiUrl, apiKey }) => {
    try {
      const data = await workerClient.testAction(testId, action, { apiUrl, apiKey });
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('qox:cancelBuild', () => {
    if (matchRunner?.status !== 'running') releasePowerSaveBlocker();
    if (activeBuildAbort) {
      activeBuildAbort.aborted = true;
      if (activeBuildAbort.currentChild) {
        try { activeBuildAbort.currentChild.kill(); } catch (_) {}
      }
      activeBuildAbort = null;
    }
    scheduleQoxCleanup(400);
    sendToRenderer('qox:buildStage', { stage: 'idle', message: 'Build canceled.' });
    return { ok: true };
  });

  ipcMain.handle('qox:buildAndRun', async (_, payload) => {
    if (activeBuildAbort) {
      return { ok: false, error: 'A build is already running.' };
    }
    scheduleQoxCleanup(0);
    const abortState = { aborted: false, currentChild: null };
    activeBuildAbort = abortState;
    enablePowerSaveBlocker();
    const buildRoot = createTempBuildRoot();
    activeQoxBuildRoot = buildRoot;
    const onLog = (entry) => sendToRenderer('qox:buildLog', entry);

    try {
      const gh = payload.github || {};
      const testRepo = gh.username || '';
      const testBranch = gh.branch || 'master';
      const baseRepo = gh.baseRepo || 'https://github.com/official-quantumox/QuantumOX';
      const baseBranch = gh.baseBranch || 'master';
      const compiler = gh.compiler || 'auto';
      const customBuildCmd = gh.customBuildCmd || '';

      sendToRenderer('qox:buildStage', {
        stage: 'building_test',
        message: `Cloning & compiling ${testRepo}/${testBranch}...`
      });

      const testBuild = await buildGithubBranch({
        repoInput: testRepo,
        branch: testBranch,
        slug: 'test_branch',
        compiler,
        customBuildCmd,
        buildRoot,
        onLog,
        abortState
      });

      sendToRenderer('qox:buildStage', {
        stage: 'building_base',
        message: `Cloning & compiling baseline ${baseBranch}...`
      });

      const baseBuild = await buildGithubBranch({
        repoInput: baseRepo,
        branch: baseBranch,
        slug: 'master_base',
        compiler,
        customBuildCmd,
        buildRoot,
        onLog,
        abortState
      });

      activeBuildAbort = null;

      const testLabel = `${testBranch}${testBuild.commitSha ? ` @${testBuild.commitSha}` : ''}`;
      const baseLabel = `master${baseBuild.commitSha ? ` @${baseBuild.commitSha}` : ''}`;

      sendToRenderer('qox:buildStage', {
        stage: 'testing',
        message: `Compiled successfully. Starting ${testLabel} vs ${baseLabel}...`,
        testBuild,
        baseBuild
      });

      const matchConfig = {
        ...payload.matchConfig,
        engineA: {
          ...payload.matchConfig.engineA,
          name: testLabel,
          filePath: testBuild.binaryPath
        },
        engineB: {
          ...payload.matchConfig.engineB,
          name: baseLabel,
          filePath: baseBuild.binaryPath
        }
      };

      const startRes = await matchRunner.start(matchConfig);
      if (!startRes.ok) {
        if (!activeBuildAbort) releasePowerSaveBlocker();
        scheduleQoxCleanup(400);
        sendToRenderer('qox:buildStage', { stage: 'error', message: startRes.error });
        return { ok: false, error: startRes.error };
      }

      return { ok: true, testBuild, baseBuild };
    } catch (err) {
      activeBuildAbort = null;
      if (matchRunner?.status !== 'running') releasePowerSaveBlocker();
      scheduleQoxCleanup(400);
      sendToRenderer('qox:buildStage', { stage: 'error', message: err.message });
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('match:start', async (_, config) => {
    const res = await matchRunner.start(config);
    if (res?.ok) enablePowerSaveBlocker();
    return res;
  });
  ipcMain.handle('match:pause', () => {
    const res = matchRunner.pause();
    if (!activeBuildAbort) releasePowerSaveBlocker();
    return res;
  });
  ipcMain.handle('match:resume', () => {
    const res = matchRunner.resume();
    if (res?.ok) enablePowerSaveBlocker();
    return res;
  });
  ipcMain.handle('match:stop', () => {
    const res = matchRunner.stop();
    if (!activeBuildAbort) releasePowerSaveBlocker();
    scheduleQoxCleanup(400);
    return res;
  });
  ipcMain.handle('match:reset', () => matchRunner.reset());
  ipcMain.handle('match:getState', () => matchRunner.getSnapshot());

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  if (workerClient) workerClient.stop();
  scheduleQoxCleanup(0);
  cleanupStaleQoxDirs(app.getPath('userData'));
});

app.on('window-all-closed', () => {
  if (workerClient) workerClient.stop();
  if (activeBuildAbort) {
    activeBuildAbort.aborted = true;
    if (activeBuildAbort.currentChild) {
      try { activeBuildAbort.currentChild.kill(); } catch (_) {}
    }
  }
  releasePowerSaveBlocker();
  if (matchRunner) matchRunner.stop();
  if (engineManager) engineManager.stopAll();
  scheduleQoxCleanup(0);
  cleanupStaleQoxDirs(app.getPath('userData'));
  if (process.platform !== 'darwin') app.quit();
});
