import {checksum,sendFile,receiveFile} from './replay_file.js';

const check=ok=>{if(!ok) throw Error('Invalid round');};
const mib=1024*1024;

// The compressor has its own serial queue. A slow radio must not keep raw
// frames alive. The uploader holds only the current part and retry offsets.
export function createRoundStream({wx,replay,call,transfer,encodeChunk,decodeChunk,width,unlisted,valid}) {
  let current=null,blocked=typeof wx.request!=='function';
  function status() {
    if(!current) return null;
    const {done,parts,error}=current;
    return {done,total:parts.length,error,bytes:current.bytes||0,transport:blocked?'分块':'直传'};
  }
  function refresh() { replay.refresh?.(); }
  const ensure=r=>{if(r!==current) throw Error('Cancelled');};
  function compress(r,part) {
    if(part.encoded) return part.encoded;
    const job=r.encoding.then(async()=>{
      ensure(r);
      const bytes=await replay.encode(part.clip,()=>ensure(r),true);
      ensure(r);
      part.crc=checksum(bytes);
      return bytes;
    });
    part.encoded=job;
    r.encoding=job.then(()=>{},()=>{part.encoded=null;});
    return job;
  }
  async function upload(r,part,n) {
    const bytes=await compress(r,part);
    ensure(r);
    const size=bytes.length,rid=r.id;
    const allocate=direct=>call({op:'roundPart',rid,n,size,crc:part.crc,direct});
    if(!part.cursors) {
      const meta=await allocate(!blocked);
      ensure(r);
      if(meta.direct) {
        try {
          await sendFile(wx,meta,bytes,()=>{});
          return;
        } catch(e) {
          if(!unlisted(e)) throw e;
          ensure(r);blocked=true;
          console.warn('[Replay] 域名未生效，本局改用分块上传');
          check(!(await allocate(false)).direct);
        }
      }
      part.cursors=[0,1,2,3];
    }
    const count=Math.ceil(size/width);
    const lanes=part.cursors.map((start,lane)=>({start,lane,count:Math.ceil((count-start)/4)}));
    await transfer(lanes,async({lane})=>{
      ensure(r);
      const i=part.cursors[lane];
      const data=encodeChunk(bytes.subarray(i*width,(i+1)*width));
      await call({op:'roundPut',rid,n,i,data});
      part.cursors[lane]+=4;
      if(r===current) r.progress?.(n+(++part.sent)/count,r.parts.length);
    });
  }
  function drain(r) {
    if(r.running) return r.running;
    const job=(async()=>{
      if(!r.id) {
        const {rid}=await call({op:'roundStart'});
        check(valid(rid));r.id=rid;
      }
      while(r.done<r.parts.length) {
        ensure(r);
        const part=r.parts[r.done];
        await upload(r,part,r.done);
        ensure(r);
        r.bytes=(r.bytes||0)+(await part.encoded).length;
        part.encoded=null;
        r.done++;r.error=false;r.retries=0;refresh();
        r.progress?.(r.done,r.parts.length);
      }
    })();
    r.running=job.catch(e=>{
      if(r===current) {r.error=true;refresh();}
      throw e;
    }).finally(()=>{r.running=null;});
    return r.running;
  }
  function background(r) {
    if(r!==current || r.running || r.done===r.parts.length || Date.now()<r.retryAt) return;
    drain(r).catch(e=>{
      if(r!==current || r.progress) return;
      if(e?.reason==='QUOTA' || e?.reason==='ROUND_LIMIT') {r.retryAt=Infinity;return;}
      r.retryAt=Date.now()+Math.min(30000,1500*2**r.retries++);
      if(r.retries<=4) r.timer=setTimeout(()=>background(r),r.retryAt-Date.now()+5);
    });
  }
  function reset() {
    if(current) clearTimeout(current.timer);
    current=null;
  }
  function append(clip,n) {
    if(n===0) {
      reset();
      current={parts:[],done:0,encoding:Promise.resolve(),retryAt:0,retries:0};
    }
    const r=current;
    check(r && r.parts.length===n);
    const part={clip,sent:0};
    r.parts.push(part);refresh();
    // Never run DEFLATE or cloud initialization in the render callback.
    setTimeout(()=>{
      if(r!==current || n<r.done) return;
      compress(r,part);
      background(r);
    },0);
  }
  async function publish(clip,progress) {
    const r=current;
    check(r && clip.segments.length===r.parts.length &&
      r.parts.every((p,i)=>p.clip===clip.segments[i]));
    r.progress=progress;
    try {
      progress(r.done,r.parts.length);
      await drain(r);
      ensure(r);
      check(r.done===clip.segments.length);
      await call({op:'roundPublish',rid:r.id,count:r.done});
      ensure(r);
      return r.id;
    } finally {r.progress=null;}
  }
  async function read(rid,guard,progress,onFirst,prefix) {
    const manifest=await call({op:'roundOpen',rid,prefetch:!prefix});
    guard();
    const {items}=manifest;
    check(Array.isArray(items) && items.length && items.length<=256);
    let total=0;
    for(const item of items) {
      check(Number.isSafeInteger(item.size) && item.size>0 && item.size<=25*mib &&
        Number.isInteger(item.crc) && (total+=item.size)<=96*mib);
    }
    let result=prefix,downloaded=0,restricted=false;
    let cursor=prefix?.received||0;
    if(prefix)check(prefix.directory===JSON.stringify(items));
    const load=async (n,url)=>{
      guard();
      const item=items[n];
      let bytes;
      if(item.direct && !restricted) {
        const meta=url?{v:5,size:item.size,crc:item.crc,url}:await call({op:'roundURL',rid,n});
        guard();
        check(meta.size===item.size && meta.crc===item.crc);
        try {bytes=await receiveFile(wx,meta,()=>{});}
        catch(e) {
          if(unlisted(e))restricted=true;
          else {
            guard();
            const retry=await call({op:'roundURL',rid,n});
            guard();check(retry.size===item.size && retry.crc===item.crc);
            bytes=await receiveFile(wx,retry,()=>{});
          }
        }
        if(bytes) progress(downloaded+=bytes.length,total);
      }
      if(!bytes) {
        bytes=new Uint8Array(item.size);
        const parts=Array.from({length:Math.ceil(item.size/width)},(_,start)=>({start,count:1}));
        await transfer(parts,async({start:i})=>{
          guard();
          const {data}=await call({op:'roundRead',rid,n,i});
          guard();
          check(typeof data==='string' && data.length<=width*4/3);
          const b=decodeChunk(data);
          check(b.length===Math.min(width,item.size-i*width));
          bytes.set(b,i*width);
          progress(downloaded+=b.length,total);
        },items.length===1?4:2);
        check(checksum(bytes)===item.crc);
      }
      guard();
      return bytes;
    };
    // Limit out-of-order buffers. Never wait for the slowest GET before
    // starting the first shot. No holes or partial segments enter the viewer.
    while(cursor<items.length) {
      const end=Math.min(cursor+3,items.length),start=cursor;
      let links=start===0?manifest.links:null;
      if(start && manifest.links && !restricted && items.slice(start,end).some(i=>i.direct)){
        try {links=(await call({op:'roundLinks',rid,n:start,prefetch:true})).links;}
        catch { /* renew individually */ }
      }
      guard();
      const jobs=[];
      for(let j=start;j<end;j++)jobs.push(load(j,links?.[j]).then(bytes=>({bytes}),error=>({error})));
      for(;cursor<end;cursor++) {
        const {bytes,error}=await jobs[cursor-start];guard();
        if(error)throw error;
        const clip=await replay.decode(bytes,guard,true);
        guard();
        if(!result)result={version:clip.version,build:clip.build,frames:[],total:items.length,directory:JSON.stringify(items)};
        const previous=result.frames[result.frames.length-1];
        check((clip.version==='drive3'||clip.version==='drive4') && clip.version===result.version &&
          clip.frames[0]?.key && clip.frames[0].t>(previous?.t??-1) &&
          JSON.stringify(clip.build)===JSON.stringify(result.build));
        for(const frame of clip.frames) result.frames.push(frame);
        result.received=cursor+1;
        result.loading=result.received<items.length;
        if(!cursor)onFirst?.(result);
        replay.refresh?.();
      }
    }
    return result;
  }
  return {append,publish,reset,read,status};
}
