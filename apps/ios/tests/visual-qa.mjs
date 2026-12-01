import {webkit} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('www'), out=resolve('visual-qa');
await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{
 try {
  const name=new URL(req.url,'http://localhost').pathname;
  const file=resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+'/')){res.writeHead(403).end();return;}
  const type={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.png':'image/png'}[extname(file)]||'application/octet-stream';
  let data=await readFile(file);
  if(name==='/'||name==='/index.html')data=String(data).replace('<script type="module" src="./bundle.js"></script>','');
  res.writeHead(200,{'Content-Type':type}).end(data);
 } catch {res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await webkit.launch();
 for(const [width,height] of [[320,568],[375,667],[390,844],[430,932],[844,390]]){
  for(const lang of ['en','ar']){
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true});
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.evaluate(async lang=>{
    const i18n=await import('/i18n.mjs');i18n.setLanguage(lang);i18n.applyLanguage();
    document.querySelector('#full-title').textContent='A long song title · أغنية عربية طويلة جداً';
    document.querySelector('#full-artist').textContent='Oddio Artist · فنان';
    document.querySelector('#cover').src='./brand/play.png';
    document.querySelector('#cover').hidden=false;
    document.querySelector('#full-elapsed').textContent='1:34 / 4:20';
    document.querySelector('#full-player').hidden=false;
   },lang);
   const issues=await page.evaluate(()=>{
    const root=document.querySelector('#full-player'), b=root.getBoundingClientRect();
    const visible=[...root.querySelectorAll('button:not([hidden]), input, #full-elapsed')].filter(e=>e.getClientRects().length);
    return visible.flatMap(e=>{
     const r=e.getBoundingClientRect();return r.left<b.left-1||r.right>b.right+1||r.top<b.top-1||r.bottom>b.bottom+1?[e.id+' outside viewport']:[];});
   });
   await page.screenshot({path:out+'/'+width+'x'+height+'-'+lang+'-player.png'});
   assert.deepEqual(issues,[],width+'x'+height+' '+lang);
   await page.evaluate(()=>{document.querySelector('#full-player').hidden=true;document.querySelector('#account-screen').hidden=false;});
   await page.screenshot({path:out+'/'+width+'x'+height+'-'+lang+'-account.png'});
   await page.close();
  }
 }
}finally{await browser?.close();await new Promise(r=>server.close(r));}
