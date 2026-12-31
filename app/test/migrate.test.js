'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { test, beforeEach, afterEach } = require('node:test');
const { moveOldFolders, moved, oldMoves } = require('../dist/main/migrate.js');
const { SettingsStore, defaultModelsDir, userDataDir } = require('../dist/main/settings.js');
const { Vault } = require('../dist/main/vault.js');

const linux = { skip: process.platform !== 'linux' };
const keys = ['HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'BLOOD_PROFILE', 'BLOOD_MODELS'];
let was;
let root;
let at;
let kids = [];

beforeEach(() => {
  was = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'blood-move-'));
  process.env.HOME = root;
  process.env.XDG_CONFIG_HOME = path.join(root, 'config');
  process.env.XDG_DATA_HOME = path.join(root, 'share');
  delete process.env.BLOOD_PROFILE;
  delete process.env.BLOOD_MODELS;
  at = {
    data: path.join(root, 'config', 'BloodCode'),
    oldData: path.join(root, 'config', 'BloodRunner'),
    models: path.join(root, 'share', 'BloodCode', 'models'),
    oldModels: path.join(root, 'share', 'BloodRunner', 'models'),
  };
});

afterEach(() => {
  for (const k of kids.splice(0)) k.kill('SIGKILL');
  for (const k of keys) {
    if (was[k] === undefined) delete process.env[k];
    else process.env[k] = was[k];
  }
  fs.rmSync(root, { recursive: true, force: true });
});

const put = (file, text = 'x') => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const read = (file) => fs.readFileSync(file, 'utf8');
const oldInstall = () => {
  put(path.join(at.oldData, 'settings.json'), JSON.stringify({ modelsDir: at.oldModels }));
  put(path.join(at.oldData, 'chats.json'), '{"chats":[]}');
  put(path.join(at.oldModels, 'qwen', 'q4', 'model.gguf'), 'weights');
};

test('settings, chats and models of BloodRunner move to BloodCode', linux, () => {
  oldInstall();
  moveOldFolders(true);
  assert.equal(read(path.join(at.data, 'chats.json')), '{"chats":[]}');
  assert.equal(read(path.join(at.models, 'qwen', 'q4', 'model.gguf')), 'weights');
  assert.equal(fs.existsSync(at.oldData), false);
  assert.equal(fs.existsSync(path.dirname(at.oldModels)), false);
  assert.equal(userDataDir(), at.data);
  assert.equal(defaultModelsDir(true, userDataDir()), at.models);
  const store = new SettingsStore(() => path.join(userDataDir(), 'settings.json'), { modelsDir: () => defaultModelsDir(true), agentWorkspace: () => '' });
  store.load();
  assert.equal(store.modelsDir(), at.models, 'a stored folder that moved is followed');
  moveOldFolders(true);
  assert.equal(read(path.join(at.data, 'chats.json')), '{"chats":[]}');
});

test('the old folders are used as long as they were not moved', linux, () => {
  oldInstall();
  assert.equal(userDataDir(), at.oldData);
  assert.equal(defaultModelsDir(true), at.oldModels);
});

test('a move that was interrupted after the settings goes on with the models', linux, () => {
  oldInstall();
  fs.renameSync(at.oldData, at.data);
  assert.equal(defaultModelsDir(true), at.oldModels);
  moveOldFolders(true);
  assert.equal(read(path.join(at.models, 'qwen', 'q4', 'model.gguf')), 'weights');
});

test('when both have data the new one is kept and the old one is left alone', linux, () => {
  oldInstall();
  put(path.join(at.data, 'settings.json'), '{"maxSpeed":false}');
  put(path.join(at.models, 'other.gguf'), 'new');
  moveOldFolders(true);
  assert.equal(userDataDir(), at.data);
  assert.equal(read(path.join(at.data, 'settings.json')), '{"maxSpeed":false}');
  assert.equal(read(path.join(at.oldData, 'chats.json')), '{"chats":[]}');
  assert.equal(read(path.join(at.oldModels, 'qwen', 'q4', 'model.gguf')), 'weights');
});

test('a new folder without data does not hide the old one, and nothing in it is deleted', linux, () => {
  oldInstall();
  put(path.join(at.data, 'Crashpad', 'note'), 'junk');
  fs.mkdirSync(at.models, { recursive: true });
  moveOldFolders(true);
  assert.equal(read(path.join(at.data, 'chats.json')), '{"chats":[]}');
  const aside = fs.readdirSync(path.join(root, 'config')).find((n) => n.startsWith('BloodCode.before-move-'));
  assert.equal(read(path.join(root, 'config', aside, 'Crashpad', 'note')), 'junk');
  assert.equal(read(path.join(at.models, 'qwen', 'q4', 'model.gguf')), 'weights');
});

