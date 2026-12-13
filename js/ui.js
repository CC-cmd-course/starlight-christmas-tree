import { initPhone } from './phone.js';
import { replayIntro } from './opening.js';
import { initMusic } from './music.js';
import { initWinter } from './winter.js';
import { initGift, gift } from './gift.js';
import { CONFIG, STATE } from './config.js';
import { handleImageUpload } from './photos.js';
import { particleSystem } from './particle.js';
import { saveImage } from './capture.js';
import { isDemoMode } from './demo.js';
import { initGestures, stopGestures } from './gestures.js';

let statusEl;
let debugEl;
let modeButtons;
let displayedMode;

export function initUI() {
    initMusic();
    initWinter();
    initSensitivity();
    initGift();
    const settings = document.getElementById('settings-btn');
    const panel = document.getElementById('settings-panel');
    const dock = document.querySelector('.dock');
    const recipient = document.body.classList.contains('gift-view');
    const modes = dock.querySelector('.view-modes');
    const back = document.getElementById('back-tree');
    back.onclick=()=>selectMode('TREE');
    if (recipient) {
        const line = document.querySelector('.eyebrow');
        settings.textContent = line.textContent;
        settings.removeAttribute('data-tip');
        settings.setAttribute('aria-label',line.textContent+'，更多操作与重读来信');
        settings.className='guest-menu';
        settings.dataset.icon='chevron';
        line.replaceChildren(settings);
        panel.querySelector('#media-tools h3').textContent='来信与相册';
        panel.querySelector('#scene-tools').prepend(modes);
        const music = document.getElementById('music-btn');
        const full = document.getElementById('fullscreen');
        for (const button of [music,full]) {
            button.className='symbol';
            const label=()=>{
                const tip=button===music?'音乐设置':button.textContent;
                button.dataset.tip=tip;
                button.setAttribute('aria-label',tip);
                if(button===full)button.dataset.icon=document.fullscreenElement?'shrink':'full';
                else button.classList.toggle('playing',!document.getElementById('player').paused);
            };
            new MutationObserver(label).observe(button,{childList:true});
            label();
        }
        dock.prepend(music);
        dock.insertBefore(full,back);
        if(!gift.photos.length){
            const replay=document.getElementById('replay');
            replay.className='symbol';
            replay.dataset.tip='重播开场';
            replay.setAttribute('aria-label','重播开场');
            dock.insertBefore(replay,full);
            document.getElementById('album-play').hidden=true;
        }
    }
    function expand(open) {
        if (open && !panel.open) {
            panel.showModal();
            panel.scrollTop=0;
        } else if(!open && panel.open) panel.close();
        settings.setAttribute('aria-expanded',String(open));
    }
    settings.onclick=()=>expand(true);
    panel.onclose=()=>settings.setAttribute('aria-expanded','false');
    panel.addEventListener('pointerdown',event=>{
        if(event.target!==panel)return;
        const box=panel.getBoundingClientRect();
        if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)expand(false);
    });
    panel.addEventListener('click',event=>{
        const button=event.target.closest('button');
        if(button && button.id!=='save-btn')expand(false);
    },true);
    for(const item of document.querySelectorAll('.btn-group > *, .dock button')){
        item.addEventListener('pointermove',event=>{
            if(event.pointerType!=='mouse'||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
            const r=item.getBoundingClientRect();
            item.style.translate=(event.clientX-r.left-r.width/2)*.062+'px '+(event.clientY-r.top-r.height/2)*.09+'px';
        });
        item.addEventListener('pointerleave',()=>item.style.translate='');
    }
    initPhone(recipient, modes, back);
    const feedback=document.getElementById('photo-status');
    let toastTimer;
    new MutationObserver(()=>{
        clearTimeout(toastTimer);
        feedback.classList.add('show-toast');
        toastTimer=setTimeout(()=>feedback.classList.remove('show-toast'),2600);
    }).observe(feedback,{childList:true});
    document.getElementById('replay').onclick = replayIntro;
    if (!isDemoMode()) enableImmersion();
    statusEl = document.getElementById('status-info');
    debugEl = document.getElementById('debug-info');
    modeButtons = [...document.querySelectorAll('[data-mode]')];
    const dialog = document.getElementById('onboarding');
    const cameraButton = document.getElementById('camera-btn');
    document.getElementById('file-input').addEventListener('change', handleImageUpload);
    document.getElementById('save-btn').addEventListener('click', onSave);
    document.getElementById('help-btn').addEventListener('click', () => dialog.showModal());
    modeButtons.forEach((button) => button.addEventListener('click', () => selectMode(button.dataset.mode)));

    let cameraActive = false;
    let cameraRequested = false;

    function resetCameraButton() {
        cameraActive = false;
        cameraRequested = false;
        cameraButton.textContent = '开启手势';
        cameraButton.setAttribute('aria-pressed', 'false');
    }

    cameraButton.addEventListener('review-photos',()=>{
        if(!cameraActive && !cameraRequested)startCamera(true);
    });
    cameraButton.addEventListener('click', () => {
        if (cameraActive || cameraRequested) {
            stopGestures();
            resetCameraButton();
            return;
        }
        startCamera(false);
    });
    async function startCamera(review){
        cameraRequested = true;
        cameraButton.textContent = '关闭手势';
        const ok = await initGestures(() => {
            cameraActive = false;
            resetCameraButton();
        });
        if (ok === null) return;
        if (!ok) {
            resetCameraButton();
            if(review)cameraButton.dispatchEvent(new Event('camera-unavailable'));
            return;
        }
        cameraRequested = false;
        cameraActive = true;
        cameraButton.setAttribute('aria-pressed', 'true');
    }

    addEventListener('pagehide', () => {
        stopGestures();
        resetCameraButton();
    });
    addEventListener('keydown', (event) => {
        if (STATE.story || document.querySelector('dialog[open]') || isDemoMode() || event.target instanceof HTMLInputElement ||
            event.ctrlKey || event.altKey || event.metaKey) return;
        if (STATE.intro < 6) {
            if (event.key === 'Escape') document.getElementById('skip-intro').click();
            return;
        }

        const key = event.key.toLowerCase();
        if (key === 'h') document.body.classList.toggle('ui-hidden-all');
        if (key === 'd') document.body.classList.toggle('debug-visible');
        if (key === 't' || (event.key === 'Escape' && STATE.mode === 'FOCUS')) selectMode('TREE');
        if (key === 's') selectMode('SCATTER');
        if (key === 'f') selectMode('FOCUS');
    });
}

