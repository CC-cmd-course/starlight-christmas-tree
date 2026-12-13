import { particleSystem as PHOTO_PARTICLES } from './particle.js';
/**
 * Three.js 场景搭建：渲染器、相机、灯光、环境贴图、Bloom 后期、鼠标轨道控制。
 *
 * 这里导出的 scene / camera / mainGroup 等是 ES Module 的 live binding，
 * 其他模块 import 后拿到的始终是 initScene() 赋值之后的实例。
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { CONFIG, STATE } from './config.js';
import { createAurora, winterSky, createLakePass, createSoftPass } from './landscape.js';
let lakePass,aurora;
let softPass;

export let scene;
export let camera;
export let renderer;
export let composer;
export let controls;
/** 整棵树（装饰物 + 金尘 + 照片）都挂在这个 group 上，方便整体旋转。 */
export let mainGroup;

export const clock = new THREE.Clock();

export function initScene() {
    const container = document.getElementById('canvas-container');

    scene = new THREE.Scene();
    scene.background = winterSky();
    aurora=createAurora();
    scene.add(aurora);
    scene.fog = new THREE.FogExp2(CONFIG.colors.fog, 0.015);

    camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 1000);
    fitSky();
    camera.position.set(0, 2, defaultDistance());

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio));
    renderer.toneMapping = THREE.ReinhardToneMapping;
    renderer.toneMappingExposure = 1.75;
    container.appendChild(renderer.domElement);

    mainGroup = new THREE.Group();
    scene.add(mainGroup);

    setupEnvironment();
    setupLights();
    setupControls();
    setupPostProcessing();

    window.addEventListener('resize', onResize);
}

function setupEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
}

function setupLights() {
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));

    const innerLight = new THREE.PointLight(0xffaa00, 2, 20);
    innerLight.position.set(0, 5, 0);
    mainGroup.add(innerLight);

    const spotGold = new THREE.SpotLight(0xffcc66, 1200);
    spotGold.position.set(30, 40, 40);
    spotGold.angle = 0.5;
    spotGold.penumbra = 0.5;
    scene.add(spotGold);

    // 蓝色背光，营造月光感
    const spotBlue = new THREE.SpotLight(0x6688ff, 800);
    spotBlue.position.set(-30, 20, -30);
    scene.add(spotBlue);

    const fill = new THREE.DirectionalLight(0xffeebb, 0.8);
    fill.position.set(0, 0, 50);
    scene.add(fill);
}

/**
 * 鼠标 / 触摸控制。
 * 之前的版本 import 了 OrbitControls 却从未实例化，所以没有摄像头时整个项目是不能交互的。
 */
function setupControls() {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.target.set(0, 2, 0);

    // 用户拖拽时暂停树的自转，松手后恢复，避免两种旋转叠加导致晕眩。
    controls.addEventListener('start', () => { STATE.userControllingCamera = true; });
    controls.addEventListener('end', () => { STATE.userControllingCamera = false; });

    controls.update();
    controls.saveState();
}

function setupPostProcessing() {
    // Bloom 在所有档位都保留：这套「香槟金辉光」是项目的整个视觉基调，
    // 关掉之后画面会立刻发灰发平。它的开销主要跟分辨率走，
    // 所以低配档是靠降 pixelRatio 和粒子数来省，而不是砍掉辉光。
    const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        1.5, 0.4, 0.85
    );
    bloomPass.threshold = 0.88;
    bloomPass.strength = 0.22;
    bloomPass.radius = 0.25;

    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloomPass);
    softPass = createSoftPass();
    composer.addPass(softPass);
    lakePass = createLakePass();
    composer.addPass(lakePass);
}

// Render prints in sRGB after bloom. Draw the selected print last.
export function renderFrame(dt = 0) {
    const focused = STATE.mode === 'FOCUS' ? STATE.focusTarget : null;
    const background = scene.background;
    const clear = renderer.autoClear;
    const cameraMask = camera.layers.mask;
    try {
        const uniforms = lakePass.uniforms;
        uniforms.time.value = clock.elapsedTime;
        aurora.material.uniforms.clock.value=clock.elapsedTime;
        aurora.material.uniforms.aspect.value=camera.aspect;
        const palette=document.body.dataset.palette;
        aurora.material.uniforms.tint.value=palette==='ice'?1:palette==='berry'?2:0;
        aurora.material.uniforms.detail.value=CONFIG.activeQuality==='low'?0:1;
        uniforms.intro.value = STATE.intro;
        uniforms.aspect.value = camera.aspect;
        uniforms.waterline.value = Math.min(0.18, 0.5 - 14.5 / (controls.getDistance() * 0.768));
        uniforms.focus.value = THREE.MathUtils.damp(uniforms.focus.value, focused ? 1 : 0, 8, dt);
        uniforms.reflection.value = THREE.MathUtils.damp(uniforms.reflection.value, STATE.mode === 'TREE' ? 1 : 0, 5, dt);
        softPass.enabled = uniforms.focus.value > 0.001;
        softPass.uniforms.stepX.value = 0.0019 * uniforms.focus.value / camera.aspect;
        composer.render();
        focused?.children.forEach(mesh => mesh.layers.set(2));
        camera.layers.set(1);
        scene.background = null;
        renderer.autoClear = false;
        renderer.clearDepth();
        const amount=uniforms.focus.value;
        for(const item of PHOTO_PARTICLES){
            if(item.type!=='PHOTO')continue;
            const mat=item.mesh.children[1].material;
            if(!mat.transparent)mat.transparent=true;
            mat.opacity=item.mesh===focused?1:1-amount;
            item.mesh.visible=item.mesh===focused || amount<.985;
            if(item.mesh!==focused)item.mesh.children[0].visible=amount<.5;
            else item.mesh.children[0].visible=true;
        }
        if (!focused || amount<.985) renderer.render(scene, camera);
        if (focused) {
            camera.layers.set(2);
            renderer.clearDepth();
            renderer.render(scene, camera);
        }
    } finally {
        renderer.autoClear = clear;
        scene.background = background;
        camera.layers.mask = cameraMask;
        focused?.children.forEach(mesh => mesh.layers.set(1));
    }
}

function fitSky() {
    const sky = scene.background;
    const fraction = Math.min(1, camera.aspect / (sky.image.width / sky.image.height));
    sky.repeat.x = fraction;
    sky.offset.x = (1 - fraction) / 2;
}

function onResize() {
    const previousDistance = defaultDistance(camera.aspect);
    const width=document.documentElement.clientWidth, height=document.documentElement.clientHeight;
    if(!width || !height)return;
    camera.aspect = width / height;
    controls.position0.set(0,2,defaultDistance());
    fitSky();
    const distanceRatio = defaultDistance() / previousDistance;
    camera.position.sub(controls.target).multiplyScalar(distanceRatio).add(controls.target);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    composer.setSize(width, height);
}

function defaultDistance(aspect = camera.aspect) {
    return Math.max(CONFIG.camera.z, 31 / aspect);
}
