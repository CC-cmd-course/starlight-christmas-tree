import { ignite } from './fire.js';
import { STATE } from './config.js';
import { cue } from './sounds.js';
import { controls, camera } from './scene.js';

const el = id => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let started = 0;
let closing = false;

export function showLetter(data, preview = false, reread = false) {
    const dialog = el('letter');
    dialog.dataset.stock=data.stock||'ivory';
    dialog.dataset.handwriting=data.handwriting||'kai';
    dialog.dataset.flame=data.flame||'gold';
    dialog.classList.toggle('writing',!reread);
    el('letter-to').textContent = data.name ? '亲爱的' + data.name + '，' : '亲爱的你，';
    el('letter-text').textContent = data.body || '想把这一年里，和你有关的好时光，都挂在这棵树上。\n\n愿你在寻常的日子里，也能遇见意想不到的温柔。天冷记得把围巾系好，看到第一场雪的时候，记得告诉我。\n\n圣诞快乐。';
    el('signature').textContent = data.sender || '想念你的人';
    el('return-editor').hidden = !preview;
    el('return-editor').onclick = () => dialog.close();
    el('unwrap').textContent = reread ? '回到圣诞树' : '点亮圣诞树';
    dialog.oncancel = e => { if (!preview && !reread) e.preventDefault(); };
    prepareEnvelope(dialog, data.name, reread);
    dialog.showModal();
    if (!reread) el('wax').focus({preventScroll:true});
    dialog.querySelector('.letter-copy').scrollTop = 0;
    el('unwrap').onclick = () => {
        if (closing || dialog.classList.contains('sealed') || dialog.classList.contains('opening')) return;
        if (reread) return dialog.close();
        if (preview) el('gift-dialog').close();
        if (el('player').paused) el('play').click();
        closing = true;
        dialog.classList.add('depart');
        el('return-editor').hidden = true;
        replayIntro();
        if(!preview)window.dispatchEvent(new Event('gift-lit'));
        setTimeout(() => {
            dialog.close();
            dialog.classList.remove('depart');
            closing = false;
        }, reduced.matches ? 0 : 920);
    };
}

export function replayIntro() {
    STATE.mode = 'TREE';
    STATE.focusTarget = null;
    if (reduced.matches) return;
    controls.reset();
    camera.zoom=.85;
    camera.updateProjectionMatrix();
    controls.enabled = false;
    STATE.intro = 0;
    started = performance.now();
    document.body.classList.add('cinema');
    el('skip-intro').hidden = false;
    el('skip-intro').onclick = finish;
}

function finish() {
    camera.zoom=1;
    camera.updateProjectionMatrix();
    STATE.intro = 6;
    controls.enabled = true;
    el('skip-intro').hidden = true;
    document.body.classList.remove('cinema');
    window.dispatchEvent(new Event('pointermove'));
}

export function tickIntro() {
    if (STATE.intro >= 6) return;
    STATE.intro = (performance.now() - started) / 1000;
    const k=Math.min(1,STATE.intro/5.6);
    camera.zoom=.85+.15*k*k*(3-2*k);
    camera.updateProjectionMatrix();
    if (STATE.intro >= 6) finish();
}

