const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const TEMP_PREFIX = 'u3p-qox-';

function buildCleanEnv() {
  const env = { ...process.env };
  if (process.platform !== 'win32') {
    const extra = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'];
    const current = String(env.PATH || '').split(':').filter(Boolean);
    for (const dir of extra) {
      if (!current.includes(dir)) current.push(dir);
    }
    env.PATH = current.join(':');
  }
  return env;
}

function cleanupBuildDir(dirPath) {
  if (!dirPath) return;
  try {
    if (fs.existsSync(dirPath)) {
      fs.rmSync(dirPath, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
    }
  } catch (_) {}
}

function cleanupStaleQoxDirs(userDataPath) {
  if (userDataPath) {
    cleanupBuildDir(path.join(userDataPath, 'qox-builds'));
  }
  try {
    const tmp = os.tmpdir();
    const entries = fs.readdirSync(tmp, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.isDirectory() && ent.name.startsWith(TEMP_PREFIX)) {
        cleanupBuildDir(path.join(tmp, ent.name));
      }
    }
  } catch (_) {}
}

function createTempBuildRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), TEMP_PREFIX));
}

function probeCommand(cmd, args = ['--version'], timeoutMs = 3000) {
  return new Promise((resolve) => {
    let settled = false;
    let out = '';
    let child;
    try {
      child = spawn(cmd, args, {
        env: buildCleanEnv(),
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch (_) {
      resolve({ available: false, version: '' });
      return;
    }
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch (_) {}
      resolve({ available: false, version: '' });
    }, timeoutMs);

    const onData = (d) => { out += d.toString('utf8'); };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ available: false, version: '' });
    });
    child.on('exit', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const firstLine = (out.split(/\r?\n/).find((l) => l.trim()) || '').trim();
      resolve({ available: code === 0 || firstLine.length > 0, version: firstLine });
    });
  });
}

async function detectToolchain() {
  const [git, gpp, clangpp, cmake, make, mingwMake] = await Promise.all([
    probeCommand('git', ['--version']),
    probeCommand('g++', ['--version']),
    probeCommand('clang++', ['--version']),
    probeCommand('cmake', ['--version']),
    probeCommand('make', ['--version']),
    process.platform === 'win32'
      ? probeCommand('mingw32-make', ['--version'])
      : Promise.resolve({ available: false, version: '' })
  ]);

  const compilers = [];
  if (process.platform === 'darwin') {
    if (clangpp.available) compilers.push({ id: 'clang++', label: 'Clang++', version: clangpp.version });
    if (gpp.available) compilers.push({ id: 'g++', label: 'G++ (GCC)', version: gpp.version });
  } else {
    if (gpp.available) compilers.push({ id: 'g++', label: 'G++ (GCC)', version: gpp.version });
    if (clangpp.available) compilers.push({ id: 'clang++', label: 'Clang++', version: clangpp.version });
  }

  return {
    git: git.available,
    gitVersion: git.version,
    compilers,
    buildTools: {
      cmake: cmake.available,
      make: make.available,
      mingw32Make: mingwMake.available
    }
  };
}

function normalizeRepoUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw) || raw.startsWith('git@')) {
    return raw.replace(/\/tree\/.*$/, '').replace(/\/+$/, '');
  }
  if (raw.includes('/')) {
    const clean = raw.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
    return `https://github.com/${clean}.git`;
  }
  return `https://github.com/${raw}/QuantumOX.git`;
}

function runProcess(command, args, cwd, onLog, stage, abortState, useShell = false) {
  return new Promise((resolve, reject) => {
    if (abortState && abortState.aborted) {
      reject(new Error('Build canceled'));
      return;
    }
    const child = spawn(command, args, {
      cwd,
      env: buildCleanEnv(),
      shell: useShell,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    if (abortState) abortState.currentChild = child;

    let stdoutBuf = '';
    let stderrBuf = '';
    let capturedOut = '';

    const flushLines = (chunk, isErr) => {
      const str = chunk.toString('utf8');
      capturedOut += str;
      if (isErr) {
        stderrBuf += str;
        const lines = stderrBuf.split(/\r?\n/);
        stderrBuf = lines.pop();
        for (const l of lines) {
          if (l.trim() && onLog) onLog({ stage, text: l });
        }
      } else {
        stdoutBuf += str;
        const lines = stdoutBuf.split(/\r?\n/);
        stdoutBuf = lines.pop();
        for (const l of lines) {
          if (l.trim() && onLog) onLog({ stage, text: l });
        }
      }
    };

    child.stdout.on('data', (d) => flushLines(d, false));
    child.stderr.on('data', (d) => flushLines(d, true));

    child.on('error', (err) => {
      if (abortState && abortState.currentChild === child) abortState.currentChild = null;
      reject(err);
    });

    child.on('exit', (code) => {
      if (stdoutBuf.trim() && onLog) onLog({ stage, text: stdoutBuf.trim() });
      if (stderrBuf.trim() && onLog) onLog({ stage, text: stderrBuf.trim() });
      if (abortState && abortState.currentChild === child) abortState.currentChild = null;
      if (abortState && abortState.aborted) {
        reject(new Error('Build canceled'));
        return;
      }
      if (code === 0) {
        resolve(capturedOut.trim());
      } else {
        reject(new Error(`Command "${command}" exited with code ${code}`));
      }
    });
  });
}

function collectCppFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.name.startsWith('.') || ent.name === 'build' || ent.name === 'node_modules' || ent.name === 'tests' || ent.name === 'test') {
      continue;
    }
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      collectCppFiles(full, out);
    } else if (/\.(cpp|cc|cxx)$/i.test(ent.name)) {
      out.push(full);
    }
  }
  return out;
}

