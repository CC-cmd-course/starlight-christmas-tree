/**
 * 树身：装饰物（方块 / 球 / 拐杖糖）、顶端的星星、悬浮金尘。
 *
 * 装饰物和金尘全部走 InstancedMesh：同一种「几何体 + 材质」的组合只提交一次
 * draw call。合起来 3500 个粒子从 3500 次 draw call 降到 6 次，
 * 这是中低端设备能跑满帧的关键。
 */
import { createTrail } from './trail.js';
import * as THREE from 'three';
import { CONFIG, STATE } from './config.js';
import { mainGroup, camera, clock, renderer } from './scene.js';
import { Particle, particleSystem, registerInstancedMesh } from './particle.js';
import { createCaneTexture } from './utils.js';

let star = null;
let trail, previousTime = 6;

export function createTree() {
    const caneCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.5, 0),
        new THREE.Vector3(0, 0.3, 0),
        new THREE.Vector3(0.1, 0.5, 0),
        new THREE.Vector3(0.3, 0.4, 0),
    ]);

    const geo = {
        sphere: new THREE.SphereGeometry(0.5, 14, 12),
        box: new THREE.BoxGeometry(0.55, 0.55, 0.55),
        cane: new THREE.TubeGeometry(caneCurve, 16, 0.08, 8, false),
    };

    const mat = {
        gold: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.champagneGold,
            metalness: 0.86, roughness: 0.37,
            envMapIntensity: 0.88,
            emissive: 0x443300, emissiveIntensity: 0.3,
        }),
        green: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.deepGreen,
            metalness: 0.2, roughness: 0.8,
            emissive: 0x002200, emissiveIntensity: 0.2,
        }),
        red: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.accentRed,
            metalness: 0.3, roughness: 0.4, clearcoat: 0.35,
            emissive: 0x330000,
        }),
        cane: new THREE.MeshStandardMaterial({ map: createCaneTexture(), roughness: 0.4 }),
    };

    // 每种装饰物的出现权重，加起来是 1
    const kinds = [
        { type: 'BOX',          geo: geo.box,    mat: mat.green, weight: 0.40 },
        { type: 'GOLD_BOX',     geo: geo.box,    mat: mat.gold,  weight: 0.30 },
        { type: 'GOLD_SPHERE',  geo: geo.sphere, mat: mat.gold,  weight: 0.22 },
        { type: 'RED',          geo: geo.sphere, mat: mat.red,   weight: 0.05 },
        { type: 'CANE',         geo: geo.cane,   mat: mat.cane,  weight: 0.03 },
    ];

    // InstancedMesh 的容量必须提前确定，所以先掷骰子决定每种各有几个
    const assignments = rollKinds(kinds, CONFIG.quality.ultra.count);

    kinds.forEach((kind, k) => {
        const total = assignments[k];
        if (!total) return;

        const instanced = makeInstancedMesh(kind.geo, kind.mat, total);

        for (let i = 0; i < total; i++) {
            const holder = new THREE.Object3D();
            holder.scale.setScalar(0.23 + Math.random() * 0.49);
            holder.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
            particleSystem.push(new Particle(holder, kind.type, false, { mesh: instanced, index: i }));
        }
    });

    star = createStar();
    mainGroup.add(star);
    createLights();
    trail = createTrail();
    mainGroup.add(trail);
    createPine();
}

/** 按权重把 total 个名额分配给各种装饰物。 */
function rollKinds(kinds, total) {
    const counts = new Array(kinds.length).fill(0);

    for (let i = 0; i < total; i++) {
        let r = Math.random();
        let k = 0;
        while (k < kinds.length - 1 && (r -= kinds[k].weight) >= 0) k++;
        counts[k]++;
    }

    return counts;
}

function makeInstancedMesh(geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // 粒子散开后会远超初始包围球，交给 GPU 画就好，不值得每帧重算
    mesh.frustumCulled = false;
    mainGroup.add(mesh);
    return registerInstancedMesh(mesh);
}

/**
 * 让星星始终正对镜头。
 *
 * 星星是一个沿 Z 轴挤出的扁平五角星，而整棵树是持续自转的 —— 每转过 90°
 * 就会看到它的侧面，变成一块没有形状的金片。做成 billboard 之后，
 * 无论树怎么转、用户怎么拖动视角，星星都保持完整的五角形。
 */
export function updateStar(frameDelta) {
    if (!star) return;

    star.lookAt(camera.position);
    const t = STATE.intro < 6 ? STATE.intro : Math.min(6, clock.elapsedTime * 3 + 1.1);
    // Align the incoming comet with the first light regardless of the tree's previous yaw.
    if (STATE.intro < previousTime) {
        lights.rotation.y = trail.rotation.y = -mainGroup.rotation.y - .16 * (1.63 - STATE.intro);
    }
    previousTime = STATE.intro;
    trail.visible = STATE.intro > .45 && STATE.intro < 4.85;
    if (trail.visible) {
        trail.material.uniforms.seconds.value = STATE.intro;
        trail.material.uniforms.heightPx.value = renderer.domElement.height;
    }
    const reveal = THREE.MathUtils.smoothstep(t, 4.45, 5.28);
    pine.material.opacity = THREE.MathUtils.damp(pine.material.opacity, STATE.mode === 'TREE' ? 1 : 0, 8, frameDelta);
    pine.visible = pine.material.opacity > .005;
    pine.geometry.setDrawRange(0, 3*Math.floor(pine.geometry.attributes.position.count/3 * THREE.MathUtils.clamp((t-1.42)/3.12,0,1)));
    star.scale.setScalar(reveal * (1 + 0.35 * Math.sin(reveal * Math.PI)));
    const target = STATE.mode === 'TREE' ? (.67+.046*Math.sin(clock.elapsedTime*.97)+.017*Math.sin(clock.elapsedTime*1.93))*(1-(STATE.dim||0)*.83) : 0;
    lights.material.opacity=THREE.MathUtils.damp(lights.material.opacity,target,7,frameDelta);
    lights.material.size = 0.49 + 0.012 * Math.sin(clock.elapsedTime * 1.2);
    lights.geometry.setDrawRange(0, Math.floor(THREE.MathUtils.clamp((t-1.63)/2.94,0,1) * 1200));

    // 轻微的明暗呼吸，让树顶不至于死板
    star.material.emissiveIntensity = 0.78 + 0.08 * Math.sin(clock.elapsedTime * 1.2);
}

