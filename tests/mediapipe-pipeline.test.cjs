const { test } = require('node:test');
const assert = require('node:assert/strict');
const { firstHand, toAppGesture, processHandFrame } = require('../src/mediapipe-pipeline.ts');
const { Stabilizer } = require('../src/stabilizer.ts');
function hand(x=0) { return Array.from({length:21},(_,i)=>({x:x+i*.01,y:i*.02,z:0})); }

test('Ц-1: выбирает первую руку из результата MediaPipe', () => {
  const a=hand(1), b=hand(2);
  assert.equal(firstHand({multiHandLandmarks:[a,b]}),a);
  assert.equal(firstHand({multiHandLandmarks:[]}),null);
  assert.equal(firstHand({}),null);
});
test('Ц-2: переводит palm в open_palm и применяет порог уверенности 0.80', () => {
  assert.equal(toAppGesture({gesture:'palm',confidence:0.8}),'open_palm');
  assert.equal(toAppGesture({gesture:'fist',confidence:0.79}),'none');
  assert.equal(toAppGesture({gesture:null,confidence:0}),'none');
});
test('Ц-1/Ц-2: полный путь результата MediaPipe → MLP → стабилизатор', () => {
  const points=hand(), stabilizer=new Stabilizer(); let calls=0;
  const predict=received=>{calls++;assert.equal(received,points);return {gesture:'fist',confidence:.97};};
  const outputs=Array.from({length:4},()=>processHandFrame({multiHandLandmarks:[points]},predict,g=>stabilizer.stabilize(g)).stableGesture);
  assert.deepEqual(outputs,[null,null,null,'fist']);
  assert.equal(calls,4);
});
test('Ц-6: отсутствие руки не вызывает классификатор и возвращает пустой кадр', () => {
  let called=false;
  const frame=processHandFrame({multiHandLandmarks:[]},()=>{called=true;return {gesture:'fist',confidence:1};},()=>{throw Error('must not stabilize');});
  assert.deepEqual(frame,{landmarks:null,rawGesture:'none',stableGesture:null});
  assert.equal(called,false);
});
