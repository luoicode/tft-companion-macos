'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Updater } = require('../src/main/updater');

function setup(responses) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tftc-upd-'));
  const app = { isPackaged: true, getVersion: () => '0.2.2', getPath: () => root };
  const statuses = [];
  const urls = [];
  const updater = new Updater({
    app,
    fetchImpl: async (url) => {
      urls.push(url);
      return responses.shift();
    },
    onStatus: (s) => statuses.push({ ...s }),
  });
  updater.bundlePath = () => path.join(root, 'TFT Companion.app');
  return { root, updater, statuses, urls };
}

test('downloads an update with progress and stages the app', async () => {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), 'tftc-zip-'));
  fs.mkdirSync(path.join(src, 'TFT Companion.app', 'Contents'), { recursive: true });
  fs.writeFileSync(path.join(src, 'TFT Companion.app', 'Contents', 'big'), Buffer.alloc(300000, 1));
  const zip = path.join(src, 'u.zip');
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', path.join(src, 'TFT Companion.app'), zip]);
  const buf = fs.readFileSync(zip);
  const { updater, statuses, urls } = setup([
    new Response('version: 0.2.3\n'),
    new Response(buf, { headers: { 'content-length': String(buf.length) } }),
  ]);
  const s = await updater.check();
  assert.equal(s.state, 'ready');
  assert.equal(s.latest, '0.2.3');
  assert.match(urls[1], /v0\.2\.3\/TFT-Companion-0\.2\.3-(arm64|x64)-mac\.zip$/);
  const progress = statuses.filter((x) => x.state === 'downloading').map((x) => x.progress);
  assert.equal(progress[0], 0);
  assert.equal(progress.at(-1), 100);
  assert.deepEqual(progress, [...progress].sort((a, b) => a - b));
  assert.ok(statuses.some((x) => x.state === 'extracting'));
  assert.ok(fs.existsSync(path.join(updater.staged, 'Contents', 'big')));
});

test('reports latest when no newer version exists', async () => {
  const { updater } = setup([new Response('version: 0.2.2\n')]);
  assert.equal((await updater.check()).state, 'latest');
});

test('reports download failures', async () => {
  const { updater } = setup([new Response('version: 0.3.0\n'), new Response('nope', { status: 404 })]);
  const s = await updater.check();
  assert.equal(s.state, 'error');
  assert.match(s.error, /404/);
});
