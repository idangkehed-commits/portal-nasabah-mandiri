'use strict';
const assert=require('node:assert/strict'),http=require('node:http');
const sharedDatabase=require('../shared-database.cjs');
const token='token-uji-booking';
const rows=[{version:1,payload:{format:'portal-nasabah-backup-v1',pipeline:[{id:'p1',nama:'Pipeline A'}],tagihan:[{id:'t1',nama:'Tagihan A'}],booking:[{id:'b1',nama:'Booking Lama 1',fasilitas:[]},{id:'b2',nama:'Booking Lama 2',fasilitas:[]}]}}];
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
  const base='http://127.0.0.1:'+server.address().port+'/api/portal/import/booking';
  const post=(body,auth)=>fetch(base,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},body:JSON.stringify(body)});
  assert.equal((await post({booking:[{id:'x',nama:'X',fasilitas:[]}]})).status,401);
  assert.equal((await post({booking:[{id:'x',nama:'X',fasilitas:[]}]},'salah')).status,401);
  assert.equal((await post({booking:'bukan-array'},token)).status,400);
  assert.equal((await post({booking:[{id:'x'}]},token)).status,400);
  const big=Array.from({length:5},(_,i)=>({id:'b'+i,nama:'Baru '+i,fasilitas:[]}));
  assert.equal((await post({booking:big},token)).status,422);
  const ok=await post({booking:[{id:'b9',nama:'Baru 9',fasilitas:[{limit:100}]},{id:'b10',nama:'Baru 10',fasilitas:[]},{id:'b11',nama:'Baru 11',fasilitas:[]}]},token);
  assert.equal(ok.status,200);
  const result=await ok.json();
  assert.equal(result.bookingBefore,2);assert.equal(result.bookingAfter,3);
  const latest=rows[rows.length-1].payload;
  assert.equal(latest.booking.length,3);
  assert.equal(latest.pipeline[0].nama,'Pipeline A');
  assert.equal(latest.tagihan[0].nama,'Tagihan A');
  server.close();
  console.log('PASS: impor booking token-only, token salah ditolak, format invalid ditolak, perubahan drastis ditolak, pipeline/tagihan tidak tersentuh');
})().catch(e=>{console.error(e);process.exitCode=1;});
