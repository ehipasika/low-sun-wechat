import {checksum, sendFile, receiveFile} from './replay_file.js';
import {createRoundStream} from './replay_round.js';
// Only an opaque capability goes in the card. No nickname, OpenID or frame data.
import { initCloud } from './wx_cloud.js';
// v3 leaves room for the WeChat request envelope even after Base64 expansion.
const MOBILE = 42 * 1024; // 56 KiB on the wire before JSON
// Retain v1/v2 reads and forwarding until all old cards have expired.
const CHUNK = 192 * 1024, MAX = 40;
const SINGLE = CHUNK * MAX;
const MAX_BYTES = 25 * 1024 * 1024; // 24 MiB tape plus framing and DEFLATE overhead
const HEADER = 8 + 3 * 32; // magic, uint32 length, up to three more IDs
const MAGIC = 0x52504c32; // RPL2
// The game runtime can lack both wx.*Base64 helpers and browser btoa.
// Work directly on the chunk's typed-array view, including non-zero offsets.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const digits = new Int16Array(256).fill(-1);
for (let i=0;i<64;i++) digits[alphabet.charCodeAt(i)]=i;
function encodeChunk(bytes) {
  const parts=[];
  let part='';
  for(let i=0;i<bytes.length;i+=3) {
    const n=bytes[i]<<16 | bytes[i+1]<<8 | (bytes[i+2]||0);
    part+=alphabet[n>>>18]+alphabet[(n>>>12)&63]+
      (i+1<bytes.length?alphabet[(n>>>6)&63]:'=')+
      (i+2<bytes.length?alphabet[n&63]:'=');
    if(part.length===8192) {parts.push(part);part='';}
  }
  parts.push(part);
  return parts.join('');
}
function decodeChunk(data) {
  if (!data.length || data.length%4) throw Error('Base64 length');
  const pad=data.endsWith('==')?2:data.endsWith('=')?1:0;
  const bytes=new Uint8Array(data.length/4*3-pad);
  let bits=0, value=0, j=0;
  for(let i=0;i<data.length-pad;i++) {
    const d=digits[data.charCodeAt(i)];
    if(!(d>=0)) throw Error('Base64 character');
    value=(value<<6)|d;
    bits+=6;
    if(bits>=8) {bits-=8;bytes[j++]=value>>>bits;}
  }
  if(value&((1<<bits)-1)) throw Error('Base64 padding');
  return bytes;
}
const valid = id => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id);
function layout(length) {
  if (!Number.isSafeInteger(length) || length<1 || length>MAX_BYTES) throw Error('Invalid replay length');
  const offset = length>SINGLE ? HEADER : 0;
  const count = Math.ceil((length+offset)/CHUNK);
  const groups = Math.ceil(count/MAX);
  const width = Math.ceil(count/groups);
  const parts = Array.from({length:groups},(_,n)=>({
    start:n*width, count:Math.min(width,count-n*width)
  }));
  return {length,offset,count,parts};
}
function readDirectory(first,rid) {
  const view=new DataView(first.buffer,first.byteOffset,first.length);
  if(first.length!==CHUNK || view.getUint32(0)!==MAGIC) throw Error('Directory');
  const plan=layout(view.getUint32(4));
  if(!plan.offset) throw Error('Invalid multipart size');
  const seen=new Set([rid]);
  plan.parts[0].rid=rid;
  for(let i=1;i<plan.parts.length;i++) {
    const start=8+32*(i-1);
    const id=String.fromCharCode(...first.subarray(start,start+32));
    if(!valid(id) || seen.has(id)) throw Error('Invalid part ID');
    seen.add(id);
    plan.parts[i].rid=id;
  }
  return plan;
}
// Drain in-flight requests on failure, keeping only acknowledged lane cursors.
async function transfer(parts,run,workers=4) {
  let next=0, failure;
  async function worker() {
    while(!failure && next<parts.length) {
      const part=parts[next++];
      try {
        for(let i=0;i<part.count && !failure;i++) await run(part,i,part.start+i);
      } catch(e) { failure=e || Error('Transfer failed'); }
    }
  }
  await Promise.all(Array.from({length:Math.min(workers,parts.length)},worker));
  if(failure) throw failure;
}
const last = clip => clip?.frames[clip.frames.length - 1];
function cloudCode(e) {
  // DevTools may report a generic -1 with the actual CloudBase code in errMsg.
  return String(String(e?.errMsg || e?.message || '').match(/errCode:\s*(-?\d{5,})/)?.[1] ?? e?.errCode ?? '');
}
function cloudError(e,fallback) {
  // Keep request details, replay IDs and user identifiers out of logs.
  const code = cloudCode(e);
  if (/^-?\d+$/.test(code)) console.warn('[Replay] wx.cloud',code);
  if (code === '-601034') return '小游戏尚未开通微信云开发，暂时只能本机回看';
  if (code === '-501000') return '微信暂时找不到回放云环境，请稍后重试';
  if (e?.reason==='QUOTA') return (e.scope==='draft'?'今日回放草稿已满':'今日回放分享已满')+'，北京时间早上8点恢复';
  if (e?.reason==='ROUND_LIMIT') return '本局超出云端回放容量，仍可本机回看';
  if (e?.reason==='IDENTITY') return '微信身份校验失败，请重新进入小游戏';
  if (e?.reason==='STORAGE') return '回放存储暂时不可用，请稍后重试';
  return fallback+(/^-?\d+$/.test(code)?' ('+code+')':'');
}

