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

    var canvasParts = makeCanvas(panel);
    var header = panel.querySelector('.atrak-guide-toc-header');
    var grid = panel.querySelector('.atrak-guide-toc-grid');
    if (header) { header.style.position='relative'; header.style.zIndex='2'; }
    if (grid) { grid.style.position='relative'; grid.style.zIndex='2'; }
    if (!canvasParts) return;

    var canvas = canvasParts.canvas;
    var ctx = canvasParts.ctx;
    var width = 0;
    var height = 0;
    var dpr = 1;
    var particles = [];
    var trail = [];
    var frame = 0;
    var lastFrame = 0;
    var lastMove = 0;
    var lastSpawn = null;
    var pointerInside = false;
    var disposed = false;

    function resize() {
      var rect = panel.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      width = rect.width;
      height = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1,1.6);
      var maxPixels = 1900000;
      if (width*height*dpr*dpr > maxPixels) dpr = Math.sqrt(maxPixels/(width*height));
      canvas.width = Math.max(1,Math.round(width*dpr));
      canvas.height = Math.max(1,Math.round(height*dpr));
      canvas.style.width = width+'px';
      canvas.style.height = height+'px';
      ctx.setTransform(dpr,0,0,dpr,0,0);
    }

    function spawn(x,y,count) {
      if (!motionAllowed()) return;
      for (var i=0;i<count;i++) {
        if (particles.length >= 54) particles.shift();
        var angle = (-Math.PI/2) + (Math.random()-.5)*1.8;
        var speed = 14 + Math.random()*38;
        particles.push({
          x:x+(Math.random()-.5)*5,
          y:y+(Math.random()-.5)*5,
          vx:Math.cos(angle)*speed+(Math.random()-.5)*13,
          vy:Math.abs(Math.sin(angle))*speed+10+Math.random()*24,
          life:760+Math.random()*820,
          age:0,
          size:1.0+Math.random()*1.8,
          hue:Math.random()>.46?326:268,
          twinkle:Math.random()*Math.PI*2
        });
      }
    }

    function addTrailPoint(x,y) {
      trail.push({x:x,y:y,age:0});
      if (trail.length>14) trail.shift();
    }

    function drawParticle(p) {
      var life = Math.max(0,1-p.age/p.life);
      var pulse = .78 + Math.sin(p.age*.012+p.twinkle)*.22;
      var r = p.size*pulse;
      ctx.save();
      ctx.globalAlpha = life*.82;
      ctx.shadowBlur = 12;
      ctx.shadowColor = p.hue===326?'rgba(226,82,167,.85)':'rgba(151,106,224,.85)';
      ctx.fillStyle = p.hue===326?'rgba(255,180,222,.96)':'rgba(213,190,255,.96)';
      ctx.beginPath();
      ctx.arc(p.x,p.y,r,0,Math.PI*2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = life*.54;
      ctx.translate(p.x,p.y);
      ctx.rotate(p.twinkle+p.age*.002);
      ctx.beginPath();
      ctx.moveTo(0,-r*2.1);
      ctx.lineTo(r*.42,-r*.42);
      ctx.lineTo(r*1.8,0);
      ctx.lineTo(r*.42,r*.42);
      ctx.lineTo(0,r*2.1);
      ctx.lineTo(-r*.42,r*.42);
      ctx.lineTo(-r*1.8,0);
      ctx.lineTo(-r*.42,-r*.42);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function paint(now) {
      if (disposed || !width || !height) { frame=0; return; }
      var dt = lastFrame ? Math.min(34,now-lastFrame) : 16;
      lastFrame = now;
      ctx.clearRect(0,0,width,height);

      if (trail.length>1) {
        ctx.save();
        for (var i=1;i<trail.length;i++) {
          var a=trail[i-1],b=trail[i];
          var alpha=Math.max(0,1-b.age/310);
          if (alpha<=0) continue;
          ctx.beginPath();
          ctx.moveTo(a.x,a.y);
          ctx.lineTo(b.x,b.y);
          var grad=ctx.createLinearGradient(a.x,a.y,b.x,b.y);
          grad.addColorStop(0,'rgba(210,79,165,0)');
          grad.addColorStop(.5,'rgba(224,117,196,'+(alpha*.34)+')');
          grad.addColorStop(1,'rgba(164,128,232,'+(alpha*.62)+')');
          ctx.strokeStyle=grad;
          ctx.lineWidth=2.2*alpha;
          ctx.lineCap='round';
          ctx.shadowBlur=8;
          ctx.shadowColor='rgba(203,96,180,.45)';
          ctx.stroke();
        }
        ctx.restore();
      }

      var active=[];
      for (var j=0;j<particles.length;j++) {
        var p=particles[j];
        p.age+=dt;
        p.x+=p.vx*dt/1000;
        p.y+=p.vy*dt/1000;
        p.vx*=Math.pow(.985,dt/16);
        p.vy+=13*dt/1000;
        if (p.age<p.life && p.y<height+12) {
          drawParticle(p);
          active.push(p);
        }
      }
      particles=active;
      trail.forEach(function(point){ point.age+=dt; });
      trail=trail.filter(function(point){ return point.age<350; });

      if (particles.length || trail.length || now-lastMove<180) {
        frame=raf(paint);
      } else {
        frame=0;
        ctx.clearRect(0,0,width,height);
      }
    }

    function wake() {
      if (!frame && !disposed) {
        lastFrame=0;
        frame=raf(paint);
      }
    }

    function updatePointer(clientX,clientY,makeSparks) {
      var rect=panel.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var x=Math.max(0,Math.min(width,clientX-rect.left));
      var y=Math.max(0,Math.min(height,clientY-rect.top));
      panel.style.setProperty('--panel-x',(x/width*100).toFixed(2)+'%');
      panel.style.setProperty('--panel-y',(y/height*100).toFixed(2)+'%');
      panel.classList.add('is-pointer-active');
      pointerInside=true;
      lastMove=performance.now();
      addTrailPoint(x,y);

      if (makeSparks) {
        var dist=lastSpawn?Math.hypot(x-lastSpawn.x,y-lastSpawn.y):99;
        if (dist>12) {
          spawn(x,y,dist>32?2:1);
          lastSpawn={x:x,y:y};
        }
      }
      wake();
    }

    if (finePointer && finePointer.matches && motionAllowed()) {
      var moveQueued=false;
      var pending=null;
      panel.addEventListener('pointermove',function(event){
        if (event.pointerType && event.pointerType!=='mouse' && event.pointerType!=='pen') return;
        pending={x:event.clientX,y:event.clientY};
        if (moveQueued) return;
        moveQueued=true;
        raf(function(){
          moveQueued=false;
          if (pending) {
            updatePointer(pending.x,pending.y,true);
            pending=null;
          }
        });
      },{passive:true});

      panel.addEventListener('pointerleave',function(){
        pointerInside=false;
        lastSpawn=null;
        panel.classList.remove('is-pointer-active');
        panel.style.setProperty('--panel-x','50%');
        panel.style.setProperty('--panel-y','25%');
      },{passive:true});
    }

    panel.addEventListener('pointerdown',function(event){
      if (!motionAllowed() || event.pointerType==='mouse') return;
      updatePointer(event.clientX,event.clientY,false);
      var rect=panel.getBoundingClientRect();
      var x=event.clientX-rect.left;
      var y=event.clientY-rect.top;
      spawn(x,y,12);
      panel.classList.add('is-touch-active');
      window.setTimeout(function(){panel.classList.remove('is-touch-active');},1050);
      wake();
    },{passive:true});

    if ('ResizeObserver' in window) {
      var resizeObserver=new ResizeObserver(resize);
      resizeObserver.observe(panel);
    } else {
      window.addEventListener('resize',resize,{passive:true});
    }
    resize();

    document.addEventListener('visibilitychange',function(){
      if (document.hidden && frame) {
        cancelAnimationFrame(frame);
        frame=0;
        lastFrame=0;
      } else if (!document.hidden && (particles.length || trail.length)) {
        wake();
      }
    });

    window.addEventListener('pagehide',function(){
      disposed=true;
      if (frame) cancelAnimationFrame(frame);
      frame=0;
      particles.length=0;
      trail.length=0;
    },{once:true});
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
