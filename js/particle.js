/**
 * 单个粒子的行为：在「树形」「散开」「聚焦」三种目标位置之间插值。
 */
import * as THREE from 'three';
import { CONFIG, STATE } from './config.js';
import { camera, mainGroup, clock } from './scene.js';
import { damp } from './utils.js';

/**
 * 复用的临时对象。
 * 原来的实现每个粒子每帧都 `new THREE.Vector3(s,s,s)`，FOCUS 模式下还要再
 * `new THREE.Matrix4().invert()` —— 3500 个粒子 × 60fps 就是每秒二十多万个
 * 一次性对象，GC 压力全浪费在这上面了。
 */
const _tmpScale = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const axes=['x','y','z'];
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const _anchor = new THREE.Vector3();
const _inverse = new THREE.Quaternion();
const _invMatrix = new THREE.Matrix4();

export const particleSystem = [];

/** 所有 InstancedMesh，每帧统一置一次 needsUpdate。 */
export const instancedMeshes = [];

export function registerInstancedMesh(mesh) {
    instancedMeshes.push(mesh);
    return mesh;
}

export class Particle {
    /**
     * @param {THREE.Object3D} mesh
     *   照片是真正在场景图里的 Group；装饰物和金尘则是**游离的 Object3D**
     *   —— 它不进场景图，只当一个持久的变换容器（位置 / 旋转 / 缩放），
     *   每帧把合成好的矩阵写进对应 InstancedMesh 的第 index 个实例。
     *   这样 3500 个粒子从 3500 次 draw call 压缩到 6 次。
     * @param {{mesh: THREE.InstancedMesh, index: number} | null} instanced
     */
    constructor(mesh, type, isDust = false, instanced = null) {
        this.mesh = mesh;
        this.type = type;
        this.isDust = isDust;
        this.velocity=new THREE.Vector3();
        this.wasFocused=false;
        this.returnTime=0;
        this.tilt=0;
        this.angularSpeed=0;
        this.instanced = instanced;

        this.posTree = new THREE.Vector3();
        this.posScatter = new THREE.Vector3();
        this.baseScale = mesh.scale.x;

        const speedMult = type === 'PHOTO' ? 0.3 : 2.0;
        this.spinSpeed = new THREE.Vector3(
            (Math.random() - 0.5) * speedMult,
            (Math.random() - 0.5) * speedMult,
            (Math.random() - 0.5) * speedMult
        );

        this.calculatePositions();
        if (!isDust && type !== 'PHOTO') {
            this.mesh.position.copy(this.posScatter).multiplyScalar(1.5);
        }
    }

    calculatePositions() {
        this.randomizeScatterPosition(this.isDust ? 12 : 8, this.isDust ? 20 : 12);

        if (this.type === 'PHOTO') {
            // 照片的树形位置由 photos.js 的 updatePhotoLayout() 统一排布
            this.posTree.set(0, 0, 0);
            return;
        }

        const h = CONFIG.particles.treeHeight;
        let t = Math.pow(Math.random(), 0.8);
        const y = t * h - h / 2;

        const rMax = Math.max(CONFIG.particles.treeRadius * (1.0 - t), 0.5);
        const angle = t * 50 * Math.PI + Math.random() * Math.PI;
        const r = rMax * (0.8 + Math.random() * 0.4);

        this.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    }

    /** 在一个球壳里均匀取点，作为散开时的位置。 */
    randomizeScatterPosition(minR, spread) {
        const r = minR + Math.random() * spread;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        this.posScatter.set(
            r * Math.sin(phi) * Math.cos(theta),
            r * Math.sin(phi) * Math.sin(theta),
            r * Math.cos(phi)
        );
    }

    updateHanger(dt,mode){
        const group=this.mesh;
        const [frame,print,wire]=group.children;
        const offset=group.userData.frameOffset || 0;
        const attached=mode==='TREE' && group.scale.x>.08;
        const t=clock.elapsedTime;
        const radius=Math.hypot(this.posTree.x,this.posTree.z);
        const angle=mainGroup.rotation.y-Math.atan2(this.posTree.z,this.posTree.x);
        const wind=.035*Math.sin(t*1.43+group.id)+.018*Math.cos(angle);
        const impulse=THREE.MathUtils.clamp(this.velocity.x*.008,-.18,.18);
        const goal=attached && !reducedMotion.matches ? wind+impulse : 0;
        const steps=Math.max(1,Math.ceil(dt*90)), step=dt/steps;
        for(let i=0;i<steps;i++){
            this.angularSpeed+=((goal-this.tilt)*48-this.angularSpeed*(attached?3.3:14))*step;
            this.tilt+=this.angularSpeed*step;
        }
        if(!attached){this.tilt=0;this.angularSpeed=0;}
        const pivot=print.geometry.parameters.height*.5+.53;
        const sin=Math.sin(this.tilt),cos=Math.cos(this.tilt);
        for(const child of [frame,print]){
            const length=pivot-(child===frame?offset:0);
            child.position.x=length*sin;
            child.position.y=pivot-length*cos;
            child.rotation.z=this.tilt;
        }
        wire.visible=attached && group.scale.x>.7 && group.position.distanceToSquared(this.posTree)<5;
        if(!wire.visible)return;
        const points=wire.geometry.attributes.position;
        const r=Math.max(0,radius-2.35)/Math.max(radius,.01);
        _anchor.set(this.posTree.x*r,this.posTree.y+1.65*pivot+.74,this.posTree.z*r)
            .sub(group.position).applyQuaternion(_inverse.copy(group.quaternion).invert()).divideScalar(group.scale.x);
        points.setXYZ(0,_anchor.x,_anchor.y,_anchor.z);
        points.setXYZ(1,_anchor.x*.4,pivot-.15+(_anchor.y-pivot)*.32,_anchor.z*.4);
        const x=.42*sin,y=pivot-.42*cos;
        for(let j=0;j<=18;j++){
            const a=j*Math.PI/9;
            points.setXYZ(j+2,x+.062*Math.sin(a),y+.062*Math.cos(a),.048);
        }
        points.needsUpdate=true;
    }

