const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = name => fs.readFileSync('js/' + name + '.js', 'utf8');
const gestures = read('gestures');
const main = read('main');
let now = 0;
const context = vm.createContext({
    performance: { now: () => now }, setStatus() {}, setDebug() {},
    particleSystem: [{ type: 'PHOTO', mesh: {} }], mainGroup: { rotation: {} },
});
vm.runInContext(read('config').replaceAll('export ', '') +
    gestures.slice(gestures.indexOf('const MODE_LABEL'),gestures.indexOf('export async function initGestures')) +
    gestures.slice(gestures.indexOf('function processGestures')) +
    main.slice(main.indexOf('let handAnchor'),main.lastIndexOf('boot();')) +
    'function clearAim(){ STATE.hand.aiming=false } function aimPhoto(){return particleSystem[0].mesh} this.api = {STATE,processGestures,updateRotation}', context);
const {STATE, processGestures, updateRotation} = context.api;
function frame(pose, x = 0.5, delay = 40, clipped = []) {
    now += delay;
    const lm = Array.from({length:21}, () => ({x, y:0.52}));
    lm[0].y = 0.7;
    for (const i of [8,12,16,20]) lm[i].y = pose === 'fist' ? 0.54 : 0.32;
    lm[4] = {x: x + (pose === 'pinch' ? 0.01 : 0.12), y:0.32};
    if (pose === 'relaxed' || pose === 'jitter' || pose === 'release') {
        for (const i of [12,16,20]) lm[i].y = 0.54;
        lm[8].y = lm[4].y = 0.42;
        lm[4].x = x + (pose === 'release' ? 0.093 : pose === 'jitter' ? 0.087 : 0.069);
    }
    for (const index of clipped) lm[index].y = -0.02;
    const old = STATE.mode;
    processGestures({ landmarks: pose ? [lm] : [] });
    updateRotation(0.04);
    if (old !== STATE.mode) changes.push(STATE.mode);
}
function hold(pose,count,x) {
    for(let i=0;i<count;i++) frame(pose,x);
}
const changes = [];
hold('open',7);
hold('open',12,0.6);
const session = STATE.hand.session;
for (const clipped of [[20], [0], [8,12,16,20], [4,5,9]]) {
    const start = STATE.rotation.y;
    for (let i=0;i<10;i++) frame('open',0.6 + i * 0.018,40,clipped);
    assert.equal(STATE.hand.session,session);
    assert.ok(Math.abs(STATE.rotation.y-start)>0.25);
    hold('open',10,0.6);
}
for (let i=0;i<10;i++) frame('pinch',0.6,40,[4,8]);
assert.equal(STATE.mode,'SCATTER');
const before = STATE.rotation.y;
hold('fist',8,0.99);
hold(null,10);
assert.equal(STATE.rotation.y,before);
frame('pinch',0.23);
assert.equal(STATE.rotation.y,before);
for(let i=0;i<10;i++){
    hold('fist',3,0.23);
    frame(null);
    hold('pinch',4,0.25);
    frame('open',0.03);
}
hold('open',18,0.25);
hold('fist',3,0.25);
frame('fist',0.25,500);
hold('open',14,0.25);
assert.deepEqual(changes,['SCATTER']);
hold('pinch',7,0.25);
const photo = STATE.focusTarget;
hold(null,4);
hold('open',6);
hold('pinch',12);
assert.equal(STATE.focusTarget,photo);
hold('fist',8);
assert.deepEqual(changes,['SCATTER','FOCUS','TREE']);
for (let i=0;i<20;i++) frame('open',0.5,40,[20]);
assert.equal(STATE.mode,'SCATTER');
console.log('PASS: edge, 10 interrupted returns, rotation continuity, long frame gap, photo preserved, deliberate switches');
hold('open',12);
frame('relaxed');
frame('jitter');
frame('relaxed');
assert.equal(STATE.mode,'FOCUS','relaxed pinch with one noisy frame');
hold('relaxed',18);
assert.equal(STATE.mode,'FOCUS','holding pinch should not be treated as fist');
hold('open',16);
assert.equal(STATE.mode,'SCATTER');
for (let i=0;i<4;i++) frame('pinch',0.5,40,[12,16,20]);
assert.equal(STATE.mode,'FOCUS','only index and thumb visible');
console.log('PASS: relaxed pinch, jitter, holding pose, cropped fingers');

context.particleSystem.push({type:'PHOTO',mesh:{}});
hold('pinch',14);
frame('open',.59);
frame('open',.7);
assert.equal(STATE.focusTarget,context.particleSystem[1].mesh);
hold('open',5,.7);
assert.equal(STATE.mode,'FOCUS');
let distance=56;
context.controls={minDistance:15,maxDistance:120,getDistance:()=>distance};
context.camera={position:{sub(){return this},multiplyScalar(k){distance*=k;return this},add(){}}};
const hand=x=>Array.from({length:21},()=>({x,y:.4}));
processGestures({landmarks:[hand(.3),hand(.7)]});
processGestures({landmarks:[hand(.2),hand(.8)]});
processGestures({landmarks:[hand(.43),hand(.57)]});
assert.equal(distance,56,'moving two hands must not change the camera distance');
assert.match(read('scene'),/controls\.enableZoom\s*=\s*false/);
assert.equal(STATE.mode,'FOCUS');
console.log('PASS photo swipe, fixed camera distance and mode retention');

let pulses=0;
context.window={dispatchEvent(){pulses++;}};
context.Event=class{};
function half(x){
    const lm=hand(x);
    lm[8]={x:.5,y:.31};lm[4]={x:.5,y:.55};return lm;
}
for(let i=0;i<16;i++){now+=40;processGestures({landmarks:[half(.36),half(.64)]});}
assert.equal(pulses,0,'two hands must not trigger an effect');
assert.equal(STATE.mode,'FOCUS');
console.log('PASS second hand preserves the selected photo without triggering effects');

hold('pinch',14);
assert.equal(STATE.mode,'FOCUS');
frame('release');
frame('pinch');
assert.equal(STATE.mode,'FOCUS','one noisy frame must not drop the photo');
for(let i=0;i<6;i++)frame('release',.5,40,[4]);
assert.equal(STATE.mode,'FOCUS','losing the thumb is not a release');
for(let i=0;i<3;i++)frame('release',.5,40,[12,16,20]);
assert.equal(STATE.mode,'SCATTER','two visible fingertips are enough to release');
assert.equal(STATE.focusTarget,null);
hold('pinch',5);
assert.equal(STATE.mode,'FOCUS');
hold('release',3);
assert.equal(STATE.mode,'SCATTER','release immediately after a successful pinch');
hold('pinch',5);
hold(null,3);
hold('release',5);
assert.equal(STATE.mode,'FOCUS','reentry guard remains active');
hold('release',8);
assert.equal(STATE.mode,'SCATTER');
console.log('PASS fast two-finger release, jitter, cropped palm and tracking recovery');

hold('pinch',12);
frame('open',.59);
frame('open',.7);
hold('open',5,.7);
assert.equal(STATE.mode,'FOCUS','finishing the swipe should not drop the new photo');
hold('release',5,.7);
assert.equal(STATE.mode,'SCATTER','release must not wait for the repeat-swipe lock');
console.log('PASS release after a swipe');