test('nothing moves while an API server of the old app still runs', linux, async () => {
  oldInstall();
  const engine = path.join(root, 'blood-engine');
  fs.symlinkSync(process.execPath, engine);
  const kid = spawn(engine, ['-e', 'setInterval(() => {}, 1000)']);
  kids.push(kid);
  await new Promise((r) => kid.once('spawn', r));
  put(path.join(at.oldData, 'api.json'), JSON.stringify({ pid: kid.pid }));
  moveOldFolders(true);
  assert.equal(userDataDir(), at.oldData);
  assert.equal(defaultModelsDir(true), at.oldModels);
  assert.equal(fs.existsSync(at.data), false);
});

test('nothing moves while the old app is open', linux, async () => {
  oldInstall();
  const app = path.join(root, 'bloodrunner');
  fs.symlinkSync(process.execPath, app);
  const kid = spawn(app, ['-e', 'setInterval(() => {}, 1000)']);
  kids.push(kid);
  await new Promise((r) => kid.once('spawn', r));
  fs.symlinkSync(`host-${kid.pid}`, path.join(at.oldData, 'SingletonLock'));
  moveOldFolders(true);
  assert.equal(userDataDir(), at.oldData);
});

test('nothing moves while an erase is still pending', linux, () => {
  oldInstall();
  put(path.join(root, 'config', 'bloodrunner-panic.json'), '{}');
  moveOldFolders(true);
  assert.equal(userDataDir(), at.oldData);
});

test('BLOOD_PROFILE is never moved', linux, () => {
  oldInstall();
  process.env.BLOOD_PROFILE = path.join(root, 'profile');
  moveOldFolders(true);
  assert.equal(fs.existsSync(path.join(at.oldData, 'chats.json')), true);
});

test('stored paths follow a folder that moved, and only then', linux, () => {
  oldInstall();
  const thumb = path.join(at.oldData, 'image-thumbs', 'a.jpg');
  assert.equal(moved(thumb), thumb);
  assert.deepEqual(oldMoves(), []);
  moveOldFolders(true);
  assert.equal(moved(thumb), path.join(at.data, 'image-thumbs', 'a.jpg'));
  assert.equal(moved(`${at.oldData}-other`), `${at.oldData}-other`);
  assert.deepEqual(oldMoves(), [[at.oldData, at.data], [at.oldModels, at.models]]);
});

test('a PIN set in BloodRunner still opens the chats after the move', linux, () => {
  const before = new Vault(() => at.oldData);
  fs.mkdirSync(at.oldData, { recursive: true });
  before.enable('1234', { chats: ['hello'] });
  moveOldFolders(true);
  const r = new Vault(() => userDataDir()).unlock('1234');
  assert.deepEqual(r, { ok: true, data: { chats: ['hello'] } });
});

test('paths stored in chats and in the window follow the moved folders', async () => {
  const { relocate } = await import(require('node:url').pathToFileURL(path.join(__dirname, '..', 'ui', 'js', 'moved.js')).href);
  const moves = [['/c/BloodRunner', '/c/BloodCode'], ['C:\\u\\BloodRunner', 'C:\\u\\BloodCode']];
  const data = { thumb: '/c/BloodRunner/image-thumbs/a.jpg', folder: '/c/BloodRunner', win: 'C:\\u\\BloodRunner\\saved\\b.png', other: '/c/BloodRunner-notes/x' };
  assert.deepEqual(JSON.parse(relocate(JSON.stringify(data), moves)), { thumb: '/c/BloodCode/image-thumbs/a.jpg', folder: '/c/BloodCode', win: 'C:\\u\\BloodCode\\saved\\b.png', other: '/c/BloodRunner-notes/x' });
});

test('a download job from before the move is written again for the new folder', linux, async () => {
  const { Downloads } = require('../dist/main/downloads.js');
  const home = path.join(root, 'downloader');
  const models = path.join(root, 'new-models');
  const engine = path.join(root, 'engine');
  fs.writeFileSync(engine, '#!/bin/sh\n', { mode: 0o755 });
  const downloads = new Downloads(() => models, () => path.join(root, 'catalog.json'), { home: () => home, engine: () => engine, app: () => '' });
  downloads.register({ model: 'tiny', id: 'v1', label: 'Tiny', note: '', repo: 'a/b', revision: 'main', dir: 'v1', files: [{ path: 'm.gguf', bytes: 4, sha256: '0'.repeat(64) }] });
  const job = path.join(home, 'tiny__v1.json');
  put(job, JSON.stringify({ dir: '/gone/BloodRunner/models/tiny/v1' }));
  const long = new Date(Date.now() - 3600_000);
  fs.utimesSync(job, long, long);
  await downloads.resume();
  downloads.release();
  assert.equal(JSON.parse(read(job)).dir, path.join(models, 'tiny', 'v1'));
});
