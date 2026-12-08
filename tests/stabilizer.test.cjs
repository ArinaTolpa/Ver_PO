const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Stabilizer } = require('../src/stabilizer.ts');

test('gesture is confirmed only after four identical consecutive frames', () => {
  const s = new Stabilizer();
  assert.equal(s.stabilize('fist'), null);
  assert.equal(s.stabilize('fist'), null);
  assert.equal(s.stabilize('fist'), null);
  assert.equal(s.stabilize('fist'), 'fist');
});

test('a different gesture interrupts the confirmation window', () => {
  const s = new Stabilizer();
  s.stabilize('fist');
  s.stabilize('fist');
  s.stabilize('pinch');
  s.stabilize('fist');
  s.stabilize('fist');
  assert.equal(s.stabilize('fist'), null);
  assert.equal(s.stabilize('fist'), 'fist');
});

test('none is never emitted as a stable action', () => {
  const s = new Stabilizer();
  for (let i = 0; i < 6; i++) assert.equal(s.stabilize('none'), null);
});

test('cursor smoothing uses EMA alpha 0.35', () => {
  const s = new Stabilizer();
  assert.deepEqual(s.smoothCursor(10, 20), { x: 10, y: 20 });
  const result = s.smoothCursor(20, 40);
  assert.ok(Math.abs(result.x - 13.5) < 1e-10);
  assert.ok(Math.abs(result.y - 27) < 1e-10);
});

test('reset clears gesture history and cursor smoothing state', () => {
  const s = new Stabilizer();
  s.stabilize('fist');
  s.smoothCursor(10, 20);
  s.reset();
  assert.equal(s.stabilize('fist'), null);
  assert.deepEqual(s.smoothCursor(50, 60), { x: 50, y: 60 });
});
