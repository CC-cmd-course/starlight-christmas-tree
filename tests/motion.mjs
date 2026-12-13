import assert from 'node:assert/strict';
import {horizontalMotion} from '../js/motion.js';
const frame=(offset,full=false)=>Uint8Array.from({length:96*64},(_,i)=>{
    const x=i%96-offset, y=Math.floor(i/96);
    if(!full && (x<25||x>48||y<12||y>44))return 45;
    return 60+((x*53+y*73+x*y*23)&159);
});
for(const dx of [-5,-3,3,5]){
    const flow=horizontalMotion(frame(0),frame(dx));
    assert(Math.sign(flow)===Math.sign(dx) && Math.abs(flow-dx)<=1);
}
assert.equal(horizontalMotion(frame(0),frame(0)),0);
assert.equal(horizontalMotion(frame(0,true),frame(4,true)),0);
assert.equal(horizontalMotion(frame(0),frame(0).map(x=>x+22)),0);
console.log('PASS horizontal movement, static image, camera shake and exposure change');
