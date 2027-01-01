'use strict';
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const repo = path.resolve(__dirname, '..', '..');
const x64 = process.platform === 'linux' && process.arch === 'x64' && /\bavx2\b/.test(fs.readFileSync('/proc/cpuinfo', 'utf8'));

test('the Linux installer replaces an install of BloodRunner, and uninstalling keeps the data', { skip: !x64 }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'blood-install-'));
  const at = (...p) => path.join(home, ...p);
  const put = (file, text = 'x', mode = 0o644) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text, { mode });
  };
  try {
    const build = at('build', 'BloodCode');
    put(path.join(build, 'bloodcode'), '#!/bin/sh\n', 0o755);
    put(path.join(build, 'resources', 'engine', 'blood-engine'), '#!/bin/sh\n', 0o755);
    put(path.join(build, 'resources', 'app', 'assets', 'icon.png'));
    fs.copyFileSync(path.join(repo, 'uninstall.sh'), path.join(build, 'uninstall.sh'));
    execFileSync('tar', ['-czf', at('build.tar.gz'), '-C', at('build'), 'BloodCode']);

    const share = at('.local', 'share');
    put(path.join(share, 'BloodRunner', 'app', 'bloodrunner'), '#!/bin/sh\n', 0o755);
    put(path.join(share, 'BloodRunner', 'app', 'resources', 'app', 'package.json'));
    put(path.join(share, 'BloodRunner', 'models', 'm.gguf'), 'weights');
    put(at('.config', 'BloodRunner', 'chats.json'), 'chats');
    put(at('.local', 'bin', 'bloodrunner'), '#!/bin/sh\n# BloodRunner launcher\n', 0o755);
    put(path.join(share, 'applications', 'bloodrunner.desktop'), '[Desktop Entry]\nName=BloodRunner\n');

    const env = { PATH: process.env.PATH, HOME: home, BLOOD_TARBALL: at('build.tar.gz'), BLOOD_NO_LAUNCH: '1', BLOOD_NO_SUDO: '1' };
    execFileSync('sh', [path.join(repo, 'install.sh')], { env, stdio: 'pipe' });
    assert.ok(fs.existsSync(path.join(share, 'BloodCode', 'app', 'bloodcode')));
    assert.ok(fs.existsSync(at('.local', 'bin', 'bloodcode')));
    for (const gone of [path.join(share, 'BloodRunner', 'app'), at('.local', 'bin', 'bloodrunner'), path.join(share, 'applications', 'bloodrunner.desktop')]) {
      assert.equal(fs.existsSync(gone), false, gone);
    }
    const kept = [path.join(share, 'BloodRunner', 'models', 'm.gguf'), at('.config', 'BloodRunner', 'chats.json')];
    for (const file of kept) assert.ok(fs.existsSync(file), file);

    execFileSync('setsid', ['-w', 'sh', path.join(share, 'BloodCode', 'app', 'uninstall.sh')], { env, stdio: 'pipe' });
    assert.equal(fs.existsSync(at('.local', 'bin', 'bloodcode')), false);
    for (const file of kept) assert.ok(fs.existsSync(file), `uninstalling kept ${file}`);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
