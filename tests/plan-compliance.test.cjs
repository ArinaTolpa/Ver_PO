const { test } = require('node:test');
const assert = require('node:assert/strict');
const { distance } = require('../src/gestures.ts');
const { normalizeLandmarks } = require('../src/recorder.ts');
const { MLGestureClassifier } = require('../src/ml-classifier.ts');
const { SwipeDetector } = require('../src/swipe-detector.ts');
const { Stabilizer } = require('../src/stabilizer.ts');
const { mapIndexFingerToContainer, findClickableAncestor, findClickableFromStack } = require('../src/cursor.ts');
const { ClickCooldown } = require('../src/click-cooldown.ts');
const { firstHand, processHandFrame } = require('../src/mediapipe-pipeline.ts');
const { dispatchGestureAction } = require('../src/gesture-actions.ts');
const { classifyCameraError, cameraFailureMessage } = require('../src/camera-lifecycle.ts');

function hand() {
  const p = Array.from({length:21}, (_,i)=>({x:i*.03,y:i*.02,z:i*.01}));
  p[0]={x:0,y:0,z:0}; p[9]={x:1,y:0,z:0}; return p;
}
function classifier(probs) {
  const c = new MLGestureClassifier();
  c.model = {predict(t){ assert.deepEqual(t.shape,[1,63]); return {dataSync:()=>Float32Array.from(probs),dispose(){}}; }};
  return c;
}
function swipeRight() { const d=new SwipeDetector(); let r=null; [0.1,.15,.22,.25].forEach((x,i)=>r=d.update({x,y:.4,z:0},i*100)); return r; }

// Блочные тесты по идентификаторам методики.
test('Б-1: distance для точек (0,0,0) и (3,4,0) возвращает 5',()=>assert.equal(distance({x:0,y:0,z:0},{x:3,y:4,z:0}),5));
test('Б-2: distance корректно обрабатывает отрицательные и нулевые координаты',()=>assert.equal(distance({x:-5,y:0,z:0},{x:0,y:0,z:0}),5));
test('Б-3: нормализация центрирует запястье и формирует 63 конечных признака',()=>{const v=normalizeLandmarks(hand());assert.equal(v.length,63);assert.deepEqual(v.slice(0,3),[0,0,0]);assert.ok(v.every(Number.isFinite));assert.deepEqual(v.slice(27,30),[1,0,0]);});
test('Б-4: нулевой масштаб возвращает null и классификатор не выдаёт жест',()=>{const p=hand();p[9]={...p[0]};assert.equal(normalizeLandmarks(p),null);assert.deepEqual(classifier([.99,.003,.003,.004]).predict(p),{gesture:null,confidence:0});});
test('Б-5: recorder-нормализация соответствует wrist-centered-palm-scaled-xyz-v1',()=>{const v=normalizeLandmarks(hand());assert.equal(v.length,63);assert.equal(v[0],0);assert.equal(v[27],1);assert.ok(v.every(Number.isFinite));});
test('Б-6: MLP получает 63 признака и возвращает четыре вероятности классов',()=>{const c=classifier([.05,.04,.86,.05]);const r=c.predict(hand());assert.equal(r.gesture,'fist');assert.equal(r.confidence,Math.fround(.86));});
test('Б-7: индексы выходов соответствуют palm, pinch, fist, index_point',()=>{for(const [i,g] of ['palm','pinch','fist','index_point'].entries()){const a=[.01,.01,.01,.01];a[i]=.97;assert.equal(classifier(a).predict(hand()).gesture,g);}});
test('Б-8: порог confidence отклоняет ниже 0.80 и принимает 0.80/выше',()=>{assert.equal(classifier([.79,.07,.07,.07]).predict(hand()).gesture,null);assert.equal(classifier([.8,.05,.05,.1]).predict(hand()).gesture,'palm');assert.equal(classifier([.9,.03,.03,.04]).predict(hand()).gesture,'palm');});
test('Б-9: пустые, неверной длины и non-finite landmarks отклоняются',()=>{for(const p of [[],hand().slice(0,20)])assert.equal(normalizeLandmarks(p),null);for(const n of [NaN,Infinity,-Infinity]){const p=hand();p[3].x=n;assert.equal(normalizeLandmarks(p),null);assert.deepEqual(classifier([.99,.003,.003,.004]).predict(p),{gesture:null,confidence:0});}});
// Б-10 реализован отдельным тестом b10-index-point-vs-pinch.test.cjs на hold-out данных.
test('Б-11: горизонтальная траектория вправо распознаётся как swipe_right',()=>assert.equal(swipeRight(),'swipe_right'));
test('Б-12: медленное горизонтальное движение не распознаётся как свайп',()=>{const d=new SwipeDetector();let r=null;[.1,.11,.12,.13].forEach((x,i)=>r=d.update({x,y:.2,z:0},i*200));assert.equal(r,null);});
test('Б-13: стабилизатор подтверждает четыре одинаковых последовательных предсказания',()=>{const s=new Stabilizer();assert.deepEqual([s.stabilize('fist'),s.stabilize('fist'),s.stabilize('fist'),s.stabilize('fist')],[null,null,null,'fist']);});
test('Б-14: одиночное ошибочное предсказание прерывает подтверждение действия',()=>{const s=new Stabilizer();assert.deepEqual(['fist','fist','pinch','fist','fist','fist','fist'].map(g=>s.stabilize(g)),[null,null,null,null,null,null,'fist']);});
test('Б-15: устойчивое окно fist возвращает fist',()=>{const s=new Stabilizer();let r=null;for(let i=0;i<4;i++)r=s.stabilize('fist');assert.equal(r,'fist');});
test('Б-16: чередование классов не вызывает действие до подтверждения',()=>{const s=new Stabilizer();let actions=0;for(const g of ['fist','open_palm','pinch','index_point']){const stable=s.stabilize(g);if(stable)actions++;}assert.equal(actions,0);});

