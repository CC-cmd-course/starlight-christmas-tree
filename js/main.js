import { initStory, tickStory } from './story.js';
import { initSounds } from './sounds.js';
import { tickIntro } from './opening.js';
/**
 * 入口：按顺序搭好场景，先跑起渲染循环，再去后台加载手势模型。
 */
import { CONFIG, STATE, applyQuality } from './config.js';
import { initScene, renderer, composer, controls, mainGroup, clock, renderFrame } from './scene.js';
import { createTree, createDust, updateStar } from './tree.js';
import { createSnow, setSnowCount, updateSnow } from './snow.js';
import { initPhotos, loadInitialPhotos } from './photos.js';
import { updateParticles } from './particle.js';
import { initUI, hideLoader, syncMode } from './ui.js';
import { initDemo, updateDemo } from './demo.js';
import { initPhotoPicking } from './selection.js';
import { particleSystem, instancedMeshes } from './particle.js';

let adapt;
function boot() {
    const quality = document.getElementById('quality');
    let preferred = 'auto';
    try { preferred = localStorage.getItem('christmas-tree-quality') || 'auto'; } catch {}
    const requested = new URLSearchParams(location.search).get('quality') || preferred;
    quality.value = Object.hasOwn(CONFIG.quality, requested) ? requested : 'auto';
    const tier = applyQuality(quality.value);
    console.info(
        `[tree] 画质档位：${tier}（装饰物 ${CONFIG.particles.count} / 金尘 ${CONFIG.particles.dustCount} / 雪花 ${CONFIG.particles.snowCount}）` +
        ' · 可用 ?quality=high|medium|low 强制指定'
    );

    // 要在 initUI 之前确定，否则首次引导会盖在演示画面上
    initDemo(pickRandomPhoto);

    initScene();
    createTree();
    createDust();
    createSnow();
    let economy=false;
    function updateQuality(autoTier) {
        const tier = applyQuality(autoTier || quality.value);
        const profile = CONFIG.quality[tier];
        for (const mesh of instancedMeshes) {
            const key = mesh.userData.dust ? 'dustCount' : 'count';
            mesh.count = Math.round(mesh.instanceMatrix.count * profile[key] / CONFIG.quality.ultra[key]);
        }
        setSnowCount(economy?240:profile.snowCount);
        const ratio = economy ? .75 : Math.min(devicePixelRatio * (tier === 'ultra' ? 1.2 : 1), profile.pixelRatio);
        renderer.setPixelRatio(ratio);
        composer.setPixelRatio(ratio);
    }
    updateQuality();
    let elapsed=0,frames=0,fast=0,cooldown=0;
    adapt=dt=>{
        if(quality.value!=='auto'||document.hidden||STATE.intro<6||document.querySelector('dialog[open]')){
            elapsed=frames=fast=0;return;
        }
        cooldown=Math.max(0,cooldown-dt);
        elapsed+=dt; frames++;
        if(elapsed<4)return;
        const fps=frames/elapsed;
        const levels=['low','medium','high'];
        const tier=levels.indexOf(CONFIG.activeQuality);
        fast=fps>55?fast+1:0;
        if(tier===0 && fps<22 && !economy){economy=true;updateQuality('low');cooldown=32;}
        if(fps<29 && tier>0){updateQuality(levels[tier-1]);cooldown=32;}
        if(!cooldown && fast>=3 && tier<2 && !(tier===1 && document.body.classList.contains('phone') && navigator.deviceMemory<=4)){if(economy){economy=false;updateQuality('low');cooldown=20;}
            else updateQuality(levels[tier+1]);fast=0;}
        elapsed=frames=0;
    };
    quality.addEventListener('change', () => {
        economy=false;cooldown=0;
        updateQuality();
        try { localStorage.setItem('christmas-tree-quality', quality.value); } catch {}
    });
    initPhotos();
    initPhotoPicking();
    initSounds();
    initStory();
    initUI();

    // 关键：先让画面动起来再做别的。
    // 旧版本要 await 完 MediaPipe 才调 animate()，模型下载失败就是一片永久黑屏。
    animate();
    clock.start();
    hideLoader();

    loadInitialPhotos();

}

/** 随机挑一张照片作为 FOCUS 目标。 */
function pickRandomPhoto() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    return photos.length ? photos[Math.floor(Math.random() * photos.length)].mesh : null;
}

function animate() {
    requestAnimationFrame(animate);

    if(document.hidden || document.getElementById('experience-preview').open){
        clock.getDelta();
        return;
    }
    const dt = Math.min(clock.getDelta(), 0.1); // 切回标签页时 dt 会很大，钳一下防止粒子瞬移

    tickIntro();
    tickStory();
    adapt(dt);
    updateDemo(dt, pickRandomPhoto);
    syncMode(STATE.mode);
    updateRotation(dt);

    // 必须在 updateParticles 之前刷新：FOCUS 模式要把世界坐标换算回 mainGroup
    // 的局部坐标，而 matrixWorld 默认要等到 render() 才更新 —— 那样用的就是上一帧
    // 的朝向，被选中的照片在树旋转时会跟着飘而不是钉在镜头前。
    mainGroup.updateMatrixWorld(true);

    updateParticles(dt, STATE.mode, STATE.focusTarget);
    updateSnow(dt);
    updateStar(dt);

    controls.update();
    renderFrame(dt);
}

/** 手势散开时由手的位置驱动旋转，否则缓慢自转。 */
let handAnchor = null;
let autoSpin=.16;
function updateRotation(dt) {
    if (STATE.hand.aiming && STATE.mode !== 'FOCUS') {
        handAnchor = null;
        return;
    }
    if (STATE.mode === 'SCATTER' && STATE.hand.detected) {
        if (!handAnchor || handAnchor.session !== STATE.hand.session) {
            handAnchor = { session: STATE.hand.session, x: STATE.hand.x, y: STATE.hand.y,
                yaw: STATE.rotation.y, pitch: STATE.rotation.x, speed: 0 };
        }
        const gain = CONFIG.gestures.rotationGain;
        const targetY = handAnchor.yaw + (STATE.hand.x - handAnchor.x) * Math.PI * 0.9 * gain;
        const targetX = Math.max(-0.85, Math.min(0.85, handAnchor.pitch + (STATE.hand.y - handAnchor.y) * 0.8 * gain));
        const blend = -Math.expm1(-21 * dt);
        // Damped spring with small overshoot. Losing tracking discards velocity.
        const step = Math.min(dt, 0.05);
        const error = STATE.rotation.y - targetY;
        const decay = Math.exp(-19 * step);
        const sine = Math.sin(19 * step);
        const cosine = Math.cos(19 * step);
        STATE.rotation.y = targetY + decay * (error * cosine + (error + handAnchor.speed / 19) * sine);
        handAnchor.speed = decay * (handAnchor.speed * cosine - (38 * error + handAnchor.speed) * sine);
        STATE.rotation.x += (targetX - STATE.rotation.x) * blend;
    } else {
        handAnchor = null;
        if (STATE.userControllingCamera || (STATE.hand.paused && STATE.mode === 'SCATTER')) return;
        const spin = STATE.mode === 'TREE' ? 0.16 : 0.075;
        autoSpin+=(spin-autoSpin)*-Math.expm1(-4*dt);
        STATE.rotation.y += autoSpin * dt;
        if (STATE.mode === 'TREE') {
            STATE.rotation.x += (0 - STATE.rotation.x) * 2.0 * dt;
        }
    }

    mainGroup.rotation.y = STATE.rotation.y;
    mainGroup.rotation.x = STATE.rotation.x;
}

boot();
