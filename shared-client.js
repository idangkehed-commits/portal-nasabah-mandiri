/* Satu pintu: data server dimuat otomatis, perubahan diterbitkan otomatis. */
(() => {
 if(!window.__PORTAL_SERVER_AUTHENTICATED__)return;
 let version=null,build='',busy=false,dirty=false,loaded=false,publishTimer=null;
 const notice=document.createElement('button');
 notice.type='button';notice.textContent='Versi aplikasi baru tersedia - muat ulang';
 notice.style='position:fixed;right:16px;bottom:16px;z-index:9999;padding:10px 14px;border:0;border-radius:8px;background:#12375b;color:white;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.25)';
 notice.hidden=true;document.body.append(notice);
 async function api(path,options={}){const r=await fetch('/api/portal/'+path,{cache:'no-store',...options});if(r.status===401){location.href='/';throw Error('Sesi berakhir.');}const result=await r.json();if(!r.ok)throw Error(result.error||'Permintaan gagal.');return result;}
 function refresh(){populateSgpDropdown();populateTagihanPetugasDropdown();updateUI();updateTagihanUI();updateTagihanTabBadge();updateBookingUI();updateBookingTabBadge();}
 async function load(){
  if(busy)return;busy=true;window.__portalDataLoading=true;
  try{const result=await api('data');version=result.version;build=result.build;
   if(result.data){dbNasabah=result.data.pipeline;dbTagihan=result.data.tagihan;dbBooking=result.data.booking;refresh();}
   dirty=false;loaded=true;
  }catch(err){console.warn(err.message);}
  finally{busy=false;window.__portalDataLoading=false;if(typeof updateUI==='function')updateUI();}
 }
 async function publish(){
  if(busy||!loaded||version===null||!dirty)return;
  busy=true;
  try{
   // Kalau data server berubah di belakang (mis. impor otomatis), ambil tagihan terbarunya dulu
   // supaya perubahan lokal tidak menimpa data tagihan yang lebih baru.
   const meta=await api('meta');
   if(meta.version!==version){
    const fresh=await api('data');
    if(fresh.data)dbTagihan=fresh.data.tagihan;
    version=fresh.version;build=fresh.build;
   }
   const result=await api('data',{method:'PUT',headers:{'content-type':'application/json','if-match':String(version)},body:JSON.stringify({format:'portal-nasabah-backup-v1',pipeline:dbNasabah,tagihan:dbTagihan,booking:dbBooking})});
   version=result.version;dirty=false;
  }catch(err){console.warn(err.message);schedulePublish(15000);}
  finally{busy=false;}
 }
 function schedulePublish(delay=1500){clearTimeout(publishTimer);publishTimer=setTimeout(publish,delay);}
 function markDirty(){if(!loaded)return;dirty=true;schedulePublish();}
 document.addEventListener('input',event=>{if(event.target.closest('#dataImportModal,#modalUpload,#modalUploadTagihan,#modalUploadBooking'))markDirty();});
 for(const name of ['saveDatabase','saveTagihanDatabase','saveBookingDatabase']){const original=window[name];if(typeof original==='function')window[name]=function(...args){const result=original.apply(this,args);markDirty();return result;};}
 notice.onclick=()=>location.reload();
 window.__portalDataLoading=true;load();
 setInterval(async()=>{if(document.hidden||busy)return;try{const meta=await api('meta');
   if(build&&meta.build!==build)notice.hidden=false;
   if(loaded&&meta.version!==version&&!dirty)load();
  }catch(err){console.warn(err.message);}},60000);
})();
