/**
 * 飘雪。挂在 scene 而非 mainGroup 上，所以树旋转时雪不会跟着转。
 */
import * as THREE from 'three';
import { CONFIG, STATE } from './config.js';
import { scene, clock } from './scene.js';
import { createSnowflakeTexture } from './utils.js';

const AREA = { x: 100, y: 60, z: 60 };
const RESET_BELOW = -30;
const RESET_TO = 30;

let snowSystem = null;
let crystals, nearSnow;

function createCrystals() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.translate(48,48);
    ctx.strokeStyle = '#e6f6ff';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI/3);
        ctx.beginPath();
        ctx.moveTo(0,0);
        ctx.lineTo(0,43);
        for (const offset of [16,27]) {
            ctx.moveTo(-9,offset+9);
            ctx.lineTo(0,offset);
            ctx.lineTo(9,offset+9);
        }
        ctx.stroke();
    }
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(96 * 3);
    for (let i = 0; i < positions.length; i += 3) {
        positions[i] = THREE.MathUtils.randFloatSpread(92);
        positions[i+1] = THREE.MathUtils.randFloatSpread(60);
        positions[i+2] = THREE.MathUtils.randFloat(-8,24);
    }
    geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
    crystals = new THREE.Points(geometry,new THREE.PointsMaterial({
        map:new THREE.CanvasTexture(canvas), size:1.95, opacity:0.48,
        transparent:true, depthWrite:false, fog:false,
    }));
    crystals.frustumCulled = false;
    scene.add(crystals);
}
/**
 * 每片雪花的下落速度与摆动幅度。
 * 原来这些值被塞进了名为 `userData` 的 BufferAttribute —— 着色器根本用不到，
 * 却每帧都占着显存。放在普通数组里就好。
 */
let fallSpeeds = null;
let swayAmounts = null;

export function createSnow() {
    createCrystals();
    const count = CONFIG.quality.ultra.snowCount;
    const positions = new Float32Array(count * 3);
    fallSpeeds = new Float32Array(count);
    swayAmounts = new Float32Array(count);

    for (let i = 0; i < count; i++) {
        positions[i * 3] = THREE.MathUtils.randFloatSpread(AREA.x);
        positions[i * 3 + 1] = THREE.MathUtils.randFloatSpread(AREA.y);
        positions[i * 3 + 2] = THREE.MathUtils.randFloatSpread(AREA.z);

        fallSpeeds[i] = 2 + Math.random() * 5;
        swayAmounts[i] = 0.1 + Math.random() * 0.5;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const material = new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.22,
        map: createSnowflakeTexture(),
        transparent: true,
        opacity: 0.54,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });

    snowSystem = new THREE.Points(geometry, material);
    snowSystem.frustumCulled = false;
    scene.add(snowSystem);
    const plane=new THREE.BufferGeometry();
    const near=new Float32Array(42*3);
    for(let i=0;i<near.length;i+=3){
        near[i]=THREE.MathUtils.randFloatSpread(40);
        near[i+1]=THREE.MathUtils.randFloatSpread(32);
        near[i+2]=THREE.MathUtils.randFloat(31,43);
    }
    plane.setAttribute('position',new THREE.BufferAttribute(near,3));
    const blur=document.createElement('canvas');
    blur.width=blur.height=64;
    const ctx=blur.getContext('2d');
    const halo=ctx.createRadialGradient(32,32,0,32,32,32);
    halo.addColorStop(0,'#f1fbff');halo.addColorStop(.45,'#e5f5ff9c');halo.addColorStop(1,'#e5f5ff00');
    ctx.fillStyle=halo;ctx.fillRect(0,0,64,64);
    nearSnow=new THREE.Points(plane,new THREE.PointsMaterial({map:new THREE.CanvasTexture(blur),size:1.42,opacity:.115,transparent:true,depthWrite:false}));
    nearSnow.frustumCulled=false;
    scene.add(nearSnow);
}

export function setSnowCount(count) {
    nearSnow.geometry.setDrawRange(0,Math.min(42,Math.ceil(count/30)));
    snowSystem.geometry.setDrawRange(0, count);
    crystals.geometry.setDrawRange(0, Math.round(count * 0.072));
}

export function updateSnow(dt) {
    if (!snowSystem) return;

    const positions = snowSystem.geometry.attributes.position.array;
    const t = clock.elapsedTime;
    const close=nearSnow.geometry.attributes.position;
    nearSnow.material.opacity=THREE.MathUtils.damp(nearSnow.material.opacity,STATE.mode==='FOCUS'?.018:.115,5,dt);
    for(let i=0;i<nearSnow.geometry.drawRange.count;i++){
        const y=close.getY(i)-dt*(1.3+i%5*.35);
        close.setY(i,y<-16?16:y);
        close.setX(i,close.getX(i)+Math.cos(t+i)*dt*.7);
    }
    close.needsUpdate=true;
    const flakes = crystals.geometry.attributes.position;
    crystals.material.opacity += ((STATE.mode === 'FOCUS' ? 0.06 : 0.48) - crystals.material.opacity) * (1 - Math.exp(-5*dt));
    for (let i = 0; i < crystals.geometry.drawRange.count; i++) {
        const y = flakes.getY(i) - dt * (1.4 + (i % 7)*0.24);
        flakes.setY(i,y < RESET_BELOW ? RESET_TO : y);
        flakes.setX(i,flakes.getX(i) + Math.sin(t * 0.75 + i) * dt * 0.72);
    }
    flakes.needsUpdate = true;

    for (let i = 0; i < snowSystem.geometry.drawRange.count; i++) {
        // 乘 dt：原实现每帧固定位移，144Hz 屏幕上雪会下得比 60Hz 快一倍多
        positions[i * 3 + 1] -= fallSpeeds[i] * dt;
        positions[i * 3] += Math.sin(t * 2 + i) * swayAmounts[i] * dt;

        if (positions[i * 3 + 1] < RESET_BELOW) {
            positions[i * 3] = THREE.MathUtils.randFloatSpread(AREA.x);
            positions[i * 3 + 1] = RESET_TO;
            positions[i * 3 + 2] = THREE.MathUtils.randFloatSpread(AREA.z);
        }
    }

    snowSystem.geometry.attributes.position.needsUpdate = true;
}
