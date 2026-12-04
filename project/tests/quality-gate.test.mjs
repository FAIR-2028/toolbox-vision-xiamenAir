import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3002';
const photo = await readFile(new URL('../public/samples/complete_reference.jpg', import.meta.url));

async function analyze(bytes, mode = 'yolo') {
  const form = new FormData();
  form.append('image', new Blob([bytes], { type: 'image/jpeg' }), 'photo.jpg');
  form.append('mode', mode);
  form.append('sampleId', 'complete');
  const response = await fetch(`${base}/api/analyze`, { method: 'POST', body: form });
  return { response, body: await response.json() };
}

test('clear photo passes quality and still produces YOLO candidates', async () => {
  const { response, body } = await analyze(photo);
  assert.equal(response.status, 200);
  assert.equal(body.quality.status, 'pass');
  assert.deepEqual(body.quality.checks.map(c => c.threshold), [20, 0.7, 0.7, 0.5, 0.7, 0.7]);
  assert.equal(body.inferenceSkipped, false);
  assert.equal(body.mode, 'yolo');
  assert.ok(Array.isArray(body.missingSlots));
});

for (const [name, code, make] of [
  ['blur', 'blurry', () => sharp(photo).blur(30).jpeg().toBuffer()],
  ['dark', 'dark', () => sharp(photo).linear(0.15, 0).jpeg().toBuffer()],
  ['light', 'light', () => sharp(photo).linear(0.15, 216).jpeg().toBuffer()],
  ['missing_toolbox', 'toolbox_present', () => {
    const w = 640, h = 640;
    const raw = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 3;
        const stripe = ((Math.floor(x / 16) + Math.floor(y / 16)) % 2) ? 195 : 85;
        raw[idx] = stripe; raw[idx + 1] = stripe - 10; raw[idx + 2] = stripe - 20;
      }
    }
    return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg().toBuffer();
  }],
  ['truncated_toolbox', 'toolbox_framing', async () => {
    const meta = await sharp(photo).metadata();
    return sharp(photo)
      .extract({ left: 0, top: 0, width: Math.floor(meta.width / 2), height: meta.height })
      .jpeg()
      .toBuffer();
  }],
  ['occluded_red_top', 'toolbox_occlusion', async () => {
    const meta = await sharp(photo).metadata();
    const block = await sharp({
      create: { width: Math.floor(meta.width * 0.84), height: Math.floor(meta.height * 0.48), channels: 3, background: { r: 220, g: 45, b: 40 } },
    }).png().toBuffer();
    return sharp(photo)
      .composite([{ input: block, left: Math.floor(meta.width * 0.06), top: Math.floor(meta.height * 0.03) }])
      .jpeg()
      .toBuffer();
  }],
  ['occluded_black_mid', 'toolbox_occlusion', async () => {
    const meta = await sharp(photo).metadata();
    const block = await sharp({
      create: { width: Math.floor(meta.width * 0.55), height: Math.floor(meta.height * 0.45), channels: 3, background: { r: 35, g: 35, b: 35 } },
    }).png().toBuffer();
    return sharp(photo)
      .composite([{ input: block, left: Math.floor(meta.width * 0.12), top: Math.floor(meta.height * 0.20) }])
      .jpeg()
      .toBuffer();
  }],
]) {
  test(`${name} photo is rejected before YOLO with scores and retake guidance`, async () => {
    const { response, body } = await analyze(await make());
    assert.equal(response.status, 422);
    assert.equal(body.error.code, 'IMAGE_QUALITY_REJECTED');
    assert.equal(body.quality.status, 'retake');
    assert.equal(body.inferenceSkipped, true);
    assert.equal(body.timings.modelMs, 0);
    assert.deepEqual(body.missingSlots, []);
    assert.ok(body.quality.issues.some(issue => issue.code === code && issue.message));
  });
}

test('requesting mock does not bypass quality checks', async () => {
  const { response } = await analyze(await sharp(photo).blur(30).jpeg().toBuffer(), 'mock');
  assert.equal(response.status, 422);
});
