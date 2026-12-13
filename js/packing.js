// Inspect and resize only a temporary copy. The local album stays intact.
export class MediaError extends Error {}
export async function preparePhoto(blob,mode,number){
    const url=URL.createObjectURL(blob);
    try{
        const image=new Image();
        image.src=url;
        await image.decode();
        const max=Math.max(image.naturalWidth,image.naturalHeight);
        if(!max)throw new Error();
        if(mode==='full'||(mode!=='small'&&blob.size<230000))return blob;
        const scale=Math.min(1,(mode==='small'?850:1152)/max);
        const sheet=document.createElement('canvas');
        sheet.width=Math.max(1,Math.round(image.naturalWidth*scale));
        sheet.height=Math.max(1,Math.round(image.naturalHeight*scale));
        sheet.getContext('2d').drawImage(image,0,0,sheet.width,sheet.height);
        const out=await new Promise(resolve=>sheet.toBlob(resolve,'image/webp',mode==='small'?.78:.87));
        if(!out?.size||out.size>=blob.size)return blob;
        const check=URL.createObjectURL(out);
        try{image.src=check;await image.decode();return out;}catch{return blob;}
        finally{URL.revokeObjectURL(check);}
    }catch{throw new MediaError('第 '+number+' 张照片无法读取，请在相册里重新添加。');}
    finally{URL.revokeObjectURL(url);}
}
export async function prepareMusic(track,mode){
    const {blob,name}=track;
    const audio=new Audio(),url=URL.createObjectURL(blob);
    let timer;
    try{
        await new Promise((resolve,reject)=>{
            timer=setTimeout(reject,12000);
            audio.onloadeddata=resolve;audio.onerror=reject;
            audio.preload='auto';audio.src=url;
        });
    }catch{throw new MediaError('配乐无法读取，请重新选曲，或换回内置圣诞曲。');}
    finally{
        clearTimeout(timer);audio.onloadeddata=audio.onerror=null;
        audio.removeAttribute('src');audio.load();URL.revokeObjectURL(url);
    }
    if(mode!=='full' && /wav|aiff/i.test(blob.type+name) && blob.size>250000 && globalThis.CompressionStream && globalThis.DecompressionStream){
        try{
            const packed=await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
            if(packed.size<blob.size*.94)return {blob:packed,compressed:true,mime:blob.type};
        }catch{/* Preserve the playable original if compression is unavailable. */}
    }
    return {blob};
}
