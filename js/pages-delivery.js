// Used only by Pages. The build provides a manifest of immutable byte ranges.
// Keep successful downloads across preview, export and camera restarts.
// A quick gift carries a pristine build shell, not a snapshot of the live
// editor. Only fixed, public runtime assets are resolved against its origin.
const origin = globalThis.document?.querySelector('meta[name="tree-origin"]')?.content;
function resource(path) {
    return origin ? new URL(path,decodeURIComponent(origin)).href : path;
}
const pending = new Map();
const saved = new Map();
const queue = [];
let running = 0;
const limit = navigator.connection?.effectiveType==='3g' ? 4 : 6;
function pump() {
    while (running < limit && queue.length) {
        const {hash,resolve,reject}=queue.shift();
        running++;
        download(hash).then(resolve,reject).finally(()=>{
            running--;
            pending.delete(hash);
            pump();
        });
    }
}
async function download(hash) {
    for(let attempt=0;attempt<3;attempt++){
        const controller=new AbortController();
        let timer;
        const resetTimeout=()=>{
            clearTimeout(timer);
            timer=setTimeout(()=>controller.abort(),45000);
        };
        resetTimeout();
        try {
            const response=await fetch(resource('./assets/'+hash+'.bin'),{
                cache:attempt?'reload':'force-cache',signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'
            });
            if(!response.ok)throw Error('Resource HTTP '+response.status);
            // On a congested connection a healthy stream can take more than
            // 30 s. Restart only when it stops delivering data.
            const reader=response.body.getReader();
            const chunks=[];
            for(;;){
                const {done,value}=await reader.read();
                if(done)break;
                resetTimeout();
                chunks.push(value);
            }
            const bytes=new Uint8Array(await new Blob(chunks).arrayBuffer());
            const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
            const hex=Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('');
            if(hex!==hash)throw Error('Resource checksum mismatch');
            saved.set(hash,bytes);
            return bytes;
        }catch(error){
            if(attempt===2)throw error;
        }finally{clearTimeout(timer);}
    }
}
function piece(hash) {
    if(saved.has(hash))return Promise.resolve(saved.get(hash));
    if(!pending.has(hash)){
        pending.set(hash,new Promise((resolve,reject)=>queue.push({hash,resolve,reject})));
        pump();
    }
    return pending.get(hash);
}
async function load(keys,progress=()=>{}) {
    const total=keys.reduce((n,k)=>n+manifest[k].size,0);
    let done=0;
    progress(0);
    const groups=keys.map(async key=>{
        const parts=await Promise.all(manifest[key].hashes.map(async hash=>{
            const bytes=await piece(hash);
            done+=bytes.length;
            progress(Math.floor(done*100/total));
            return bytes;
        }));
        return [key,new Blob(parts)];
    });
    try {
        return Object.fromEntries(await Promise.all(groups));
    } finally {
        // Late completions must not overwrite a failure or another export.
        progress=()=>{};
    }
}
async function inflate(blob){
    const stream=blob.stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream);
}
function base64(blob){
    return new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.onerror=()=>reject(reader.error);
        reader.readAsDataURL(blob);
    });
}
const common=['vision-module','simd-loader','simd-wasm','hand-model'];
function giftKeys(custom){
    return [...common,'scalar-loader','scalar-wasm','shell',...(custom?[]:['default-score'])];
}
function cameraKeys(){
    // SIMD validation is local and doesn't start the camera.
    const simd=WebAssembly.validate(Uint8Array.from([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]));
    const prefix=simd?'simd':'scalar';
    return ['vision-module',prefix+'-loader',prefix+'-wasm','hand-model'];
}
export const delivery={
    resource,
    quick(){
        const root=encodeURIComponent(new URL('./',location.href).href);
        const header=layout.replace('</head>','<meta name="tree-origin" content="'+root+'"><meta name="referrer" content="no-referrer"></head>');
        return header+'<script type="module" id="pages-app">'+document.getElementById('pages-app').textContent+'</script></body></html>';
    },
    prepareHands(intent=false){
        if(!globalThis.DecompressionStream || !globalThis.crypto?.subtle)return;
        const net=navigator.connection;
        if(!intent && (document.hidden || net?.saveData || /2g|3g/.test(net?.effectiveType)))return;
        load(cameraKeys()).catch(()=>{});
    },
    size(custom){return templateBytes-(custom?Math.ceil(manifest['default-score'].size/3)*4:0);},
    warm(custom){
        if(!navigator.connection?.saveData)load(giftKeys(custom)).catch(()=>{});
    },
    async hands(progress){
        const keys=cameraKeys();
        const blobs=await load(keys,progress);
        const [script,loader,binary,modelAssetBuffer]=await Promise.all(keys.map(async key=>
            new Uint8Array(await (await inflate(blobs[key])).arrayBuffer())));
        return {script,assets:{loader,binary,baseOptions:{modelAssetBuffer}}};
    },
    async template(custom,progress){
        const files=await load(giftKeys(custom),progress);
        const shell=await (await inflate(files.shell)).text();
        const tags=[];
        for(const key of order){
            const content=files[key]?await base64(files[key]):'';
            const prefix=key==='default-score'?'data:audio/mpeg;base64,':'';
            tags.push('<script type="application/octet-stream" id="'+key+'">'+prefix+content+'</script>');
        }
        return shell.replace('<!--PACKED_MEDIA-->',()=>tags.join('\n'));
    }
};
