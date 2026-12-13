import { STATE } from './config.js';

export function initPhone(recipient,modes,back){
    const el=id=>document.getElementById(id);
    const body=document.body;
    const dock=document.querySelector('.dock');
    const group=document.querySelector('.btn-group');
    const media=el('media-tools');
    const album=el('album-btn');
    const memories=el('memories');
    const query=matchMedia('(max-width: 650px), (pointer: coarse) and (max-width: 1024px), (max-height: 520px) and (max-width: 980px)');
    function layout(){
        const phone=query.matches;
        body.classList.toggle('phone',phone);
        if(!recipient){
            if(phone){
                el('scene-tools').prepend(modes);
                group.insertBefore(album,el('gift-btn'));
                album.textContent='相册';
                group.insertBefore(memories,el('gift-btn'));
                group.prepend(back);
                media.querySelector('h3').textContent='音乐';
            }else{
                dock.prepend(modes);
                dock.insertBefore(memories,el('photo-status'));
                dock.insertBefore(back,el('photo-status'));
                media.insertBefore(album,el('music-btn'));
                album.textContent='我的相册';
                media.querySelector('h3').textContent='相册与音乐';
            }
            back.hidden=!phone||STATE.mode==='TREE';
        }
    }
    if(!document.fullscreenEnabled){
        const button=el('fullscreen');
        button.dataset.tip='沉浸欣赏';
        button.setAttribute('aria-label','沉浸欣赏');
    }
    layout();
    query.addEventListener('change',layout);
    function keyboard(){
        if(!window.visualViewport)return;
        const vv=visualViewport;
        body.style.setProperty('--visible-h',vv.height+'px');
        body.style.setProperty('--keyboard',Math.max(0,innerHeight-vv.height-vv.offsetTop)+'px');
    }
    keyboard();
    window.visualViewport?.addEventListener('resize',keyboard);
    window.visualViewport?.addEventListener('scroll',keyboard);

    // Swipe down from a sheet header. Touching form fields and scrolling lists stay native.
    for(const sheet of document.querySelectorAll('#settings-panel,#gift-dialog,#music,#sensitivity,#album')){
        const handle=sheet.querySelector('header');
        let touch;
        handle.addEventListener('pointerdown',e=>{
            if(!body.classList.contains('phone')||e.pointerType!=='touch'||e.target.closest('button'))return;
            touch=e;
            handle.setPointerCapture(e.pointerId);
        });
        handle.addEventListener('pointermove',e=>{
            if(touch?.pointerId===e.pointerId)
                sheet.style.transform='translateY('+Math.max(0,e.clientY-touch.clientY)*.56+'px)';
        });
        for(const type of ['pointerup','pointercancel','lostpointercapture']){
            handle.addEventListener(type,e=>{
                if(touch?.pointerId!==e.pointerId)return;
                sheet.style.transform='';
                if(type==='pointerup'&&e.clientY-touch.clientY>74)sheet.close();
                touch=null;
            });
        }
    }
}