export function installIncidentShare(wx, host = window) {
  let busy = false, generation = 0, ready = null, opened = '', initialized = false;
  const replay = host.game.replay;
  let pending = null, reading=null;
  const notice = title => wx.showToast?.({ title, icon: 'none', duration: 3000 });
  function progress(label,ticket) {
    let lastStep=0;
    return (done,total)=>{
      if(ticket!==generation) throw Error('Cancelled');
      const step=Math.floor(10*done/total);
      if(step>lastStep && step<10) wx.showLoading?.({title:label+' '+step*10+'%',mask:true});
      lastStep=step;
    };
  }
  const info = () => ready && ready.frame === last(replay.clip)
    ? { title: '来看看这次连撞 · 多机位慢动作回放', query: 'rid=' + ready.id + '&v=' + ready.version }
    : { title: '安全驾驶 · 车祸警示录' };
  let prepared=null, recent=null, nextDraft=0, blocked=false;
  const unlisted=e=>/domain.*(list|invalid)|合法域名|域名不在/i.test(String(e?.errMsg||e?.message||''));
  const direct=typeof wx.request==='function';
  const stream=createRoundStream({wx,replay,call,transfer,encodeChunk,decodeChunk,width:MOBILE,unlisted,valid});
  replay.onSegment?.(stream.append);
  host.__wxReplaySync=stream.status;
  function prepare(clip,report) {
    const frame=last(clip);
    if(prepared?.frame===frame) return prepared.promise;
    const work={frame};
    prepared=work;
    work.promise=Promise.resolve().then(()=>replay.encode(clip,(done,total)=>{
      if(prepared!==work) throw Error('Cancelled');
      report?.(done,total);
    })).then(bytes=>({bytes,crc:direct?checksum(bytes):0})).catch(e=>{
      if(prepared===work) prepared=null;
      throw e;
    });
    return work.promise;
  }
  host.__wxPrepareReplay = clip => {
    if(clip.segments) return;
    // A short-lived ticket only discloses the compressed size. No file before a click.
    if(!direct) return;
    const ticket=generation;
    setTimeout(()=>{
      if(ticket!==generation || busy || last(clip)!==last(replay.clip) || info().query) return;
      const job=prepare(clip),work=prepared;
      job.then(({bytes})=>{
        if(work!==prepared || busy || blocked || Date.now()<nextDraft ||
            !bytes.length || bytes.length>MAX_BYTES) return;
        nextDraft=Date.now()+300000;
        work.created=Date.now();
        work.draft=call({op:'prepare',v:5,size:bytes.length}).catch(()=>null);
      }).catch(()=>{});
    },0);
  };
  host.__wxResetReplayShare = () => {
    if(reading){reading=null;busy=false;wx.hideLoading?.();}
    generation++;stream.reset();ready=pending=prepared=null;
  };
  try { wx.showShareMenu?.({ withShareTicket:false, menus:['shareAppMessage','shareTimeline'] }); } catch {}
  wx.onShareAppMessage?.(info);
  wx.onShareTimeline?.(info);
  async function call(data) {
    if (!initialized) {
      initCloud(wx);
      initialized = true;
    }
    // v3/v4 writes are idempotent. Never repeat an ambiguous allocation.
    const ticket=generation;
    for (let attempt=0; ; attempt++) {
      try {
        const {result} = await wx.cloud.callFunction({ name:'incidentReplay', data });
        if (!result?.ok) {
          const error=Error('Unavailable');
          error.reason=result?.code || 'DENIED';
          error.scope=result?.scope;
          throw error;
        }
        return result;
      } catch(e) {
        const code=cloudCode(e);
        if (attempt>=2 || code==='-601034' || e?.reason && e.reason!=='STORAGE' ||
          ((data.op==='begin'||data.op==='prepare'||data.op==='roundStart') && code!=='-501000')) throw e;
        await new Promise(resolve=>setTimeout(resolve,350*(attempt+1)));
        if (ticket!==generation) throw Error('Cancelled');
      }
    }
  }
  function choose() {
    const card = info();
    if (!card.query) return;
    const send = () => wx.shareAppMessage?.(card);
    if (!wx.showActionSheet) return send();
    const itemList = ['发送给朋友'];
    if (wx.onShareTimeline) itemList.push('分享到朋友圈');
    wx.showActionSheet({itemList, success:({tapIndex}) => {
      if (!tapIndex) return send();
      wx.showModal?.({title:'回放已准备好', showCancel:false,
        content:'请在当前画面点击微信右上角「…」，选择「分享到朋友圈」。若没有该选项，可改发给朋友。'});
    }});
  }
  host.__wxShareReplay = async () => {
    const clip = replay.clip;
    if (busy || !clip) return;
    if (info().query) return choose();
    const ticket = generation;
    busy = true;
    let complete = false, error = '', stage = '回放压缩失败';
    try {
      if(clip.segments) {
        stage='本局回放同步中断，点分享续传';
        wx.showLoading?.({title:'同步本局回放',mask:true});
        const frame=last(clip);
        const id=await stream.publish(clip,progress('同步回放',ticket));
        if(ticket!==generation || frame!==last(replay.clip)) return;
        ready={id,version:clip.version==='drive4'?7:6,frame};
        complete=true;
        return;
      }
      wx.showLoading?.({title:'整理事故回放',mask:true});
      const {bytes,crc} = await prepare(clip,progress('整理回放',ticket));
      if (ticket!==generation) return;
      const size=bytes.length, count=Math.ceil(size/MOBILE), frame=last(clip);
      stage='回放大小异常';
      if (!size || size>MAX_BYTES) throw Error('Size');
      stage='创建云端回放失败';
      let compat=blocked || !direct;
      if(!compat) {
        const rid=pending?.frame===frame ? pending.rid : null;
        if(rid && pending.activate) {
          const active=pending;
          await call({op:'activate',rid,size,crc});
          active.activate=false;
          if(ticket!==generation) return;
        }
        const draft=!rid && prepared?.frame===frame && Date.now()-prepared.created<120000
          ? await prepared.draft : null;
        if(ticket!==generation) return;
        const meta=draft || await call({op:rid?'resume':'begin',rid,v:5,size,crc});
        if(ticket!==generation) return;
        if(meta.v!==5 || !valid(meta.rid) || (rid && rid!==meta.rid)) throw Error('Invalid ID');
        pending={frame,rid:meta.rid,activate:!!draft || !!(rid && pending.activate)};
        stage='文件上传中断，点分享重试';
        wx.showLoading?.({title:'上传回放',mask:true});
        const update=progress('上传回放',ticket);
        const active=pending;
        // Both requests must settle before any card, retry or downgrade.
        const [activationError,fileError]=await Promise.all([
          active.activate ? call({op:'activate',rid:meta.rid,size,crc}).then(()=>{
            active.activate=false;
          }).catch(e=>e) : null,
          sendFile(wx,meta,bytes,(n,t)=>{if(ticket===generation) update(n,t);}).catch(e=>e)
        ]);
        if(activationError) throw activationError;
        if(fileError) {
          if(!unlisted(fileError)) throw fileError;
          blocked=compat=true;
          console.warn('[Replay] COS domain not registered, using compatibility upload');
        }
        if(ticket!==generation || frame!==last(replay.clip)) return;
        if(!compat) ready={id:meta.rid,version:5,frame};
      }
      if(compat) {
        if (!pending || pending.frame!==frame || pending.size!==size) {
          const meta=await call(pending?.frame===frame && !pending.cursors
            ? {op:'compat',rid:pending.rid,size,crc}
            : {op:'begin',v:4,count,size});
          if (ticket!==generation) return;
          if (!valid(meta.rid) || meta.v!==4 || meta.size!==size) throw Error('Invalid ID');
          pending={rid:meta.rid,frame,size,done:0,cursors:[0,1,2,3]};
        }
        const upload=pending;
        const lanes=upload.cursors.map((start,lane)=>({start,lane,count:Math.ceil((count-start)/4)}));
        wx.showLoading?.({title:'上传回放 '+upload.done+'/'+count,mask:true});
        await transfer(lanes,async ({lane})=>{
          if(ticket!==generation) throw Error('Cancelled');
          const i=upload.cursors[lane];
          stage='上传中断，点分享续传';
          const data=encodeChunk(bytes.subarray(i*MOBILE,(i+1)*MOBILE));
          await call({op:'put',rid:upload.rid,i,data});
          upload.cursors[lane]+=4;
          upload.done++;
          if(ticket===generation && upload.done%Math.ceil(count/24)===0)
            wx.showLoading?.({title:'上传回放 '+upload.done+'/'+count,mask:true});
        });
        if (ticket !== generation || last(clip)!==last(replay.clip)) return;
        ready={id:upload.rid,version:4,frame};
      }
      pending=prepared=null;
      complete=true;
    } catch (e) {
      if(ticket===generation) {
        if(e?.reason==='DENIED' || e?.reason==='QUOTA') pending=prepared=null;
        error = cloudError(e,stage);
      }
    } finally {
      busy=false;
      wx.hideLoading?.();
      if (error) notice(error);
      if (complete) choose();
    }
  };
  async function enter(options,prefix=null) {
    const {rid,v} = options?.query || {};
    if (!rid || busy || (opened===rid && !prefix)) return;
    const version=String(v);
    if (!valid(rid) || !['1','2','3','4','5','6','7'].includes(version)) return notice('回放链接无效或版本不匹配');
    const mobile=version==='3'||version==='4', width=mobile?MOBILE:CHUNK;
    const ticket = generation;
    const session=reading={clip:prefix};
    let error = '',mask=!prefix;
    busy = true;
    try {
      if(mask)wx.showLoading?.({title:'读取好友回放',mask:true});
      async function get(id,i) {
        if(ticket!==generation) throw Error('Cancelled');
        const {count,data,size,v}=await call({op:'get',rid:id,i});
        if(ticket!==generation) throw Error('Cancelled');
        if(!Number.isInteger(count) || count<1 ||
          (mobile ? String(v)!==version || !Number.isSafeInteger(size) || size<1 || size>MAX_BYTES ||
            count!==Math.ceil(size/width) : v!=null || count>MAX) ||
          typeof data!=='string' || data.length>width*4/3) throw Error('Chunk');
        const b=decodeChunk(data);
        if(!b.length || b.length>width || (i<count-1 && b.length!==width)) throw Error('Incomplete');
        return {count,b,size};
      }
      async function legacy() {
        const first=await get(rid,0);
        const plan=mobile ? {length:first.size,offset:0,count:first.count,parts:[{start:0,count:first.count,rid}]} :
          version==='2' ? readDirectory(first.b,rid) : layout(first.count*CHUNK);
        const {parts,offset,count}=plan;
        parts[0].rid=rid;
        if(first.count!==parts[0].count) throw Error('Part size');
        const bytes=new Uint8Array(plan.length);
        let received=0, length=0;
        const ranges=mobile ? Array.from({length:count},(_,start)=>({start,count:1,rid})) : parts;
        await transfer(ranges,async (part,i,index)=>{
          if(mobile) i=index;
          const result=index===0 ? first : await get(part.rid,i);
          const start=index*width-offset;
          const b=result.b;
          if(result.count!==(mobile?count:part.count) || (mobile && result.size!==plan.length) ||
            (index<count-1 && b.length!==width) ||
            ((mobile || offset) && index===count-1 && start+b.length!==plan.length)) throw Error('Part length');
          bytes.set(index===0 ? b.subarray(offset) : b,Math.max(0,start));
          length+=b.length;
          received++;
          if(count>3 && received%Math.ceil(count/24)===0) wx.showLoading?.({title:'读取回放 '+received+'/'+count,mask:true});
        });
        length-=offset;
        return bytes.subarray(0,length);
      }
      const update=progress('读取回放',ticket);
      if(version==='6' || version==='7') {
        const guard=()=>{if(ticket!==generation || session!==reading)throw Error('Cancelled');};
        const clip=await stream.read(rid,guard,(n,t)=>{if(mask)update(n,t);},first=>{
          guard();
          if(!replay.play(first)) throw Error('Playback unavailable');
          opened=rid;session.clip=first;
          wx.hideLoading?.();mask=false;
        },prefix);
        guard();
        ready={id:rid,version,frame:last(clip)};
        return;
      }
      let file;
      if(version==='5') {
        const now=Date.now();
        if(recent?.rid===rid && now<recent.until) file=recent.bytes;
        else {
          recent=null;
          const meta=await call({op:'open',rid});
          if(ticket!==generation) return;
          const show=(n,t)=>{if(ticket===generation) update(n,t);};
          try {
            file=await receiveFile(wx,meta,show);
          } catch(e) {
            if(!unlisted(e) || !Number.isSafeInteger(meta.size) || meta.size<1 || meta.size>MAX_BYTES) throw e;
            file=new Uint8Array(meta.size);
            let done=0;
            const count=Math.ceil(meta.size/MOBILE);
            await transfer(Array.from({length:count},(_,start)=>({start,count:1})),async ({start:i})=>{
              if(ticket!==generation) throw Error('Cancelled');
              const {data}=await call({op:'range',rid,i});
              const b=decodeChunk(data);
              if(b.length!==Math.min(MOBILE,meta.size-i*MOBILE)) throw Error('Incomplete file');
              file.set(b,i*MOBILE);
              show(++done,count);
            });
            if(checksum(file)!==meta.crc) throw Error('Checksum');
          }
          if(ticket===generation && file.length<=4*1024*1024 && meta.ttl>0)
            recent={rid,bytes:file,until:now+Math.min(120,meta.ttl)*1000};
        }
      } else file=await legacy();
      if(ticket!==generation) return;
      wx.showLoading?.({title:'还原回放',mask:true});
      const clip = await replay.decode(file,progress('还原回放',ticket));
      if (ticket === generation && replay.play(clip)) {
        opened = rid;
        ready = { id:rid, version, frame:last(clip) };
      }
    } catch (e) {
      if(ticket===generation && session===reading) {
        const partial=session.clip;
        if(partial) {
          partial.retry=()=>{
            if(busy || opened!==rid)return;
            partial.retry=null;
            return enter(options,partial);
          };
          replay.refresh?.();
        }
        error=cloudError(e,partial?'回放加载中断，可点重试继续':'回放已过期、版本不符或网络不可用');
      }
    } finally {
      if(reading===session) {
        reading=null;busy=false;
        if(mask)wx.hideLoading?.();
        if(error)notice(error);
      }
    }
  }
  const close = host.__wxReplayClosed;
  host.__wxReplayClosed = () => {
    close?.();
    if(opened){
      if(reading?.clip){reading=null;busy=false;}
      opened='';ready=null;
    }
  };
  wx.onShow?.(options=>enter(options));
  return enter(wx.getLaunchOptionsSync?.());
}
