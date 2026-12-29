const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import(`data:text/javascript,${encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'ui', 'js', 'mp4.js'), 'utf8'))}`);

async function entry(codec) {
  const { mux } = await load();
  const samples = [{ data: new Uint8Array([1, 2, 3]), key: true, ts: 0 }];
  const file = Buffer.from(await mux({ codec, w: 64, h: 64, fps: 30, config: new Uint8Array(8), samples }, null).arrayBuffer());
  const at = file.indexOf(codec === 'avc' ? 'avc1' : 'vp09', file.indexOf('stsd'));
  return file.subarray(at - 4);
}

test('the codec settings of a video are where players look for them', async () => {
  // A video entry has 86 bytes before its first inner box, 32 of them for the name of the encoder.
  for (const [codec, inner] of [['avc', 'avcC'], ['vp9', 'vpcC']]) {
    const e = await entry(codec);
    assert.equal(e.toString('latin1', 90, 94), inner);
    assert.equal(e.toString('latin1', 51, 51 + e[50]), 'blood-video');
  }
});
