'use strict';

const https = require('https');
const fs = require('fs');
const { execFile } = require('child_process');

const LOCKFILE_PATHS = [
  '/Applications/League of Legends.app/Contents/LoL/lockfile',
  `${process.env.HOME}/Applications/League of Legends.app/Contents/LoL/lockfile`,
];

const agent = new https.Agent({ rejectUnauthorized: false, keepAlive: true });

function parseProcessArgs(output) {
  const line = output.split('\n').find((l) => l.includes('LeagueClientUx') && l.includes('--app-port='));
  if (!line) return null;
  const port = line.match(/--app-port=(\d+)/);
  const token = line.match(/--remoting-auth-token=([\w-]+)/);
  if (!port || !token) return null;
  return { port: Number(port[1]), password: token[1] };
}

// The standalone TFT app (Unreal client) has no League Client API; the Riot Client's local API has the
// signed-in account, presence (game state) and rank.
function parseRiotClientArgs(output) {
  const line = output
    .split('\n')
    .find((l) => /Riot Client/.test(l) && !l.includes('LeagueClientUx') && l.includes('--app-port=') && l.includes('--remoting-auth-token='));
  if (!line) return null;
  return { port: Number(line.match(/--app-port=(\d+)/)[1]), password: line.match(/--remoting-auth-token=([\w-]+)/)[1] };
}

function parseLockfile(content) {
  const parts = content.trim().split(':');
  if (parts.length < 5) return null;
  return { port: Number(parts[2]), password: parts[3] };
}

function findFromProcess(parse = parseProcessArgs) {
  return new Promise((resolve) => {
    execFile('ps', ['-A', '-ww', '-o', 'args='], { maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
      resolve(err ? null : parse(stdout));
    });
  });
}

function findFromLockfile() {
  for (const p of LOCKFILE_PATHS) {
    try {
      const creds = parseLockfile(fs.readFileSync(p, 'utf8'));
      if (creds) return creds;
    } catch {
      /* not installed here */
    }
  }
  return null;
}

async function findCredentials() {
  return (await findFromProcess()) || findFromLockfile();
}

function requestJson({ port, path, auth, timeout = 4000 }) {
  return new Promise((resolve, reject) => {
    const headers = { Accept: 'application/json' };
    if (auth) headers.Authorization = `Basic ${Buffer.from(`riot:${auth}`).toString('base64')}`;
    const req = https.request(
      { host: '127.0.0.1', port, path, method: 'GET', agent, headers, timeout },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (body += c));
        res.on('error', reject);
        res.on('aborted', () => reject(new Error(`Aborted ${path}`)));
        res.on('end', () => {
          if (res.statusCode >= 400) {
            const err = new Error(`HTTP ${res.statusCode} ${path}`);
            err.status = res.statusCode;
            return reject(err);
          }
          try {
            resolve(body ? JSON.parse(body) : null);
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error(`Timeout ${path}`)));
    req.on('error', reject);
    req.end();
  });
}

class LeagueClient {
  constructor({ find = findCredentials, name = 'League Client' } = {}) {
    this.creds = null;
    this.find = find;
    this.name = name;
  }

  async connect() {
    this.creds = await this.find();
    return !!this.creds;
  }

  async get(path) {
    if (!this.creds && !(await this.connect())) {
      const err = new Error(`${this.name} chưa chạy`);
      err.code = 'NO_CLIENT';
      throw err;
    }
    try {
      return await requestJson({ port: this.creds.port, path, auth: this.creds.password });
    } catch (err) {
      if (err.code === 'ECONNREFUSED' || err.status === 401) this.creds = null;
      throw err;
    }
  }
}

class RiotClient extends LeagueClient {
  constructor() {
    super({ find: () => findFromProcess(parseRiotClientArgs), name: 'Riot Client' });
  }
}

class LiveClient {
  get(path) {
    return requestJson({ port: 2999, path, timeout: 2000 });
  }
}

module.exports = { LeagueClient, RiotClient, LiveClient, parseProcessArgs, parseRiotClientArgs, parseLockfile };
