'use strict';
const assert=require('node:assert/strict'),http=require('node:http');
const sharedDatabase=require('../shared-database.cjs');
const token='token-dummy-khusus-test';
const rows=[{version:1,payload:{format:'portal-nasabah-backup-v1',pipeline:[{id:'p1',nama:'Pipeline A'}],tagihan:[{id:'t1',nama:'Lama 1'},{id:'t2',nama:'Lama 2'}],booking:[{id:'b1',nama:'Booking A',fasilitas:[]}]}}];
const client={
  async query(sql,params){
    if(sql.startsWith('SELECT version,payload'))return{rows:[rows[rows.length-1]]};
    if(sql.startsWith('INSERT')){const row={version:rows.length+1,payload:JSON.parse(params[0])};rows.push(row);return{rows:[{version:row.version,created_at:new Date().toISOString()}]};}
    return{rows:[]};
  },
  release(){}
};
const pool={async query(){return{rows:[]};},async connect(){return client;}};
const api=sharedDatabase({IMPORT_TOKEN:token},pool);
const server=http.createServer((req,res)=>{if(!api(req,res)){res.writeHead(404);res.end();}});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port+'/api/portal/import/tagihan';
  const post=(body,auth)=>fetch(base,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},body:JSON.stringify(body)});
  assert.equal((await post({tagihan:[{id:'x',nama:'X'}]})).status,401);
  assert.equal((await post({tagihan:[{id:'x',nama:'X'}]},'salah')).status,401);
  assert.equal((await post({tagihan:'bukan-array'},token)).status,400);
  assert.equal((await post({tagihan:[{id:'x'}]},token)).status,400);
  // Anjlok drastis (2 -> 0 tidak valid; pakai snapshot besar dulu tidak perlu: 2->5 = >2x ditolak)
  const big=Array.from({length:5},(_,i)=>({id:'t'+i,nama:'Baru '+i}));
  assert.equal((await post({tagihan:big},token)).status,422);
  const ok=await post({tagihan:[{id:'t9',nama:'Baru 9'},{id:'t10',nama:'Baru 10'},{id:'t11',nama:'Baru 11'}]},token);
  assert.equal(ok.status,200);
  const result=await ok.json();
  assert.equal(result.tagihanBefore,2);assert.equal(result.tagihanAfter,3);
  const latest=rows[rows.length-1].payload;
  assert.equal(latest.tagihan.length,3);
  assert.equal(latest.pipeline[0].nama,'Pipeline A');
  assert.equal(latest.booking[0].nama,'Booking A');
  server.close();
  console.log('PASS: impor tagihan token-only, token salah ditolak, format invalid ditolak, perubahan drastis ditolak, pipeline/booking tidak tersentuh');
})().catch(e=>{console.error(e);process.exitCode=1;});
