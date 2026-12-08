const { test } = require('node:test');
const assert = require('node:assert/strict');
const { detectFist, detectOpenPalm, detectPinch } = require('../src/gestures.ts');

function points() {
  return Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
}

test('detectFist recognizes all four folded fingers', () => {
  const p = points();
  [5, 9, 13, 17].forEach(i => { p[i].x = 1; });
  [8, 12, 16, 20].forEach(i => { p[i].x = 0.5; });
  assert.equal(detectFist(p), true);
});

test('detectFist rejects a hand with an extended finger', () => {
  const p = points();
  [5, 9, 13, 17].forEach(i => { p[i].x = 1; });
  [8, 12, 16, 20].forEach(i => { p[i].x = 0.5; });
  p[8].x = 2;
  assert.equal(detectFist(p), false);
});

test('detectOpenPalm recognizes extended fingers with 20 percent margin', () => {
  const p = points();
  [2, 5, 9, 13, 17].forEach(i => { p[i].x = 1; });
  [4, 8, 12, 16, 20].forEach(i => { p[i].x = 1.5; });
  assert.equal(detectOpenPalm(p), true);
});

test('detectOpenPalm rejects insufficient extension', () => {
  const p = points();
  [2, 5, 9, 13, 17].forEach(i => { p[i].x = 1; });
  [4, 8, 12, 16, 20].forEach(i => { p[i].x = 1.1; });
  assert.equal(detectOpenPalm(p), false);
});

test('detectPinch uses the supplied distance threshold', () => {
  const p = points();
  p[4].x = 0.1;
  p[8].x = 0.12;
  assert.equal(detectPinch(p), true);
  assert.equal(detectPinch(p, 0.01), false);
});
