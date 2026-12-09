'use strict';
const crypto = require('node:crypto');
module.exports=function createPasswordGate(env=process.env){
  const cloud=env.RENDER==='true'||env.NODE_ENV==='production'||Boolean(env.RENDER_EXTERNAL_URL);
  const password=typeof env.ACCESS_PASSWORD==='string'?env.ACCESS_PASSWORD:'';
  const enabled=cloud||Boolean(password);
  const sessions=new Map(),attempts=new Map();
  const viewerTtl=30*60*1000,adminCookieAge=400*24*60*60,cookieName='portal_session';
  const maxAttempts=3,lockMs=15*60*1000;
  const digest=v=>crypto.createHash('sha256').update(v).digest('hex');
  const passwordHash=password?crypto.createHash('sha256').update(password).digest():null;
  function reply(res,status,text){res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8'});res.end(text);return true;}
  function page(res,status=200,message='',admin=false){
    res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});
    res.end(`<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Portal Nasabah</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f2f5f7;font:14px system-ui,-apple-system,Segoe UI,sans-serif;color:#18334d;padding:24px}main{background:white;border:1px solid #dce3e9;border-top:4px solid #173650;border-radius:8px;padding:36px;max-width:420px;width:100%}h1{font-size:24px;font-weight:600;letter-spacing:-.5px;margin:0 0 8px}label{display:block;font-size:13px;font-weight:500;margin-top:20px}input:focus{outline:3px solid #e1ebf3;border-color:#527b9b}button{cursor:pointer;min-height:46px;margin-top:14px}button:hover{background:#224b6c}button:focus-visible{outline:3px solid #77a2c5;outline-offset:3px}p{line-height:1.5;color:#64748b}input{width:100%;padding:14px;border:1px solid #cbd5e1;border-radius:8px;font-size:16px;margin:12px 0}button{width:100%;padding:13px;border:0;border-radius:8px;background:#12375b;color:white;font-weight:bold}.error{color:#b91c1c}</style></head><body><main><div style="font-size:11px;letter-spacing:1.5px;color:#718292;margin-bottom:24px">MIKRO MANDIRI</div><h1>Portal Nasabah</h1><p style="margin:0 0 24px">Masuk untuk mengakses layanan dan data nasabah.</p>${message?'<p class="error" role="alert">'+message+'</p>':''}<form method="post" action="${admin?'/__access/admin':'/__access/login'}"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required autofocus><button type="submit">Buka portal</button></form></main></body></html>`);return true;
  }
  const cookie=(req,value,age)=>`${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${cloud||req.socket.encrypted?'; Secure':''}`;
  function sameOrigin(req){try{return new URL(req.headers.origin||'').host===req.headers.host;}catch{return false;}}
  function locked(res,state){
    const wait=Math.max(1,Math.ceil((state.until-Date.now())/1000));
    res.setHeader('Retry-After',String(wait));
    return reply(res,429,'Terlalu banyak percobaan login yang salah. Coba lagi dalam '+Math.ceil(wait/60)+' menit.');
  }
  return function gate(req,res){
    if(!enabled)return false;
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('X-Frame-Options','DENY');
    const route=(req.url||'/').split('?')[0];
    if(['/health','/ping'].includes(route))return false;
    if(!passwordHash)return reply(res,503,'Akses portal belum tersedia.');
    const now=Date.now();for(const[k,v]of sessions)if(v.until<=now)sessions.delete(k);for(const[k,v]of attempts)if(v.until<=now)attempts.delete(k);
    const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1)||'';
    const sessionKey=/^[a-f0-9]{64}$/.test(token)?digest(token):'';
    // Retire installed notification workers without caching any portal content.
    if(route==='/__access/owner-sw.js'&&req.method==='GET'){
      res.writeHead(200,{'Content-Type':'application/javascript; charset=utf-8','Service-Worker-Allowed':'/__access/'});
      res.end("self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',event=>event.waitUntil((async()=>{try{const sub=await self.registration.pushManager.getSubscription();if(sub)await sub.unsubscribe();}catch{}try{const items=await self.registration.getNotifications();items.forEach(n=>n.close());}catch{}await self.registration.unregister();})()));");return true;
    }
    if(['/__access/request','/__access/approvals'].includes(route)&&req.method==='GET'){res.writeHead(303,{Location:'/'});res.end();return true;}
    if(/^\/__access\/(?:requests(?:\/|$)|push\/|microsoft\/|owner(?:\/|\.)|approval\.js)/.test(route))return reply(res,410,'Fitur persetujuan akses sudah dinonaktifkan. Silakan login dengan password.');
    if(route==='/__access/logout'){
      if(req.method!=='POST'||!sameOrigin(req))return reply(res,403,'Permintaan ditolak.');
      sessions.delete(sessionKey);res.writeHead(303,{'Location':'/','Set-Cookie':cookie(req,'',0)});res.end();return true;
    }
    if((route==='/__access/login'||route==='/__access/admin')&&req.method==='POST'){
      const admin=route==='/__access/admin';
      if(!sameOrigin(req)||!(req.headers['content-type']||'').startsWith('application/x-www-form-urlencoded'))return reply(res,403,'Permintaan ditolak.');
      // Use the socket identity, not caller-supplied forwarding headers.
      const ip=req.socket.remoteAddress||'unknown',state=attempts.get(ip);
      if(state&&state.count>=maxAttempts&&state.until>Date.now())return locked(res,state);
      let body='',oversize=false;
      req.on('data',chunk=>{if(oversize)return;body+=chunk;if(Buffer.byteLength(body)>1024){oversize=true;reply(res,413,'Permintaan terlalu besar.');}});
      req.on('end',()=>{
        if(oversize)return;
        const latest=attempts.get(ip);
        if(latest&&latest.count>=maxAttempts&&latest.until>Date.now())return locked(res,latest);
        const form=new URLSearchParams(body);
        const candidate=crypto.createHash('sha256').update(form.get('password')||'').digest();
        if(!crypto.timingSafeEqual(candidate,passwordHash)){
          if(attempts.size>=10000&&!latest)return reply(res,429,'Coba lagi nanti.');
          const count=(latest?.count||0)+1;
          const next={count,until:Date.now()+lockMs};
          attempts.set(ip,next);
          if(count>=maxAttempts)return locked(res,next);
          page(res,401,'Password salah. Sisa percobaan: '+(maxAttempts-count)+'.',admin);return;
        }
        if(sessions.size>=1000)return reply(res,503,'Terlalu banyak sesi. Coba lagi nanti.');
        attempts.delete(ip);const next=crypto.randomBytes(32).toString('hex');sessions.set(digest(next),{until:admin?Infinity:Date.now()+viewerTtl,role:admin?'admin':'viewer'});
        res.writeHead(303,{'Location':'/','Set-Cookie':cookie(req,next,admin?adminCookieAge:viewerTtl/1000)});res.end();
      });return true;
    }
    if(route==='/__access/admin'&&req.method==='GET')return page(res,200,'',true);
    if(sessionKey&&sessions.get(sessionKey)?.until>now){req.securityVerified=true;req.portalRole=sessions.get(sessionKey).role;req.securityUser=req.portalRole;return false;}
    if(route==='/'&&req.method==='GET')return page(res);
    if((req.method==='GET'||req.method==='HEAD')&&(req.headers.accept||'').includes('text/html'))return page(res,200,'',route==='/__access/admin');
    return reply(res,401,'Silakan masuk melalui halaman utama.');
  };
};
