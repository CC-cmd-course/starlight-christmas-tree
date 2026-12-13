import { delivery } from './delivery.js';
import {checksum,readGift} from './integrity.js';
import {MediaError,preparePhoto,prepareMusic} from './packing.js';
import { showLetter } from './opening.js';
import { soundtrack, defaultTitle } from './music.js';
import { particleSystem } from './particle.js';

const dataElement = document.getElementById('gift-data');
export const gift=readGift(dataElement.textContent,document.getElementById('gift-check')?.content);
if(gift)dataElement.textContent='';
// Snapshot the pristine shell before any video, thumbnail URLs or live UI state exist.
const template = !gift && document.getElementById('vision-module') ? '<!doctype html>\n' + document.documentElement.outerHTML : null;

export function decodeMedia(data) {
    const [header, encoded] = data.split(',');
    const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded) :
        Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    return new Blob([bytes], {type:header.slice(5).split(';')[0]});
}

function encodeMedia(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
}

function albumPhotos() {
    return particleSystem.filter(p => p.type === 'PHOTO').map(p => p.mesh.userData.blob).filter(Boolean);
}

export function initGift() {
    if(delivery && !window.frameElement){
        // Defer until after the scene fades in. This only fetches verified
        // public bytes. Permission and video remain behind the camera button.
        setTimeout(()=>delivery.prepareHands(),1300);
    }
    if (gift) {
        document.body.classList.add('gift-view');
        document.body.dataset.palette=gift.palette||'fir';
        if (gift.name) document.querySelector('.eyebrow').textContent = 'To ' + gift.name;
        document.getElementById('dedication').textContent = gift.wish;
        document.querySelector('#album > p').textContent = '轻触照片，回到那一天。';
        document.querySelector('.onboarding-note').textContent = '轻触名字可以重读来信。树顶那颗星，也为你留了一句话。';
        const again = document.getElementById('read-again');
        again.hidden = false;
        again.onclick = () => showLetter(gift, false, true);
        const lock = document.getElementById('countdown');
        function countdown(){
            const remaining = gift.unlock - Date.now();
            if (!(remaining > 0)) {
                if (lock.open) lock.close();
                showLetter(gift);
                return;
            }
            if (!lock.open) {
                lock.oncancel = e => e.preventDefault();
                lock.querySelector('p').textContent = new Date(gift.unlock).toLocaleString() + ' 开启';
                lock.showModal();
            }
            const n = Math.ceil(remaining/1000);
            lock.querySelector('time').textContent = Math.floor(n/86400)+' 天 '+[Math.floor(n/3600)%24,Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(' : ');
            setTimeout(countdown,Math.min(remaining,1000));
        }
        countdown();
        return;
    }
    const form=document.getElementById('gift-form');
    const draftKey='starlight-letter:'+location.pathname;
    const draftStatus=document.getElementById('draft-state');
    const fields=Array.from(form.querySelectorAll('input, textarea, select'));
    try {
        const saved=JSON.parse(localStorage.getItem(draftKey));
        if(saved){
            for(const field of fields)if(typeof saved[field.id]==='string')field.value=saved[field.id];
            draftStatus.textContent='已恢复上次的草稿';
        }
    }catch{draftStatus.textContent='无法读取草稿，请另存信件';}
    const palette=document.getElementById('palette');
    const applyPalette=()=>{document.body.dataset.palette=palette.value;};
    applyPalette();
    palette.addEventListener('change',applyPalette);
    function saveDraft(){
        try{
            localStorage.setItem(draftKey,JSON.stringify(Object.fromEntries(fields.map(f=>[f.id,f.value]))));
            draftStatus.textContent='已自动保存到本机';
        }catch{draftStatus.textContent='保存失败，请另存信件';}
    }
    form.addEventListener('input',saveDraft);
    form.addEventListener('change',saveDraft);
    document.getElementById('clear-draft').onclick=()=>{
        if(!confirm('清空信件、祝福和解锁时间？照片和音乐会保留。'))return;
        try{localStorage.removeItem(draftKey);form.reset();applyPalette();describeGift();draftStatus.textContent='草稿已清空';}
        catch{draftStatus.textContent='清空失败，请检查浏览器存储权限';}
    };
    const dialog = document.getElementById('gift-dialog');
    const readLetter = () => ({
        name:document.getElementById('recipient').value.trim(),
        body:document.getElementById('letter-body').value.trim(),
        ...Object.fromEntries(['stock','handwriting','flame','secret','ending','frame','preface','pace','palette'].map(k=>[k,document.getElementById(k).value.trim()])),
        unlock:Date.parse(document.getElementById('unlock').value)||0,
        sender:document.getElementById('sender').value.trim()
    });
    document.getElementById('preview-letter').onclick = () => showLetter(readLetter(), true);
    const status = document.getElementById('gift-status');
    const submit = document.getElementById('export-gift');
    const version=document.getElementById('gift-version');
    const quick=()=>delivery && version?.value==='fast';
    const picker = document.getElementById('file-input');
    const preview=document.getElementById('experience-preview');
    const all=document.getElementById('preview-all');
    const frame=preview.querySelector('iframe');
    const player=document.getElementById('player');
    let resume=false;
    document.getElementById('exit-preview').onclick=()=>preview.close();
    preview.onclose=()=>{
        frame.removeAttribute('srcdoc');
        if(resume)player.play().catch(()=>{});
        status.textContent='已返回编辑，预览不会生成下载文件。';
    };
    const size=n=>(n/1000000).toFixed(1)+' MB';
    const shellSize=template?new Blob([template]).size:null;
    let revision=0;
    dialog.addEventListener('close',()=>revision++);
    document.getElementById('gift-close').onclick = () => dialog.close();
    function describeGift() {
        const blobs=albumPhotos();
        const count=blobs.length;
        const mediaBytes=blobs.reduce((total,b)=>total+b.size,soundtrack?.blob.size||0);
        const contents=document.getElementById('gift-contents');
        document.getElementById('gift-contents').textContent =
            '相册 · ' + count + ' 张　配乐 · 「' + (soundtrack?.name || defaultTitle) + '」';
        const estimate=bytes=>{contents.textContent+='　压缩前约 '+size(bytes+mediaBytes*4/3)+'。';};
        if(version)submit.textContent='离线导出';
        if(quick()){
            submit.textContent='快速导出';
            estimate(new Blob([delivery.quick()]).size);
        }else if(delivery && globalThis.DecompressionStream && globalThis.crypto?.subtle){
            estimate(delivery.size(!!soundtrack));
            delivery.warm(!!soundtrack);
        }else if(shellSize)estimate(shellSize);
        else fetch('./ChristmasTree.html',{method:'HEAD'}).then(r=>{
            const bytes=Number(r.headers.get('Content-Length'));
            if(r.ok && bytes && dialog.open && !contents.textContent.includes('压缩前约'))estimate(bytes);
        }).catch(()=>{});
        status.textContent = picker.disabled ? '正在导入照片，完成后即可预览。' : '';
        all.disabled=submit.disabled = picker.disabled;
    }
    version?.addEventListener('change',describeGift);
    document.getElementById('gift-btn').onclick = () => {
        describeGift();
        dialog.showModal();
    };
    new MutationObserver(()=>{
        if(dialog.open && !picker.disabled && status.textContent.includes('正在导入'))document.getElementById('gift-btn').click();
    }).observe(picker,{attributes:true,attributeFilter:['disabled']});
    all.onclick=()=>build(true);
    form.onsubmit = event => {event.preventDefault();build(false);};
    let busy=false;
    async function build(previewing){
        if (busy || submit.disabled || picker.disabled || !form.reportValidity()) return;
        busy=true;
        const current=revision;
        const fieldsToLock=Array.from(form.querySelectorAll('input,textarea,select,button:not(#gift-close)'));
        const unlock=()=>{for(const field of fieldsToLock)field.disabled=false;busy=false;};
        all.disabled=submit.disabled = true;
        status.textContent = '正在检查信件与配乐…';
        try {
            const letter = readLetter();
            if(previewing)letter.unlock=0;
            const wish = document.getElementById('wish').value.trim() || '愿每一场雪，都带来好消息。';
            const track = soundtrack;
            const photos = [];
            const records = particleSystem.filter(p=>p.type==='PHOTO' && p.mesh.userData.blob).map(p=>({...p.mesh.userData}));
            const notes = records.map(({date,caption})=>({date,caption}));
            const mode=document.getElementById('packing').value;
            for(const field of fieldsToLock)field.disabled=true;
            const before=records.reduce((n,r)=>n+r.blob.size,track?.blob.size||0);
            let after=0,song=null;
            if(track){
                const {blob,...info}=await prepareMusic(track,mode);
                song={name:track.name,...info,data:await encodeMedia(blob)};
                after+=blob.size;
            }
            // A bounded pair keeps the album order and avoids decoding a
            // whole 40-photo album concurrently on memory-limited phones.
            const width=navigator.deviceMemory<=2?1:2;
            for(let i=0;i<records.length;i+=width){
                if(current!==revision)return;
                status.textContent='正在检查照片　'+(i+1)+' / '+records.length;
                const batch=await Promise.all(records.slice(i,i+width).map(async(record,j)=>{
                    const photo=await preparePhoto(record.blob,mode,i+j+1);
                    after+=photo.size;
                    return encodeMedia(photo);
                }));
                photos.push(...batch);
            }
            if(current!==revision||!dialog.open)return;
            if(photos.length!==records.length || notes.length!==photos.length || !Number.isFinite(letter.unlock))
                throw new MediaError('请检查相册和开信时间，再试一次。');
            const fast=quick();
            let html = fast ? delivery.quick() : template;
            if(!fast && delivery && globalThis.DecompressionStream && globalThis.crypto?.subtle){
                try {
                    html=await delivery.template(!!track,percent=>{
                        if(current===revision && dialog.open)status.textContent=percent===100?
                            '正在封装礼物…':'正在准备离线礼物 · '+percent+'%';
                    });
                }catch{
                    throw new MediaError('离线资源暂时无法下载。请检查网络后重试，已完成的部分会保留。');
                }
            }
            if(!html)html = await fetch('./ChristmasTree.html').then(response => {
                if(!response.ok)throw new Error('Missing offline build');
                return response.text();
            });
            if(current!==revision||!dialog.open)return;
            if(!fast){
                if(!html.includes('id="vision-module"')) throw new Error('Incomplete offline build');
                // Keep exactly one song in the checksummed payload.
                const tag='<script type="application/octet-stream" id="default-score">';
                const first=html.indexOf(tag);
                const end=html.indexOf('</script>',first+tag.length);
                if(first<0 || end<0)throw new MediaError('请重新构建含默认配乐的离线模板。');
                if(!song) song={name:defaultTitle,data:html.slice(first+tag.length,end)};
                html=html.slice(0,first)+html.slice(end+9);
            }
            const payload = JSON.stringify({...letter,wish,photos,notes,song}).replaceAll('<','\\u003c');
            if(!payload.includes(JSON.stringify(letter.body).replaceAll('<','\\u003c')))throw new MediaError('信件内容不完整，请重新预览。');
            const marker = dataElement.outerHTML;
            if (!html.includes(marker)) throw new Error('Missing gift template');
            const offset=html.indexOf(marker)+marker.indexOf('>null<')+1;
            const check='<meta id="gift-check" content="'+checksum(payload)+'">';
            const start=html.indexOf(marker);
            const parts=[html.slice(0,start),check,html.slice(start,offset),payload,html.slice(offset+4)];
            if(previewing){
                if(current!==revision||!dialog.open)return;
                // A blob: URL created from file: can lose the secure context needed by getUserMedia.
                // srcdoc inherits the editor's origin. Only the trusted template and escaped JSON go here.
                frame.srcdoc=parts.join('');
                resume=!player.paused;
                player.pause();
                preview.showModal();
                return;
            }
            const file=new Blob(parts,{type:'text/html;charset=utf-8'});
            const link = document.createElement('a');
            link.href = URL.createObjectURL(file);
            link.download = fast?'圣诞礼物 · 快速版.html':'圣诞礼物.html';
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 60000);
            status.textContent=fast?'礼物已生成 · '+size(file.size)+'。默认配乐与手势需联网。':'已检查信件、'+photos.length+' 张照片和配乐。礼物已生成 · '+size(file.size)+(before-after>104857?'，节省约 '+size((before-after)*4/3):'')+'。请查看下载列表。';
        } catch (error) {
            console.error(error);
            status.textContent = error instanceof MediaError?error.message:'未能生成礼物。请尝试轻量模式，或换一首较小的配乐。';
        } finally { unlock(); all.disabled=submit.disabled = picker.disabled; }
    };
}
