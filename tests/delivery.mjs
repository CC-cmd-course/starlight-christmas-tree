// Exercise the actual Pages adapter without external network or browser access.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

if(!fs.existsSync('.build/pages/index.html'))process.exit(0);
const {delivery}=await import('../.build/js/delivery.js');
const requests=new Map();
let damaged=true;
globalThis.fetch=async url=>{
    assert.match(url,/^\.\/assets\/[a-f0-9]{64}\.bin$/);
    requests.set(url,(requests.get(url)||0)+1);
    if(damaged){damaged=false;return new Response('incomplete');}
    return new Response(fs.readFileSync(path.join('.build/pages',url)));
};
globalThis.FileReader=class {
    async readAsDataURL(blob){
        this.result='data:;base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');
        this.onload();
    }
};
const [hands,custom]=await Promise.all([delivery.hands(),delivery.template(true)]);
assert(Buffer.from(hands.assets.baseOptions.modelAssetBuffer).equals(fs.readFileSync('vendor/vision/hand_landmarker.task')));
assert(custom.includes('data:audio/mpeg;base64,</script>'));
assert.equal([...requests.values()].reduce((n,x)=>n+x-1,0),1,'only damaged chunk should retry');
const count=requests.size;
const full=await delivery.template(false);
assert(requests.size>count,'custom soundtrack must skip bundled song');
assert(full===fs.readFileSync('ChristmasTree.html','utf8'),'template reconstruction changed bytes');
const total=[...requests.values()].reduce((n,x)=>n+x,0);
await delivery.hands();
assert.equal([...requests.values()].reduce((n,x)=>n+x,0),total,'cached camera assets downloaded again');
console.log('PASS concurrent delivery, checksum retry, cache and exact offline reconstruction');