    update(dt, mode, focusTargetMesh) {
        const isFocused = mode === 'FOCUS' && this.mesh === focusTargetMesh;

        let target;
        if (isFocused) {
            // 把世界坐标换算回 mainGroup 的局部坐标，这样树怎么转照片都停在镜头前
            _invMatrix.copy(mainGroup.matrixWorld).invert();
            const focusDistance = Math.max(16, 10 / camera.aspect);
            camera.getWorldDirection(_tmpTarget);
            target = _tmpTarget.multiplyScalar(focusDistance).add(camera.position).applyMatrix4(_invMatrix);
        } else if (mode === 'SCATTER' || mode === 'FOCUS') {
            target = this.posScatter;
        } else {
            target = this.posTree;
        }

        const gathering = mode === 'TREE' && clock.elapsedTime < 2.4;
        // Closed-form critically damped motion retains velocity through quick mode changes.
        if(this.type==='PHOTO'){
            if(this.wasFocused && !isFocused)this.returnTime=.55;
            this.wasFocused=isFocused;
            this.returnTime=isFocused?0:Math.max(0,this.returnTime-dt);
        }
        const spring=isFocused?10.5:this.returnTime>0?10:gathering?6.8:5.45;
        const decay=Math.exp(-spring*dt);
        const position=this.mesh.position;
        const velocity=this.velocity;
        for(const axis of axes){
            const error=position[axis]-target[axis];
            const v=velocity[axis]+spring*error;
            velocity[axis]=(velocity[axis]-spring*v*dt)*decay;
            position[axis]=target[axis]+(error+v*dt)*decay;
        }

        if (mode === 'SCATTER' && this.type === 'PHOTO') {
            this.mesh.lookAt(camera.position);
        } else if (mode === 'SCATTER') {
            this.mesh.rotation.x += this.spinSpeed.x * dt;
            this.mesh.rotation.y += this.spinSpeed.y * dt;
            this.mesh.rotation.z += this.spinSpeed.z * dt;
        } else if (mode === 'TREE') {
            if (this.type === 'PHOTO') {
                this.mesh.lookAt(camera.position);
            } else {
                const k = damp(1.0, dt);
                this.mesh.rotation.x = THREE.MathUtils.lerp(this.mesh.rotation.x, 0, k);
                this.mesh.rotation.z = THREE.MathUtils.lerp(this.mesh.rotation.z, 0, k);
                this.mesh.rotation.y += 0.5 * dt;
            }
        }

        if (isFocused) this.mesh.lookAt(camera.position);

        this.mesh.scale.lerp(_tmpScale.setScalar(this.targetScale(mode, isFocused)), damp(this.returnTime>0?8:4, dt));

        if (STATE.intro < 6 && !this.isDust) {
            const t = (this.posTree.y + 12) / 24;
            const photo = this.type === 'PHOTO';
            const start = photo ? 4.85 + t * .62 : 1.05 + 2.65 * t;
            const k = THREE.MathUtils.smoothstep(STATE.intro, start, start + (photo ? .52 : 1.05));
            this.mesh.scale.setScalar(this.targetScale('TREE', false) * k);
            this.mesh.position.copy(this.posTree);
            this.velocity.setScalar(0);
            if (!photo && k < 1) {
                const angle = (1-k) * 2.6;
                const { x, y, z } = this.posTree;
                const radius = 1 + (1-k) * 1.65;
                this.mesh.position.set((x*Math.cos(angle)-z*Math.sin(angle))*radius,
                    y - 4 * (1-k), (z*Math.cos(angle)+x*Math.sin(angle))*radius);
            }
        }
        if(this.type==='PHOTO')this.updateHanger(dt,mode);
        if (this.instanced) {
            this.mesh.updateMatrix();
            this.instanced.mesh.setMatrixAt(this.instanced.index, this.mesh.matrix);
        }
    }

    targetScale(mode, isFocused) {
        if (this.isDust) {
            // 金尘只在散开时出现，聚成树时缩到 0 藏起来
            if (mode === 'TREE') return 0;
            return this.baseScale * (0.78 + 0.12 * Math.sin(clock.elapsedTime * 1.8 + this.mesh.id));
        }
        if (mode === 'SCATTER' && this.type === 'PHOTO') return this.baseScale * 2.5;
        if (mode === 'FOCUS') return isFocused ? 4.5 : this.baseScale * 0.8;
        return this.type === 'PHOTO' ? 1.65 : this.baseScale;
    }
}

/** 每帧更新全部粒子，最后统一提交实例矩阵。 */
export function updateParticles(dt, mode, focusTarget) {
    for (const p of particleSystem) {
        if (p.instanced && p.instanced.index >= p.instanced.mesh.count) continue;
        p.update(dt, mode, focusTarget);
    }
    for (const m of instancedMeshes) m.instanceMatrix.needsUpdate = true;
}
