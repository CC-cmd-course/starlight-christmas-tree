import * as THREE from 'three';
import { STATE } from './config.js';
import { camera, renderer } from './scene.js';
import { particleSystem } from './particle.js';

const cursor = document.getElementById('aim');
const outline = document.getElementById('highlight');
const corner = new THREE.Vector3();
let selected = null;
let locked = false;
let aimX=0,aimY=0;

export function clearAim() {
    selected = null;
    locked = false;
    cursor.hidden = outline.hidden = true;
    STATE.hand.aiming = false;
}

// Project the actual frame corners so landscape and portrait photos have different hit areas.
function closestPhoto(x, y, direct) {
    let best = null;
    let score = Infinity;
    for (const p of particleSystem) {
        if (p.type !== 'PHOTO') continue;
        const frame = p.mesh.children[0];
        const center = corner.setFromMatrixPosition(frame.matrixWorld).project(camera);
        if (center.z < -1 || center.z > 1) continue;
        const depth = center.z;
        let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
        for (const sx of [-0.7, 0.7]) {
            for (const sy of [-0.7, 0.7]) {
                corner.set(sx, sy, 0).applyMatrix4(frame.matrixWorld).project(camera);
                const px = (1 + corner.x) * innerWidth / 2;
                const py = (1 - corner.y) * innerHeight / 2;
                left = Math.min(left, px);
                right = Math.max(right, px);
                top = Math.min(top, py);
                bottom = Math.max(bottom, py);
            }
        }
        if (right < 0 || left > innerWidth || bottom < 0 || top > innerHeight) continue;
        const distance = Math.hypot(Math.max(0, left-x, x-right), Math.max(0, top-y, y-bottom));
        if (direct && distance > 6) continue;
        // Keep a small margin at a shared edge but let a deliberate move into a neighbour win.
        const inside=Math.max(0,Math.min(x-left,right-x,y-top,bottom-y));
        const rank=direct?distance:distance-Math.min(14,inside)*.75-(selected===p.mesh?6:0);
        if (rank < score || (rank === score && depth < best.depth)) {
            best = {mesh:p.mesh, left, top, right, bottom, depth};
            score = rank;
        }
    }
    return best;
}

export function aimPhoto(x, y, pinch) {
    // Commit the visible preview before the final finger motion shifts the midpoint.
    if (pinch && selected?.parent && (locked || STATE.hand.aiming)) {
        locked = true;
        return selected;
    }
    const px = Math.min(innerWidth, Math.max(0, x * innerWidth));
    const py = Math.min(innerHeight, Math.max(0, y * innerHeight));
    const best = closestPhoto(px, py, false);
    if (!best) {
        clearAim();
        return null;
    }
    const continuous=selected===best.mesh;
    selected = best.mesh;
    locked = pinch;
    cursor.hidden = outline.hidden = false;
    const centerX = (best.left + best.right) / 2;
    const centerY = (best.top + best.bottom) / 2;
    const distance = Math.hypot(centerX - px, centerY - py);
    const radius=Math.min(118,68+Math.hypot(best.right-best.left,best.bottom-best.top)*.32);
    const u=Math.min(1,distance/radius);
    const attraction=.88*(1-u*u*(3-2*u));
    const tx=px+(centerX-px)*attraction,ty=py+(centerY-py)*attraction;
    const shift=Math.hypot(tx-aimX,ty-aimY);
    const k=continuous&&!pinch?Math.min(1,.23+shift/28):1;
    aimX+=(tx-aimX)*k;
    aimY+=(ty-aimY)*k;
    cursor.style.transform = 'translate(' + aimX + 'px,' + aimY + 'px)';
    Object.assign(outline.style, {
        left: (best.left - 5) + 'px', top: (best.top - 5) + 'px',
        width: (best.right-best.left + 10) + 'px', height: (best.bottom-best.top + 10) + 'px',
    });
    return selected;
}

export function initPhotoPicking() {
    const canvas = renderer.domElement;
    let start;
    canvas.addEventListener('pointerdown', event => {
        start = event.isPrimary && event.button === 0 ? event : null;
    });
    canvas.addEventListener('pointercancel', () => { start = null; });
    canvas.addEventListener('pointerup', event => {
        if (STATE.story || start?.pointerId !== event.pointerId || STATE.mode === 'FOCUS') return;
        if (Math.hypot(event.clientX-start.clientX, event.clientY-start.clientY) > 6) return;
        const hit = closestPhoto(event.clientX, event.clientY, true);
        if (!hit) return;
        clearAim();
        STATE.mode = 'FOCUS';
        STATE.focusTarget = hit.mesh;
        if(event.pointerType==='touch' && !matchMedia('(prefers-reduced-motion:reduce)').matches)navigator.vibrate?.(9);
    });
}
