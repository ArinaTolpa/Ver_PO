const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MLGestureClassifier } = require('../src/ml-classifier.ts');

function hand() {
  return Array.from({ length: 21 }, (_, i) => ({
    x: (i % 5) * 0.1,
    y: Math.floor(i / 5) * 0.1,
    z: i * 0.01,
  }));
}

function fakeOutput(values, onDispose) {
  return {
    dataSync: () => Float32Array.from(values),
    dispose: () => { if (onDispose) onDispose(); },
  };
}

test('predict returns no gesture when model is not loaded', () => {
  const classifier = new MLGestureClassifier();
  assert.deepEqual(classifier.predict(hand()), { gesture: null, confidence: 0 });
});

test('predict rejects invalid landmarks without calling the model', () => {
  const classifier = new MLGestureClassifier();
  let called = false;
  classifier.model = { predict: () => { called = true; } };
  assert.deepEqual(classifier.predict(hand().slice(0, 20)), { gesture: null, confidence: 0 });
  assert.equal(called, false);
});

for (const [index, gesture] of ['palm', 'pinch', 'fist', 'index_point'].entries()) {
  test(`predict maps output index ${index} to ${gesture}`, () => {
    const classifier = new MLGestureClassifier();
    let outputDisposed = false;
    const probabilities = [0.01, 0.01, 0.01, 0.01];
    probabilities[index] = 0.97;
    classifier.model = { predict: () => fakeOutput(probabilities, () => { outputDisposed = true; }) };
    const prediction = classifier.predict(hand());
    assert.equal(prediction.gesture, gesture);
    assert.ok(Math.abs(prediction.confidence - 0.97) < 1e-6);
    assert.equal(outputDisposed, true);
  });
}

test('predict rejects confidence below 0.80 but preserves the score', () => {
  const classifier = new MLGestureClassifier();
  classifier.model = { predict: () => fakeOutput([0.79, 0.07, 0.07, 0.07]) };
  const prediction = classifier.predict(hand());
  assert.equal(prediction.gesture, null);
  assert.ok(Math.abs(prediction.confidence - 0.79) < 1e-6);
});
