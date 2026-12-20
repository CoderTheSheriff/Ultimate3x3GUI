const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

class EngineManager {
  constructor(sendToRenderer) {
    this.sendToRenderer = sendToRenderer;
    this.engines = new Map();
  }

  startEngine(slot, filePath, args = []) {
    this.stopEngine(slot);

    const ext = path.extname(filePath).toLowerCase();
    const cwd = path.dirname(filePath);
    let command = filePath;
    let spawnArgs = Array.isArray(args) ? [...args] : [];
    const env = { ...process.env };

    if (process.platform === 'win32' && (ext === '.bat' || ext === '.cmd')) {
      command = process.env.ComSpec || 'cmd.exe';
      spawnArgs = ['/c', filePath, ...spawnArgs];
    } else if (ext === '.py') {
      command = process.platform === 'win32' ? 'python' : 'python3';
      spawnArgs = [filePath, ...spawnArgs];
    } else if (ext === '.js') {
      command = process.execPath;
      spawnArgs = [filePath, ...spawnArgs];
      env.ELECTRON_RUN_AS_NODE = '1';
    } else if (ext === '.sh' && process.platform !== 'win32') {
      command = '/bin/sh';
      spawnArgs = [filePath, ...spawnArgs];
    } else if (process.platform !== 'win32') {
      try {
        fs.chmodSync(filePath, 0o755);
      } catch (_) {}
    }

    let child;
    try {
      child = spawn(command, spawnArgs, {
        cwd,
        env,
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });
    } catch (err) {
      return { ok: false, error: err.message };
    }

    const entry = {
      slot,
      filePath,
      child,
      buffer: '',
      errBuffer: '',
      stopped: false
    };

    this.engines.set(slot, entry);

    const isActive = () => !entry.stopped && this.engines.get(slot) === entry;

    const emitLines = (chunk, stream) => {
      if (!isActive()) return;
      const key = stream === 'stderr' ? 'errBuffer' : 'buffer';
      entry[key] += chunk.toString('utf8');
      const lines = entry[key].split(/\r?\n/);
      entry[key] = lines.pop();
      for (const line of lines) {
        if (!isActive()) return;
        this.sendToRenderer('u3p:line', { slot, line, stream });
      }
    };

    child.stdout.on('data', (data) => emitLines(data, 'stdout'));
    child.stderr.on('data', (data) => emitLines(data, 'stderr'));

    child.on('error', (err) => {
      if (!isActive()) return;
      this.engines.delete(slot);
      this.sendToRenderer('u3p:error', { slot, message: err.message });
      this.sendToRenderer('u3p:exit', { slot, code: -1, signal: null });
    });

    child.on('exit', (code, signal) => {
      if (!isActive()) return;
      if (entry.buffer.length > 0) {
        this.sendToRenderer('u3p:line', { slot, line: entry.buffer, stream: 'stdout' });
        entry.buffer = '';
      }
      this.engines.delete(slot);
      this.sendToRenderer('u3p:exit', { slot, code, signal });
    });

    return { ok: true, pid: child.pid, filePath };
  }

  sendCommand(slot, command) {
    const entry = this.engines.get(slot);
    if (!entry || entry.stopped || !entry.child || entry.child.killed || !entry.child.stdin.writable) {
      return { ok: false, error: 'Engine process is not running' };
    }
    try {
      entry.child.stdin.write(`${command}\n`);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  stopEngine(slot) {
    const entry = this.engines.get(slot);
    if (!entry) return { ok: true };
    entry.stopped = true;
    this.engines.delete(slot);
    try {
      if (entry.child.stdin && entry.child.stdin.writable) {
        entry.child.stdin.write('bye\n');
      }
    } catch (_) {}
    setTimeout(() => {
      try {
        if (entry.child && !entry.child.killed) {
          entry.child.kill();
        }
      } catch (_) {}
    }, 350);
    return { ok: true };
  }

  stopAll() {
    for (const slot of Array.from(this.engines.keys())) {
      this.stopEngine(slot);
    }
  }
}

module.exports = EngineManager;
