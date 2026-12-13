import {syncPrint,beginFilm,showPrint,holdFilm,gatherPrints,clearFilm} from './film.js';
import { STATE } from './config.js';
import { camera, controls, renderer } from './scene.js';
import { particleSystem } from './particle.js';
import { gift } from './gift.js';
import { cue } from './sounds.js';
import { starScreen } from './tree.js';

const el=id=>document.getElementById(id);
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const photos=()=>particleSystem.filter(p=>p.type==='PHOTO' && p.mesh.userData.blob).map(p=>p.mesh);
const value=id=>gift?.[id]||el(id).value.trim();
let list=[],index=0,deadline=0,left=0,paused=false,lastPhoto,finishAt=0,initialZoom,notice;
let effect=null;
let finalVolume=0,panStart=0,soften=0;
let pending=false,autoAt=0,restUntil=0,idleTimer;
function wakeFilm(){
    if(!STATE.story || restUntil)return;
    clearTimeout(idleTimer);
    document.body.classList.remove('quiet-film');
    if(!paused || finishAt)idleTimer=setTimeout(()=>{
        if(STATE.story && (!paused || finishAt))document.body.classList.add('quiet-film');
    },2300);
}
function leaveSpace(){
    if(restUntil)return;
    restUntil=performance.now()+2200;
    el('stop-ending').hidden=true;
    clearTimeout(idleTimer);
    STATE.dim=0;
    el('player').volume=finalVolume;
}
function select(i,delay=0){
    index=i;
    STATE.mode='TREE';
    STATE.focusTarget=null;
    el('position').textContent=(index+1)+' / '+list.length;
    const shot=list[index];
    const pace=value('pace');
    const duration=(pace==='quick'?2150:pace==='slow'?4300:2800)+Math.min(1500,(shot.userData.caption||'').length*65)+(i===list.length-1?800:0);
    showPrint(shot,i,list.length,duration,delay,list);
    if(!delay)cue('photo');
    left=duration+delay;deadline=performance.now()+left;
}
function play(){
    pending=false;
    if(STATE.story)return;
    if(STATE.loadingAlbum){pending=true;autoAt=performance.now();return;}
    const items=photos();
    effect=null;el('stardust').hidden=true;el('star-note').hidden=true;
    if(!items.length){el('album-message').textContent='先添加一张照片，就可以播放回忆。';return;}
    list=items;
    controls.reset();
    el('album').close();
    if(el('player').paused)el('play').click();
    document.body.classList.add('story');
    finalVolume=el('player').volume;
    soften=0;
    STATE.story=true;
    el('star-note').hidden=true;
    controls.enabled=false;
    panStart=performance.now();initialZoom=camera.position.clone();
    el('story-bar').hidden=false;
    paused=false;
    wakeFilm();
    el('pause').textContent='暂停';
    lastPhoto=null;
    select(0,beginFilm(gift?.name||el('recipient').value.trim(),value('preface')));
}
let invited=false;
function stop(){
    const invite=gift && finishAt && !invited && !el('webcam').srcObject;
    clearFilm();
    el('player').volume=finalVolume;
    STATE.dim=0;
    if(initialZoom){camera.position.copy(initialZoom);initialZoom=null;}
    STATE.story=false;
    controls.enabled=true;
    restUntil=0;clearTimeout(idleTimer);
    document.body.classList.remove('story','finale','quiet-film');
    el('story-bar').hidden=el('stop-ending').hidden=true;
    STATE.mode='TREE';
    STATE.focusTarget=null;
    finishAt=0;list=[];
    effect=null;el('stardust').hidden=true;
    window.dispatchEvent(new Event('pointermove'));
    if(invite){
        invited=true;
        el('after-film').hidden=false;
    }
}
function next(){
    if(index+1<list.length)return select(index+1);
    finishAt=performance.now()+gatherPrints(list);
    STATE.mode='TREE';STATE.focusTarget=null;
    document.body.classList.add('finale');
    el('story-bar').hidden=true;
    el('stop-ending').hidden=false;
    if(paused){paused=false;wakeFilm();}
}
function pause(){
    if(paused) deadline=performance.now()+left;
    else left=Math.max(0,deadline-performance.now());
    paused=!paused;holdFilm(paused);wakeFilm();
    el('pause').textContent=paused?'继续':'暂停';
}
function message(text){
    const note=el('star-note');
    note.textContent=text;note.hidden=false;
    clearTimeout(notice);
    notice=setTimeout(()=>note.hidden=true,5200);
}
function secret(){
    if(STATE.mode!=='TREE'||STATE.story||STATE.intro<6)return;
    message(value('secret')||'你是我这一年里，最亮的星。');
    cue('star');dust('wish');
}
export function initStory(){
    for(const name of ['pointermove','pointerdown','keydown','focusin'])
        window.addEventListener(name,wakeFilm,{passive:true});
    const panel=el('after-film');
    const dismiss=()=>{panel.hidden=true;};
    el('after-close').onclick=dismiss;
    el('after-camera').onclick=()=>{
        dismiss();
        if(!el('webcam').srcObject)el('camera-btn').dispatchEvent(new Event('review-photos'));
    };
    window.addEventListener('pointerdown',e=>{
        if(!panel.hidden && !panel.contains(e.target))dismiss();
    },true);
    window.addEventListener('keydown',e=>{if(e.key==='Escape')dismiss();});
    el('memories').addEventListener('click',dismiss);
    el('camera-btn').addEventListener('camera-unavailable',()=>{
        if(!STATE.story){
            el('after-title').textContent='暂时无法开启手势';
            el('after-copy').textContent=el('status-info').textContent||'请检查摄像头权限后重试。';
            el('after-camera').textContent='重新开启摄像头';
            panel.hidden=false;
        }
    });
    window.addEventListener('gift-lit',()=>{pending=!!gift?.photos?.length;},{once:true});
    function cancelAuto(){if(autoAt)pending=false;}
    for(const event of ['pointerdown','keydown','wheel'])window.addEventListener(event,cancelAuto,{passive:true});
    addEventListener('resize',()=>{if(STATE.story && initialZoom)initialZoom.copy(controls.position0);});
    el('album-play').onclick=el('memories').onclick=play;
    el('prev').onclick=()=>select((index+list.length-1)%list.length);
    el('next').onclick=next;el('pause').onclick=pause;
    el('end-story').onclick=el('stop-ending').onclick=stop;
    const canvas=renderer.domElement;
    let start,lastTap,wasFocused;
    canvas.addEventListener('pointerdown',e=>{if(e.isPrimary){start=e;wasFocused=STATE.mode==='FOCUS';}});
    canvas.addEventListener('pointerup',e=>{
        if(!start||start.pointerId!==e.pointerId)return;
        const dx=e.clientX-start.clientX,dy=e.clientY-start.clientY;
        start=null;
        if(!STATE.story && e.pointerType==='touch' && Math.hypot(dx,dy)<10){
            const now=performance.now();
            if(lastTap && now-lastTap.time<330 && Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<32){
                if(lastTap.focused){
                    STATE.mode='TREE';STATE.focusTarget=null;controls.reset();
                }
                lastTap=null;return;
            }
            lastTap={time:now,x:e.clientX,y:e.clientY,focused:wasFocused};
        }
        if(STATE.story || STATE.mode==='FOCUS'){
            if(Math.abs(dx)>55 && Math.abs(dy)<Math.abs(dx)*.6 && !finishAt){
                if(STATE.story) return dx<0?next():el('prev').click();
                const all=photos();
                if(all.length)STATE.focusTarget=all[(all.indexOf(STATE.focusTarget)+(dx<0?1:-1)+all.length)%all.length];
            }
            return;
        }
        const star=starScreen();
        if(Math.hypot(dx,dy)<8 && Math.hypot(star.x-e.clientX,star.y-e.clientY)<32)secret();
    });
    addEventListener('keydown',e=>{
        if(!STATE.story)return;
        if(e.key==='Escape')stop();
        else if(!finishAt && e.key==='ArrowRight')next();
        else if(!finishAt && e.key==='ArrowLeft')el('prev').click();
    });
    document.addEventListener('visibilitychange',()=>{if(document.hidden && STATE.story && !finishAt && !paused)pause();});
    el('fullscreen').onclick=async()=>{
        if(!document.fullscreenEnabled){
            document.body.classList.add('immersed');
            return;
        }
        try{if(document.fullscreenElement) await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
        catch{message('当前浏览器不支持全屏，可试试 F11');}
    };
    if(!document.fullscreenEnabled)el('fullscreen').textContent='沉浸欣赏';
    document.addEventListener('fullscreenchange',()=>el('fullscreen').textContent=document.fullscreenElement?'退出全屏':'全屏欣赏');
}
let starPlayed=false;
export function tickStory(){
    const now=performance.now();
    if(pending && !STATE.loadingAlbum && STATE.intro>=6 && !document.querySelector('dialog[open]')){
        if(!autoAt)autoAt=now+3700;
        if(now>=autoAt && photos().length){
            if(STATE.mode==='TREE')play();
            else pending=false;
        }
    }
    if(STATE.intro<1){starPlayed=false;el('star-note').hidden=true;}
    if(STATE.intro>4.47 && STATE.intro<5.65 && !starPlayed){
        starPlayed=true;cue('star');dust('burst');
    }
    if(restUntil){
        if(now>=restUntil)stop();
        return;
    }
    if(STATE.story){
        if(!finishAt && !paused){
            syncPrint();
            const target=index===list.length-1?Math.max(0,1-(deadline-now)/2600):0;
            soften+=(target-soften)*.12;
            el('player').volume=finalVolume*(1-.28*soften);
        }
        if(!finishAt && !paused && !reduced.matches && initialZoom){
            const travel=Math.min(1,(now-panStart)/4500);
            const a=Math.sin(travel*Math.PI)*.056;
            camera.position.copy(initialZoom).sub(controls.target).multiplyScalar(1-a).add(controls.target);
        }
        if(!finishAt && !paused && now>=deadline)next();
        if(finishAt){
            const t=(now-finishAt)/1000;
            if(t<0)return;
            if(el('memory-film')){clearFilm();cue('star');dust('burst');}
            const ease=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x);};
            STATE.dim=ease((t-.48)/1.7)*(1-ease((t-6.1)/2));
            el('player').volume=finalVolume*(1-.28*soften*(1-ease((t-5)/2))-.55*STATE.dim);
            if(t>1.25 && !effect) dust('text',value('ending')||'明年的雪，也想和你一起看');
            if(!reduced.matches){
                const k=Math.min(1,t/8);
                camera.position.copy(initialZoom).sub(controls.target).multiplyScalar(1+.22*k*k*(3-2*k)*(1-ease((t-5.4)/2.6))).add(controls.target);
            }
            if(t>8.7)leaveSpace();
        }
    }
    const current=STATE.mode==='FOCUS'?STATE.focusTarget:null;
    if(!STATE.story && current!==lastPhoto){
        lastPhoto=current;
        if(current)cue('photo');
        const note=current?.userData;
        el('caption').textContent=[note?.date,note?.caption].filter(Boolean).join('  ·  ');
        el('caption').hidden=!el('caption').textContent;
    }
    if(effect)paint(now);
}
function dust(kind,text=''){
    if(reduced.matches && kind!=='text')return;
    const canvas=el('stardust'), ctx=canvas.getContext('2d');
    const scale=Math.min(2,devicePixelRatio);
    const w=innerWidth,h=innerHeight;
    canvas.width=w*scale;canvas.height=h*scale;
    canvas.hidden=false;
    ctx.scale(scale,scale);
    const points=[];
    const origin=kind==='text'?{x:w/2,y:h*.5}:starScreen();
    if(kind==='text'){
        const mask=document.createElement('canvas');
        mask.width=960;mask.height=330;
        const c=mask.getContext('2d');
        c.fillStyle='#ffe4a9';c.textAlign='center';c.textBaseline='middle';
        const words=Array.from(text),len=Math.ceil(words.length/Math.ceil(words.length/13));
        const lines=[];
        for(let i=0;i<words.length;i+=len)lines.push(words.slice(i,i+len).join(''));
        c.font='bold 66px KaiTi,STKaiti,serif';
        lines.forEach((line,i)=>c.fillText(line,480,165+(i-(lines.length-1)/2)*85,930));
        const data=c.getImageData(0,0,960,330).data;
        const ratio=Math.min(w*.94/960,h*.36/330,.96);
        for(let y=0;y<330;y+=3)for(let x=0;x<960;x+=3)if(data[(y*960+x)*4+3]>90)points.push([(x-480)*ratio,(y-165)*ratio,Math.random(),Math.random()*6.28]);
        effect={mask,ratio};
    }else{
        effect={};
        for(let i=0;i<360;i++){
            const a=i/360*2*Math.PI;
            const r=(.02+Math.random()*.13)*Math.min(w,h);
            points.push([r*Math.cos(a),r*Math.sin(a),Math.random(),a]);
        }
    }
    Object.assign(effect,{kind,ctx,w,h,points,origin,start:performance.now()});
}
function paint(now){
    const {kind,ctx,w,h,points,origin,start,mask,ratio}=effect;
    const t=Math.max(0,(now-start)/1000),text=kind==='text';
    const life=text?7:1.55;
    if(t>=life || (kind==='burst' && STATE.intro===6 && !finishAt)){
        el('stardust').hidden=true;
        if(text && finishAt)leaveSpace();
        effect=null;return;
    }
    ctx.clearRect(0,0,w,h);
    ctx.save();ctx.translate(origin.x,origin.y);
    const fade=Math.min(1,(life-t)/.92,t*4);
    ctx.globalAlpha=fade;
    if(text){
        ctx.fillStyle='rgba(0,9,18,'+(.54*STATE.dim)+')';ctx.fillRect(-w/2,-h/2,w,h);
        ctx.globalAlpha=fade*(reduced.matches?1:Math.min(1,Math.max(0,t-1.24)));
        ctx.drawImage(mask,-480*ratio,-165*ratio,960*ratio,330*ratio);
    }
    if(!reduced.matches)for(const [x,y,n,a] of points){
        const q=Math.max(0,1-(t-n*.36)/(text?1.56:1.04));
        const k=Math.min(1,q*q);
        const drift=Math.max(0,t-life+.9);
        const size=(.8+n*1.7)*(text?.73:1);
        ctx.fillStyle='#ffe4ab';
        ctx.globalAlpha=fade*(.4+.6*n)*(text&&t>2?.29:1);
        const travel=text?k*Math.min(w,h)*.62:0;
        ctx.fillRect(x*(1-k)+Math.cos(a+t)*travel+drift*55*Math.sin(a),y*(1-k)+Math.sin(a+t)*travel-drift*45*n,size,size);
    }
    ctx.restore();
}
