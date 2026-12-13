/**
 * 照片：加载、做成金框拍立得、沿树身螺旋排布。
 */
import * as THREE from 'three';
import { CONFIG, STATE } from './config.js';
import { mainGroup } from './scene.js';
import { Particle, particleSystem } from './particle.js';
import { createPlaceholderTexture } from './utils.js';
import { gift, decodeMedia } from './gift.js';

/**
 * 黄金角。照片沿螺旋排布时只按高度算角度会退化：
 * 当照片数正好是 loops 的倍数（例如 3 张 / 3 圈），每张相差整圈，
 * 结果所有照片叠在同一条竖线上。叠加黄金角可以保证任意数量都均匀散开。
 */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const photoMeshGroup = new THREE.Group();
const textureLoader = new THREE.TextureLoader();

// 框体几何/材质共享，每张照片只新建一个平面
const FRAME_GEO = new THREE.BoxGeometry(1.4, 1.4, 0.05);
const FRAME_MAT = new THREE.MeshBasicMaterial({
    color: 0xc6ad81, toneMapped: false, fog: false,
});

// A single line strip per print forms the suspension and its eyelet.
const threadMaterial=new THREE.LineBasicMaterial({color:0xe9c987,toneMapped:false,transparent:true,opacity:.84,fog:false});
function makeHanger(){
    const geometry=new THREE.BufferGeometry();
    const points=new THREE.BufferAttribute(new Float32Array(21*3),3);
    geometry.setAttribute('position',points);
    const wire=new THREE.Line(geometry,threadMaterial);
    wire.frustumCulled=false;
    wire.layers.set(1);
    wire.renderOrder=1;
    return wire;
}

let layoutQueued = false;
let importing = false;
let showingSamples = false;

export function initPhotos() {
    mainGroup.add(photoMeshGroup);
    const frame = document.getElementById('frame');
    try { frame.value = gift?.frame || localStorage.getItem('tree-frame') || 'gold'; } catch {}
    frame.onchange = () => {
        if (!gift) try {localStorage.setItem('tree-frame',frame.value);} catch {}
        photoMeshGroup.children.forEach(styleFrame);
    };

}

export function photoCount() {
    return photoMeshGroup.children.length;
}

/**
 * 启动时加载照片。
 *
 * 旧版本会盲扫 `./images/(1..200).jpg`，失败再试 `.png` —— 每次打开页面最多
 * 400 个 404，控制台和 Network 面板直接被刷满。现在改成读一个可选的
 * manifest.json：文件不存在就静默回退到示例图。
 */
export async function loadInitialPhotos() {
    const picker = document.getElementById('file-input');
    picker.disabled = true;
    if (gift) {
        document.getElementById('album-btn').onclick = () => album.showModal();
        document.getElementById('close-album').onclick = () => album.close();
        STATE.loadingAlbum=true;
        let skipped=0;
        try{
            for(const [i,data] of gift.photos.entries()){
                try{
                    const blob=decodeMedia(data);
                    gift.photos[i]=null;
                    await displayPhoto(blob,null,null,gift.notes?.[i],gift.photos.length);
                }catch{skipped++;}
                if(i%4===3)await new Promise(resolve=>setTimeout(resolve,0));
            }
        }finally{STATE.loadingAlbum=false;}
        if(skipped)document.querySelector('#album > p').textContent=skipped+' 张照片未能读取，请尝试重新下载礼物。';
        if (!photoCount()) showSamples();
        return;
    }
    setupAlbum();
    try {
        database = await openAlbum();
        const records = await transaction('readonly', store => store.getAll());
        records.sort((a,b)=>(a.rank??a.id)-(b.rank??b.id));
        for (const record of records) {
            try {
                await displayPhoto(record.blob, record.id,null,record,records.length);
            } catch { notify('部分照片读取失败'); }
        }
    } catch { notify('浏览器存储不可用，照片仅本次可见'); }
    const local = await readManifest();

    if (local.length) {
        await Promise.all(local.map((name) => loadPhoto(`./images/${name}`)));
    }

    picker.disabled = false;
    // 一张都没加载成功（离线、或者外链图床挂了）就用本地生成的占位图兜底
    if (photoCount() === 0 && !importing) {
        showSamples();
    }
}

