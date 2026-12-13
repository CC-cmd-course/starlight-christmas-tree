import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Paint the distant sky and ridges once. Reflections use the live scene texture.
export function winterSky() {
    const canvas = document.createElement('canvas');
    const width = canvas.width = 2048;
    const height = canvas.height = 1152;
    const ctx = canvas.getContext('2d');
    let seed = 2512;
    function random() {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed / 4294967296;
    }
    const sky = ctx.createLinearGradient(0,0,0,height);
    for (const [offset,color] of [[0,'#030915'],[0.36,'#0b2034'],[0.65,'#23415a'],
        [0.82,'#567787'],[0.821,'#193549'],[1,'#071421']]) sky.addColorStop(offset,color);
    ctx.fillStyle = sky;
    ctx.fillRect(0,0,width,height);
    for (let i=0; i<1650; i++) {
        ctx.fillStyle = 'rgba(217,239,255,' + (0.15+random()*0.62) + ')';
        ctx.beginPath();
        ctx.arc(random()*width,random()*860,random()**3*1.55+0.3,0,Math.PI*2);
        ctx.fill();
    }
    const shore = 945;
    for (let layer=0; layer<3; layer++) {
        const ridge = new Float32Array(width);
        for (let x=0; x<width; x++) {
            const t = x/width;
            let h = 780 + layer*59 - Math.pow(Math.abs(t-0.5)*2,1.7)*(170-layer*54);
            for (let i=0; i<8; i++) {
                const frequency = 22 * 2**i;
                h += (56-layer*12) * Math.sin(t*frequency + 2.2*Math.sin(t*9+layer) + layer*4+i) / 1.95**i;
            }
            ridge[x] = h;
            ctx.fillStyle = ['#203a50','#122a3d','#091c2d'][layer];
            ctx.fillRect(x,h,1,shore-h);
            const slope = ridge[Math.max(x-10,0)]-h;
            const snow = Math.max(0, slope*1.9 + random()*5 + 4-layer*3);
            ctx.fillStyle = ['#69849b','#3b596d','#243c50'][layer];
            ctx.fillRect(x,h,1,snow);
        }
    }
    for (let x=0; x<width; x+=3) {
        const h = 4 + random()*34 + Math.abs(x-width/2)*0.026;
        ctx.fillStyle = '#071620';
        ctx.beginPath();
        ctx.moveTo(x-8,shore);
        ctx.lineTo(x,shore-h);
        ctx.lineTo(x+8,shore);
        ctx.fill();
    }
    for(const x of [188,221,458,635,1460,1498,1725,1908]){
        const y=shore-4;
        ctx.save();ctx.translate(x,y);ctx.scale(.55+random()*.38,.56+random()*.36);ctx.translate(-x,-y);
        ctx.fillStyle='#09131b';ctx.fillRect(x-16,y-18,32,20);
        ctx.beginPath();ctx.moveTo(x-21,y-17);ctx.lineTo(x,y-32);ctx.lineTo(x+21,y-17);
        ctx.fillStyle='#587488';ctx.fill();
        for(const dx of [-10,4]){
            const glow=ctx.createRadialGradient(x+dx,y-8,0,x+dx,y-8,24);
            glow.addColorStop(0,'#ffb25699');glow.addColorStop(1,'#ffa84700');
            ctx.fillStyle=glow;ctx.fillRect(x+dx-24,y-32,48,48);
            ctx.fillStyle='#ffe7a1';ctx.fillRect(x+dx,y-11,5,6);
        }
        ctx.restore();
    }
    for (let i=0; i<140; i++) {
        const x = random()*width;
        if (Math.abs(x-width/2)<340 || Math.sin(x*0.021)<0.2) continue;
        ctx.fillStyle = '#ffc987';
        ctx.fillRect(x,shore-random()*12,2+random()*3,2);
        ctx.fillStyle = '#ffd89c33';
        ctx.fillRect(x,shore+3,2,random()*22);
    }
    for (let i=0; i<1200; i++) {
        ctx.fillStyle = 'rgba(142,191,220,' + random()*0.1 + ')';
        ctx.fillRect(random()*width,shore+random()*208,random()*72,1);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

const vertex = `
    varying vec2 uvScene;
    void main() {
        uvScene = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
    }`;

const blur = `
    vec3 soften(vec2 p, vec2 stepUV) {
        vec3 sum = vec3(0.);
        float total = 0.;
        for (int i=-9; i<=9; i++) {
            float weight = exp(-float(i*i)/36.);
            sum += weight * min(texture2D(tDiffuse,p+float(i)*stepUV).rgb,vec3(1.4));
            total += weight;
        }
        return sum/total;
    }`;

export function createSoftPass() {
    return new ShaderPass({
        uniforms:{tDiffuse:{value:null}, stepX:{value:0}},
        vertexShader:vertex,
        fragmentShader:`
            varying vec2 uvScene;
            uniform sampler2D tDiffuse;
            uniform float stepX;
            ${blur}
            void main() {gl_FragColor = vec4(soften(uvScene,vec2(stepX,0.)),1.);}`,
    });
}

export function createLakePass() {
    return new ShaderPass({
        uniforms: {
            tDiffuse:{value:null}, time:{value:0}, focus:{value:0},
            intro:{value:6}, aspect:{value:1}, reflection:{value:1}, waterline:{value:0.155},
        },
        vertexShader: vertex,
        fragmentShader: `
            uniform sampler2D tDiffuse;
            uniform float time, focus, reflection, waterline, intro, aspect;
            varying vec2 uvScene;
            ${blur}
            void main() {
                vec2 p = uvScene;
                vec3 color = texture2D(tDiffuse,p).rgb;
                if(p.y<.17){
                    float glint=sin(p.x*9.+p.y*17.+time*.12+sin(630.*p.y+time)*.16);
                    color+=vec3(.001,.009,.008)*smoothstep(.0,.17,p.y)*(.6+.4*glint);
                }
                float age=intro-1.63;
                if(age>0. && age<1.6){
                    float dist=length(vec2((p.x-.5)*aspect-.23,(p.y-.18)*4.));
                    float ring=exp(-abs(dist-age*.26)*110.)*(1.-age/1.6);
                    color+=vec3(.46,.24,.062)*ring;
                }
                float depth = waterline-p.y;
                if (depth > 0. && reflection > 0.001) {
                    float swell=sin(p.x*23.+time*.46+sin(p.y*117.-time*.32));
                    float ripple = sin(p.y*506.+time*.9+swell) + sin(p.y*847.-time*.6+p.x*14.);
                    vec2 sky=vec2(p.x+.009*ripple,clamp(.49+depth*2.85+swell*.016+ripple*.012,.48,.985));
                    color+=texture2D(tDiffuse,sky).rgb*vec3(.085,.17,.16)*reflection*smoothstep(.01,.1,depth);
                    vec2 mirror = vec2(p.x + ripple*(0.001+depth*0.033),waterline+depth*1.6);
                    vec3 light = texture2D(tDiffuse,mirror).rgb;
                    light += texture2D(tDiffuse,mirror + vec2(0.003,0.004)).rgb;
                    light += texture2D(tDiffuse,mirror - vec2(0.003,0.004)).rgb;
                    color += min(light,vec3(2.)) * 0.15 * reflection * exp(-depth*10.);
                }
                if (focus > 0.001) {
                    color = mix(color,soften(p,vec2(0.,0.0019*focus))*0.55,focus);
                }
                gl_FragColor = vec4(color,1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
}

// A distant sky layer, rendered at the far depth so the scene occludes it.
export function createAurora(){
    const data=new Uint8Array(256*256);
    let seed=4815;
    for(let i=0;i<data.length;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        data[i]=seed>>>24;
    }
    const grain=new THREE.DataTexture(data,256,256,THREE.RedFormat);
    grain.wrapS=grain.wrapT=THREE.RepeatWrapping;
    grain.magFilter=grain.minFilter=THREE.LinearFilter;
    grain.needsUpdate=true;
    const material=new THREE.ShaderMaterial({
        uniforms:{clock:{value:0},aspect:{value:1},tint:{value:0},detail:{value:1},grain:{value:grain}},
        transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
        vertexShader:`
            varying vec2 skyUV;
            void main(){skyUV=uv;gl_Position=vec4(position.xy,.999999,1.);}
        `,
        fragmentShader:`
            uniform float clock,aspect,tint,detail;
            uniform sampler2D grain;
            varying vec2 skyUV;
            float n(float x,float y){return texture2D(grain,vec2(x,y)/256.).r;}
            vec3 curtain(vec2 uv,float phase,float height,float strength){
                float t=clock*(.066+.012*cos(phase))+phase;
                // Project rays towards the zenith, then bend the curtain at several scales.
                float x=uv.x*(1.+(uv.y-.64)*.29)+phase;
                float u=x+.072*sin(5.*x+t)+.036*sin(11.*x-t*.7);
                float wave=u*6.+t*.74;
                float fold=u+.045*sin(17.*u+1.4*sin(wave)-t*.9);
                float ridge=height+.009*sin(42.*fold+t*1.3+sin(7.*u-t))+.095*sin(wave)+.049*sin(fold*13.-t)+.018*sin(fold*32.+t*.8);
                float d=uv.y-ridge;
                float beam=fold+.016*d*cos(11.*fold+t)+.0035*sin(31.*uv.y+wave)+.017*d*sin(t+wave);
                float band=n(beam*15.+t,t*.25+1.);
                float fibres=.44+.31*n(beam*89.-t,4.+t*.44)+.25*n(beam*344.+t*.45,t*.7);
                float light=(.24+.76*band)*fibres*(.66+.34*cos(wave*.8+phase));
                float base=smoothstep(-.021,.018,d)*exp(-max(0.,d)*(6.+4.*band));
                float edge=exp(-abs(d)*51.);
                float haze=exp(-abs(d)*8.);
                vec3 hue=mix(vec3(.045,.92,.49),vec3(.054,.49,.59),.5+.5*sin(wave+t));
                hue=mix(hue,vec3(.36,.12,.59),smoothstep(.065,.25,d));
                return strength*light*(hue*(base+.36*edge)+vec3(.02,.09,.115)*haze);
            }
            void main(){
                if(skyUV.y<.43)discard;
                vec2 p=vec2((skyUV.x-.5)*min(aspect,2.2),skyUV.y);
                vec3 c=curtain(p,.2,.71,.215)+curtain(p,2.84,.63,.115);
                if(detail>.5)c+=curtain(p,5.61,.83,.072);
                if(tint>.5)c=tint>1.5?mix(c,c.gbr*vec3(1.1,.53,1.6)+c.b*.34,.64):mix(c,c.brg*vec3(.56,.6,1.1)+c.g*.24,.58);
                gl_FragColor=vec4(c*smoothstep(.43,.59,p.y),1.);
            }
        `
    });
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
    mesh.frustumCulled=false;
    mesh.renderOrder=-10;
    return mesh;
}
