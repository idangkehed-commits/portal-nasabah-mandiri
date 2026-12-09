'use strict';
const assert=require('node:assert/strict'),http=require('node:http');
const create=require('../password-gate.cjs');
const password='password-dummy-khusus-test';
async function serve(gate){
  const server=http.createServer((req,res)=>{if(!gate(req,res))res.end(req.portalRole||'none');});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  async function call(path,{method='GET',cookie='',origin=base,form}={}){
    const r=await fetch(base+path,{method,redirect:'manual',headers:{Cookie:cookie,Origin:origin,Accept:'text/html',...(form?{'Content-Type':'application/x-www-form-urlencoded'}:{})},...(form?{body:new URLSearchParams(form).toString()}:{})});
    return {status:r.status,text:await r.text(),location:r.headers.get('location'),cookie:r.headers.get('set-cookie'),retryAfter:r.headers.get('retry-after')};
  }
  return {server,call};
}
(async()=>{
  // Cloud tanpa ACCESS_PASSWORD -> fail closed 503, health tetap hidup.
  const cloud=await serve(create({RENDER:'true'}));
  assert.equal((await cloud.call('/')).status,503);
  assert.equal((await cloud.call('/__access/admin')).status,503);
  assert.equal((await cloud.call('/health')).status,200);
  cloud.server.close();

  // Lokal tanpa env -> gate nonaktif.
  const local=await serve(create({}));
  assert.equal((await local.call('/')).text,'none');
  local.server.close();

  const {server,call}=await serve(create({ACCESS_PASSWORD:password}));
  try{
    const first=await call('/');assert.equal(first.status,200);
    assert(first.text.includes('name="password"'));assert(first.text.includes('type="password"'));
    assert(first.text.includes('autocomplete="current-password"'));
    assert(!first.text.includes('name="code"'));assert(!first.text.includes('one-time-code'));
    assert(!first.text.includes('Minta persetujuan'));
    assert(first.text.includes('action="/__access/login"'));
    const adminPage=await call('/__access/admin');
    assert.equal(adminPage.status,303);assert.equal(adminPage.location,'/');
    for(const path of ['/__access/request','/__access/approvals']){const r=await call(path);assert.equal(r.status,303);assert.equal(r.location,'/');}
    for(const path of ['/__access/requests/start','/__access/requests/status','/__access/push/test','/__access/microsoft/login'])assert.equal((await call(path,{method:'POST'})).status,410);
    const worker=await call('/__access/owner-sw.js');assert.equal(worker.status,200);
    assert(worker.text.includes('sub.unsubscribe()'));assert(worker.text.includes('registration.unregister()'));
    assert(!worker.text.includes('showNotification'));
    // Origin asing ditolak, tidak mengurangi jatah percobaan.
    assert.equal((await call('/__access/login',{method:'POST',origin:'https://evil.test',form:{password}})).status,403);
    // Salah 1x dan 2x -> 401 + sisa percobaan, lalu benar -> sukses dan hitungan reset.
    const wrong1=await call('/__access/login',{method:'POST',form:{password:'salah'}});
    assert.equal(wrong1.status,401);assert(wrong1.text.includes('Sisa percobaan: 2'));
    const wrong2=await call('/__access/login',{method:'POST',form:{password:'salah-lagi'}});
    assert.equal(wrong2.status,401);assert(wrong2.text.includes('Sisa percobaan: 1'));
    const login=await call('/__access/login',{method:'POST',form:{password}});
    assert.equal(login.status,303);assert.match(login.cookie,/portal_session=/);assert.match(login.cookie,/Max-Age=34560000/);
    const sessionCookie=login.cookie.split(';')[0];
    assert.equal((await call('/',{cookie:sessionCookie})).text,'admin');
    // Sesi tidak kedaluwarsa 30 menit.
    const realNow=Date.now;try{Date.now=()=>realNow()+31*60000;
      assert.equal((await call('/',{cookie:sessionCookie})).text,'admin');
    }finally{Date.now=realNow;}
    // Logout.
    assert.equal((await call('/__access/logout',{method:'POST',cookie:sessionCookie})).status,303);
    assert((await call('/',{cookie:sessionCookie})).text.includes('name="password"'));
    // Salah 3x -> terkunci 429 + Retry-After, password benar pun ditolak selama kunci.
    assert.equal((await call('/__access/login',{method:'POST',form:{password:'x1'}})).status,401);
    assert.equal((await call('/__access/login',{method:'POST',form:{password:'x2'}})).status,401);
    const locked=await call('/__access/login',{method:'POST',form:{password:'x3'}});
    assert.equal(locked.status,429);assert(Number(locked.retryAfter)>0&&Number(locked.retryAfter)<=900);
    assert.equal((await call('/__access/login',{method:'POST',form:{password}})).status,429);
    // Setelah 15 menit kunci lepas.
    try{Date.now=()=>realNow()+16*60000;
      assert.equal((await call('/__access/login',{method:'POST',form:{password}})).status,303);
    }finally{Date.now=realNow;}
    console.log('PASS: satu login password, /__access/admin redirect ke /, salah ditolak + sisa percobaan, 3x salah terkunci 15 menit, cloud tanpa env 503, lokal tanpa env nonaktif, CSRF, logout, sesi panjang, disabled approvals/push and worker retirement');
  }finally{server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
