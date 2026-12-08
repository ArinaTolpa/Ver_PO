const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mapIndexFingerToContainer, smoothCursor, toScreenCoordinates, findClickableAncestor } = require('../src/cursor.ts');

test('Ц-4: зеркалит X и переводит координаты пальца в координаты контейнера видео', () => {
  const point = mapIndexFingerToContainer({x:0.2,y:0.5},{left:120,top:80,width:640,height:480},{left:100,top:50,width:700,height:500});
  assert.deepEqual(point,{x:532,y:270});
});
test('Ц-4: сглаживает координаты EMA alpha=0.35', () => {
  assert.deepEqual(smoothCursor(null,{x:10,y:20}),{x:10,y:20});
  assert.deepEqual(smoothCursor({x:10,y:20},{x:30,y:40}),{x:17,y:27});
});
test('Ц-4: преобразует локальные координаты в экранные', () => {
  assert.deepEqual(toScreenCoordinates({x:40,y:50},{left:100,top:200}),{x:140,y:250});
});
test('Ц-4: находит ближайшего интерактивного предка после hit-test', () => {
  const button = {parentElement:null,matches:s=>s.includes('button')};
  const child = {parentElement:button,matches:()=>false};
  assert.equal(findClickableAncestor(child),button);
  assert.equal(findClickableAncestor({parentElement:null,matches:()=>false}),null);
});