function findCompiledBinary(repoDir, buildStartMs) {
  const isWin = process.platform === 'win32';
  const candidates = [];

  const scan = (dir, depth = 0) => {
    if (depth > 4 || !fs.existsSync(dir)) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_) {
      return;
    }
    for (const ent of entries) {
      if (ent.name === '.git' || ent.name === 'node_modules' || ent.name === 'CMakeFiles') continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        scan(full, depth + 1);
      } else if (ent.isFile()) {
        let stat;
        try {
          stat = fs.statSync(full);
        } catch (_) {
          continue;
        }
        if (stat.size < 4096) continue;
        const ext = path.extname(ent.name).toLowerCase();
        const isExec = isWin
          ? ext === '.exe'
          : (ext === '' || ext === '.out' || ext === '.bin') && Boolean(stat.mode & 0o111);
        if (!isExec) continue;
        const lower = ent.name.toLowerCase();
        if (lower.includes('cmake') || lower.includes('compilerid') || lower.includes('feature_tests')) continue;
        let score = 0;
        if (stat.mtimeMs >= buildStartMs) score += 100;
        if (lower.includes('quantumox') || lower.includes('qox')) score += 50;
        if (lower.includes('u3p') || lower.includes('engine') || lower.includes('main')) score += 20;
        candidates.push({ full, score, mtimeMs: stat.mtimeMs });
      }
    }
  };

  scan(repoDir, 0);
  candidates.sort((a, b) => (b.score - a.score) || (b.mtimeMs - a.mtimeMs));
  return candidates.length > 0 ? candidates[0].full : null;
}

