'use strict';

// Self-updater for the unsigned build: Squirrel.Mac (electron-updater) refuses unsigned apps, so we
// download the release zip from GitHub, unpack it with ditto and swap the bundle after the app quits.
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const REPO = 'luoicode/tft-companion-macos';

function newerVersion(latest, current) {
  const a = String(latest).replace(/^v/, '').split('.').map(Number);
  const b = String(current).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return false;
}

function zipAssetName(version, arch) {
  return `TFT-Companion-${version}-${arch}-mac.zip`;
}

const run = (cmd, args) =>
  new Promise((resolve, reject) => execFile(cmd, args, (err) => (err ? reject(err) : resolve())));

class Updater {
  constructor({ app, fetchImpl = (...a) => fetch(...a), onStatus = () => {} }) {
    this.app = app;
    this.fetch = fetchImpl;
    this.onStatus = onStatus;
    this.status = { state: 'idle', current: app.getVersion() };
    this.busy = null;
  }

  set(patch) {
    this.status = { ...this.status, ...patch };
    this.onStatus(this.status);
  }

  bundlePath() {
    return path.resolve(path.dirname(process.execPath), '..', '..');
  }

  check() {
    if (!this.busy) this.busy = this.doCheck().finally(() => (this.busy = null));
    return this.busy;
  }

  async doCheck() {
    if (this.status.state === 'ready') return this.status;
    this.set({ state: 'checking', error: null });
    try {
      const res = await this.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) throw new Error(`GitHub trả về HTTP ${res.status}`);
      const rel = await res.json();
      const latest = String(rel.tag_name || '').replace(/^v/, '');
      if (!newerVersion(latest, this.status.current)) return this.set({ state: 'latest', latest }) || this.status;
      if (!this.app.isPackaged) return this.set({ state: 'available', latest }) || this.status;
      const asset = (rel.assets || []).find((a) => a.name === zipAssetName(latest, process.arch));
      if (!asset) throw new Error(`Bản ${latest} chưa có file cho máy ${process.arch}`);
      fs.accessSync(path.dirname(this.bundlePath()), fs.constants.W_OK);

      this.set({ state: 'downloading', latest });
      const dir = path.join(this.app.getPath('userData'), 'updates');
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      const zip = path.join(dir, asset.name);
      const dl = await this.fetch(asset.browser_download_url);
      if (!dl.ok) throw new Error(`Tải bản cập nhật thất bại (HTTP ${dl.status})`);
      await pipeline(Readable.fromWeb(dl.body), fs.createWriteStream(zip));
      await run('/usr/bin/ditto', ['-x', '-k', zip, dir]);
      const appDir = fs.readdirSync(dir).find((f) => f.endsWith('.app'));
      if (!appDir) throw new Error('File cập nhật không có app');
      this.staged = path.join(dir, appDir);
      return this.set({ state: 'ready', latest }) || this.status;
    } catch (err) {
      return this.set({ state: 'error', error: err.message }) || this.status;
    }
  }

  // Waits for this process to exit, replaces the bundle, clears quarantine and relaunches.
  install() {
    if (this.status.state !== 'ready' || !this.staged) return false;
    const target = this.bundlePath();
    const script = [
      'while kill -0 "$PID" 2>/dev/null; do sleep 0.2; done',
      'rm -rf "$TARGET.new"',
      'if /usr/bin/ditto "$STAGED" "$TARGET.new" && rm -rf "$TARGET.old" && mv "$TARGET" "$TARGET.old" && mv "$TARGET.new" "$TARGET"; then',
      '  rm -rf "$TARGET.old" "$(dirname "$STAGED")"',
      '  /usr/bin/xattr -cr "$TARGET" 2>/dev/null',
      'else',
      '  rm -rf "$TARGET.new"',
      '  [ -d "$TARGET" ] || mv "$TARGET.old" "$TARGET"',
      'fi',
      'open "$TARGET"',
    ].join('\n');
    spawn('/bin/sh', ['-c', script], {
      detached: true,
      stdio: 'ignore',
      env: { PATH: '/usr/bin:/bin', PID: String(process.pid), TARGET: target, STAGED: this.staged },
    }).unref();
    this.app.quit();
    return true;
  }
}

module.exports = { Updater, newerVersion, zipAssetName };
