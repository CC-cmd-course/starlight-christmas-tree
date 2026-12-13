import * as THREE from 'three';

// A time-sampled path keeps the length independent of the frame rate.
// All three filaments, their glow and the falling embers share one draw call.
export function createTrail() {
    const positions = [], samples = [];
    function sample(age, strand, phase, spread) {
        positions.push(0,0,0);
        samples.push(age,strand,phase,spread);
    }
    for (let strand=0; strand<4; strand++) {
        for (let i=0; i<560; i++) sample(i/560, strand, 0, 0);
    }
    for (let i=0; i<380; i++) sample(Math.random(),4,Math.random()*6.283,Math.random());
    sample(0,5,0,0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('trailData',new THREE.Float32BufferAttribute(samples,4));
    const material = new THREE.ShaderMaterial({
        uniforms:{seconds:{value:0},heightPx:{value:800}},
        transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
        vertexShader:`
            uniform float seconds, heightPx;
            attribute vec4 trailData;
            varying vec3 tint;
            varying float intensity;
            varying float head;
            vec3 path(float t){
                if(t<1.63){
                    float a=clamp((t-.5)/1.13,0.,1.);
                    float b=1.-a;
                    return b*b*b*vec3(-29.,26.,6.)+
                        3.*b*b*a*vec3(-15.,12.,3.)+
                        3.*b*a*a*vec3(9.8,-14.,-15.)+
                        a*a*a*vec3(10.03,-11.9,0.);
                }
                float p=(t-1.63)/2.94;
                float angle=32.*p;
                float radius=(9.25*(1.-p)+.78)*(1.-smoothstep(.95,1.05,p));
                return vec3(radius*cos(angle),p*24.-11.9+smoothstep(.98,1.05,p)*.65,radius*sin(angle));
            }
            void main(){
                float strand=trailData.y;
                float age=trailData.x;
                bool spark=strand==4.;
                head=float(strand==5.);
                float delay=age*(spark?.88:.68);
                float t=seconds-delay;
                vec3 p=path(t);
                float fade=smoothstep(.5,.82,t)*(1.-smoothstep(4.48,4.85,seconds));
                float size=.34;
                float power=.53;
                tint=vec3(1.,.66,.26);
                if(strand==1. || strand==2.){
                    float twist=t*14.+strand*3.14159;
                    p+=vec3(cos(twist),sin(twist),cos(twist*.7))*(.18+age*.57);
                    tint=strand==1.?vec3(1.,.46,.12):vec3(1.,.85,.53);
                    size=.21;
                    power=.36;
                }else if(strand==3.){
                    size=1.6;
                    power=.018;
                    tint=vec3(1.,.43,.095);
                }else if(spark){
                    float phase=trailData.z;
                    float drift=trailData.w;
                    p+=vec3(sin(phase),cos(phase),sin(phase*3.))*(.15+age*(1.+3.*drift));
                    p.y-=age*age*2.4;
                    size=.12+.36*drift;
                    power=.38+.6*drift;
                }else if(head>.5){
                    size=3.2;
                    power=1.;
                    tint=vec3(1.,.81,.41);
                }
                vec4 eye=modelViewMatrix*vec4(p,1.);
                gl_Position=projectionMatrix*eye;
                gl_PointSize=max(1.5,heightPx*projectionMatrix[1][1]*size*(1.-.48*age)/(-2.*eye.z));
                float taper=1.-age;
                intensity=fade*power*taper*taper;
                // Compensate for closer samples as the spiral narrows.
                if(!spark && head<.5) intensity*=mix(1.,.19,smoothstep(2.4,4.7,t));
            }`,
        fragmentShader:`
            varying vec3 tint;
            varying float intensity,head;
            void main(){
                vec2 p=gl_PointCoord*2.-1.;
                float d=dot(p,p);
                float glow=exp(-5.*d);
                if(head>.5) glow=.28*glow+1.8*exp(-65.*d)+
                    .45*exp(-90.*min(abs(p.x),abs(p.y))-4.*d);
                gl_FragColor=vec4(tint,glow*intensity);
            }`
    });
    const points = new THREE.Points(g,material);
    points.frustumCulled=false;
    points.visible=false;
    points.renderOrder=3;
    return points;
}
