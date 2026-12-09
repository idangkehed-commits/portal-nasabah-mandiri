(() => {'use strict';const mq=matchMedia('(max-width:767px)');let queued=false;const specs=[['.advis-workspace','#advisSectionForm','#advisSectionPreview'],['.mf-workspace','.mf-form','.mf-preview'],['.sp-grid','.sp-form','.sp-preview'],['.sppk-app>main','aside','section.preview']];function fit(work){const preview=work.querySelector('.mobile-preview');if(!preview||!preview.clientWidth)return;const pages=preview.querySelectorAll('article,.sp-paper,.mf-document,#advisDocumentSheet');const roots=[...pages].filter(p=>!p.parentElement.closest('.mf-document'));for(const page of roots){page.dataset.mobilePaper='true';if(!page.dataset.mobileWidth)page.dataset.mobileWidth=String(page.offsetWidth||794);const scale=mq.matches&&work.dataset.mobileZoom!=='full'?Math.min(1,(preview.clientWidth-24)/Number(page.dataset.mobileWidth)):1;const value=String(Math.max(.2,scale));if(page.style.getPropertyValue('--mobile-scale')!==value)page.style.setProperty('--mobile-scale',value);}}
function mount(){for(const [selector,formSelector,previewSelector] of specs)for(const work of document.querySelectorAll(selector)){const form=work.querySelector(formSelector),preview=work.querySelector(previewSelector);if(!form||!preview)continue;if(!work.classList.contains('mobile-workspace')){work.classList.add('mobile-workspace');form.classList.add('mobile-pane','mobile-form');preview.classList.add('mobile-pane','mobile-preview');work.dataset.mobileView='form';const tabs=document.createElement('div');tabs.className='mobile-workspace-tabs';tabs.innerHTML='<button type="button" aria-pressed="true">Isi Form</button><button type="button" aria-pressed="false">Preview</button><button type="button" class="mobile-zoom" aria-label="Ganti ukuran preview">100%</button>';work.before(tabs);const buttons=tabs.querySelectorAll('button');buttons[0].onclick=()=>{work.dataset.mobileView='form';buttons[0].setAttribute('aria-pressed','true');buttons[1].setAttribute('aria-pressed','false');};buttons[1].onclick=()=>{work.dataset.mobileView='preview';buttons[0].setAttribute('aria-pressed','false');buttons[1].setAttribute('aria-pressed','true');fit(work);};buttons[2].onclick=()=>{work.dataset.mobileZoom=work.dataset.mobileZoom==='full'?'fit':'full';buttons[2].textContent=work.dataset.mobileZoom==='full'?'Pas layar':'100%';fit(work);};}fit(work);}}
function schedule(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;mount();});}new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true});window.addEventListener('resize',schedule);mq.addEventListener('change',schedule);document.addEventListener('input',schedule);schedule();})();
/* Sidebar drawer (mobile): hamburger, overlay, Escape, tutup setelah pilih menu. */
(() => {'use strict';
const toggle=document.getElementById('portalSidebarToggle');
const sidebar=document.getElementById('portalSidebar');
const overlay=document.getElementById('portalSidebarOverlay');
const closeBtn=document.getElementById('portalSidebarClose');
if(!toggle||!sidebar)return;
function setOpen(open){
  document.body.classList.toggle('sidebar-open',open);
  toggle.setAttribute('aria-expanded',String(open));
  if(overlay)overlay.hidden=!open;
  if(open){const first=sidebar.querySelector('.sidebar-link');if(first)first.focus();}
  else toggle.focus();
}
toggle.addEventListener('click',()=>setOpen(!document.body.classList.contains('sidebar-open')));
if(closeBtn)closeBtn.addEventListener('click',()=>setOpen(false));
if(overlay)overlay.addEventListener('click',()=>setOpen(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('sidebar-open'))setOpen(false);});
sidebar.addEventListener('click',e=>{if(e.target.closest('.sidebar-link')&&matchMedia('(max-width:1023px)').matches)setOpen(false);});
})();
