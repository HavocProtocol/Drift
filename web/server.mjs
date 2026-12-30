// An independent loopback-only site. No login, filesystem routing or Drift Home access.
import {createServer} from 'node:http';
import {createReadStream, statSync} from 'node:fs';
const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',svg:'image/svg+xml',webp:'image/webp',woff2:'font/woff2',mp3:'audio/mpeg',txt:'text/plain; charset=utf-8'};
const files=new Map(['index.html','site.css','site.js','mark.svg','coast.webp','demo.mp3','inter.woff2','manrope.woff2','Notices.txt',...Array.from({length:6},(_,i)=>'scene'+(i+1)+'.webp')].map(name=>{
  const file=new URL(name,import.meta.url);
  return ['/'+name,{file,type:types[name.split('.').pop()],size:statSync(file).size}];
}));
const site=createServer((req,res)=>{
  const path=req.url.split('?')[0],asset=files.get(path==='/'?'/index.html':path);
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Drift-Service','website');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self' https://drift-home.taild3d561.ts.net:10000; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  if(!asset||!['HEAD','GET'].includes(req.method))return res.writeHead(404).end();
  const {file,type,size}=asset;
  res.setHeader('Content-Type',type);
  res.setHeader('Cache-Control',/^(text|application)/.test(type)?'no-cache':'public, max-age=86400');
  res.setHeader('Accept-Ranges','bytes');
  let start=0,end=size-1;
  if(req.headers.range){
    const match=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
    if(match){start=Number(match[1]);if(match[2])end=Math.min(end,Number(match[2]))}
    if(!match||start>end)return res.writeHead(416,{'Content-Range':'bytes */'+size}).end();
    res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size);
    res.statusCode=206;
  }
  res.setHeader('Content-Length',end-start+1);
  if(req.method==='HEAD')return res.end();
  const stream=createReadStream(file,{start,end});
  res.on('close',()=>stream.destroy());
  stream.on('error',()=>res.destroy()).pipe(res);
});
site.listen(Number(process.env.PORT??0),'127.0.0.1',()=>console.log('Drift site ready on '+site.address().port));