function enableImmersion() {
    let timer;
    function wake() {
        document.body.classList.remove('immersed');
        clearTimeout(timer);
        timer = setTimeout(() => {
            if (document.querySelector('dialog[open]') || document.querySelector('button:focus-visible,select:focus-visible,input:focus-visible')) return;
            document.body.classList.add('immersed');
        }, 5500);
    }
    for (const event of ['pointermove', 'pointerdown', 'wheel', 'keydown', 'focusin', 'dragover']) {
        window.addEventListener(event, wake, {passive:true});
    }
    document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('close', wake));
    wake();
}

function initSensitivity() {
    const dialog = document.getElementById('sensitivity');
    const rotation = document.getElementById('rotation-level');
    const guard = document.getElementById('guard-level');
    const pinch = document.getElementById('pinch-level');
    const status = document.getElementById('sensitivity-status');
    const key = 'christmas-tree-sensitivity';
    document.getElementById('sensitivity-btn').onclick = () => dialog.showModal();
    try {
        const saved = JSON.parse(localStorage.getItem(key));
        if (Number.isInteger(saved?.guard)) guard.value = saved.guard;
        if (Number.isInteger(saved?.rotation)) rotation.value = saved.rotation;
        if (Number.isInteger(saved?.pinch)) pinch.value = saved.pinch;
    } catch { status.textContent = '无法读取设置，已使用默认值'; }

    function apply() {
        const gain = 2 ** ((rotation.valueAsNumber - 50) / 50);
        const offset = (pinch.valueAsNumber - 50) / 50;
        const gestures = CONFIG.gestures;
        // Re-anchor on a gain change to keep the current orientation.
        if (gestures.rotationGain !== gain) STATE.hand.session++;
        gestures.rotationGain = gain;
        gestures.guard = 2 ** ((guard.valueAsNumber - 50) / 65);
        document.getElementById('guard-value').value = guard.value;
        gestures.pinchRatio = 0.42 + offset * 0.14;
        gestures.pinchRelease = gestures.pinchRatio + 0.12;
        gestures.pinchDelay = Math.round(65 * 2 ** -offset);
        document.getElementById('rotation-value').value = rotation.value;
        document.getElementById('pinch-value').value = pinch.value;
    }

    function save() {
        apply();
        try {
            localStorage.setItem(key, JSON.stringify({guard:guard.valueAsNumber, rotation:rotation.valueAsNumber, pinch:pinch.valueAsNumber}));
            status.textContent = '已自动保存到此浏览器';
        } catch { status.textContent = '浏览器无法保存，设置仅本次有效'; }
    }
    const calibration=document.getElementById('calibrate');
    function cancelCalibration(){STATE.calibrate=null;calibration.textContent='校准我的捏合';}
    dialog.addEventListener('close',cancelCalibration);
    calibration.onclick=()=>{
        if(STATE.calibrate){cancelCalibration();status.textContent='已取消校准';return;}
        if(!document.getElementById('webcam').srcObject){status.textContent='请先在主页开启手势，再回来校准。';return;}
        calibration.textContent='取消校准';
        status.textContent='将食指与拇指轻轻捏合，保持约一秒。';
        const samples=[];
        STATE.calibrate=lm=>{
            if(!lm)return;
            const dist=(a,b)=>Math.hypot(lm[a].x-lm[b].x,lm[a].y-lm[b].y);
            const size=dist(0,9),ratio=dist(4,8)/size;
            if(size<.055 || dist(0,8)<size*1.1 || ratio>.55){samples.length=0;return;}
            samples.push(ratio);
            if(samples.length<14)return;
            pinch.value=Math.round(50+50*(samples.sort((a,b)=>a-b)[7]+.18-.42)/.14);
            save();cancelCalibration();
            status.textContent='已校准，捏合灵敏度为 '+pinch.value;
        };
    };
    guard.oninput = rotation.oninput = pinch.oninput = save;
    document.getElementById('reset-levels').onclick = () => {
        guard.value = rotation.value = pinch.value = 50;
        save();
    };
    apply();
}

