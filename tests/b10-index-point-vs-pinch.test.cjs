const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Б-10: независимая по исходной сессии проверка путаницы index_point ↔ pinch.
// Используем непосредственно 63 нормализованных признака из CSV и веса
// поставляемой модели; повторно нормализовать эти признаки нельзя.

const fixtureDir = path.join(__dirname, 'fixtures', 'B10');
const modelDir = path.join(__dirname, '..', 'public', 'model');

const CLASS_NAMES = ['palm', 'pinch', 'fist', 'index_point'];

const FEATURES = Array.from(
  { length: 63 },
  (_, i) => `feature_${String(i).padStart(2, '0')}`
);

function readCsv(file) {
  const lines = fs.readFileSync(
    path.join(fixtureDir, file),
    'utf8'
  )
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/);

  const headers = lines.shift().split(',')
    .map(h => h.replace(/^\uFEFF/, ''));

  return lines.map(line => {
    const row = line.split(',');

    const record = Object.fromEntries(
      headers.map((h, i) => [h, row[i]])
    );

    return {
      x: FEATURES.map(key => Number(record[key])),
      label: record.label,
      sessionId: record.sessionId,
    };
  });
}

function loadWeights() {
  const metadata = JSON.parse(
    fs.readFileSync(
      path.join(modelDir, 'model.json'),
      'utf8'
    )
  );

  const binary = fs.readFileSync(
    path.join(modelDir, metadata.weightsManifest[0].paths[0])
  );

  let offset = 0;

  return metadata.weightsManifest[0].weights.map(weight => {
    const count = weight.shape.reduce((a, b) => a * b, 1);
    const values = new Float32Array(count);

    for (let i = 0; i < count; i++, offset += 4) {
      values[i] = binary.readFloatLE(offset);
    }

    return {
      shape: weight.shape,
      values,
    };
  });
}

function dense(
  input,
  inputWidth,
  outputWidth,
  kernel,
  bias,
  relu = false
) {
  const out = new Float32Array(outputWidth);

  for (let j = 0; j < outputWidth; j++) {
    let sum = bias[j];

    for (let i = 0; i < inputWidth; i++) {
      sum += input[i] * kernel[i * outputWidth + j];
    }

    out[j] = relu ? Math.max(0, sum) : sum;
  }

  return out;
}

function predict(features, weights) {
  let h = dense(
    features,
    63,
    64,
    weights[0].values,
    weights[1].values,
    true
  );

  h = dense(
    h,
    64,
    32,
    weights[2].values,
    weights[3].values,
    true
  );

  const logits = dense(
    h,
    32,
    4,
    weights[4].values,
    weights[5].values
  );

  const max = Math.max(...logits);
  const exps = logits.map(v => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  const probabilities = exps.map(v => v / sum);

  const index = probabilities.indexOf(
    Math.max(...probabilities)
  );

  return {
    gesture: probabilities[index] >= 0.80
      ? CLASS_NAMES[index]
      : null,
    confidence: probabilities[index],
  };
}

test(
  'Б-10: index_point не классифицируется систематически как pinch на hold-out сессиях',
  () => {
    const rows = [
      ...readCsv('B10_index_point.csv'),
      ...readCsv('B10_pinch.csv'),
    ];

    assert.ok(
      rows.length > 0,
      'Б-10 fixture должен содержать примеры'
    );

    assert.ok(
      rows.every(
        r => r.x.length === 63 && r.x.every(Number.isFinite)
      ),
      'каждая строка должна содержать 63 конечных признака'
    );

    assert.ok(
      rows.every(
        r => ['index_point', 'pinch'].includes(r.label)
      ),
      'fixture должен содержать только index_point и pinch'
    );

    const indexSessions = new Set(
      rows
        .filter(r => r.label === 'index_point')
        .map(r => r.sessionId)
    );

    const pinchSessions = new Set(
      rows
        .filter(r => r.label === 'pinch')
        .map(r => r.sessionId)
    );

    assert.ok(
      indexSessions.size >= 2,
      'index_point должен содержать несколько сессий'
    );

    assert.ok(
      pinchSessions.size >= 2,
      'pinch должен содержать несколько сессий'
    );

    assert.equal(
      [...indexSessions].filter(id => pinchSessions.has(id)).length,
      0,
      'сессии index_point и pinch не должны пересекаться'
    );

    const weights = loadWeights();

    const confusion = {
      index_point: {
        index_point: 0,
        pinch: 0,
        other: 0,
      },
      pinch: {
        pinch: 0,
        index_point: 0,
        other: 0,
      },
    };

    for (const row of rows) {
      const predicted = predict(row.x, weights).gesture;
      const target = row.label;

      if (predicted === target) {
        confusion[target][target]++;
      } else if (
        predicted === (
          target === 'index_point'
            ? 'pinch'
            : 'index_point'
        )
      ) {
        confusion[target][predicted]++;
      } else {
        confusion[target].other++;
      }
    }

    const indexTotal = Object.values(
      confusion.index_point
    ).reduce((a, b) => a + b, 0);

    const pinchTotal = Object.values(
      confusion.pinch
    ).reduce((a, b) => a + b, 0);

    const indexToPinchRate =
      confusion.index_point.pinch / indexTotal;

    const indexRecall =
      confusion.index_point.index_point / indexTotal;

    const pinchRecall =
      confusion.pinch.pinch / pinchTotal;

    console.log(
      'Б-10 confusion:',
      JSON.stringify(confusion)
    );

    console.log(
      `Б-10 index_point→pinch=${(100 * indexToPinchRate).toFixed(2)}%; ` +
      `recall index_point=${(100 * indexRecall).toFixed(2)}%; ` +
      `recall pinch=${(100 * pinchRecall).toFixed(2)}%`
    );

    // Критерии приёмки Б-10:
    // не более 10% index_point→pinch;
    // полнота распознавания обоих классов не ниже 80%.

    assert.ok(
      indexToPinchRate <= 0.10,
      `ложная классификация index_point как pinch ` +
      `${(100 * indexToPinchRate).toFixed(2)}% > 10%`
    );

    assert.ok(
      indexRecall >= 0.80,
      `recall index_point ` +
      `${(100 * indexRecall).toFixed(2)}% < 80%`
    );

    assert.ok(
      pinchRecall >= 0.80,
      `recall pinch ` +
      `${(100 * pinchRecall).toFixed(2)}% < 80%`
    );
  }
);