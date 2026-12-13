// Coordinates are in the envelope's 540 x 330 design space.
const tau = Math.PI*2;
const clamp = n => Math.min(1,Math.max(0,n));
const smooth = n => (n=clamp(n), n*n*(3-2*n));
const {sin,cos} = Math;

export function ignite(mail,timeline) {
    const pocket = mail.querySelector('.pocket');
    const canvas = document.createElement('canvas');
    canvas.className = 'spell';
    canvas.setAttribute('aria-hidden','true');
    canvas.width = 1080;
    canvas.height = 1260;
    const ctx = canvas.getContext('2d');
    if (!ctx) return ()=>{};
    mail.append(canvas);
    ctx.scale(1.5,1.5);
    ctx.translate(90,300);
    const flame = document.createElement('canvas');
    flame.width = 300;
    flame.height = 300;
    const fc = flame.getContext('2d');
    const pixels = fc.createImageData(300,300);
    const field = Float32Array.from({length:65536},()=>Math.random());
    function noise(x,y) {
        const i = Math.floor(x), j = Math.floor(y);
        const k = (i+256*j)&65535;
        const u = smooth(x-i), v = smooth(y-j);
        return (1-v)*((1-u)*field[k]+u*field[(k+1)&65535])+
            v*((1-u)*field[(k+256)&65535]+u*field[(k+257)&65535]);
    }
    const sparks = Array.from({length:250},(_,i)=>{
        const x = Math.random()*540;
        const dist = Math.abs(x-270)/270;
        const late = i>155;
        return {x, y:211*(1-dist), t:late ? 1.27+Math.random()*.78 : .1+dist*.8+Math.random()*.34,
            drift:(Math.random()-.5)*110, speed:65+Math.random()*165,
            life:.45+Math.random()*.92, size:Math.random()*1.65+.5,late};
    });
    function halo(x,y,r,alpha) {
        const g=ctx.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,'rgba(255,203,92,'+alpha+')');
        g.addColorStop(.34,'rgba(255,99,12,'+alpha*.55+')');
        g.addColorStop(1,'rgba(255,52,5,0)');
        ctx.fillStyle=g;
        ctx.fillRect(x-r,y-r,2*r,2*r);
    }
    function seal(t) {
        const a = smooth(t/.23)*smooth((1.53-t)/.65);
        if (!a) return;
        ctx.save();
        ctx.translate(270,201);
        ctx.globalAlpha=a;
        halo(0,0,165,.68);
        ctx.rotate(t*.67);
        const r=37+22*smooth(t/1.4);
        ctx.strokeStyle='#ffe297';
        ctx.lineWidth=1;
        ctx.beginPath();
        for (const radius of [r,r+5,r*1.31]) {
            ctx.moveTo(radius,0);
            ctx.arc(0,0,radius,0,tau);
        }
        for(let i=0;i<72;i++) {
            ctx.rotate(tau/72);
            ctx.moveTo(r+6,0);
            ctx.lineTo(r+(i%6===0?16:9),0);
        }
        ctx.stroke();
        ctx.font='14px Georgia';
        ctx.textAlign='center';
        ctx.fillStyle='#ffe4ad';
        for(const glyph of ['✧','☾','✦','♢','✶','✧','☽','✦']){
            ctx.rotate(tau/8);
            ctx.fillText(glyph,0,-r*1.31-8);
        }
        ctx.rotate(-t*1.3);
        ctx.fillStyle='#fff6bf';
        for(let i=0;i<12;i++){
            ctx.rotate(tau/12);
            ctx.beginPath();
            ctx.moveTo(r*1.31-5,0);
            ctx.lineTo(r*1.31,-2);
            ctx.lineTo(r*1.31+5,0);
            ctx.lineTo(r*1.31,2);
            ctx.fill();
        }
        ctx.restore();
    }

    // The same moving edge drives the cutout and the hottest band of the fire.
    function edge(x,t){
        const d=Math.abs(x-270)/270;
        const seam=211*(1-d);
        const f=smooth((t-1.17-.14*d)/1.11);
        return seam+(360-seam)*f+sin(f*Math.PI)*((noise(x*.032,t*2)-.5)*55+(noise(x*.14,t*3)-.5)*15);
    }
    function burn(t,dy) {
        if(t>1.17){
            const path=[];
            for(let x=0;x<=540;x+=4)
                path.push((x/5.4)+'% '+Math.min(100,edge(x,t)/3.3)+'%');
            pocket.style.clipPath='polygon('+path.join(',')+',100% 100%,0 100%)';
        }
        const data=pixels.data;
        data.fill(0);
        for(let i=12;i<289;i++){
            const x=2*i-30, d=Math.abs(x-270)/270;
            const power=smooth((t-.08-d*.78)/.22)*smooth((2.48-t)/.63)*clamp((1.03-d)*24);
            if(!power) continue;
            const y=edge(x,t);
            const base=(y+180)/2;
            for(let j=Math.max(0,Math.floor(base-79));j<base+15;j++){
                const h=(base-j)*2;
                const wind=noise(x*.026,j*.037+t*4.6)-.5;
                const u=x+wind*Math.max(0,h)*.46+sin(t*7+x*.08)*4;
                const n=noise(u*.052,j*.04+t*6)*.66+noise(u*.13,j*.09+t*10)*.24+noise(u*.28,j*.2+t*14)*.1;
                const heat=h<0 ? 1+h/27 : 1.04-h/(86*power+3)+(n-.5)*1.55*Math.min(1,h/18);
                if(heat<=0) continue;
                const k=4*(j*300+i);
                data[k]=255;
                data[k+1]=Math.min(255,48+201*heat);
                data[k+2]=Math.max(0,(heat-.63)*375);
                data[k+3]=power*204*clamp(heat*1.85)*clamp(heat*1.2);
            }
        }
        fc.putImageData(pixels,0,0);
        ctx.drawImage(flame,-30,dy-180,600,600);
        for(let x=0;x<=540;x+=36){
            const d=Math.abs(x-270)/270;
            halo(x,dy+edge(x,t)-12,74,.24*smooth((t-.1-d*.78)/.22)*smooth((2.42-t)/.71));
        }
    }
    let request;
    function draw(){
        const t=(timeline.currentTime||0)/1000;
        ctx.clearRect(-90,-300,720,840);
        if(t>3.3 || !canvas.isConnected) return;
        const dy=(pocket.getBoundingClientRect().top-mail.getBoundingClientRect().top)*330/mail.offsetHeight;
        ctx.globalCompositeOperation='lighter';
        ctx.globalAlpha=1-.4*smooth((t-1.12)/.62);
        if(t<2.5) burn(t,dy);
        else pocket.style.clipPath='inset(100% 0 0)';
        ctx.globalAlpha=1;
        seal(t);
        for(const p of sparks){
            const age=t-p.t, f=age/p.life;
            if(f<0||f>1) continue;
            const x=p.x+p.drift*age+11*sin(age*7+p.x);
            const y=(p.late?edge(p.x,p.t)+75:p.y)-age*p.speed;
            const r=p.size*(1-f*.62);
            ctx.globalAlpha=smooth(f*9)*smooth((1-f)*2)*smooth((3.2-t)/.68);
            halo(x,y,r*5,.65);
            ctx.fillStyle='#ffdf93';
            ctx.beginPath();
            ctx.ellipse(x,y,r*.65,r*1.55,.35*sin(x),0,tau);
            ctx.fill();
        }
        ctx.globalAlpha=1;
        request=requestAnimationFrame(draw);
    }
    request=requestAnimationFrame(draw);
    return ()=>{cancelAnimationFrame(request);canvas.remove();pocket.style.clipPath='';};
}
