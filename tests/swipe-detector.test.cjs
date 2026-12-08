const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SwipeDetector } = require('../src/swipe-detector.ts');

test('Ц-3: обнаруживает свайп вправо по временной последовательности запястья', () => {
  const d = new SwipeDetector();
  assert.equal(d.update({x:0.1,y:0.4,z:0}, 0), null);
  assert.equal(d.update({x:0.15,y:0.4,z:0}, 100), null);
  assert.equal(d.update({x:0.22,y:0.41,z:0}, 200), null);
  assert.equal(d.update({x:0.25,y:0.4,z:0}, 300), 'swipe_right');
});
test('Ц-3: обнаруживает свайп влево', () => {
  const d = new SwipeDetector();
  [0.8,0.75,0.68,0.65].forEach((x,i) => {
    var result = d.update({x,y:0.3,z:0}, i*100);
    if (i===3) assert.equal(result,'swipe_left');
  });
});
test('Ц-3: отклоняет медленное, вертикальное движение и движение на паузе', () => {
  const slow = new SwipeDetector();
  [0.1,0.11,0.12,0.13].forEach((x,i) => assert.equal(slow.update({x,y:0.2,z:0},i*200),null));
  const vertical = new SwipeDetector();
  [0.1,0.2,0.3,0.4].forEach((y,i) => assert.equal(vertical.update({x:0.2,y,z:0},i*100),null));
  const paused = new SwipeDetector();
  [0.1,0.2,0.3,0.4].forEach((x,i) => assert.equal(paused.update({x,y:0.2,z:0},i*100,true),null));
});
test('Ц-3: применяет окно 650 мс, минимум 4 точки и cooldown 900 мс', () => {
  const d = new SwipeDetector();
  let result = null;
  [0.1,0.2,0.3,0.4].forEach((x,i) => { result = d.update({x,y:0,z:0},i*100); });
  assert.equal(result,'swipe_right');
  [0.1,0.2,0.3,0.4].forEach((x,i) => assert.equal(d.update({x,y:0,z:0},400+i*100),null));
  d.reset();
  [0.1,0.2,0.3,0.4].forEach((x,i) => assert.equal(d.update({x,y:0,z:0},800+i*100),null));
});
test('Ц-3: reset очищает историю траектории', () => {
  const d = new SwipeDetector();
  d.update({x:0.1,y:0,z:0},0); d.reset();
  assert.equal(d.sampleCount,0);
});