function prepareEnvelope(dialog, name, reread) {
    const mail = el('envelope'), wax = el('wax');
    const packet = dialog.querySelector('.packet'), actions = dialog.querySelector('.letter-actions');
    const address = el('address');
    address.textContent = name ? 'To  ·  ' + name : 'For You';
    address.setAttribute('font-size',Math.min(21,320/(Array.from(name || '').length+3)));
    dialog.classList.toggle('sealed', !reread);
    dialog.classList.remove('opening');
    mail.hidden = reread;
    packet.inert = actions.inert = !reread;
    dialog.setAttribute('aria-labelledby',reread ? 'letter-to' : 'address');
    if (reread) return;
    const moves = [];
    const panel = document.createElement('div');
    panel.className = 'turn-panel';
    panel.inert = true;
    let extinguish;
    const clear = () => {
        extinguish?.();
        panel.remove();
        moves.splice(0).forEach(animation => animation.cancel());
    };
    const finish = () => {
        clear();
        dialog.classList.remove('sealed','opening');
        mail.hidden = true;
        packet.inert = actions.inert = false;
        if(!reduced.matches){
            const body=el('letter-text');
            const height=parseFloat(getComputedStyle(body).lineHeight);
            const rows=Math.min(16,Math.max(1,Math.round(body.offsetHeight/height)));
            const clips=[];
            for(let row=0;row<rows;row++){
                const top=row*height, bottom=top+height;
                for(const x of [0,100]){
                    clips.push({clipPath:'polygon(0 0,100% 0,100% '+top+'px,'+x+'% '+top+'px,'+x+'% '+bottom+'px,0 '+bottom+'px)',offset:(row+x/100)/rows});
                }
            }
            const duration=Math.min(rows*480,3200);
            const ink=body.animate(clips,{duration,fill:'backwards'});
            const sign=el('signature').animate([{opacity:0},{opacity:1}],
                {duration:380,delay:duration,fill:'backwards'});
            const copy=dialog.querySelector('.letter-copy');
            const reveal=()=>{
                ink.cancel();
                sign.cancel();
                copy.removeEventListener('scroll',reveal);
            };
            copy.addEventListener('scroll',reveal,{once:true});
            dialog.addEventListener('close',reveal,{once:true});
        }
        dialog.setAttribute('aria-labelledby','letter-to');
        dialog.querySelector('.letter-copy').focus({preventScroll:true});
    };
    dialog.addEventListener('close', clear, {once:true});
    wax.onclick = () => {
        if (!dialog.classList.contains('sealed')) return;
        if (reduced.matches) return finish();
        if(matchMedia('(pointer:coarse)').matches)navigator.vibrate?.(12);
        cue('seal');
        dialog.classList.replace('sealed','opening');
        const h = mail.offsetHeight, ph = packet.offsetHeight;
        const mid = (dialog.offsetHeight - ph)/2;
        const scale = Math.min(.93*mail.offsetWidth/packet.offsetWidth,1.7*h/ph);
        const move = (target,frames,duration,delay=0,easing='cubic-bezier(.42,0,.22,1)') => {
            const node = typeof target === 'string' ? dialog.querySelector(target) : target;
            const a = node.animate(frames,{duration,delay,easing,fill:'both'});
            moves.push(a);
            return a;
        };
        move(wax,[{transform:'none'},{transform:'scale(.92)',offset:.22},{transform:'translateY(-7px) rotate(-28deg) scale(.48)',opacity:0}],790);
        move('.mail-note',[{opacity:1},{opacity:0}],280);
        move('.lid',[{transform:'perspective(950px) rotateX(0deg)',zIndex:5},
            {transform:'perspective(950px) rotateX(90deg)',zIndex:5,offset:.5},
            {transform:'perspective(950px) rotateX(91deg)',zIndex:1,offset:.505},
            {transform:'perspective(950px) rotateX(177deg)',zIndex:1}],1050,850);
        // Switch faces at the edge-on frame even when the browser flattens the 3D layer.
        move('.outside',[{opacity:1},{opacity:0}],12,1369);
        move('.inside',[{opacity:0},{opacity:1}],12,1369);
        for (const face of ['.lid','.lining','.pocket']) {
            move(face,[{translate:'0 0',opacity:1},{translate:'0 '+h*.34+'px',opacity:1,offset:.46},
                {translate:'0 '+h*1.17+'px',opacity:0}],1400,1330,'cubic-bezier(.45,0,.54,1)');
        }
        const start = mid+ph*scale*.25;
        const raised = mid-h*.24;
        move(packet,[{transform:'translateY('+start+'px) scale('+scale+')'},
            {transform:'translateY('+raised+'px) scale('+scale+')',offset:.55,easing:'ease-out'},
            {transform:'none'}],1850,1420,'cubic-bezier(.36,0,.38,1)');
        // Two faces rotate around the same crease. Only the lower half of the copy is visible.
        const page = packet.querySelector('.paper').cloneNode(true);
        page.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
        panel.append(page);
        packet.append(panel);
        move('.fold',[{transform:'perspective(1200px) rotateX(180deg)'},{transform:'perspective(1200px) rotateX(90deg)'}],550,2420,'ease-in');
        const unfold = move(panel,[{transform:'perspective(1200px) rotateX(90deg)',filter:'brightness(.73)'},
            {transform:'perspective(1200px) rotateX(0deg)',filter:'brightness(1)'}],590,2970,'cubic-bezier(.15,.62,.33,1)');
        unfold.onfinish = finish;
        extinguish = ignite(mail,unfold);
    };
}
