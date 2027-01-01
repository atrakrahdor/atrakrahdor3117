/* Atrak Hero: high-density volumetric galaxy centered on the school's emblem. */
(function () {
  'use strict';
  var scenes = new Set();
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  function rng(seed) {
    var s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function gauss(r) {
    var a = Math.max(1e-8, r()), b = r();
    return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b);
  }
  function smooth(a, b, dt, speed) {
    return a + (b - a) * (1 - Math.exp(-dt * speed));
  }

  function mount(hero) {
    if (!hero || hero.dataset.atGalaxy === '1') return;
    var ambient = hero.querySelector('.atrak-hero-ambient');
    var wrap = hero.querySelector('.atrak-hero-emblem-wrap');
    var logo = wrap && wrap.querySelector('.atrak-hero-emblem img');
    if (!ambient || !wrap || !logo) return;
    hero.dataset.atGalaxy = '1';

    var old = ambient.querySelectorAll('.atrak-galaxy-canvas');
    old.forEach(function (n) { n.remove(); });
    var sky = document.createElement('canvas');
    var nebula = document.createElement('canvas');
    var stars = document.createElement('canvas');
    sky.className = 'atrak-galaxy-canvas galaxy-sky';
    nebula.className = 'atrak-galaxy-canvas galaxy-nebula';
    stars.className = 'atrak-galaxy-canvas galaxy-stars';
    [sky, nebula, stars].forEach(function (c) {
      c.setAttribute('aria-hidden', 'true');
      c.setAttribute('role', 'presentation');
      ambient.appendChild(c);
    });
    var sctx = sky.getContext('2d', { alpha: true });
    var nctx = nebula.getContext('2d', { alpha: true });
    var pctx = stars.getContext('2d', { alpha: true });
    if (!sctx || !nctx || !pctx) return;

    var W = 1, H = 1, DPR = 1, center = { x: 0, y: 0, rx: 250, ry: 200 };
    var rand = rng(0xA7A7C0DE), particles = [], dust = [], distant = [], flares = [];
    var raf = 0, running = false, visible = true, dead = false, last = 0;
    var ro = null, io = null;
    var pointer = { x:.5, y:.5, tx:.5, ty:.5, yaw:0, pitch:0, tyaw:0, tpitch:0, power:0, tpower:0, active:false, wave:0, waveX:.5, waveY:.5, lastWave:0, energy:0, tenergy:0, lastX:0, lastY:0 };
    var palette = [];
    var isLightTheme = true;
    var themeObserver = null;
    function syncTheme() {
      var theme = document.documentElement.getAttribute('data-theme') || (document.body && document.body.getAttribute('data-theme')) || 'light';
      isLightTheme = theme !== 'dark';
      palette = isLightTheme
        ? [[65,89,166],[85,116,204],[111,139,221],[141,132,204],[185,127,191],[223,145,193],[255,255,255]]
        : [[237,247,255],[200,225,255],[153,191,255],[126,150,255],[216,204,255],[245,218,247],[255,255,255]];
      sky.style.mixBlendMode = isLightTheme ? 'multiply' : 'screen';
      nebula.style.mixBlendMode = isLightTheme ? 'multiply' : 'screen';
      stars.style.mixBlendMode = isLightTheme ? 'normal' : 'screen';
      ambient.setAttribute('data-galaxy-theme', isLightTheme ? 'light' : 'dark');
    }

    function locateCenter() {
      var a = hero.getBoundingClientRect(), b = wrap.getBoundingClientRect();
      if (a.width && b.width) {
        center.x = b.left + b.width / 2 - a.left;
        center.y = b.top + b.height / 2 - a.top;
      } else {
        center.x = W * .30; center.y = H * .47;
      }
      var mobile = W < 650;
      center.rx = Math.min(W * (mobile ? .62 : .78), mobile ? 340 : 1180);
        center.ry = Math.min(H * (mobile ? .72 : .60), mobile ? 245 : 460);
    }

    function buildField() {
      particles = []; dust = []; distant = []; flares = [];
      var mobile = W < 650;
      var cores = Number(navigator.hardwareConcurrency || 4);
      var memory = Number(navigator.deviceMemory || 4);
      var lowPower = cores <= 4 || memory <= 4;
      var count = mobile ? 760 : (W < 1050 ? (lowPower ? 1120 : 1540) : (lowPower ? 1650 : 2240));
      var arms = 5;
      for (var i = 0; i < count; i++) {
        var arm = Math.floor(rand() * arms);
        var radius = .035 + Math.pow(rand(), .78) * 1.10;
        var theta = arm * Math.PI * 2 / arms + radius * 6.35 + gauss(rand) * (.055 + radius * .07);
        var diffuse = i > count * .82;
        var spread = diffuse ? .19 : (.018 + radius * .085);
        var color = Math.floor(rand() * palette.length);
        var special = rand();
        particles.push({
          r: radius, a: theta, arm: arm,
          x: Math.cos(theta) * radius,
          y: Math.sin(theta) * radius * (.39 + rand() * .12) + gauss(rand) * spread,
          z: gauss(rand) * (.05 + radius * .18) + (diffuse ? gauss(rand) * .16 : 0),
          size: diffuse ? .3 + Math.pow(rand(), 2) * 1.25 : .28 + Math.pow(rand(), 2.15) * 1.75,
          alpha: diffuse ? .13 + rand() * .43 : .26 + rand() * .68,
          color: color, phase: rand() * Math.PI * 2,
          twinkle: .45 + rand() * 2.1,
          speed: .035 + (1 - radius / 1.2) * .095,
          direction: rand() > .5 ? 1 : -1,
          glow: special > .975, flare: special > .996,
          diffuse: diffuse, seed: rand() * 6.28
        });
      }
      var dustCount = mobile ? 46 : (lowPower ? 88 : 138);
      for (var d = 0; d < dustCount; d++) {
        var da = rand() * Math.PI * 2, dr = .12 + Math.pow(rand(), .62) * 1.1;
        dust.push({
          x: Math.cos(da) * dr, y: Math.sin(da) * dr * .42,
          z: gauss(rand) * .24, r: .07 + rand() * .17,
          alpha: .055 + rand() * .14, phase: rand() * 6.28,
          hue: isLightTheme ? (rand() > .78 ? '178,104,191' : (rand() > .42 ? '91,129,218' : '120,153,218')) : (rand() > .78 ? '170,155,255' : (rand() > .42 ? '90,155,255' : '190,215,255'))
        });
      }
      var farCount = mobile ? 105 : (lowPower ? 180 : 260);
      for (var f = 0; f < farCount; f++) {
        distant.push({x:rand(), y:rand(), z:.1 + rand() * .9, size:.22 + rand() * .9, alpha:.12 + rand() * .37, phase:rand()*6.28});
      }
      for (var q = 0; q < 9; q++) {
        var a = rand() * 6.28, r = .65 + rand() * .43;
        flares.push({x:Math.cos(a)*r, y:Math.sin(a)*r*.45, z:gauss(rand)*.13, size:1.2+rand()*2.1, phase:rand()*6.28});
      }
    }

    function resize() {
      if (dead) return;
      var rect = hero.getBoundingClientRect();
      W = Math.max(1, rect.width); H = Math.max(1, rect.height);
      DPR = Math.min(1.25, Math.max(1, window.devicePixelRatio || 1));
      sky.width = 192; sky.height = 100;
      [nebula, stars].forEach(function (c) {
        c.width = Math.max(1, Math.round(W * DPR));
        c.height = Math.max(1, Math.round(H * DPR));
      });
      sky.style.width = nebula.style.width = stars.style.width = '100%';
      sky.style.height = nebula.style.height = stars.style.height = '100%';
      sctx.setTransform(192/W, 0, 0, 100/H, 0, 0);
      nctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      pctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      syncTheme(); locateCenter(); buildField(); render(performance.now(), 1/60);
    }

    function project(x, y, z, spin) {
      var c = Math.cos(spin), s = Math.sin(spin);
      var X = x*c - z*s, Z = x*s + z*c;
      var cp = Math.cos(pointer.pitch), sp = Math.sin(pointer.pitch);
      var Y = y*cp - Z*sp; Z = y*sp + Z*cp;
      var perspective = 1 / Math.max(.62, 1 + Z*.24);
      return {
        x:center.x + X*center.rx*perspective + pointer.yaw*14*(1-Z),
        y:center.y + Y*center.ry*perspective + pointer.pitch*9*(1-Z),
        z:Z, scale:perspective
      };
    }

    function drawSky(time) {
      sctx.clearRect(0,0,W,H);
      var r = Math.max(center.rx,center.ry)*1.8;
      var g = sctx.createRadialGradient(center.x,center.y,0,center.x,center.y,r);
      g.addColorStop(0,isLightTheme?'rgba(118,143,226,.22)':'rgba(102,157,255,.24)');
      g.addColorStop(.20,isLightTheme?'rgba(145,122,203,.17)':'rgba(72,112,226,.16)');
      g.addColorStop(.47,isLightTheme?'rgba(107,139,207,.095)':'rgba(61,75,167,.085)');
      g.addColorStop(.76,isLightTheme?'rgba(115,130,191,.035)':'rgba(25,36,86,.025)');
      g.addColorStop(1,isLightTheme?'rgba(238,243,255,0)':'rgba(4,8,20,0)');
      sctx.fillStyle=g; sctx.fillRect(0,0,W,H);
      var core=sctx.createRadialGradient(center.x,center.y,0,center.x,center.y,center.rx*.48);
      core.addColorStop(0,isLightTheme?'rgba(255,255,255,.34)':'rgba(235,246,255,.28)');
      core.addColorStop(.15,isLightTheme?'rgba(147,168,236,.21)':'rgba(145,193,255,.20)');
      core.addColorStop(.44,isLightTheme?'rgba(149,119,207,.09)':'rgba(91,144,255,.08)');
      core.addColorStop(1,'rgba(91,144,255,0)');
      sctx.fillStyle=core; sctx.fillRect(center.x-center.rx,center.y-center.rx,center.rx*2,center.rx*2);
      if(pointer.active){
        var px=pointer.x*W, py=pointer.y*H, rr=Math.min(300,W*.27);
        var m=sctx.createRadialGradient(px,py,0,px,py,rr);
        m.addColorStop(0,isLightTheme?'rgba(120,131,211,.14)':'rgba(220,239,255,.16)');
        m.addColorStop(.28,isLightTheme?'rgba(142,126,210,.08)':'rgba(114,179,255,.075)');
        m.addColorStop(1,'rgba(114,179,255,0)');
        sctx.fillStyle=m; sctx.fillRect(px-rr,py-rr,rr*2,rr*2);
      }
    }

    function drawNebula(time) {
      nctx.clearRect(0,0,W,H);
      nctx.save(); nctx.globalCompositeOperation=isLightTheme?'source-over':'lighter';
      var spin=time*.000036 + pointer.yaw*.30;
      dust.forEach(function(d){
        var p=project(d.x,d.y,d.z,spin*.25), pulse=.82+Math.sin(time*.00032+d.phase)*.18;
        var size=d.r*center.rx*(1+p.z*.22), alpha=d.alpha*pulse;
        var grad=nctx.createRadialGradient(p.x,p.y,0,p.x,p.y,Math.max(5,size));
        grad.addColorStop(0,'rgba('+d.hue+','+(alpha*1.8)+')');
        grad.addColorStop(.3,'rgba('+d.hue+','+(alpha*.75)+')');
        grad.addColorStop(1,'rgba('+d.hue+',0)');
        nctx.fillStyle=grad; nctx.fillRect(p.x-size,p.y-size,size*2,size*2);
      });
      for(var arm=0;arm<5;arm++){
        for(var pass=0;pass<3;pass++){
          nctx.beginPath();
          for(var j=0;j<=230;j++){
            var t=j/230, r=.018+t*1.14;
            var a=arm*Math.PI*2/5+r*6.18+spin+Math.sin(t*13+arm)*(.016+pass*.009)+pass*.035;
            var z=Math.sin(a*1.7+arm)*(.07+r*.035)+(pass-1)*.018;
            var drift=Math.sin(t*17+arm*2+pass)*(.009+pass*.008);
            var p=project(Math.cos(a+drift)*r,Math.sin(a+drift)*r*.43,z,spin*.23);
            if(j===0)nctx.moveTo(p.x,p.y);else nctx.lineTo(p.x,p.y);
          }
          var ribbon=nctx.createLinearGradient(center.x-center.rx,center.y-center.ry,center.x+center.rx,center.y+center.ry);
          if(isLightTheme){
            ribbon.addColorStop(0,'rgba(91,125,211,0)');
            ribbon.addColorStop(.18,pass===0?'rgba(92,128,211,.035)':'rgba(158,111,197,.06)');
            ribbon.addColorStop(.48,pass===0?'rgba(111,138,221,.10)':'rgba(167,123,203,.18)');
            ribbon.addColorStop(.74,pass===0?'rgba(118,142,218,.055)':'rgba(103,139,209,.09)');
            ribbon.addColorStop(1,'rgba(91,125,211,0)');
          }else{
            ribbon.addColorStop(0,'rgba(80,137,255,0)');
            ribbon.addColorStop(.18,pass===0?'rgba(112,166,255,.035)':'rgba(173,151,255,.07)');
            ribbon.addColorStop(.48,pass===0?'rgba(135,175,255,.11)':'rgba(179,207,255,.22)');
            ribbon.addColorStop(.74,pass===0?'rgba(118,160,255,.065)':'rgba(118,160,255,.10)');
            ribbon.addColorStop(1,'rgba(80,137,255,0)');
          }
          nctx.strokeStyle=ribbon;
          nctx.lineWidth=pass===0?Math.max(9,Math.min(31,center.rx*.035)):(pass===1?Math.max(3,Math.min(11,center.rx*.012)):1.15);
          nctx.shadowBlur=pass===0?28:(pass===1?17:7);
          nctx.shadowColor=isLightTheme?'rgba(113,124,203,.20)':'rgba(117,170,255,.32)';
          nctx.stroke();
        }
      }
      nctx.shadowBlur=0;
      for(var ring=0;ring<4;ring++){
        nctx.save(); nctx.translate(center.x,center.y); nctx.rotate((ring-1.5)*.055+pointer.yaw*.1);
        nctx.beginPath(); nctx.ellipse(0,0,center.rx*(.38+ring*.17),center.ry*(.24+ring*.085),0,0,Math.PI*2);
        nctx.strokeStyle=isLightTheme?'rgba(105,125,190,'+(ring===1?.12:.055)+')':'rgba(164,204,255,'+(ring===1?.13:.065)+')';
        nctx.lineWidth=.7; nctx.setLineDash(ring%2?[1,7]:[1,11]); nctx.stroke(); nctx.restore();
      }
      nctx.setLineDash([]); nctx.restore();
    }

    function flare(x,y,size,strength,time){
      var pulse=.86+.14*Math.sin(time*.0014), r=size*pulse;
      var grad=pctx.createRadialGradient(x,y,0,x,y,r*8);
      grad.addColorStop(0,'rgba(255,255,255,'+(.95*strength)+')');
      grad.addColorStop(.07,'rgba(216,237,255,'+(.58*strength)+')');
      grad.addColorStop(.26,'rgba(102,170,255,'+(.2*strength)+')');
      grad.addColorStop(1,'rgba(102,170,255,0)');
      pctx.fillStyle=grad; pctx.fillRect(x-r*8,y-r*8,r*16,r*16);
      pctx.globalAlpha=strength*.8; pctx.strokeStyle='rgba(244,250,255,.95)'; pctx.lineWidth=.7;
      pctx.beginPath(); pctx.moveTo(x-r*4.5,y); pctx.lineTo(x+r*4.5,y); pctx.moveTo(x,y-r*4.5); pctx.lineTo(x,y+r*4.5); pctx.stroke(); pctx.globalAlpha=1;
    }

    function drawParticles(time) {
      pctx.clearRect(0,0,W,H); pctx.globalCompositeOperation='lighter';
      distant.forEach(function(d){
        pctx.globalAlpha=d.alpha*(.75+.25*Math.sin(time*.0007+d.phase));
        pctx.fillStyle=isLightTheme?(d.z>.65?'rgba(73,91,166,1)':'rgba(101,119,194,1)'):(d.z>.65?'rgba(218,235,255,1)':'rgba(184,205,255,1)');
        pctx.beginPath(); pctx.arc(d.x*W+(pointer.x-.5)*22*d.z,d.y*H+(pointer.y-.5)*16*d.z,d.size,0,Math.PI*2); pctx.fill();
      });
      var spin=time*.000036+pointer.yaw*.3;
      var mx=pointer.x*W,my=pointer.y*H,range=Math.max(110,Math.min(270,center.rx*.34));
      var bins=[]; for(var c=0;c<palette.length*4;c++) bins[c]=[];
      particles.forEach(function(part){
        var a=part.a+spin*part.direction*(.22+part.r*.58);
        var x=Math.cos(a)*part.r;
        var y=Math.sin(a)*part.r*.42+part.y*.22;
        var z=part.z+Math.sin(time*.00024+part.phase)*.018;
        var pos=project(x,y,z,spin*.3);
        var dx=mx-pos.x,dy=my-pos.y,dist=Math.sqrt(dx*dx+dy*dy);
        var near=pointer.active?Math.max(0,1-dist/range):0;
        if(near>0){
          var force=near*near*pointer.power;
          var tangent=force*(part.direction>0?1:-1);
          pos.x+=(-dy/Math.max(1,dist))*tangent*(64+pointer.energy*26)-dx*force*.12;
          pos.y+=(dx/Math.max(1,dist))*tangent*(64+pointer.energy*26)-dy*force*.12;
        }
        if(pointer.wave>0){
          var wx=pointer.waveX*W,wy=pointer.waveY*H,wdx=pos.x-wx,wdy=pos.y-wy,wd=Math.sqrt(wdx*wdx+wdy*wdy);
          var wave=Math.exp(-Math.pow((wd-(1-pointer.wave)*280)/30,2))*pointer.wave;
          pos.x+=wdx/Math.max(1,wd)*wave*25; pos.y+=wdy/Math.max(1,wd)*wave*25;
        }
        var tw=.58+.42*Math.sin(time*(.00065+part.twinkle*.00025)+part.phase);
        var alpha=Math.min(1,part.alpha*tw*(.62+pos.scale*.42)*(1+near*.8));
        var size=part.size*pos.scale*(.78+tw*.38);
        var ab=Math.max(0,Math.min(3,Math.floor(alpha*4)));
        bins[part.color*4+ab].push([pos.x,pos.y,size]);
        if(part.flare && alpha>.28){
          pctx.globalAlpha=alpha*.48; pctx.strokeStyle='rgba(235,246,255,.9)'; pctx.lineWidth=.5;
          pctx.beginPath(); pctx.moveTo(pos.x-size*3.2,pos.y); pctx.lineTo(pos.x+size*3.2,pos.y); pctx.moveTo(pos.x,pos.y-size*3.2); pctx.lineTo(pos.x,pos.y+size*3.2); pctx.stroke();
        }
      });
      bins.forEach(function(bin,index){
        if(!bin.length)return;
        var color=palette[Math.floor(index/4)], alpha=.23+(index%4)*.23;
        pctx.globalAlpha=alpha; pctx.fillStyle='rgb('+color.join(',')+')'; pctx.beginPath();
        for(var k=0;k<bin.length;k++){var v=bin[k];pctx.moveTo(v[0]+v[2],v[1]);pctx.arc(v[0],v[1],v[2],0,Math.PI*2);}
        pctx.fill();
      });
      pctx.globalAlpha=1;
      particles.forEach(function(part){
        if(!part.glow)return;
        var a=part.a+spin*part.direction*(.22+part.r*.58);
        var pos=project(Math.cos(a)*part.r,Math.sin(a)*part.r*.42+part.y*.22,part.z,spin*.3);
        var tw=.55+.45*Math.sin(time*.001+part.phase);
        if(tw>.9) flare(pos.x,pos.y,1.0+part.size*.5,.14,time);
      });
      flares.forEach(function(f){
        var a=time*.00011+f.phase;
        var pos=project(f.x*Math.cos(a*.17)-f.z*Math.sin(a*.17),f.y,f.z,spin*.25);
        flare(pos.x,pos.y,f.size,.22+.2*(.5+.5*Math.sin(time*.001+f.phase)),time);
      });
      var pulse=.5+.5*Math.sin(time*.0007);
      var coreR=Math.max(64,Math.min(168,center.rx*.16));
      var core=pctx.createRadialGradient(center.x,center.y,0,center.x,center.y,coreR);
      core.addColorStop(0,isLightTheme?'rgba(255,255,255,'+(.42+pulse*.08+pointer.power*.08)+')':'rgba(255,255,255,'+(.22+pulse*.07+pointer.power*.07)+')');
      core.addColorStop(.15,isLightTheme?'rgba(165,181,245,.23)':'rgba(206,230,255,.18)');
      core.addColorStop(.42,isLightTheme?'rgba(123,145,221,.12)':'rgba(113,169,255,.09)');
      core.addColorStop(1,'rgba(113,169,255,0)');
      pctx.fillStyle=core; pctx.fillRect(center.x-coreR,center.y-coreR,coreR*2,coreR*2);
      if(pointer.active){
        var lensDist=Math.hypot(mx-center.x,my-center.y);
        var influence=Math.max(0,1-lensDist/(center.rx*1.2));
        if(influence>.02){pctx.globalAlpha=influence*.34*pointer.power;pctx.strokeStyle='rgba(218,239,255,.9)';pctx.lineWidth=1;pctx.beginPath();pctx.arc(center.x,center.y,30+influence*52+pulse*3,0,Math.PI*2);pctx.stroke();pctx.globalAlpha=1;}
      }
      pctx.globalCompositeOperation='source-over';
    }

    function render(time,dt){
      if(dead)return;
      dt=Math.min(.05,Math.max(.001,dt||1/60));
      pointer.x=smooth(pointer.x,pointer.tx,dt,12);
      pointer.y=smooth(pointer.y,pointer.ty,dt,12);
      pointer.yaw=smooth(pointer.yaw,pointer.tyaw,dt,6.6);
      pointer.pitch=smooth(pointer.pitch,pointer.tpitch,dt,6.6);
      pointer.power=smooth(pointer.power,pointer.tpower,dt,8.5);
      pointer.energy=smooth(pointer.energy,pointer.tenergy,dt,5.5);
      pointer.tenergy=Math.max(0,pointer.tenergy-dt*1.35);
      if(pointer.wave>0)pointer.wave=Math.max(0,pointer.wave-dt*1.08);
      drawSky(time); drawNebula(time); drawParticles(time);
      hero.style.setProperty('--galaxy-x',(pointer.x-.5).toFixed(3));
      hero.style.setProperty('--galaxy-y',(pointer.y-.5).toFixed(3));
      hero.style.setProperty('--galaxy-shift-x',((pointer.x-.5)*18).toFixed(2)+'px');
      hero.style.setProperty('--galaxy-tilt-x',(pointer.pitch*4.4).toFixed(2)+'deg');
      hero.style.setProperty('--galaxy-tilt-y',(pointer.yaw*6.2).toFixed(2)+'deg');
    }

    function stop(){running=false;if(raf)cancelAnimationFrame(raf);raf=0;}
    function frame(t){
      if(dead||!hero.isConnected){destroy();return;}
      if(!visible||document.visibilityState==='hidden'){stop();return;}
      var dt=last?(t-last)/1000:1/60;last=t;
      render(t,dt);raf=requestAnimationFrame(frame);
    }
    function start(){if(dead||running||!visible||document.visibilityState==='hidden'||(reduce&&reduce.matches))return;running=true;last=0;raf=requestAnimationFrame(frame);}
    function enter(){pointer.active=true;pointer.tpower=1;hero.classList.add('atrak-galaxy-hover');}
    function press(e){
      var r=hero.getBoundingClientRect();if(!r.width||!r.height)return;
      pointer.waveX=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
      pointer.waveY=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));
      pointer.wave=1;pointer.tpower=1;pointer.tenergy=1;
    }
    function move(e){
      var r=hero.getBoundingClientRect();if(!r.width||!r.height)return;
      var nx=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
      var ny=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));
      var dx=nx-pointer.lastX,dy=ny-pointer.lastY;
      pointer.tenergy=Math.min(1,Math.hypot(dx,dy)*10);
      pointer.lastX=nx;pointer.lastY=ny;
      pointer.tx=nx;pointer.ty=ny;pointer.tyaw=(nx-.5)*1.28;pointer.tpitch=(ny-.5)*.88;
      pointer.active=true;pointer.tpower=1;
      pointer.waveX=nx;pointer.waveY=ny;
      var now=performance.now();
      if(now-pointer.lastWave>230){pointer.wave=Math.max(pointer.wave,.34);pointer.lastWave=now;}
    }
    function leave(){pointer.active=false;pointer.tpower=0;pointer.tenergy=0;pointer.tx=.5;pointer.ty=.5;pointer.tyaw=0;pointer.tpitch=0;pointer.wave=0;hero.classList.remove('atrak-galaxy-hover');}
    function visibility(){if(document.visibilityState==='hidden')stop();else start();}
    function destroy(){
      if(dead)return;dead=true;stop();if(ro)ro.disconnect();if(io)io.disconnect();
      hero.removeEventListener('pointerenter',enter);hero.removeEventListener('pointermove',move);hero.removeEventListener('pointerleave',leave);hero.removeEventListener('pointerdown',press);
      document.removeEventListener('visibilitychange',visibility);window.removeEventListener('resize',resize);if(themeObserver)themeObserver.disconnect();
      [sky,nebula,stars].forEach(function(c){if(c.parentNode)c.remove();});
      hero.classList.remove('atrak-galaxy-hover');hero.dataset.atGalaxy='0';scenes.delete(scene);
    }
    var scene={hero:hero,destroy:destroy};scenes.add(scene);
    hero.addEventListener('pointerenter',enter,{passive:true});hero.addEventListener('pointermove',move,{passive:true});hero.addEventListener('pointerleave',leave,{passive:true});hero.addEventListener('pointerdown',press,{passive:true});
    document.addEventListener('visibilitychange',visibility);
    if('ResizeObserver'in window){ro=new ResizeObserver(resize);ro.observe(hero);ro.observe(wrap);}else window.addEventListener('resize',resize,{passive:true});
    if('IntersectionObserver'in window){io=new IntersectionObserver(function(entries){entries.forEach(function(e){visible=e.isIntersecting;if(visible)start();else stop();});},{threshold:.02});io.observe(hero);}
    if('MutationObserver'in window){themeObserver=new MutationObserver(function(){syncTheme();buildField();render(performance.now(),1/60);});themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});if(document.body)themeObserver.observe(document.body,{attributes:true,attributeFilter:['data-theme']});}
    var halo=wrap.querySelector('.atrak-galaxy-core-halo');
    if(!halo){halo=document.createElement('span');halo.className='atrak-galaxy-core-halo';halo.setAttribute('aria-hidden','true');wrap.insertBefore(halo,wrap.firstChild);}
    resize();start();return scene;
  }

  function scan(root){var scope=root&&root.querySelectorAll?root:document;if(scope.matches&&scope.matches('#atrakHero'))mount(scope);scope.querySelectorAll('#atrakHero').forEach(mount);}
  function cleanup(){scenes.forEach(function(s){if(!s.hero.isConnected)s.destroy();});}
  function boot(){
    scan(document);var host=document.getElementById('mainAppContent')||document.body;if(!host||!window.MutationObserver)return;
    var obs=new MutationObserver(function(ms){ms.forEach(function(m){m.addedNodes.forEach(function(n){if(n.nodeType===1)scan(n);});});cleanup();scan(host);});
    obs.observe(host,{childList:true,subtree:true});window.addEventListener('pageshow',function(){cleanup();scan(host);},{passive:true});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
