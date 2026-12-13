// CRC over both bytes of each UTF-16 code unit. This checks transfer errors, not authenticity.
const table=Uint32Array.from({length:256},(_,n)=>{
    for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);
    return n;
});
export function checksum(text){
    let crc=-1;
    for(let i=0;i<text.length;i++){
        const code=text.charCodeAt(i);
        crc=table[(crc^code)&255]^(crc>>>8);
        crc=table[(crc^(code>>>8))&255]^(crc>>>8);
    }
    return ((crc^-1)>>>0).toString(16).padStart(8,'0');
}
export function readGift(text,expected){
    if(text==='null' && !expected)return null;
    try{
        if(!expected || checksum(text)!==expected)throw new Error();
        const data=JSON.parse(text);
        if(!Array.isArray(data.photos)||data.photos.length>40||data.notes?.length!==data.photos.length||
           typeof data.body!=='string'||!data.photos.every(p=>typeof p==='string'&&p.startsWith('data:'))||
           (data.song && typeof data.song.data!=='string'))throw new Error();
        return data;
    }catch{
        throw new Error('GIFT_DAMAGED');
    }
}
