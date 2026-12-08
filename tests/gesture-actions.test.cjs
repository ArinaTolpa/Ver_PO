const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dispatchGestureAction } = require('../src/gesture-actions.ts');

test('Ц-5: подтверждённый кулак запускает действие ровно один раз', () => {
  let clicks=0;
  assert.equal(dispatchGestureAction('fist',{fist:()=>clicks++}),true);
  assert.equal(clicks,1);
});
test('Ц-5: подтверждённые ладонь, щипок и свайп вызывают соответствующие действия', () => {
  const calls=[];
  const handlers={open_palm:()=>calls.push('pause'),pinch:()=>calls.push('zoom'),swipe_left:()=>calls.push('prev'),swipe_right:()=>calls.push('next')};
  for (const g of ['open_palm','pinch','swipe_left','swipe_right']) assert.equal(dispatchGestureAction(g,handlers),true);
  assert.deepEqual(calls,['pause','zoom','prev','next']);
});
test('Ц-5: none, index_point и неподдержанный обработчик не запускают действие', () => {
  let calls=0;
  assert.equal(dispatchGestureAction('none',{none:()=>calls++}),false);
  assert.equal(dispatchGestureAction('index_point',{index_point:()=>calls++}),false);
  assert.equal(dispatchGestureAction('fist',{}),false);
  assert.equal(dispatchGestureAction(null,{fist:()=>calls++}),false);
  assert.equal(calls,0);
});