function selectMode(mode) {
    if (mode === 'FOCUS') {
        const photos = particleSystem.filter((particle) => particle.type === 'PHOTO');
        if (!photos.length) return;
        const current = photos.findIndex((photo) => photo.mesh === STATE.focusTarget);
        STATE.focusTarget = photos[(current + 1) % photos.length].mesh;
    } else {
        STATE.focusTarget = null;
    }
    STATE.mode = mode;
}

export function syncMode(mode) {
    if (mode === displayedMode) return;
    displayedMode = mode;
    document.getElementById('back-tree').hidden=(!document.body.classList.contains('gift-view')&&!document.body.classList.contains('phone'))||mode==='TREE';
    document.body.classList.toggle('viewing-photo', mode === 'FOCUS');
    modeButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
}

async function onSave(event) {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = '正在保存';
    try {
        button.textContent = await saveImage() ? '已导出 PNG' : '导出失败';
    } catch (error) {
        console.error('[tree] 保存图片失败', error);
        button.textContent = '导出失败';
    }
    setTimeout(() => {
        button.textContent = '保存画面';
        button.disabled = false;
    }, 1600);
}

export function setStatus(message) {
    if (statusEl && statusEl.textContent !== message) statusEl.textContent = message;
}

export function setDebug(message) {
    if (debugEl && document.body.classList.contains('debug-visible')) debugEl.textContent = message;
}

export function hideLoader() {
    const loader = document.getElementById('loader');
    loader.style.opacity = '0';
    document.body.classList.add('ready');
    setTimeout(() => loader.remove(), 850);
}
