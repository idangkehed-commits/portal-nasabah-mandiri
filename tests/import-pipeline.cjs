'use strict';
const assert=require('node:assert/strict'),http=require('node:http');
const sharedDatabase=require('../shared-database.cjs');
const token='token-dummy-khusus-test';
const rows=[{version:1,payload:{format:'portal-nasabah-backup-v1',pipeline:[{id:'p1',nama:'Lama 1'},{id:'p2',nama:'Lama 2'}],tagihan:[{id:'t1',nama:'Tagihan A'}],booking:[{id:'b1',nama:'Booking A',fasilitas:[]}]}}];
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
  const base='http://127.0.0.1:'+server.address().port+'/api/portal/import/pipeline';
  const post=(body,auth)=>fetch(base,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},body:JSON.stringify(body)});
  assert.equal((await post({pipeline:[{id:'x',nama:'X'}]})).status,401);
  assert.equal((await post({pipeline:[{id:'x',nama:'X'}]},'salah')).status,401);
  assert.equal((await post({pipeline:'bukan-array'},token)).status,400);
  assert.equal((await post({pipeline:[{id:'x'}]},token)).status,400);
  const big=Array.from({length:5},(_,i)=>({id:'p'+i,nama:'Baru '+i}));
  assert.equal((await post({pipeline:big},token)).status,422);
  const ok=await post({pipeline:[{id:'p9',nama:'Baru 9'},{id:'p10',nama:'Baru 10'},{id:'p11',nama:'Baru 11'}]},token);
  assert.equal(ok.status,200);
  const result=await ok.json();
  assert.equal(result.pipelineBefore,2);assert.equal(result.pipelineAfter,3);
  const latest=rows[rows.length-1].payload;
  assert.equal(latest.pipeline.length,3);
  assert.equal(latest.tagihan[0].nama,'Tagihan A');
  assert.equal(latest.booking[0].nama,'Booking A');
  server.close();
  console.log('PASS: impor pipeline token-only, token salah ditolak, format invalid ditolak, perubahan drastis ditolak, tagihan/booking tidak tersentuh');
})().catch(e=>{console.error(e);process.exitCode=1;});
