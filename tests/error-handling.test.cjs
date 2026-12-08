const { test } = require('node:test');
const assert = require('node:assert/strict');
const { classifyCameraError, cameraFailureMessage, stopMediaResources } = require('../src/camera-lifecycle.ts');

test('Ц-7: отказ камеры не должен обрывать последующее освобождение MediaPipe и камеры', () => {
  let cameraStopped=false, handsClosed=false;
  stopMediaResources([()=>{cameraStopped=true;throw new Error('stop error');},()=>{handsClosed=true;}]);
  assert.equal(cameraStopped,true); assert.equal(handsClosed,true);
});
test('Ц-7: неизвестная ошибка получает безопасное общее сообщение', () => {
  assert.match(cameraFailureMessage(classifyCameraError({message:'unexpected'})),/Камера недоступна/);
});