function createStar() {
    const shape = new THREE.Shape();
    const points = 5;
    const outerRadius = 1.5;
    const innerRadius = 0.58;

    for (let i = 0; i < points * 2; i++) {
        const angle = (i * Math.PI) / points + Math.PI / 2;
        const r = i % 2 === 0 ? outerRadius : innerRadius;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: 0.4,
        bevelEnabled: true,
        bevelThickness: 0.1,
        bevelSize: 0.1,
        bevelSegments: 2,
    });
    geometry.center();

    const material = new THREE.MeshStandardMaterial({
        color: 0xffdd88,
        emissive: 0xffaa00, emissiveIntensity: 1.0,
        metalness: 0.85, roughness: 0.32,
    });

    const star = new THREE.Mesh(geometry, material);
    star.position.set(0, CONFIG.particles.treeHeight / 2 + 1.95, 0);
    return star;
}

/** 悬浮的金色尘埃，只在「散开」状态下可见。 */
export function createDust() {
    const count = CONFIG.quality.ultra.dustCount;
    if (!count) return;

    const geometry = new THREE.TetrahedronGeometry(0.08, 0);
    const material = new THREE.MeshBasicMaterial({ color: 0xffeebb, transparent: true, opacity: 0.8 });
    const instanced = makeInstancedMesh(geometry, material, count);
    instanced.userData.dust = true;

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();
        holder.scale.setScalar(0.5 + Math.random());
        particleSystem.push(new Particle(holder, 'DUST', true, { mesh: instanced, index: i }));
    }
}

let lights;
function createLights() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const glow = ctx.createRadialGradient(32,32,0,32,32,32);
    glow.addColorStop(0, '#fffce2');
    glow.addColorStop(0.19, '#ffdd9a');
    glow.addColorStop(0.44, '#ffbc544a');
    glow.addColorStop(1, '#ffb54a00');
    ctx.fillStyle = glow;
    ctx.fillRect(0,0,64,64);
    const points = [];
    for (let i = 0; i < 1200; i++) {
        const t = i / 1200;
        const angle = 32 * t;
        const offset = i % 3 === 0 ? 0.05 : 0.45;
        const radius = 9.25 * (1 - t) + .78 + (Math.random() - 0.5) * offset;
        points.push(new THREE.Vector3(radius * Math.cos(angle),
            t * 24 - 11.9 + (Math.random() - 0.5) * offset, radius * Math.sin(angle)));
    }
    lights = new THREE.Points(new THREE.BufferGeometry().setFromPoints(points),
        new THREE.PointsMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true,
            depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    lights.renderOrder = 2;
    mainGroup.add(lights);
}

// A single mesh of tapered sprays, ordered by height for the opening reveal.
let pine;
function createPine() {
    const vertices = [], colors = [];
    const base = new THREE.Color(), tip = new THREE.Color();
    for (let layer=0; layer<32; layer++) {
        const t = layer/32, y = t*23.4-11.1;
        const count = Math.round(44*(1-t)+8);
        for (let j=0; j<count; j++) {
            const a = j*2*Math.PI/count + layer*2.4 + Math.random()*.08;
            const radius = (8.55 - 7.95*t) * (.86 + Math.random()*.15);
            const dx = Math.cos(a), dz = Math.sin(a);
            for (let i=0; i<34; i++) {
                const f = .23 + Math.random()*.74;
                const r = f*radius;
                const side = (Math.random()-.5)*Math.min(1.6, radius*.42);
                const x = dx*r-dz*side, z = dz*r+dx*side;
                const h = y + .75 - f*f*1.64 + Math.random()*.38;
                const width = .05 + Math.random()*.105;
                const reach = .24 + Math.random()*.46;
                vertices.push(x-dz*width,h,z+dx*width,x+dz*width,h+.08,z-dx*width,
                    x+dx*reach-dz*side*.6,h+.12+Math.random()*.44,z+dz*reach+dx*side*.6);
                base.setHex(0x0b2926).multiplyScalar(.36+f*.52);
                tip.setHex(f>.87 && Math.random()<.13 ? 0xc6dbcd : 0x327360).multiplyScalar((.25+Math.random()*.65)*f);
                colors.push(base.r,base.g,base.b,base.r,base.g,base.b,tip.r,tip.g,tip.b);
            }
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    pine = new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true,forceSinglePass:true}));
    mainGroup.add(pine);
}

export function starScreen(){
    const v=star.getWorldPosition(new THREE.Vector3()).project(camera);
    return {x:(1+v.x)*innerWidth*.5,y:(1-v.y)*innerHeight*.5};
}
