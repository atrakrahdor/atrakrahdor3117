(function () {
  'use strict';

  var ROOT_SELECTOR = '.atrak-site-guide';
  var CARD_SELECTOR = [
    '.atrak-guide-toc-card',
    '.atrak-guide-feature-grid > article',
    '.atrak-guide-start-grid > article',
    '.atrak-guide-steps > div'
  ].join(',');
  var boundCards = new WeakSet();
  var boundPanels = new WeakSet();
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)');
  var svgFilterInstalled = false;
  var scanQueued = false;
  var raf = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : function (fn) { return window.setTimeout(fn,16); };

  function motionAllowed() {
    return !(reducedMotion && reducedMotion.matches);
  }

  function installSvgFilter() {
    if (svgFilterInstalled || document.getElementById('atrakGuideSvgFilters')) return;
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('id', 'atrakGuideSvgFilters');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;';
    svg.innerHTML =
      '<defs><filter id="atrakGuideAccentGlow" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB">' +
        '<feGaussianBlur in="SourceAlpha" stdDeviation="2.4" result="softBlur"/>' +
        '<feFlood flood-color="#cf58a8" flood-opacity=".22" result="glowColor"/>' +
        '<feComposite in="glowColor" in2="softBlur" operator="in" result="softGlow"/>' +
        '<feMerge><feMergeNode in="softGlow"/><feMergeNode in="SourceGraphic"/></feMerge>' +
      '</filter></defs>';
    document.body.appendChild(svg);
    svgFilterInstalled = true;
  }

  function resetTilt(card) {
    card.style.setProperty('--tilt-x','0deg');
    card.style.setProperty('--tilt-y','0deg');
    card.style.setProperty('--pointer-x','50%');
    card.style.setProperty('--pointer-y','50%');
    card.removeAttribute('data-guide-pointer-active');
  }

  function updateTilt(card,event) {
    if (!motionAllowed() || !finePointer || !finePointer.matches) return;
    var rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var x = Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
    var y = Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height));
    card.style.setProperty('--tilt-y',((x-.5)*8).toFixed(2)+'deg');
    card.style.setProperty('--tilt-x',((.5-y)*6).toFixed(2)+'deg');
    card.style.setProperty('--pointer-x',(x*100).toFixed(1)+'%');
    card.style.setProperty('--pointer-y',(y*100).toFixed(1)+'%');
    card.setAttribute('data-guide-pointer-active','true');
  }

  function makeCanvas(panel) {
    var canvas = panel.querySelector('.atrak-guide-canvas-trail');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'atrak-guide-canvas-trail';
      canvas.setAttribute('aria-hidden','true');
      canvas.setAttribute('role','presentation');
      panel.insertBefore(canvas,panel.firstChild);
    }
    var ctx = null;
    try { ctx = canvas.getContext('2d',{alpha:true,desynchronized:true}); } catch (e) {}
    if (!ctx) {
      canvas.classList.add('is-unavailable');
      return null;
    }
    return { canvas:canvas,ctx:ctx };
  }

  function bindInteractivePanel(panel) {
    if (!panel || boundPanels.has(panel)) return;
    boundPanels.add(panel);

    var preview = panel.querySelector('.atrak-guide-site-preview');
    var fine = finePointer && finePointer.matches && motionAllowed();
    var moveFrame = 0;
    var pendingPoint = null;
    var resetFrame = 0;

    function applyPointer(clientX,clientY) {
      var rect = panel.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      var x = Math.max(0,Math.min(1,(clientX-rect.left)/rect.width));
      var y = Math.max(0,Math.min(1,(clientY-rect.top)/rect.height));
      var px = (x-.5)*2;
      var py = (y-.5)*2;

      panel.style.setProperty('--panel-x',(x*100).toFixed(2)+'%');
      panel.style.setProperty('--panel-y',(y*100).toFixed(2)+'%');
      panel.classList.add('is-pointer-active');

      if (preview) {
        preview.style.setProperty('--preview-rotate-x',(-py*2.1).toFixed(2)+'deg');
        preview.style.setProperty('--preview-rotate-y',(px*3.1).toFixed(2)+'deg');
        preview.style.setProperty('--preview-shift-x',(px*4).toFixed(1)+'px');
        preview.style.setProperty('--preview-shift-y',(py*3).toFixed(1)+'px');
        preview.style.setProperty('--preview-inner-x',(px*-2.5).toFixed(1)+'px');
        preview.style.setProperty('--preview-inner-y',(py*-1.8).toFixed(1)+'px');
      }
    }

    function resetPointer() {
      panel.classList.remove('is-pointer-active');
      panel.style.setProperty('--panel-x','50%');
      panel.style.setProperty('--panel-y','45%');
      if (preview) {
        preview.style.setProperty('--preview-rotate-x','0deg');
        preview.style.setProperty('--preview-rotate-y','0deg');
        preview.style.setProperty('--preview-shift-x','0px');
        preview.style.setProperty('--preview-shift-y','0px');
        preview.style.setProperty('--preview-inner-x','0px');
        preview.style.setProperty('--preview-inner-y','0px');
      }
    }

    if (fine) {
      panel.addEventListener('pointermove',function(event) {
        if (event.pointerType && event.pointerType!=='mouse' && event.pointerType!=='pen') return;
        pendingPoint={x:event.clientX,y:event.clientY};
        if (moveFrame) return;
        moveFrame=raf(function() {
          moveFrame=0;
          if (!pendingPoint) return;
          applyPointer(pendingPoint.x,pendingPoint.y);
          pendingPoint=null;
        });
      },{passive:true});

      panel.addEventListener('pointerleave',function() {
        pendingPoint=null;
        if (moveFrame) {
          if (window.cancelAnimationFrame) window.cancelAnimationFrame(moveFrame);
          moveFrame=0;
        }
        if (resetFrame) window.clearTimeout(resetFrame);
        resetFrame=window.setTimeout(resetPointer,40);
      },{passive:true});

      panel.addEventListener('pointerenter',function() {
        if (resetFrame) window.clearTimeout(resetFrame);
        resetFrame=0;
      },{passive:true});
    }

    panel.addEventListener('pointerdown',function(event) {
      if (event.pointerType==='mouse' || !motionAllowed()) return;
      applyPointer(event.clientX,event.clientY);
      panel.classList.add('is-touch-active');
      window.setTimeout(function() {
        panel.classList.remove('is-touch-active');
        resetPointer();
      },900);
    },{passive:true});
  }

  function scrollToTarget(card,target) {
    target.classList.add('is-guide-target');
    try { target.scrollIntoView({behavior:'smooth',block:'start'}); }
    catch (error) { target.scrollIntoView(true); }
    window.setTimeout(function(){target.classList.remove('is-guide-target');},1300);
  }

  function navigate(card,heading) {
    if (!card || !heading) return;
    var target=heading.closest('.atrak-guide-section,.atrak-guide-start')||heading;
    if (!motionAllowed() || typeof document.startViewTransition!=='function') {
      scrollToTarget(card,target);
      return;
    }
    var transition;
    try {
      card.style.viewTransitionName='atrak-guide-nav-source';
      transition=document.startViewTransition(function(){
        card.style.viewTransitionName='none';
        target.style.viewTransitionName='atrak-guide-nav-target';
        target.classList.add('is-guide-target');
        target.scrollIntoView({behavior:'instant',block:'start'});
      });
    } catch (error) {
      card.style.removeProperty('view-transition-name');
      scrollToTarget(card,target);
      return;
    }
    transition.finished.then(function(){
      card.style.removeProperty('view-transition-name');
      target.style.removeProperty('view-transition-name');
      window.setTimeout(function(){target.classList.remove('is-guide-target');},850);
    }).catch(function(){
      card.style.removeProperty('view-transition-name');
      target.style.removeProperty('view-transition-name');
      target.classList.remove('is-guide-target');
    });
  }

  function bindCard(card) {
    if (!card || boundCards.has(card)) return;
    boundCards.add(card);
    if (finePointer && finePointer.matches && motionAllowed()) {
      card.addEventListener('pointermove',function(event){
        if (event.pointerType && event.pointerType!=='mouse' && event.pointerType!=='pen') return;
        updateTilt(card,event);
      },{passive:true});
      card.addEventListener('pointerleave',function(){resetTilt(card);},{passive:true});
      card.addEventListener('pointercancel',function(){resetTilt(card);},{passive:true});
    }
  }

  function scan(root) {
    if (!root) return;
    root.querySelectorAll(CARD_SELECTOR).forEach(bindCard);
    root.querySelectorAll('.atrak-guide-toc').forEach(bindInteractivePanel);
  }

  function scheduleScan() {
    if (scanQueued) return;
    scanQueued=true;
    raf(function(){
      scanQueued=false;
      document.querySelectorAll(ROOT_SELECTOR).forEach(scan);
    });
  }

  function init() {
    installSvgFilter();
    document.querySelectorAll(ROOT_SELECTOR).forEach(scan);
    var host=document.getElementById('mainAppContent');
    if (host && 'MutationObserver' in window) {
      var observer=new MutationObserver(scheduleScan);
      observer.observe(host,{childList:true,subtree:true});
    }
    if (reducedMotion && typeof reducedMotion.addEventListener==='function') {
      reducedMotion.addEventListener('change',function(event){
        if (event.matches) {
          document.querySelectorAll(ROOT_SELECTOR+' '+CARD_SELECTOR).forEach(resetTilt);
          document.querySelectorAll(ROOT_SELECTOR+' .atrak-guide-canvas-trail').forEach(function(canvas){
            var ctx=canvas.getContext('2d');
            if (ctx) ctx.clearRect(0,0,canvas.width,canvas.height);
          });
        }
      });
    }
    if (finePointer && typeof finePointer.addEventListener==='function') {
      finePointer.addEventListener('change',scheduleScan);
    }
    window.AtrakGuideEffects={navigate:navigate,refresh:scheduleScan};
  }

  if (document.readyState==='loading') {
    document.addEventListener('DOMContentLoaded',init,{once:true});
  } else {
    init();
  }
})();
