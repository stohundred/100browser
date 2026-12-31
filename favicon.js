'use strict';
// Fetch only same-origin raster favicons, anonymously, in the tab's own session.
// No external SVG or arbitrary file/data MIME is interpreted in privileged chrome.
const MAX_BYTES=128*1024;
const CACHE_LIMIT=128;
const cache=new Map();
const MIME_MAP=new Map([['image/png','image/png'],['image/jpeg','image/jpeg'],['image/gif','image/gif'],['image/webp','image/webp'],['image/x-icon','image/x-icon'],['image/vnd.microsoft.icon','image/x-icon']]);
function sniff(buf) {
  if(buf.length>=8&&buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
  if(buf.length>=3&&buf[0]===255&&buf[1]===216&&buf[2]===255)return 'image/jpeg';
  if(buf.length>=6&&['GIF89a','GIF87a'].includes(buf.toString('ascii',0,6)))return 'image/gif';
  if(buf.length>=12&&buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP')return 'image/webp';
  if(buf.length>=6&&buf[0]===0&&buf[1]===0&&buf[2]===1&&buf[3]===0)return 'image/x-icon';
  return null;
}
function rasterData(value) {
  if(typeof value!=='string'||value.length>MAX_BYTES*1.4)return null;
  const m=/^data:([^;,]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!m||!MIME_MAP.has(m[1]))return null;
  const b=Buffer.from(m[2],'base64');
  const type=sniff(b);
  return b.length<=MAX_BYTES&&type===MIME_MAP.get(m[1])?'data:'+type+';base64,'+b.toString('base64'):null;
}
function candidate(page,icon) {
  try {
    const p=new URL(page),u=new URL(icon);
    return ['https:','http:'].includes(p.protocol)&&u.origin===p.origin&&!u.username&&!u.password&&u.href.length<=16384?u.href:null;
  }catch{return null;}
}
async function fetchIcon(ses,profile,page,urls,signal) {
  for(const raw of (Array.isArray(urls)?urls.slice(0,8):[])){
    if(signal.aborted)return null;
    const inline=rasterData(raw);if(inline)return inline;
    const url=candidate(page,raw);if(!url)continue;
    const key=profile+'|'+url;
    if(cache.has(key)){
      const v=cache.get(key);cache.delete(key);cache.set(key,v);return v;
    }
    try{
      const response=await ses.fetch(url,{credentials:'omit',redirect:'error',cache:'force-cache',signal});
      if(!response.ok||!response.body)continue;
      const declared=Number(response.headers.get('content-length'));
      if(declared>MAX_BYTES){await response.body.cancel();continue;}
      const reader=response.body.getReader();let chunks=[],size=0,large=false;
      for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES){large=true;await reader.cancel();break;}chunks.push(Buffer.from(value));}
      if(large)continue;
      const buf=Buffer.concat(chunks),type=sniff(buf);
      if(!type)continue;
      const v='data:'+type+';base64,'+buf.toString('base64');
      cache.set(key,v);if(cache.size>CACHE_LIMIT)cache.delete(cache.keys().next().value);
      return v;
    }catch{if(signal.aborted)return null;}
  }
  return null;
}
module.exports={fetchIcon,rasterData,candidate,sniff,MAX_BYTES};
