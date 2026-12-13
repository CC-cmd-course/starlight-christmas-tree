import { delivery } from './delivery.js';
import { gift, decodeMedia } from './gift.js';
export const defaultTitle = 'クリスマスソング ～リアル・インスト編～ · Crimson Craftsman';
export let soundtrack = null;

export function initMusic() {
    const dialog = document.querySelector('#music');
    const player = document.querySelector('#player');
    const picker = document.querySelector('#song');
    const volume = document.querySelector('#volume');
    const title = document.querySelector('#track-title');
    const status = document.querySelector('#music-status');
    const toggle = document.querySelector('#play');
    const trigger = document.querySelector('#music-btn');
    let db;
    let busy = false;
    let source,loading;
    function setSong(blob, name) {
        soundtrack = {blob, name};
        player.pause();
        if (source) URL.revokeObjectURL(source);
        source = URL.createObjectURL(blob);
        player.src = source;
        title.textContent = name;
    }
    function builtin() {
        const embedded = document.getElementById('default-score');
        if (source) URL.revokeObjectURL(source);
        soundtrack = null;
        source = embedded ? URL.createObjectURL(decodeMedia(embedded.textContent)) : (delivery?.resource('./audio/default.mp3') ?? './audio/default.mp3');
        player.src = source;
        title.textContent = defaultTitle;
    }
    function save(record) {
        return new Promise((resolve,reject) => {
            const tx = db.transaction('songs','readwrite');
            const store = tx.objectStore('songs');
            if (record) store.put(record, 'current');
            else store.delete('current');
            tx.oncomplete = resolve;
            tx.onabort = () => reject(tx.error);
        });
    }
    async function change(file) {
        if (busy) return;
        busy = true;
        status.textContent = '';
        try {
            if (file) {
                const test = new Audio();
                const url = URL.createObjectURL(file);
                try {
                    await new Promise((resolve, reject) => {
                        test.onloadedmetadata = resolve;
                        test.onerror = reject;
                        test.src = url;
                    });
                } finally { URL.revokeObjectURL(url); }
                setSong(file, file.name);
            } else builtin();
            player.play().catch(() => { status.textContent = '点击播放即可试听'; });
            try {
                await save(file ? {blob:file,name:file.name} : null);
                status.textContent = '已保存到此浏览器';
            } catch { status.textContent = '无法保存，当前选择仅本次有效'; }
        } catch { status.textContent = '无法播放此文件，请试试 MP3 或 WAV'; }
        finally { busy = false; }
    }
    player.volume = 0.35;
    try { player.volume = Number(localStorage.getItem('tree-volume') ?? 0.35); } catch {}
    volume.value = player.volume;
    volume.oninput = () => {
        player.volume = Number(volume.value);
        try { localStorage.setItem('tree-volume',volume.value); } catch {}
    };
    trigger.onclick = () => dialog.showModal();
    document.querySelector('#close-music').onclick = () => dialog.close();
    document.querySelector('#builtin').onclick = () => change(null);
    picker.onchange = () => {
        const file = picker.files[0];
        picker.value = '';
        if (file) change(file);
    };
    toggle.onclick = async () => {
        if(loading)await loading;
        if (!source) builtin();
        if (player.paused) player.play().catch(() => {status.textContent = '播放失败，请更换音乐';});
        else player.pause();
    };
    player.onplay = () => { toggle.textContent = '暂停'; trigger.textContent = '音乐播放中'; };
    player.onpause = () => { toggle.textContent = '播放'; trigger.textContent = '背景音乐'; };
    player.onerror = () => {status.textContent = gift && !gift.song ? '请联网后再播放默认配乐' : '音频无法播放，请重新选曲';};
    if (gift) {
        if(gift.song?.compressed){
            loading=(async()=>{
                try{
                    const stream=decodeMedia(gift.song.data).stream().pipeThrough(new DecompressionStream('gzip'));
                    const raw=await new Response(stream).blob();
                    setSong(raw.slice(0,raw.size,gift.song.mime||'audio/wav'),gift.song.name);
                }catch{builtin();status.textContent='此设备无法解压配乐，已改用内置圣诞曲。';}
                finally{loading=null;}
            })();
        }else if (gift.song) setSong(decodeMedia(gift.song.data), gift.song.name);
        status.textContent = '点击播放，聆听这份礼物的配乐';
        return;
    }
    try {
        const open = indexedDB.open('starlight-music:' + location.pathname,1);
        open.onupgradeneeded = () => open.result.createObjectStore('songs');
        open.onsuccess = () => {
            db = open.result;
            const read = db.transaction('songs').objectStore('songs').get('current');
            read.onsuccess = () => {
                if (!source && read.result) setSong(read.result.blob, read.result.name);
            };
        };
    } catch { status.textContent = '浏览器存储不可用'; }
}

// Sample playback only when
// the browser can expose it without rerouting or interrupting the original audio.
let meter,context,feed,levels,sourceNode;
export function startPulse(){
    if(!window.AudioContext || navigator.deviceMemory<=2)return;
    const player=document.getElementById('player');
    if(!player.captureStream)return;
    try{
        context??=new AudioContext();
        context.resume().catch(()=>{});
        feed=player.captureStream();
        if(!feed.getAudioTracks().length){stopPulse();return;}
        sourceNode=context.createMediaStreamSource(feed);
        meter=context.createAnalyser();meter.fftSize=256;meter.smoothingTimeConstant=.8;
        levels=new Uint8Array(meter.frequencyBinCount);
        sourceNode.connect(meter);
    }catch{stopPulse();}
}
export function stopPulse(){
    sourceNode?.disconnect();
    feed?.getTracks().forEach(track=>track.stop());
    context?.suspend().catch(()=>{});
    sourceNode=feed=meter=levels=null;
}
export function musicPulse(player){
    if(player.paused)return 0;
    if(!meter || context.state!=='running')return 0;
    meter.getByteFrequencyData(levels);
    return (levels[1]+levels[2]+levels[3])/765;
}
