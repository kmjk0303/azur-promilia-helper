const { spawn, execFileSync } = require('child_process');
const path = require('path');

function forceKillProcessTree(proc) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
  try {
    proc.kill('SIGKILL');
  } catch {
    try { proc.kill(); } catch { /* ignore */ }
  }
  if (process.platform === 'win32' && proc.pid) {
    try {
      execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
        timeout: 1500,
      });
    } catch {
      // process already exited
    }
  }
}

class WinOcrService {
  constructor() {
    this.proc = null;
    this.readyPromise = null;
    this.availableLanguages = [];
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = '';
    this.disposed = false;
  }

  ensureStarted() {
    if (this.disposed) {
      return Promise.reject(new Error('Windows OCR 服務已關閉'));
    }
    if (this.proc && !this.proc.killed && this.readyPromise) {
      return this.readyPromise;
    }

    const baseDir = __dirname.includes('app.asar')
      ? __dirname.replace('app.asar', 'app.asar.unpacked')
      : __dirname;
    const scriptPath = path.join(baseDir, 'win-ocr-worker.ps1');
    this.readyPromise = new Promise((resolve, reject) => {
      const proc = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        }
      );

      this.proc = proc;
      proc.stdin.on('error', () => { /* ignore EPIPE/EOF when worker exits */ });
      let resolved = false;
      let stderrLog = '';
      proc.stderr.setEncoding('utf8');
      proc.stderr.on('data', (chunk) => {
        stderrLog = (stderrLog + chunk).slice(-1200);
      });

      const startupTimeout = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          reject(new Error(`Windows OCR 啟動逾時${stderrLog ? ': ' + stderrLog.trim() : ''}`));
          // 逾時後砍掉卡住的程序並清除狀態，下次呼叫會重新啟動，而不是永遠回傳同一個失敗
          this.resetProc(proc);
        }
      }, 12000);

      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', (chunk) => {
        if (this.proc !== proc) return;
        this.buffer += chunk;
        let idx;
        while ((idx = this.buffer.indexOf('\n')) !== -1) {
          const line = this.buffer.slice(0, idx).trim();
          this.buffer = this.buffer.slice(idx + 1);
          if (!line) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.ready) {
              this.availableLanguages = Array.isArray(msg.languages) ? msg.languages : [];
              if (!resolved) {
                resolved = true;
                clearTimeout(startupTimeout);
                resolve({ ok: true, languages: this.availableLanguages });
              }
              continue;
            }
            const entry = this.pending.get(msg.id);
            if (entry) {
              clearTimeout(entry.timer);
              this.pending.delete(msg.id);
              entry.resolve(msg);
            }
          } catch {
            // ignore non-json noise
          }
        }
      });

      proc.on('exit', () => {
        clearTimeout(startupTimeout);
        if (!resolved) {
          resolved = true;
          reject(new Error(`Windows OCR 背景服務意外中止${stderrLog ? ': ' + stderrLog.trim() : ''}`));
        }
        if (this.proc !== proc) return; // 已被新程序取代或已 dispose
        this.proc = null;
        this.readyPromise = null;
        this.buffer = '';
        for (const [, entry] of this.pending) {
          clearTimeout(entry.timer);
          entry.resolve({ ok: false, error: 'OCR worker exited', text: '' });
        }
        this.pending.clear();
      });

      proc.on('error', (err) => {
        this.resetProc(proc);
        if (!resolved) {
          resolved = true;
          clearTimeout(startupTimeout);
          reject(err);
        }
      });
    });

    return this.readyPromise;
  }

  async recognizeDataUrl(dataUrl, lang = 'zh-Hant', withBoxes = false) {
    try {
      await this.ensureStarted();
      const proc = this.proc;
      if (!proc || proc.killed || proc.stdin.destroyed || proc.stdin.writableEnded) {
        return { ok: false, error: 'Windows OCR 無法啟動', text: '' };
      }

      const b64 = String(dataUrl).replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      const id = this.nextId++;

      return await new Promise((resolve) => {
        const timer = setTimeout(() => {
          this.pending.delete(id);
          if (this.proc === proc) this.resetProc(proc);
          resolve({ ok: false, error: 'OCR 單次辨識逾時', text: '' });
        }, 8000);

        this.pending.set(id, { resolve, timer });
        try {
          proc.stdin.write(
            JSON.stringify({ id, lang, b64, withBoxes: Boolean(withBoxes) }) + '\n',
            'utf8'
          );
        } catch (err) {
          clearTimeout(timer);
          this.pending.delete(id);
          resolve({ ok: false, error: err?.message || String(err), text: '' });
        }
      });
    } catch (err) {
      return { ok: false, error: err?.message || String(err), text: '' };
    }
  }

  resetProc(proc) {
    if (this.proc === proc) {
      this.proc = null;
      this.readyPromise = null;
      this.buffer = '';
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.resolve({ ok: false, error: 'Windows OCR 服務重置', text: '' });
      }
      this.pending.clear();
    }
    try {
      forceKillProcessTree(proc);
    } catch {
      // ignore
    }
  }

  /**
   * 關閉時歸還資源：先關 stdin 讓 OCR worker 讀到 EOF 後自行結束；逾時才強制終止。
   * timeoutMs <= 0 時立即同步終止。
   */
  dispose(timeoutMs = 1500) {
    this.disposed = true;
    const proc = this.proc;
    this.proc = null;
    this.readyPromise = null;
    this.buffer = '';
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.resolve({ ok: false, error: 'Windows OCR 服務已關閉', text: '' });
    }
    this.pending.clear();

    if (!proc || proc.exitCode !== null || proc.signalCode !== null) return Promise.resolve();
    if (timeoutMs <= 0) {
      forceKillProcessTree(proc);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        forceKillProcessTree(proc);
        resolve();
      }, timeoutMs);
      proc.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      try {
        if (!proc.stdin.destroyed && !proc.stdin.writableEnded) {
          proc.stdin.end();
        } else {
          forceKillProcessTree(proc);
          clearTimeout(timer);
          resolve();
        }
      } catch {
        forceKillProcessTree(proc);
        clearTimeout(timer);
        resolve();
      }
    });
  }
}

module.exports = { WinOcrService };
