import assert from 'node:assert/strict';
import {prepareMusic,preparePhoto,MediaError} from '../js/packing.js';

// The browser tests cover real media decoding. Here we isolate policy and byte round trips.
globalThis.Audio=class {
    set src(url){queueMicrotask(()=>this.onloadeddata());}
    removeAttribute(){}
    load(){}
};
globalThis.Image=class {
    naturalWidth=1280;
    naturalHeight=720;
    async decode(){}
};
let size;
globalThis.document={createElement:()=>({
    getContext:()=>({drawImage(){}}),
    toBlob(done){size=this.width;done(new Blob(['small']));}
})};
const sample=new Blob([new Uint8Array(500000)],{type:'audio/wav'});
const track={name:'test.wav',blob:sample};
assert.equal((await prepareMusic(track,'full')).blob,sample);
const compressed=await prepareMusic(track,'auto');
assert.equal(compressed.compressed,true);
const stream=compressed.blob.stream().pipeThrough(new DecompressionStream('gzip'));
assert.deepEqual(await new Response(stream).arrayBuffer(),await sample.arrayBuffer());
assert.equal(await preparePhoto(sample,'full',1),sample);
assert.ok((await preparePhoto(sample,'small',1)).size<sample.size);
assert.equal(size,850);
assert.ok((await preparePhoto(sample,'auto',1)).size<sample.size);
assert.equal(size,1152);
globalThis.Image=class {async decode(){throw new Error('unreadable');}};
await assert.rejects(preparePhoto(sample,'full',2),MediaError);
globalThis.Audio=class {
    set src(url){queueMicrotask(()=>this.onerror());}
    removeAttribute(){}
    load(){}
};
await assert.rejects(prepareMusic(track,'auto'),MediaError);
console.log('PASS packing sizes, lossless audio and media error handling');

const {checksum,readGift}=await import('../js/integrity.js');
const data=JSON.stringify({body:'冬夜 🎄',photos:['data:image/png;base64,AAAA'],notes:[{}]});
assert.equal(readGift(data,checksum(data)).body,'冬夜 🎄');
assert.equal(readGift('null',null),null);
for(const bad of [data.slice(0,-2),data.replace('冬','春'),data.replace('AAAA','ABAA'),'null']){
    assert.throws(()=>readGift(bad,checksum(data)),/GIFT_DAMAGED/);
}
console.log('PASS letter, media and incomplete gift checks');
