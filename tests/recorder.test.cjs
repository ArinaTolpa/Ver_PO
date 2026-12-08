const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeLandmarks, DatasetRecorder, DATASET_LABELS } = require('../src/recorder.ts');

function hand() {
  return Array.from({ length: 21 }, (_, i) => ({
    x: (i % 5) * 0.1,
    y: Math.floor(i / 5) * 0.1,
    z: i * 0.01,
  }));
}

test('normalizeLandmarks returns 63 wrist-centred, palm-scaled features', () => {
  const points = hand();
  points[9] = { x: 1, y: 0, z: 0 };
  const result = normalizeLandmarks(points);
  assert.ok(result);
  assert.equal(result.length, 63);
  assert.deepEqual(result.slice(0, 3), [0, 0, 0]);
  assert.deepEqual(result.slice(27, 30), [1, 0, 0]);
});

test('normalization is invariant to translation and uniform scale', () => {
  const original = hand();
  const movedAndScaled = original.map(p => ({
    x: p.x * 3 + 7,
    y: p.y * 3 - 4,
    z: p.z * 3 + 2,
  }));
  const a = normalizeLandmarks(original);
  const b = normalizeLandmarks(movedAndScaled);
  assert.ok(a && b);
  a.forEach((value, i) => assert.ok(Math.abs(value - b[i]) < 1e-10));
});

test('normalization rejects malformed, non-finite and zero-scale landmarks', () => {
  assert.equal(normalizeLandmarks(hand().slice(0, 20)), null);
  const bad = hand();
  bad[3].z = Number.NaN;
  assert.equal(normalizeLandmarks(bad), null);
  const degenerate = hand().map(() => ({ x: 1, y: 1, z: 1 }));
  assert.equal(normalizeLandmarks(degenerate), null);
});

test('recorder captures at configured interval and exports required metadata', () => {
  const recorder = new DatasetRecorder(150);
  assert.equal(recorder.isRecording, false);
  recorder.start('index_point');
  assert.equal(recorder.isRecording, true);
  assert.equal(recorder.capture(hand(), 1000), true);
  assert.equal(recorder.capture(hand(), 1100), false);
  assert.equal(recorder.capture(hand(), 1150), true);
  assert.equal(recorder.totalCount, 2);
  assert.equal(recorder.counts.index_point, 2);
  assert.equal(recorder.counts.palm, 0);

  const exported = recorder.export();
  assert.equal(exported.project, 'GestureControl Pro');
  assert.equal(exported.coordinateFormat, 'wrist-centered-palm-scaled-xyz-v1');
  assert.equal(exported.featureCount, 63);
  assert.equal(exported.sampleCount, 2);
  assert.deepEqual(exported.labels, DATASET_LABELS);
  assert.equal(exported.samples[0].label, 'index_point');
  assert.equal(exported.samples[0].landmarks.length, 63);

  recorder.stop();
  assert.equal(recorder.isRecording, false);
  assert.equal(recorder.capture(hand(), 1400), false);
});

test('recorder clear removes samples and resets counts', () => {
  const recorder = new DatasetRecorder(1);
  recorder.start('fist');
  recorder.capture(hand(), 10);
  recorder.clear();
  assert.equal(recorder.totalCount, 0);
  assert.equal(recorder.counts.fist, 0);
  assert.equal(recorder.isRecording, false);
});