// Интеграционные тесты по идентификаторам методики.
test('И-1: координаты пальца зеркалируются и рассчитываются относительно видеоконтейнера',()=>{assert.deepEqual(mapIndexFingerToContainer({x:.2,y:.5},{left:120,top:80,width:640,height:480},{left:100,top:50,width:700,height:500}),{x:532,y:270});});
test('И-2: координаты на границе кадра остаются в пределах видео, а потеря руки даёт пустой результат',()=>{const p=mapIndexFingerToContainer({x:0,y:1},{left:20,top:30,width:640,height:480},{left:0,top:0,width:700,height:550});assert.ok(p.x>=20&&p.x<=660&&p.y>=30&&p.y<=510);const lost=processHandFrame({multiHandLandmarks:[]},()=>{throw Error('predict must not run');},()=>{throw Error('stabilize must not run');});assert.equal(lost.landmarks,null);assert.equal(lost.stableGesture,null);});
test('И-3: landmarks проходят нормализацию, MLP, стабилизацию и вызывают DOM click один раз',()=>{const points=hand(),features=normalizeLandmarks(points);assert.equal(features.length,63);const c=classifier([.01,.01,.96,.02]),s=new Stabilizer();let clicks=0,stable=null;for(let i=0;i<4;i++){const pred=c.predict(points);stable=s.stabilize(pred.gesture);}assert.equal(stable,'fist');const button={click(){clicks++;}};assert.equal(dispatchGestureAction(stable,{fist:()=>button.click()}),true);assert.equal(clicks,1);});
test('И-4: повторный клик блокируется 700 мс, после интервала разрешается',()=>{const gate=new ClickCooldown(700);assert.equal(gate.tryAcquire(1000),true);assert.equal(gate.tryAcquire(1699),false);assert.equal(gate.tryAcquire(1700),true);});
test('И-5: стек elementsFromPoint находит интерактивного предка под декоративным слоем',()=>{const card={parentElement:null,matches:s=>s.includes('.slide')};const child={parentElement:card,matches:()=>false};const overlay={parentElement:null,matches:()=>false};assert.equal(findClickableFromStack([overlay,child]),card);});
test('И-6: пустой кадр не запускает классификатор и сбрасывает стабильное действие',()=>{let called=false;const f=processHandFrame({multiHandLandmarks:[]},()=>{called=true;return{gesture:'fist',confidence:1};},()=>{throw Error('must not stabilize');});assert.equal(f.landmarks,null);assert.equal(f.stableGesture,null);assert.equal(called,false);});
test('И-7: при двух руках первая (palm) классифицируется, вторая (fist) игнорируется',()=>{const a=hand(),b=hand().map(p=>({...p,x:p.x+10}));let classified=[];const frame=processHandFrame({multiHandLandmarks:[a,b]},p=>{classified.push(p);return{gesture:p===a?'palm':'fist',confidence:.99};},g=>g);assert.equal(firstHand({multiHandLandmarks:[a,b]}),a);assert.deepEqual(classified,[a]);assert.equal(frame.rawGesture,'open_palm');assert.equal(frame.stableGesture,'open_palm');});
test('И-8: отказ в разрешении камеры классифицируется и даёт сообщение о недоступности',()=>{const kind=classifyCameraError({name:'NotAllowedError'});assert.equal(kind,'permission-denied');assert.match(cameraFailureMessage(kind),/Доступ к камере запрещён/);});
test('И-9: свайп влево распознаётся и передаётся обработчику предыдущего слайда',()=>{const d=new SwipeDetector();let swipe=null;[.8,.75,.68,.65].forEach((x,i)=>swipe=d.update({x,y:.3,z:0},i*100));assert.equal(swipe,'swipe_left');let previousSlideCalls=0;assert.equal(dispatchGestureAction(swipe,{swipe_left:()=>previousSlideCalls++}),true);assert.equal(previousSlideCalls,1);});
test('И-10: вертикальное и медленное горизонтальное движение не переключают слайд',()=>{let changes=0;const handlers={swipe_left:()=>changes++,swipe_right:()=>changes++};const vertical=new SwipeDetector();let result=null;[.1,.2,.3,.4].forEach((y,i)=>result=vertical.update({x:.2,y,z:0},i*100));if(result)dispatchGestureAction(result,handlers);assert.equal(result,null);const slow=new SwipeDetector();result=null;[.1,.11,.12,.13].forEach((x,i)=>result=slow.update({x,y:.2,z:0},i*200));if(result)dispatchGestureAction(result,handlers);assert.equal(result,null);assert.equal(changes,0);});

