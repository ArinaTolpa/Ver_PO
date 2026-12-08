const { test } = require('node:test');
const assert = require('node:assert/strict');
const { classifyCameraError, cameraFailureMessage, stopMediaResources } = require('../src/camera-lifecycle.ts');

test('Ц-7: классифицирует типовые ошибки доступа к камере', () => {
  assert.equal(classifyCameraError({name:'NotAllowedError'}),'permission-denied');
  assert.equal(classifyCameraError({name:'NotFoundError'}),'device-not-found');
  assert.equal(classifyCameraError({name:'NotReadableError'}),'device-busy');
  assert.equal(classifyCameraError({name:'NotSupportedError'}),'unsupported');
  assert.equal(classifyCameraError(new Error('x')),'unknown');
});
test('Ц-7: формирует понятные сообщения для всех категорий ошибки', () => {
  for (const kind of ['permission-denied','device-not-found','device-busy','unsupported','unknown']) {
    assert.ok(cameraFailureMessage(kind).length>10);
  }
});
test('Ц-6/Ц-7: освобождает ресурсы независимо, даже если один stop завершился ошибкой', () => {
  const calls=[];
  stopMediaResources([()=>calls.push('camera'),()=>{calls.push('hands');throw Error('close failed');},null,()=>calls.push('other')]);
  assert.deepEqual(calls,['camera','hands','other']);
});
