// RPL files contain only compressed scene snapshots. The DB stores no frames.
const MAX = 25 * 1024 * 1024;
const crcTable = new Uint32Array(256);
for (let i=0;i<256;i++) {
  let v=i;
  for(let j=0;j<8;j++) v=(v>>>1)^((v&1)?0xedb88320:0);
  crcTable[i]=v;
}
export function checksum(bytes) {
  let crc=-1;
  for(let i=0;i<bytes.length;i++) crc=(crc>>>8)^crcTable[(crc^bytes[i])&255];
  return (crc^-1)>>>0;
}

const uploadHost='https://7068-physical-panther-d2eojr0289c9ffe-1325542549.cos.ap-shanghai.myqcloud.com/';
const downloadHost='https://physical-panther-d2eojr0289c9ffe.storage.tcloudbase.com/';
function request(wx,url,method,bytes,progress,headers) {
  if(typeof url!=='string' || !(url.startsWith(uploadHost) || (!bytes && url.startsWith(downloadHost)))) throw Error('Unexpected gateway');
  return new Promise((resolve,reject)=>{
    const opts={url,method,timeout:30000,responseType:'arraybuffer',
      success(res) {
        if(res.statusCode<200 || res.statusCode>=300) {
          const e=Error('HTTP '+res.statusCode);e.status=res.statusCode;reject(e);
        } else resolve(res.data);
      },fail:reject};
    if(bytes) {
      opts.header={...headers,'content-type':'application/octet-stream'};
      opts.data=bytes.length===bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;
    }
    const task=wx.request(opts);
    task?.onProgressUpdate?.(({progress:p})=>progress(p,100));
  });
}

export async function sendFile(wx,m,bytes,progress) {
  if(!/^incident-replays\/v5\/[0-9a-f]{32}\.bin$/.test(m.path)) throw Error('Upload target');
  await request(wx,m.url,'PUT',bytes,progress,m.headers);
}
export async function receiveFile(wx,m,progress) {
  if(m.v!==5 || !Number.isSafeInteger(m.size) || m.size<1 || m.size>MAX ||
      !Number.isInteger(m.crc)) throw Error('File metadata');
  const bytes=new Uint8Array(await request(wx,m.url,'GET',null,progress));
  if(bytes.length!==m.size || checksum(bytes)!==m.crc) throw Error('Checksum');
  return bytes;
}