async function readManifest() {
    try {
        const res = await fetch(CONFIG.preload.manifest, { cache: 'no-cache' });
        if (!res.ok) return [];
        const list = await res.json();
        return Array.isArray(list) ? list.filter((n) => typeof n === 'string') : [];
    } catch {
        // 没有 manifest 是完全正常的情况，不值得打扰用户
        return [];
    }
}

/** 加载一张图；无论成功失败都 resolve，这样调用方可以等「全部尝试完毕」。 */
function loadPhoto(url) {
    return new Promise((resolve) => {
        textureLoader.load(
            url,
            (texture) => {
                texture.colorSpace = THREE.SRGBColorSpace;
                addPhotoToScene(texture);
                resolve(true);
            },
            undefined,
            () => {
                console.warn(`[tree] 照片加载失败：${url}`);
                resolve(false);
            }
        );
    });
}

export function addPhotoToScene(texture) {
    if (photoCount() >= CONFIG.photos.maxCount) {
        texture.dispose();
        return false;
    }

    // 按原图比例缩放，长边固定 1.2，避免照片被拉变形
    let width = 1.2;
    let height = 1.2;
    if (texture.image) {
        const aspect = texture.image.width / texture.image.height;
        if (aspect > 1) height = width / aspect;
        else width = height * aspect;
    }

    const frame = new THREE.Mesh(FRAME_GEO, FRAME_MAT);
    frame.scale.set(width / 1.2, height / 1.2, 1);

    const photo = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({
            map: texture, side: THREE.DoubleSide, toneMapped: false, fog: false,
        })
    );
    photo.position.z = 0.04;

    const group = new THREE.Group();
    frame.layers.set(1);
    photo.layers.set(1);
    group.add(frame, photo, makeHanger());
    styleFrame(group);
    group.scale.setScalar(0.8);

    photoMeshGroup.add(group);
    particleSystem.push(new Particle(group, 'PHOTO'));

    queueLayout();
    return true;
}

/**
 * 沿树的锥面把照片排成螺旋。
 * 每加一张就重排一次是 O(n²)，所以合并到下一个微任务里只跑一次。
 */
function queueLayout() {
    if (layoutQueued) return;
    layoutQueued = true;
    queueMicrotask(() => {
        layoutQueued = false;
        updatePhotoLayout();
    });
}

export function updatePhotoLayout() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    if (!photos.length) return;

    const fullH = CONFIG.particles.treeHeight;
    const h = fullH * 0.9;
    const stepY = h / photos.length;

    photos.forEach((p, i) => {
        const y = -h / 2 + stepY * i + stepY / 2;
        const normalizedH = (y + fullH / 2) / fullH;

        // 比树身半径再外扩 3，让照片浮在装饰物外面
        const r = Math.max(CONFIG.particles.treeRadius * (1.0 - normalizedH), 1.0) + 1.95;
        const angle = normalizedH * Math.PI * 2 * CONFIG.photos.loops + i * GOLDEN_ANGLE;

        p.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    });
}

let database;
const album = document.getElementById('album');
const gallery = document.getElementById('thumbnails');
const picker = document.getElementById('file-input');

