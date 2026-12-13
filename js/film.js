import {musicPulse,startPulse,stopPulse} from './music.js';
import {starScreen} from './tree.js';

const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const stage=document.createElement('div');
stage.id='memory-film';
stage.setAttribute('aria-hidden','true');
const caption=document.getElementById('caption');
let active, drift, held=false,shimmer=0;
function placeCaption(){
    if(!active)return;
    const height=active.firstChild.offsetHeight;
    const gap=(innerHeight*.565-height/2)-Math.min(52,innerHeight*.07);
    caption.style.setProperty('--note-top',Math.max(0,gap)+'px');
}
addEventListener('resize',placeCaption);
const ease='cubic-bezier(.22,.68,.22,1)';
function motion(node,frames,duration,delay=0,easing=ease){
    return node.animate(frames,{duration,delay,easing,fill:'both'});
}
function print(mesh,limit=1280){
    const source=mesh.children[1].material.map.image;
    const paper=document.createElement('canvas');
    const scale=Math.min(1,limit/Math.max(source.width,source.height));
    paper.width=Math.max(1,Math.round(source.width*scale));
    paper.height=Math.max(1,Math.round(source.height*scale));
    paper.getContext('2d').drawImage(source,0,0,paper.width,paper.height);
    return paper;
}
function note(content){
    const line=document.createElement('div');
    line.className='memory-line';
    line.textContent=content;
    stage.append(line);
    return line;
}
let swell=0;
const player=document.getElementById('player');
export function syncPrint(){
    if(!active||held||reduced.matches)return;
    swell+=(musicPulse(player)-swell)*.11;
    active.firstChild.style.scale=(1+swell*.012).toFixed(4);
}
export function beginFilm(name,preface){
    document.body.append(stage);
    held=false;
    if(reduced.matches)return 0;
    swell=0;startPulse();
    const line=note(preface||(name?name+'，还记得吗？':'还记得吗？'));
    motion(line,[{opacity:0,transform:'translateY(10px)'},{opacity:1,offset:.32},{opacity:1,offset:.74},{opacity:0,transform:'translateY(-6px)'}],2760,0,'ease-in-out');
    return 2500;
}
export function holdFilm(on){
    held=on;
    if(drift)on?drift.pause():drift.play();
}
export function showPrint(mesh,i,count,duration,delay,list){
    const sign=i%2?1:-1;
    const calm=reduced.matches;
    const last=i===count-1;
    const old=active;
    if(old){
        stage.querySelectorAll('.memory-shot').forEach(n=>{if(n!==old)n.remove();});
        stage.querySelectorAll('.memory-line').forEach(n=>n.remove());
        motion(old,calm?[{opacity:1},{opacity:0}]:[
            {opacity:Number(getComputedStyle(old).opacity),transform:getComputedStyle(old).transform},
            {opacity:0,transform:'translate('+(-sign*21)+'vw,-6vh) rotate('+(-sign*9)+'deg) scale(.72)'}
        ],calm?150:720).onfinish=()=>old.remove();
    }
    active=document.createElement('div');
    active.className='memory-shot';
    const paper=print(mesh);
    active.append(paper);
    stage.append(active);
    // A pair of earlier prints sits behind the current one, without revealing future frames.
    if(!calm && i>=2 && !last && (i===Math.floor(count/2)||i%6===5)){
        for(const side of [-1,1]){
            active.classList.add('with-echoes');
            const echo=print(list[i-(side<0?2:1)],480);
            echo.className='echo-print';
            active.append(echo);
            motion(echo,[{opacity:0,transform:'scale(.68)'},{opacity:.86,transform:'translate('+side*29+'vw,-4vh) rotate('+side*13+'deg)'}],680,delay+160);
        }
    }
    const entrances=['translateY(14vh) rotate(-6deg) scale(.66)','translateX(42vw) rotate(10deg) scale(.84)','translate(-32vw,-10vh) rotate(-12deg) scale(.72)','translateY(-16vh) rotate(4deg) scale(.85)'];
    const start=last && i?'translateY(4vh) scale(.81)':entrances[i%4];
    motion(active,calm?[{opacity:0},{opacity:1}]:[
        {opacity:0,transform:start},{opacity:1,offset:.65},{opacity:1,transform:'none'}
    ],calm?160:last?1100:850,delay);
    drift=calm?null:motion(paper,[
        {transform:'scale(.95) rotate('+(sign*1.6)+'deg)'},
        {transform:last?'scale(1.055) rotate(0deg)':'scale(1.025) rotate('+(-sign*.65)+'deg)'}
    ],duration,delay,'ease-in-out');
    holdFilm(held);
    const {date,caption:text}=mesh.userData;
    caption.textContent=[date,text].filter(Boolean).join('  ·  ');
    caption.hidden=!caption.textContent;
    caption.scrollTop=0;
    placeCaption();
    caption.getAnimations().forEach(a=>a.cancel());
    if(!caption.hidden)motion(caption,[{opacity:0},{opacity:1}],calm?150:570,delay+(calm?0:480));
}
export function gatherPrints(list){
    caption.hidden=true;
    if(reduced.matches){clearFilm();return 0;}
    const bounds=active.firstChild.getBoundingClientRect();
    const visible=getComputedStyle(active).opacity;
    stage.replaceChildren();
    active=drift=null;
    const total=Math.min(list.length,innerWidth<600?3:5);
    const star=starScreen();
    const dest='translate('+(star.x-innerWidth/2)+'px,'+(star.y-innerHeight/2)+'px) scale(.015)';
    for(let j=0;j<total;j++){
        const u=total===1?0:j/(total-1)-.5;
        const mesh=list[Math.round((u+.5)*(list.length-1))];
        const pic=print(mesh,640);
        pic.className='memory-fan';
        stage.append(pic);
        const start='translate('+(bounds.left+bounds.width/2-innerWidth/2)+'px,'+(bounds.top+bounds.height/2-innerHeight/2)+'px) scale('+(bounds.width/pic.offsetWidth)+')';
        const pose='translate('+(u*(total===2?38:57))+'vw,'+(u*u*30-5)+'vh) rotate('+(u*30)+'deg)';
        motion(pic,[
            {opacity:j===total-1?Number(visible):0,transform:j===total-1?start:'scale(.35)'},
            {opacity:1,transform:pose,offset:.32},{opacity:1,transform:pose,offset:.63},
            {opacity:0,transform:dest}
        ],3200,j*105,'ease-in-out');
    }
    constellation(star,total);
    motion(stage,[{opacity:1},{opacity:0}],1250,3180);
    return 4450;
}
function constellation(star,count){
    const canvas=document.createElement('canvas');
    canvas.className='constellation';
    stage.append(canvas);
    const w=innerWidth,h=innerHeight,ratio=Math.min(devicePixelRatio,1.5);
    canvas.width=w*ratio;canvas.height=h*ratio;
    const ctx=canvas.getContext('2d');
    ctx.scale(ratio,ratio);
    const points=Array.from({length:w<600?240:460},(_,i)=>{
        const y=Math.sqrt(Math.random()),angle=i*2.39996;
        const group=count===1?0:(i%count)/(count-1)-.5;
        return {x:w*(.5+group*(count===2?.38:.57)),y:h*(.45+group*group*.3),
            tx:star.x+Math.cos(angle)*y*Math.min(h*.21,w*.38),ty:star.y+y*(h*.82-star.y),
            angle,delay:Math.random()*.42,size:.7+Math.random()*1.45};
    });
    const start=performance.now();
    function draw(now){
        const t=(now-start)/1000;
        if(t>=4.45)return;
        if(t>2){
            ctx.clearRect(0,0,w,h);
            ctx.fillStyle='#ffe3a3';
            for(const p of points){
                const u=Math.min(1,Math.max(0,(t-2-p.delay)/1.32));
                const a=u*u*(3-2*u),r=Math.sin(u*Math.PI)*h*.16;
                ctx.globalAlpha=Math.min(1,u*5)*(.61+.21*Math.cos(p.angle+t));
                ctx.fillRect(p.x+(p.tx-p.x)*a+r*Math.sin(p.angle+u*3),p.y+(p.ty-p.y)*a+r*Math.cos(p.angle+u*3),p.size,p.size);
            }
        }
        shimmer=requestAnimationFrame(draw);
    }
    shimmer=requestAnimationFrame(draw);
}
export function clearFilm(){
    stopPulse();
    cancelAnimationFrame(shimmer);
    stage.getAnimations({subtree:true}).forEach(a=>a.cancel());
    stage.replaceChildren();stage.remove();
    caption.getAnimations().forEach(a=>a.cancel());
    caption.hidden=true;
    caption.style.removeProperty('--note-top');
    active=drift=null;
}