async function buildGithubBranch({
  repoInput,
  branch,
  slug,
  compiler,
  customBuildCmd,
  buildRoot,
  onLog,
  abortState
}) {
  const stage = slug || 'build';
  const repoUrl = normalizeRepoUrl(repoInput);
  const targetBranch = String(branch || 'master').trim();
  if (!repoUrl) throw new Error('Repository or GitHub username is required.');

  const toolchain = await detectToolchain();
  if (!toolchain.git) {
    throw new Error('git was not found on PATH. Install Git to clone QuantumOX branches.');
  }

  let selectedCompiler = compiler && compiler !== 'auto' ? compiler : '';
  if (!selectedCompiler) {
    if (toolchain.compilers.length > 0) {
      selectedCompiler = toolchain.compilers[0].id;
    } else if (!customBuildCmd) {
      throw new Error('No C++ compiler (g++ or clang++) found on PATH.');
    }
  }

  fs.mkdirSync(buildRoot, { recursive: true });
  const safeSlug = String(slug || 'branch').replace(/[^a-zA-Z0-9_-]/g, '_');
  const repoDir = path.join(buildRoot, safeSlug);

  if (onLog) onLog({ stage, text: `Repository: ${repoUrl} (branch: ${targetBranch})` });

  if (fs.existsSync(repoDir)) {
    cleanupBuildDir(repoDir);
  }
  if (onLog) onLog({ stage, text: `Cloning branch "${targetBranch}"...` });
  await runProcess('git', ['clone', '--depth', '1', '--branch', targetBranch, repoUrl, repoDir], buildRoot, onLog, stage, abortState);

  let commitSha = '';
  let commitMsg = '';
  try {
    commitSha = await runProcess('git', ['rev-parse', '--short', 'HEAD'], repoDir, null, stage, abortState);
    commitMsg = await runProcess('git', ['log', '-1', '--pretty=%s'], repoDir, null, stage, abortState);
  } catch (_) {}

  if (onLog) onLog({ stage, text: `Checked out commit ${commitSha || 'HEAD'}: ${commitMsg || ''}` });

  const buildStartMs = Date.now() - 1000;
  const jobs = String(Math.max(1, (os.cpus() || []).length));
  const exeExt = process.platform === 'win32' ? '.exe' : '';
  const directOut = path.join(repoDir, `quantumox_${safeSlug}${exeExt}`);

  const hasRootMake = fs.existsSync(path.join(repoDir, 'Makefile')) || fs.existsSync(path.join(repoDir, 'makefile'));
  const hasSrcMake = fs.existsSync(path.join(repoDir, 'src', 'Makefile')) || fs.existsSync(path.join(repoDir, 'src', 'makefile'));
  const hasCMake = fs.existsSync(path.join(repoDir, 'CMakeLists.txt'));

  let built = false;

  if (customBuildCmd && customBuildCmd.trim()) {
    if (onLog) onLog({ stage, text: `Running custom build command: ${customBuildCmd.trim()}` });
    await runProcess(customBuildCmd.trim(), [], repoDir, onLog, stage, abortState, true);
    built = true;
  }

  if (!built && hasCMake && toolchain.buildTools.cmake) {
    try {
      if (onLog) onLog({ stage, text: `Configuring CMake build with ${selectedCompiler || 'default compiler'}...` });
      const cmakeArgs = ['-B', 'qox_build', '-DCMAKE_BUILD_TYPE=Release'];
      if (selectedCompiler) cmakeArgs.push(`-DCMAKE_CXX_COMPILER=${selectedCompiler}`);
      await runProcess('cmake', cmakeArgs, repoDir, onLog, stage, abortState);
      await runProcess('cmake', ['--build', 'qox_build', '--config', 'Release', '--parallel', jobs], repoDir, onLog, stage, abortState);
      built = true;
    } catch (err) {
      if (abortState && abortState.aborted) throw err;
      if (onLog) onLog({ stage, text: `CMake step failed (${err.message}); trying fallback...` });
    }
  }

  if (!built && (hasRootMake || hasSrcMake)) {
    const makeBin = toolchain.buildTools.make
      ? 'make'
      : (toolchain.buildTools.mingw32Make ? 'mingw32-make' : '');
    if (makeBin) {
      const makeDir = hasRootMake ? repoDir : path.join(repoDir, 'src');
      const archArg = process.platform === 'darwin' && process.arch === 'arm64' ? 'ARCH=apple-silicon' : 'ARCH=native';
      const makeTargets = [
        ['profile-build', 'ARCH=native', `-j${jobs}`],
        ...(archArg !== 'ARCH=native' ? [['profile-build', archArg, `-j${jobs}`]] : []),
        ['build', 'ARCH=native', `-j${jobs}`]
      ];
      for (const baseArgs of makeTargets) {
        const makeArgs = [...baseArgs];
        if (selectedCompiler) makeArgs.push(`CXX=${selectedCompiler}`);
        try {
          if (onLog) onLog({ stage, text: `Building via ${makeBin} ${makeArgs.join(' ')} in ${makeDir}...` });
          await runProcess(makeBin, makeArgs, makeDir, onLog, stage, abortState);
          built = true;
          break;
        } catch (err) {
          if (abortState && abortState.aborted) throw err;
          if (onLog) onLog({ stage, text: `Makefile target failed (${err.message}); trying fallback...` });
        }
      }
    }
  }

  if (!built) {
    if (!selectedCompiler) {
      throw new Error('No C++ compiler available for direct compilation.');
    }
    const srcSubdir = path.join(repoDir, 'src');
    let cppFiles = fs.existsSync(srcSubdir) ? collectCppFiles(srcSubdir) : [];
    if (cppFiles.length === 0) cppFiles = collectCppFiles(repoDir);
    if (cppFiles.length === 0) {
      throw new Error('No C++ source files (.cpp/.cc/.cxx) found in repository.');
    }
    if (onLog) onLog({ stage, text: `Compiling ${cppFiles.length} C++ file(s) directly with ${selectedCompiler}...` });
    const includeArgs = fs.existsSync(path.join(repoDir, 'include'))
      ? ['-I', path.join(repoDir, 'include')]
      : [];
    if (fs.existsSync(srcSubdir)) includeArgs.push('-I', srcSubdir);

    const tryDirect = async (stdFlag) => {
      const args = ['-O3', stdFlag, '-pthread', ...includeArgs, ...cppFiles, '-o', directOut];
      await runProcess(selectedCompiler, args, repoDir, onLog, stage, abortState);
    };

    try {
      await tryDirect('-std=c++20');
    } catch (err) {
      if (abortState && abortState.aborted) throw err;
      if (onLog) onLog({ stage, text: 'Retrying direct build with -std=c++17...' });
      await tryDirect('-std=c++17');
    }
  }

  const binaryPath = fs.existsSync(directOut) && fs.statSync(directOut).mtimeMs >= buildStartMs
    ? directOut
    : findCompiledBinary(repoDir, buildStartMs);

  if (!binaryPath) {
    throw new Error('Build succeeded but no compiled executable was found. Provide a Custom Build Command if needed.');
  }

  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(binaryPath, 0o755);
    } catch (_) {}
  }

  if (onLog) onLog({ stage, text: `Compiled binary ready: ${binaryPath}` });

  return {
    ok: true,
    binaryPath,
    commitSha,
    commitMsg,
    compilerUsed: selectedCompiler || 'custom',
    repoDir
  };
}

module.exports = {
  detectToolchain,
  normalizeRepoUrl,
  buildGithubBranch,
  cleanupBuildDir,
  cleanupStaleQoxDirs,
  createTempBuildRoot
};