function openAlbum() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('starlight-album:' + location.pathname, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('photos', { keyPath: 'id', autoIncrement: true });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function transaction(mode, operation) {
    return new Promise((resolve, reject) => {
        const tx = database.transaction('photos', mode);
        const request = operation(tx.objectStore('photos'));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
    });
}

function notify(message) {
    document.getElementById('photo-status').textContent = message;
    document.getElementById('album-message').textContent = message;
}

function setupAlbum() {
    document.getElementById('album-btn').onclick = () => album.showModal();
    document.getElementById('close-album').onclick = () => album.close();
    document.getElementById('pick-more').onclick = () => picker.click();
    const hint = document.getElementById('drop-hint');
    window.addEventListener('dragover', event => {
        event.preventDefault();
        if (event.dataTransfer.types.includes('Files')) hint.hidden = false;
    });
    window.addEventListener('dragleave', event => {
        if (!event.relatedTarget) hint.hidden = true;
    });
    window.addEventListener('drop', event => {
        event.preventDefault();
        hint.hidden = true;
        importFiles([...event.dataTransfer.files]);
    });
    window.addEventListener('paste', event => {
        if (event.clipboardData.files.length) importFiles([...event.clipboardData.files]);
    });
}

export function handleImageUpload(event) {
    const files = [...event.currentTarget.files];
    event.currentTarget.value = '';
    return importFiles(files);
}

async function importFiles(files) {
    if (!files.length) return;
    if (picker.disabled || importing) return notify('正在读取照片，请稍后再添加');
    const room = CONFIG.photos.maxCount - (showingSamples ? 0 : photoCount());
    if (!room) return notify('相册已满，请先移除部分照片');
    importing = true;
    picker.disabled = true;
    let added = 0;
    let temporary = 0;
    try {
        for (const file of files) {
            if (added >= room) break;
            notify('正在添加第 ' + (added + 1) + ' 张照片');
            try {
                const texture = await makePhotoTexture(file);
                const blob = await new Promise(resolve => texture.image.toBlob(resolve, 'image/webp', 0.91));
                let id;
                if (database && blob) {
                    try { id = await transaction('readwrite', store => store.add({blob})); }
                    catch { id = undefined; }
                }
                if (!id) temporary++;
                await displayPhoto(blob || file, id, texture,{},Math.min(40,files.length+40-room));
                added++;
            } catch (error) { console.warn('图片解码失败', error); }
        }
        const skipped = files.length - added;
        if (!added) notify('无法读取，请选择 JPG、PNG 或 WebP 图片');
        else if (temporary) notify(temporary + ' 张仅本次可见，浏览器无法保存');
        else notify('已挂上 ' + photoCount() + ' 张照片' + (skipped ? ' · 跳过 ' + skipped + ' 张' : ''));
    } finally {
        picker.disabled = false;
        importing = false;
    }
}

const instant = new THREE.MeshBasicMaterial({color:0xfff7e8,toneMapped:false,fog:false});
const glass = new THREE.MeshBasicMaterial({color:0xc6eaff,transparent:true,opacity:.34,toneMapped:false,fog:false,depthWrite:false});
function styleFrame(group){
    const mode=document.getElementById('frame').value;
    const [frame,photo]=group.children;
    const {width,height}=photo.geometry.parameters;
    frame.material=mode==='instant'?instant:mode==='glass'?glass:FRAME_MAT;
    frame.scale.set((width+.12)/1.4,(height+(mode==='instant'?.3:.12))/1.4,1);
    group.userData.frameOffset=mode==='instant'?-.09:0;
    frame.position.y=group.userData.frameOffset;
}
function saveOrder(){
    if (!database || gift) return;
    const tx=database.transaction('photos','readwrite');
    const store=tx.objectStore('photos');
    particleSystem.filter(p=>p.type==='PHOTO').forEach(({mesh},rank)=>{
        const {blob,id,caption,date}=mesh.userData;
        if(id) store.put({id,blob,caption,date,rank});
    });
    tx.onabort=()=>notify('保存顺序失败，仅本次生效');
}
async function displayPhoto(blob, id, texture, note={},total=0) {
    texture ??= await makePhotoTexture(blob);
    // Limit resident textures, never the saved album blob or the exported source.
    const constrained=document.body.classList.contains('phone')||navigator.deviceMemory<=4;
    if(total>=16 && constrained){
        const image=texture.image;
        const ratio=(total>=28?720:900)/Math.max(image.width,image.height);
        if(ratio<1){
            const small=document.createElement('canvas');
            small.width=Math.max(1,Math.round(image.width*ratio));small.height=Math.max(1,Math.round(image.height*ratio));
            small.getContext('2d').drawImage(image,0,0,small.width,small.height);
            texture.image=small;texture.needsUpdate=true;
            image.width=image.height=1;
        }
    }
    if (showingSamples) clearSamplePhotos();
    if (!addPhotoToScene(texture)) return;
    const group = photoMeshGroup.children.at(-1);
    Object.assign(group.userData,{blob,id,date:note.date||'',caption:note.caption||''});
    document.getElementById('memories').hidden=false;
    const item = document.createElement('div');
    const preview = document.createElement('button');
    const image = new Image();
    image.alt = '放大查看照片';
    image.loading='lazy';
    image.src = URL.createObjectURL(blob);
    preview.append(image);
    preview.onclick = () => {
        STATE.focusTarget = group;
        STATE.mode = 'FOCUS';
        album.close();
    };
    const remove = document.createElement('button');
    remove.textContent = '移除';
    remove.onclick = async () => {
        if (!confirm('从这棵圣诞树和本地相册移除这张照片？')) return;
        remove.disabled = true;
        try {
            if (id) await transaction('readwrite', store => store.delete(id));
        } catch {
            remove.disabled = false;
            notify('移除失败，请重试');
            return;
        }
        if (STATE.focusTarget === group) {
            STATE.mode = 'TREE';
            STATE.focusTarget = null;
        }
        const rank=[...gallery.children].indexOf(item);
        const undo=document.getElementById('undo-remove');
        const {date,caption}=group.userData;
        undo.hidden=false;
        undo.onclick=async()=>{
            if(importing||(!showingSamples && photoCount()>=CONFIG.photos.maxCount))return notify('相册正在导入或已满');
            undo.disabled=true;
            try{
                const texture=await makePhotoTexture(blob);
                const restored=database?await transaction('readwrite',store=>store.add({blob,date,caption,rank})):undefined;
                await displayPhoto(blob,restored,texture,{date,caption});
                const newItem=gallery.lastElementChild;
                const at=gallery.children[rank];
                if(at && at!==newItem){
                    newItem.remove();gallery.insertBefore(newItem,at);
                    const moved=particleSystem.pop();
                    const before=particleSystem.filter(p=>p.type==='PHOTO'&&p.mesh.userData.blob)[rank];
                    particleSystem.splice(particleSystem.indexOf(before),0,moved);
                }
                saveOrder();queueLayout();
                undo.hidden=true;undo.onclick=null;
                notify('已恢复照片');
            }catch{notify('恢复失败，请重新添加');}
            finally{undo.disabled=false;}
        };
        removePhoto(particleSystem.findIndex(p => p.mesh === group));
        queueLayout();
        URL.revokeObjectURL(image.src);
        item.remove();
        notify(photoCount() ? '已挂上 ' + photoCount() + ' 张照片' : '相册已清空');
        if (!gallery.children.length) document.getElementById('memories').hidden=true;
        if (!photoCount()) showSamples();
    };
    remove.className='remove-photo';
    item.append(preview);
    if (!gift) {
        for(const [key,label,type] of [['date','拍摄日期','date'],['caption','写一句回忆','text']]){
            const input=document.createElement('input');
            input.type=type;
            input.setAttribute('aria-label',label);
            input.placeholder=label;
            input.maxLength=80;
            input.value=group.userData[key];
            input.oninput=()=>group.userData[key]=input.value;
            input.onchange=saveOrder;
            item.append(input);
        }
        const row=document.createElement('section');
        for(const dir of [-1,1]){
            const btn=document.createElement('button');
            btn.textContent=dir===1?'后移':'前移';
            btn.onclick=()=>{
                const sibling=dir===1?item.nextElementSibling:item.previousElementSibling;
                if(!sibling)return;
                const index=particleSystem.findIndex(p=>p.mesh===group);
                const photos=particleSystem.filter(p=>p.type==='PHOTO' && p.mesh.userData.blob);
                const other=particleSystem.indexOf(photos[photos.indexOf(particleSystem[index])+dir]);
                [particleSystem[index],particleSystem[other]]=[particleSystem[other],particleSystem[index]];
                if(dir===1) sibling.after(item); else sibling.before(item);
                updatePhotoLayout();
                saveOrder();
            };
            row.append(btn);
        }
        item.append(row,remove);
    }
    gallery.append(item);
}

function removePhoto(index) {
    const group = particleSystem[index].mesh;
    const image = group.children[1];
    image.material.map.dispose();
    image.material.dispose();
    image.geometry.dispose();
    group.children[2].geometry.dispose();
    photoMeshGroup.remove(group);
    particleSystem.splice(index, 1);
}

function showSamples() {
    showingSamples = true;
    for (let i = 0; i < CONFIG.photos.placeholderCount; i++) {
        addPhotoToScene(createPlaceholderTexture(i));
    }
}

async function makePhotoTexture(file) {
    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const scale = Math.min(1, (document.body.classList.contains('phone') ? 1080 : 1280) / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        const texture = new THREE.CanvasTexture(canvas);
        texture.generateMipmaps=false;
        texture.minFilter=THREE.LinearFilter;
        texture.colorSpace = THREE.SRGBColorSpace;
        return texture;
    } finally {
        URL.revokeObjectURL(url);
    }
}

function clearSamplePhotos() {
    showingSamples = false;
    if (STATE.mode === 'FOCUS') {
        STATE.mode = 'TREE';
        STATE.focusTarget = null;
    }
    for (let i = particleSystem.length - 1; i >= 0; i--) {
        const particle = particleSystem[i];
        if (particle.type !== 'PHOTO') continue;
        removePhoto(i);
    }
}
