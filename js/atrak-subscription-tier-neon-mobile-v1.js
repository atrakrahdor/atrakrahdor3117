(function(){
'use strict';
function update(){
 const root=document.getElementById('mainAppContent'); if(!root)return;
 root.querySelectorAll('.atrak-home-store-entry').forEach(function(card,index){
  const txt=(card.innerText||card.textContent||'').toLowerCase();
  if(/هیدروژن|hydrogen/.test(txt)){
   card.dataset.atrakTier='neon';
   card.querySelectorAll('*').forEach(function(el){
    if(el.children.length===0&&el.textContent)el.textContent=el.textContent.replace(/هیدروژن/g,'نئون').replace(/hydrogen/gi,'neon');
    ['aria-label','title'].forEach(function(attr){const v=el.getAttribute(attr);if(v&&/هیدروژن|hydrogen/i.test(v))el.setAttribute(attr,v.replace(/هیدروژن/g,'نئون').replace(/hydrogen/gi,'neon'));});
   });
   card.setAttribute('aria-label','اشتراک نئون');
  }else if(/نئون|neon/.test(txt))card.dataset.atrakTier='neon';
  else if(!card.dataset.atrakTier)card.dataset.atrakTier='tier-'+index;
 });
}
update();new MutationObserver(update).observe(document.documentElement,{childList:true,subtree:true});
window.addEventListener('load',update,{once:true});setTimeout(update,300);setTimeout(update,1200);
})();