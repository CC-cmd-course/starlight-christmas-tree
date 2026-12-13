let audio, bus;
export function initSounds(){
    const input=document.getElementById('sounds');
    try {input.checked=localStorage.getItem('tree-sounds')!=='off';} catch{}
    input.onchange=()=>{
        if(bus) bus.gain.value=input.checked?1:0;
        try {localStorage.setItem('tree-sounds',input.checked?'on':'off');} catch{}
    };
    function ready(){
        if(!input.checked || !window.AudioContext)return;
        if(!audio){
            audio=new AudioContext();
            bus=audio.createGain();
            bus.connect(audio.destination);
        }
        if(audio.state==='suspended')audio.resume().catch(()=>{});
    }
    addEventListener('pointerdown',ready,{passive:true});
    addEventListener('keydown',ready);
}
export function cue(key){
    if(!bus || !bus.gain.value)return;
    const now=audio.currentTime;
    function tone(freq,wait,duration,level){
        const o=audio.createOscillator(),g=audio.createGain();
        o.frequency.value=freq;
        g.gain.setValueAtTime(.0001,now+wait);
        g.gain.exponentialRampToValueAtTime(level,now+wait+.012);
        g.gain.exponentialRampToValueAtTime(.0001,now+wait+duration);
        o.connect(g).connect(bus);o.start(now+wait);o.stop(now+wait+duration);
    }
    function rustle(wait,duration,freq,level){
        const count=Math.round(audio.sampleRate*duration);
        const b=audio.createBuffer(1,count,audio.sampleRate), data=b.getChannelData(0);
        for(let i=0;i<count;i++)data[i]=(Math.random()*2-1)*Math.sin(Math.PI*i/count)*level*(.65+.35*Math.sin(i*.002));
        const n=audio.createBufferSource(), filter=audio.createBiquadFilter();
        filter.type='bandpass';filter.frequency.value=freq;
        n.buffer=b;n.connect(filter).connect(bus);n.start(now+wait);
    }
    if(key==='seal'){rustle(0,.09,1200,.2);tone(1175,0,.8,.038);rustle(.1,1.8,420,.115);rustle(2.38,.6,2200,.035);}
    if(key==='star') [1175,1760,2349].forEach((n,i)=>tone(n,i*.13,1.8,.026));
    if(key==='photo')tone(784,0,.35,.014);
}
