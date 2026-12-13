const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const site = __dirname;
const build = path.join(site,'.build');
const esbuild = process.env.ESBUILD_BINARY_PATH || path.join(site,'node_modules','esbuild','bin','esbuild');
const output = path.join(site,'ChristmasTree.html');
function bundleAssets(args) {
    if (process.env.ESBUILD_BINARY_PATH) execFileSync(esbuild,args,{stdio:'inherit'});
    else {
        const bin=path.join(site,'node_modules','@esbuild',process.platform+'-'+process.arch,process.platform==='win32'?'esbuild.exe':'bin/esbuild');
        if(fs.existsSync(bin)) execFileSync(bin,args,{stdio:'inherit'});
        else execFileSync(process.execPath,[esbuild,...args],{stdio:'inherit'});
    }
}
fs.mkdirSync(build, { recursive: true });
fs.cpSync(path.join(site, 'js'), path.join(build, 'js'), { recursive: true });

const gestures = path.join(build, 'js/gestures.js');
const source = fs.readFileSync(gestures, 'utf8');
const start = source.indexOf('async function createDetector()');
const end = source.indexOf('// One frame in flight', start);
if (start < 0 || end < 0) throw new Error('Cannot locate MediaPipe initializer.');

const init = `async function getEmbeddedBytes(name) {
    const element = document.getElementById(name);
    const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(element.textContent) :
        Uint8Array.from(atob(element.textContent), c=>c.charCodeAt(0));
    if(!globalThis.DecompressionStream)throw new Error('手势功能需要支持 gzip 解压的浏览器');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function createDetector() {
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
    const variant = await FilesetResolver.isSimdSupported() ? 'simd' : 'scalar';
    const wasmLoaderPath = URL.createObjectURL(new Blob([await getEmbeddedBytes(variant + '-loader')], {
        type: 'text/javascript'
    }));
    const wasmBinaryPath = URL.createObjectURL(new Blob([await getEmbeddedBytes(variant + '-wasm')], {
        type: 'application/wasm'
    }));
    const vision = { wasmLoaderPath, wasmBinaryPath };
    const modelAssetBuffer = await getEmbeddedBytes('hand-model');
    const options = { runningMode: 'VIDEO', numHands: 2 };
    try {
        try {
            return await HandLandmarker.createFromOptions(vision, {
                ...options, baseOptions: { modelAssetBuffer, delegate: 'GPU' },
            });
        } catch {
            return await HandLandmarker.createFromOptions(vision, {
                ...options, baseOptions: { modelAssetBuffer },
            });
        }
    } finally {
        URL.revokeObjectURL(wasmLoaderPath);
        URL.revokeObjectURL(wasmBinaryPath);
    }
}

`;
const adapted = (source.slice(0, start) + init + source.slice(end))
    .replace(/^const (WASM|MODEL)_PATH = .*;\r?\n/gm, '');
fs.writeFileSync(gestures, adapted);

const photos = path.join(build, 'js/photos.js');
fs.writeFileSync(photos, fs.readFileSync(photos, 'utf8').replace('const local = await readManifest();', 'const local = [];'));

const baseUrl = path.join(site, 'vendor').replaceAll('\\', '/');
const config = path.join(build, 'tsconfig.json');
fs.writeFileSync(config, JSON.stringify({
    compilerOptions: {
        baseUrl,
        paths: {
            'three': ['three/three.module.js'],
            'three/addons/*': ['three/addons/*'],
            '@mediapipe/tasks-vision': ['vision/vision_bundle.mjs'],
        },
    },
}));
fs.writeFileSync(path.join(build, 'entry.js'), `import('./js/main.js').catch((error) => {
    console.error(error);
    document.querySelector('.spinner').hidden = true;
    document.getElementById('loader-text').textContent = error.message==='GIFT_DAMAGED'?'礼物内容不完整，请重新下载或请对方重新导出。':'无法启动 3D 场景，请用启用 WebGL 的 Chrome 或 Edge 打开。';
});
`);
const bundle = path.join(build, 'app.js');
bundleAssets([
    path.join(build, 'entry.js'), '--bundle', '--format=esm', '--target=es2022', '--minify',
    '--legal-comments=inline', '--supported:inline-script=true',
    '--tsconfig=' + config, '--outfile=' + bundle,
]);

const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
const startScript = html.indexOf('  <script type="module">');
if (startScript < 0) throw new Error('Cannot locate HTML entry point.');
const css = ['css/style.css', 'css/experience.css', 'css/phone.css'].map((name) => fs.readFileSync(path.join(site, name), 'utf8')).join('\n');
const head = html.slice(0, startScript)
    .replace(/<link rel="stylesheet"[^>]+>\s*/g, '')
    .replace(/<script type="importmap">[\s\S]*?<\/script>/, '<style>\n' + css + '\n</style>');
const assets = [
    ['vision-module', 'vision_bundle.mjs'],
    ['simd-loader', 'wasm/vision_wasm_internal.js'],
    ['simd-wasm', 'wasm/vision_wasm_internal.wasm'],
    ['scalar-loader', 'wasm/vision_wasm_nosimd_internal.js'],
    ['scalar-wasm', 'wasm/vision_wasm_nosimd_internal.wasm'],
    ['hand-model', 'hand_landmarker.task'],
];
const visionPath = path.join(site, 'vendor/vision');
bundleAssets([path.join(visionPath,'vision_bundle.mjs'), '--format=iife', '--global-name=TreeVision',
    '--outfile=' + path.join(build,'vision-worker.js')]);
