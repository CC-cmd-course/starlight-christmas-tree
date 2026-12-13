const fs = require('node:fs');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
for(const file of ['index.html','ChristmasTree.html']){
    const html=fs.readFileSync(file,'utf8');
    const invite=html.split('<aside id="after-film"')[1]?.split('</aside>')[0];
    assert(!html.includes('id="gift-version"') && !html.includes('快速导出'));
    assert(invite?.includes('id="after-camera"') && invite.includes('id="after-close"') && invite.match(/<button /g).length===2,'unexpected closing actions');
    assert(!html.includes('data-mobile="true"'),'fixed mobile layout');
    assert(html.includes('<script id="gift-data" type="application/json">null</script>'),file+' contains a gift or lacks the template');
    assert(!/(?:[A-Z]:[\\/](?:Users|Codex)[\\/]|file:\/\/\/|\/Users\/[^/]+\/)/i.test(html),'personal path');
}
assert.deepEqual(JSON.parse(fs.readFileSync('images/manifest.json','utf8')),[]);
assert.deepEqual(fs.readdirSync('images'),['manifest.json']);
assert.equal(crypto.createHash('sha256').update(fs.readFileSync('vendor/vision/hand_landmarker.task')).digest('hex'),'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1');
console.log('PASS clean templates, sample folder and model checksum');

const offline=fs.readFileSync('ChristmasTree.html','utf8');
const score=offline.split('id="default-score">data:audio/mpeg;base64,')[1]?.split('<')[0];
assert(score && Buffer.from(score,'base64').equals(fs.readFileSync('audio/default.mp3')),'incorrect MP3');
assert(Buffer.byteLength(offline)-score.length<20_000_000,'offline template excluding audio exceeds 20 MB');
for(const [id,path] of Object.entries({
    'vision-module':null,
    'simd-loader':'wasm/vision_wasm_internal.js',
    'simd-wasm':'wasm/vision_wasm_internal.wasm',
    'scalar-loader':'wasm/vision_wasm_nosimd_internal.js',
    'scalar-wasm':'wasm/vision_wasm_nosimd_internal.wasm',
    'hand-model':'hand_landmarker.task'
})){
    const data=offline.split('id="'+id+'">')[1]?.split('<')[0];
    assert(data,'missing '+id);
    const bytes=require('node:zlib').gunzipSync(Buffer.from(data,'base64'));
    if(path)assert(bytes.equals(fs.readFileSync('vendor/vision/'+path)),id+' mismatch');
    else assert(bytes.includes('TreeVision'),'missing worker bundle');
}
console.log('PASS offline asset integrity and size');

const path = require('node:path');
const pages = path.join('.build','pages');
if (fs.existsSync(pages)) {
    const home = fs.readFileSync(path.join(pages,'index.html'),'utf8');
    assert(!/gift-version|tree-origin|快速导出|快速版/.test(home),'unexpected online gift mode');
    assert(Buffer.byteLength(home)<1_000_000,'Pages entry exceeds 1 MB');
    assert(home.includes('<script id="gift-data" type="application/json">null</script>'));
    assert(!home.includes('id="default-score">data:') && !/<script type="application\/octet-stream" id="[^"]+">[A-Za-z0-9+/]{128}/.test(home));
    assert(!home.includes('@mediapipe/tasks-vision') && !home.includes('../vendor/vision/'));
    for(const file of ['ChristmasTree.html','audio/default.mp3','vendor/vision/vision_bundle.mjs',
        'vendor/vision/hand_landmarker.task',...fs.readdirSync('vendor/vision/wasm').map(f=>'vendor/vision/wasm/'+f)]){
        assert(fs.readFileSync(path.join(pages,file)).equals(fs.readFileSync(file)),file+' changed in Pages build');
    }
    console.log('PASS lightweight Pages entry and on-demand resources');
}
