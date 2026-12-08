const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeLandmarks, DatasetRecorder } = require('../src/recorder.ts');
const { MLGestureClassifier } = require('../src/ml-classifier.ts');
const { Stabilizer } = require('../src/stabilizer.ts');
const { detectFist, detectOpenPalm, detectPinch } = require('../src/gestures.ts');

function validHand() {
  // Ненулевой масштаб между запястьем (0) и MCP среднего пальца (9).
  return Array.from({ length: 21 }, (_, i) => ({
    x: (i % 5) * 0.04 + i * 0.001,
    y: Math.floor(i / 5) * 0.05,
    z: i * 0.002,
  }));
}
function output(values) {
  return { dataSync: () => Float32Array.from(values), dispose() {} };
}
function classifierWith(probabilities, onPredict = () => {}) {
  const classifier = new MLGestureClassifier();
  classifier.model = {
    predict(tensor) {
      onPredict(tensor);
      return output(probabilities);
    },
  };
  return classifier;
}

test('Ц-2: landmarks проходят нормализацию в 63 признака и передаются в MLP', () => {
  const landmarks = validHand();
  const expected = normalizeLandmarks(landmarks);
  assert.equal(expected.length, 63);
  let receivedShape;
  const classifier = classifierWith([0.96, 0.02, 0.01, 0.01], tensor => {
    receivedShape = tensor.shape;
  });
  const prediction = classifier.predict(landmarks);
  assert.deepEqual(receivedShape, [1, 63]);
  assert.equal(prediction.gesture, 'palm');
  assert.ok(prediction.confidence >= 0.8);
});

test('Ц-2: низкая уверенность блокирует жест до стабилизатора', () => {
  const classifier = classifierWith([0.79, 0.07, 0.07, 0.07]);
  const stabilizer = new Stabilizer();
  const prediction = classifier.predict(validHand());
  assert.equal(prediction.gesture, null);
  assert.equal(stabilizer.stabilize('none'), null);
  assert.equal(stabilizer.stabilize('none'), null);
  assert.equal(stabilizer.stabilize('none'), null);
  assert.equal(stabilizer.stabilize('none'), null);
});

test('Ц-2: четыре одинаковых подтверждения классификатора дают стабильный жест', () => {
  const classifier = classifierWith([0.01, 0.01, 0.97, 0.01]);
  const stabilizer = new Stabilizer();
  const stable = [];
  for (let i = 0; i < 4; i++) {
    const prediction = classifier.predict(validHand());
    stable.push(stabilizer.stabilize(prediction.gesture === 'fist' ? 'fist' : 'none'));
  }
  assert.deepEqual(stable, [null, null, null, 'fist']);
});

test('Ц-5: детектор кулака передаёт подтверждённый жест в стабилизатор', () => {
  const hand = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  [5, 9, 13, 17].forEach(i => { hand[i].x = 1; });
  [8, 12, 16, 20].forEach(i => { hand[i].x = 0.5; });
  assert.equal(detectFist(hand), true);
  const stabilizer = new Stabilizer();
  const results = Array.from({ length: 4 }, () => stabilizer.stabilize('fist'));
  assert.deepEqual(results, [null, null, null, 'fist']);
});

test('Ц-5: детекторы ладони и щипка корректно различают подготовленные landmarks', () => {
  const palm = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  [2, 5, 9, 13, 17].forEach(i => { palm[i].x = 1; });
  [4, 8, 12, 16, 20].forEach(i => { palm[i].x = 1.5; });
  assert.equal(detectOpenPalm(palm), true);
  const pinch = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  pinch[4].x = 0.1; pinch[8].x = 0.12;
  assert.equal(detectPinch(pinch), true);
});

test('Ц-2: некорректные landmarks не запускают MLP и не создают действие', () => {
  let called = false;
  const classifier = classifierWith([0.99, 0.003, 0.003, 0.004], () => { called = true; });
  const prediction = classifier.predict(validHand().slice(0, 20));
  assert.deepEqual(prediction, { gesture: null, confidence: 0 });
  assert.equal(called, false);
});

test('Ц-2: нормализация сохраняет контракт данных, используемый записью датасета', () => {
  const recorder = new DatasetRecorder(0);
  recorder.start('palm');
  assert.equal(recorder.capture(validHand(), 1000), true);
  recorder.stop();
  const exported = recorder.export();
  assert.equal(exported.featureCount, 63);
  assert.equal(exported.sampleCount, 1);
  assert.equal(exported.samples[0].label, 'palm');
  assert.equal(exported.samples[0].landmarks.length, 63);
  assert.equal(exported.coordinateFormat, 'wrist-centered-palm-scaled-xyz-v1');
});