const embedded = assets.map(([id, filename]) => {
    const file = id === 'vision-module' ? path.join(build,'vision-worker.js') : path.join(visionPath,filename);
    const base64 = require('node:zlib').gzipSync(fs.readFileSync(file),{level:9}).toString('base64');
    return `<script type="application/octet-stream" id="${id}">${base64}</script>`;
});
const score = fs.readFileSync(path.join(site,'audio/default.mp3')).toString('base64');
embedded.push('<script type="application/octet-stream" id="default-score">data:audio/mpeg;base64,' + score + '</script>');
const licenses = ['LICENSE', 'vendor/three/LICENSE', 'vendor/vision/LICENSE']
    .map((name) => fs.readFileSync(path.join(site, name), 'utf8')).join('\n\n');
const code = fs.readFileSync(bundle, 'utf8');
if (/<\/script/i.test(code)) throw new Error('Unsafe embedded script terminator.');
fs.writeFileSync(output, [
    head.replace('<body>', '<body><script>document.addEventListener("DOMContentLoaded",()=>{if(!document.getElementById("tree-complete")){document.body.textContent="文件没有下载完整，请重新下载后打开。";document.body.style.cssText="display:grid;place-items:center;height:100vh;background:#091d28;color:#ffe7ba;text-align:center;padding:22px;box-sizing:border-box"}})</script>'), ...embedded,
    '<!-- Sources: Timo8848/gesture-Christmas_tree-3d_with_photo; Three.js; Google MediaPipe.\n' + licenses + '\n-->',
    '<script type="module">', code, '</script>', '<span hidden id="tree-complete"></span>', '</body>', '</html>',
].join('\n'));
console.log(output, fs.statSync(output).size);

// Pages needs the scene immediately, but the offline gift, player and camera
// are independent requests. Reuse the same entry, CSS and empty photo list.
const pages = path.join(build, 'pages');
fs.mkdirSync(pages, {recursive:true});
// Publish the same gzip bytes that the standalone build embeds. One download
// can then serve both hand tracking and the fully offline recipient.
const manifest = {};
const partsDir = path.join(pages,'assets');
fs.mkdirSync(partsDir,{recursive:true});
function splitAsset(name, bytes) {
    const hashes = [];
    const chunkSize = 768 * 1024;
    for(let i=0;i<bytes.length;i+=chunkSize){
        const chunk = bytes.subarray(i,i+chunkSize);
        const hash = require('node:crypto').createHash('sha256').update(chunk).digest('hex');
        fs.writeFileSync(path.join(partsDir,hash+'.bin'),chunk);
        hashes.push(hash);
    }
    manifest[name]={hashes,size:bytes.length};
}
const order = assets.map(([id])=>id).concat('default-score');
for(const [i,[id]] of assets.entries()){
    const data = embedded[i].split('>')[1].split('<')[0];
    splitAsset(id,Buffer.from(data,'base64'));
}
splitAsset('default-score',Buffer.from(score,'base64'));
const offline = fs.readFileSync(output,'utf8');
const shell = offline.replace(embedded.join('\n'),'<!--PACKED_MEDIA-->');
if(shell===offline)throw Error('Missing offline media block');
splitAsset('shell',require('node:zlib').gzipSync(shell,{level:9}));
const webHead = head.replace('<p id="gift-contents">', [
    '<label>礼物版本<select id="gift-version">',
    '<option value="fast">快速版 · 默认配乐与手势需联网</option>',
    '<option value="offline">完整离线版 · 所有内容随信保存</option>',
    '</select></label><p id="gift-contents">'
].join(''));
const delivery = fs.readFileSync(path.join(site,'js/pages-delivery.js'),'utf8');
fs.writeFileSync(path.join(build,'js/delivery.js'),
    'const layout='+JSON.stringify(webHead)+',manifest='+JSON.stringify(manifest)+',order='+JSON.stringify(order)+
    ',templateBytes='+Buffer.byteLength(offline)+';\n'+delivery);
const webGestures = source
    .replaceAll("new URL('../vendor/vision/", "new URL('./vendor/vision/")
    .replaceAll('import.meta.url', 'location.href')
    .replaceAll("import('@mediapipe/tasks-vision')", "import(new URL('./vendor/vision/vision_bundle.mjs',location.href).href)");
fs.writeFileSync(gestures, webGestures);
const webBundle = path.join(build,'web.js');
bundleAssets([
    path.join(build,'entry.js'), '--bundle', '--format=esm', '--target=es2022', '--minify',
    '--legal-comments=inline', '--supported:inline-script=true',
    '--tsconfig=' + config, '--outfile=' + webBundle,
]);
const webCode = fs.readFileSync(webBundle,'utf8');
if (/<\/script/i.test(webCode)) throw new Error('Unsafe web script terminator.');
const home = [webHead, '<script type="module" id="pages-app">', webCode, '</script></body></html>'].join('\n');
fs.writeFileSync(path.join(pages,'index.html'), home);
// Explicit allowlist: never copy local albums, drafts, or exported gifts.
const files = [
    'ChristmasTree.html','audio/default.mp3','NOTICE.md','LICENSE',
    'vendor/three/LICENSE','vendor/vision/LICENSE',
    ...assets.map(([,file]) => 'vendor/vision/' + file),
];
for (const file of files) {
    const dest = path.join(pages, file);
    fs.mkdirSync(path.dirname(dest), {recursive:true});
    fs.copyFileSync(path.join(site,file), dest);
}
console.log('Pages entry:', Buffer.byteLength(home), 'bytes');
