const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { detectToolchain } = require('./qoxBuilder');

const WORKER_VERSION = 'QOXWorker 1.0.0';

function getOrCreateWorkerUuid(userDataPath) {
  const baseDir = userDataPath || os.tmpdir();
  const filePath = path.join(baseDir, 'qox-worker-id.json');
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed && typeof parsed.uuid === 'string' && parsed.uuid.length >= 16) {
        return parsed.uuid;
      }
    }
  } catch (_) {}

  const uuid = crypto.randomUUID();
  try {
    fs.mkdirSync(baseDir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify({ uuid }, null, 2), 'utf8');
  } catch (_) {}
  return uuid;
}

function detectOsName() {
  const platform = process.platform;
  const rel = os.release();
  if (platform === 'win32') {
    const parts = rel.split('.').map((n) => parseInt(n, 10));
    if (parts[0] === 10 && parts[2] >= 22000) return 'Windows 11';
    if (parts[0] === 10) return 'Windows 10';
    return `Windows ${rel}`;
  }
  if (platform === 'darwin') {
    const major = parseInt(rel.split('.')[0], 10);
    const macMajor = Number.isFinite(major) && major >= 20 ? major - 9 : rel;
    return `macOS ${macMajor}`;
  }
  if (platform === 'linux') {
    try {
      const text = fs.readFileSync('/etc/os-release', 'utf8');
      const m = text.match(/^PRETTY_NAME="?([^"\n]+)"?/m);
      if (m && m[1]) return m[1].trim();
    } catch (_) {}
    return `Linux ${rel}`;
  }
  return `${os.type()} ${rel}`;
}

function formatCompilerLabel(toolchain) {
  if (!toolchain || !Array.isArray(toolchain.compilers) || toolchain.compilers.length === 0) {
    return 'none';
  }
  const primary = toolchain.compilers[0];
  const verMatch = String(primary.version || '').match(/(\d+\.\d+(?:\.\d+)?)/);
  return verMatch ? `${primary.id} ${verMatch[1]}` : primary.id;
}

function benchmarkEngineMnps(binaryPath, timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (!binaryPath || !fs.existsSync(binaryPath)) {
      resolve(0);
      return;
    }
    const ext = path.extname(binaryPath).toLowerCase();
    const env = { ...process.env };
    let cmd = binaryPath;
    let args = [];
    if (ext === '.js') {
      cmd = process.execPath;
      args = [binaryPath];
      env.ELECTRON_RUN_AS_NODE = '1';
    } else if (ext === '.py') {
      cmd = process.platform === 'win32' ? 'python' : 'python3';
      args = [binaryPath];
    }

    let settled = false;
    let lastNps = 0;
    let lastNodes = 0;
    let lastTime = 0;
    let buf = '';
    const startMs = Date.now();

    let child;
    try {
      child = spawn(cmd, args, {
        cwd: path.dirname(binaryPath),
        env,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore']
      });
    } catch (_) {
      resolve(0);
      return;
    }

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { child.kill(); } catch (_) {}
      if (lastNps > 0) {
        resolve(Number((lastNps / 1e6).toFixed(3)));
        return;
      }
      const elapsed = Math.max(1, lastTime || (Date.now() - startMs));
      if (lastNodes > 0) {
        resolve(Number(((lastNodes / (elapsed / 1000)) / 1e6).toFixed(3)));
        return;
      }
      resolve(0);
    };

    const timer = setTimeout(finish, timeoutMs);

    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const raw of lines) {
        const line = raw.trim();
        const npsM = line.match(/\bnps\s+(\d+)/i) || line.match(/nodes\/second\s*:\s*(\d+)/i);
        if (npsM) lastNps = parseInt(npsM[1], 10) || lastNps;
        const nodesM = line.match(/\bnodes\s+(\d+)/i);
        if (nodesM) lastNodes = parseInt(nodesM[1], 10) || lastNodes;
        const timeM = line.match(/\btime\s+(\d+)/i);
        if (timeM) lastTime = parseInt(timeM[1], 10) || lastTime;
        if (/^best\s+/i.test(line)) finish();
      }
    });

    child.on('error', finish);
    child.on('exit', finish);

    try {
      child.stdin.write('u3p\nready\nnewgame\nstartplay\nsrch movetime 1200\n');
    } catch (_) {
      finish();
    }
  });
}

async function collectSystemSpecs(userDataPath) {
  const uuid = getOrCreateWorkerUuid(userDataPath);
  const toolchain = await detectToolchain();
  const cores = Math.max(1, (os.cpus() || []).length);
  const ramGb = Math.max(1, Math.round(os.totalmem() / (1024 ** 3)));
  let defaultUsername = 'worker';
  try {
    defaultUsername = os.userInfo().username || 'worker';
  } catch (_) {}

  return {
    uuid,
    shortUuid: uuid.slice(0, 8),
    cores,
    ramGb,
    ram: `${ramGb} GB`,
    system: detectOsName(),
    arch: process.arch,
    compiler: formatCompilerLabel(toolchain),
    workerVersion: WORKER_VERSION,
    defaultUsername,
    toolchain
  };
}

module.exports = {
  WORKER_VERSION,
  getOrCreateWorkerUuid,
  detectOsName,
  benchmarkEngineMnps,
  collectSystemSpecs
};
