// Estimate only coherent horizontal movement while landmark inference loads.
// Sparse block matching avoids treating exposure changes as motion.
const W=96,H=64;
export function horizontalMotion(prev,next){
    const votes=new Uint16Array(17);
    let active=0;
    for(let y=8;y<=H-8;y+=6)for(let x=12;x<=W-12;x+=6){
        const center=y*W+x;
        let delta=0,edge=0;
        for(let j=-3;j<=3;j+=2)for(let i=-3;i<=3;i+=2){
            const p=center+j*W+i;
            delta+=Math.abs(prev[p]-next[p]);
            edge+=Math.abs(prev[p-1]-prev[p+1]);
        }
        if(delta<200)continue;
        active++;
        if(edge<120)continue;
        let best=delta,shift=0;
        for(let dx=-8;dx<=8;dx++){
            if(!dx)continue;
            for(let dy=-2;dy<=2;dy++){
                const offset=dy*W+dx;
                let error=0;
                for(let j=-3;j<=3;j+=2)for(let i=-3;i<=3;i+=2){
                    const p=center+j*W+i;
                    error+=Math.abs(prev[p]-next[p+offset]);
                }
                if(error<best){best=error;shift=dx;}
            }
        }
        if(shift && best<delta*.54 && best<395)votes[shift+8]++;
    }
    if(active<4 || active>70)return 0;
    let weight=0,result=0;
    for(let i=0;i<17;i++){
        if(i===8)continue;
        const near=(votes[i-1]||0)+votes[i]+(votes[i+1]||0);
        if(near>weight){weight=near;result=i-8;}
    }
    return weight>=Math.max(4,active*.32)?result:0;
}

export function startMotion(video,enabled,turn){
    const canvas=document.createElement('canvas');
    canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    if(!ctx)return ()=>{};
    let prev=null,last=0,dir=0,velocity=0,frame=0,stamp=-1;
    function tick(now){
        if(!enabled()){
            prev=null;dir=velocity=0;
        }else{
            if(now-last>=45 && video.readyState>=2 && stamp!==video.currentTime){
                stamp=video.currentTime;
                ctx.drawImage(video,0,0,W,H);
                const pixels=ctx.getImageData(0,0,W,H).data;
                const gray=new Uint8Array(W*H);
                for(let i=0;i<gray.length;i++)gray[i]=(pixels[i*4]+pixels[i*4+1]*2+pixels[i*4+2])>>2;
                const dx=prev && now-last<150?horizontalMotion(prev,gray):0;
                if(dx && dir===Math.sign(dx))velocity-=Math.max(-6,Math.min(6,dx))*.019;
                dir=Math.sign(dx);
                prev=gray;last=now;
            }
            if(Math.abs(velocity)>.0001){turn(velocity*.32);velocity*=.68;}
        }
        frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
}
