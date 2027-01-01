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

    var W = 1, H = 1, DPR = 1, center = { x: 0, y: 0, rx: 250, ry: 200, leftRx: 120, rightRx: 120, topRy: 100, bottomRy: 100 };
    var rand = rng(0xA7A7C0DE), particles = [], dust = [], distant = [], flares = [];
    var raf = 0, running = false, visible = true, dead = false, last = 0;
    var ro = null, io = null;
    var pointer = { x:.5, y:.5, tx:.5, ty:.5, yaw:0, pitch:0, tyaw:0, tpitch:0, power:0, tpower:0, active:false, motion:0, tmotion:0, dirX:1, dirY:0, tdirX:1, tdirY:0, lastClientX:0, lastClientY:0, lastMoveAt:0 };
    var lightMode = !!(document.documentElement && document.documentElement.getAttribute('data-theme') === 'light');
    var paletteNight = [[237,247,255],[200,225,255],[153,191,255],[126,150,255],[216,204,255],[245,218,247],[255,255,255]];
    var paletteDay = [[35,62,112],[49,83,145],[65,105,174],[91,104,174],[119,91,161],[62,126,169],[37,86,135]];
    var palette = lightMode ? paletteDay : paletteNight;

    function locateCenter() {
      var a = hero.getBoundingClientRect(), b = wrap.getBoundingClientRect();
      if (a.width && b.width) {
        center.x = b.left + b.width / 2 - a.left;
        center.y = b.top + b.height / 2 - a.top;
      } else {
        center.x = W * .30; center.y = H * .47;
      }
      var mobile = W < 650;
      var edge = Math.max(12, Math.min(28, W * .018));
      /* Unequal radii keep the galaxy centered on the emblem while fitting the hero frame. */
      center.leftRx = Math.max(18, center.x - edge) / 1.62;
      center.rightRx = Math.max(18, W - center.x - edge) / 1.62;
      center.topRy = Math.max(16, center.y - edge) / (mobile ? .88 : .94);
      center.bottomRy = Math.max(16, H - center.y - edge) / (mobile ? .88 : .94);
      center.rx = Math.max(center.leftRx, center.rightRx);
      center.ry = Math.max(center.topRy, center.bottomRy);
    }

    function buildField() {
      particles = []; dust = []; distant = []; flares = [];
      var mobile = W < 650;
      var cores = navigator.hardwareConcurrency || 4;
      var count = mobile ? 1000 : (W < 1050 ? 2500 : (cores <= 4 ? 3000 : 3900));
      var arms = 5;
      for (var i = 0; i < count; i++) {
        var arm = Math.floor(rand() * arms);
        var radius = .035 + Math.pow(rand(), .70) * 1.28;
        var theta = arm * Math.PI * 2 / arms + radius * 6.05 + gauss(rand) * (.065 + radius * .085);
        var diffuse = i > count * (lightMode ? .91 : .84);
        var spread = diffuse ? (lightMode ? .12 : .25) : (.018 + radius * (lightMode ? .065 : .105));
        var color = Math.floor(rand() * palette.length);
        var special = rand();
        particles.push({
          r: radius, a: theta, arm: arm,
          x: Math.cos(theta) * radius,
          y: Math.sin(theta) * radius * (.39 + rand() * .12) + gauss(rand) * spread,
          z: gauss(rand) * (.075 + radius * .23) + (diffuse ? gauss(rand) * .21 : 0),
          size: lightMode ? (diffuse ? .24 + Math.pow(rand(), 2) * .75 : .48 + Math.pow(rand(), 2.0) * 1.65) : (diffuse ? .3 + Math.pow(rand(), 2) * 1.25 : .28 + Math.pow(rand(), 2.15) * 1.75),
          alpha: lightMode ? (diffuse ? .045 + rand() * .10 : .40 + rand() * .48) : (diffuse ? .13 + rand() * .43 : .26 + rand() * .68),
          color: color, phase: rand() * Math.PI * 2,
          twinkle: .45 + rand() * 2.1,
          speed: .035 + (1 - radius / 1.2) * .095,
          direction: rand() > .5 ? 1 : -1,
          glow: special > .975, flare: special > .996,
          diffuse: diffuse, seed: rand() * 6.28
        });
      }
      var dustCount = lightMode ? (mobile ? 14 : 30) : (mobile ? 58 : 126);
      for (var d = 0; d < dustCount; d++) {
        var da = rand() * Math.PI * 2, dr = .12 + Math.pow(rand(), .62) * 1.1;
        dust.push({
          x: Math.cos(da) * dr, y: Math.sin(da) * dr * .42,
          z: gauss(rand) * (lightMode ? .12 : .24), r: lightMode ? .022 + rand() * .045 : .035 + rand() * .11,
          alpha: lightMode ? .012 + rand() * .027 : .035 + rand() * .105, phase: rand() * 6.28,
          hue: lightMode ? (rand() > .5 ? '93,111,171' : '118,95,161') : (rand() > .78 ? '170,155,255' : (rand() > .42 ? '90,155,255' : '190,215,255'))
        });
      }
      var farCount = lightMode ? (mobile ? 220 : 1050) : (mobile ? 260 : (cores <= 4 ? 1050 : 1500));
      for (var f = 0; f < farCount; f++) {
        distant.push({x:rand(), y:rand(), z:.1 + rand() * .9, size:lightMode ? .48 + rand() * 1.20 : .42 + rand() * 1.12, alpha:lightMode ? .28 + rand() * .42 : .28 + rand() * .48, phase:rand()*6.28});
      }
      for (var q = 0; q < 16; q++) {
        var a = rand() * 6.28, r = .65 + rand() * .43;
        flares.push({x:Math.cos(a)*r, y:Math.sin(a)*r*.45, z:gauss(rand)*.13, size:1.2+rand()*2.1, phase:rand()*6.28});
      }
    }

    /* A broad, directional gravitational field: no cursor halo or circular pointer marker. */
    function warpPoint(point, depth) {
      if (pointer.power < .006) return point;
      var mx = pointer.x * W, my = pointer.y * H;
      var dx = point.x - mx, dy = point.y - my;
      var distance = Math.sqrt(dx * dx + dy * dy);
      var radius = Math.max(230, Math.min(640, Math.max(W * .22, H * .48)));
      var ratio = distance / radius;
      if (ratio >= 1.55) return point;

      var t = Math.max(0, 1 - ratio / 1.55);
      var falloff = t * t * (3 - 2 * t);
      var safeDistance = Math.max(1, distance);
      var nx = dx / safeDistance, ny = dy / safeDistance;
      var directionX = pointer.dirX, directionY = pointer.dirY;
      var depthGain = Math.max(.72, Math.min(1.32, .92 + ((depth || 0) * .12)));
      var force = falloff * pointer.power * depthGain;
      var radial = force * (22 + pointer.motion * 48);
      var cross = directionX * ny - directionY * nx;
      var turn = cross < 0 ? -1 : 1;
      var curl = force * pointer.motion * 38 * turn;

      /* Stars are gently pushed aside, then swept into a soft spiral wake. */
      var along = dx * directionX + dy * directionY;
      var side = -dx * directionY + dy * directionX;
      var wake = Math.exp(
        -Math.pow((along + radius * .20) / (radius * .58), 2)
        -Math.pow(side / (radius * .34), 2)
      ) * pointer.motion * pointer.power;
      var plume = wake * 25;

      point.x += nx * radial - ny * curl - directionX * plume - directionY * wake * 9;
      point.y += ny * radial + nx * curl - directionY * plume + directionX * wake * 9;
      /* No particle is allowed to drift outside the actual hero canvas. */
      point.x = Math.max(5, Math.min(W - 5, point.x));
      point.y = Math.max(5, Math.min(H - 5, point.y));
      return point;
    }

    function resize() {
      if (dead) return;
      var rect = hero.getBoundingClientRect();
      W = Math.max(1, rect.width); H = Math.max(1, rect.height);
      DPR = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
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
      locateCenter(); buildField(); render(performance.now(), 1/60);
    }

    function project(x, y, z, spin) {
      var c = Math.cos(spin), s = Math.sin(spin);
      var X = x*c - z*s, Z = x*s + z*c;
      var cp = Math.cos(pointer.pitch), sp = Math.sin(pointer.pitch);
      var Y = y*cp - Z*sp; Z = y*sp + Z*cp;
      var perspective = 1 / Math.max(.62, 1 + Z*.24);
      var radiusX = X < 0 ? center.leftRx : center.rightRx;
      var radiusY = Y < 0 ? center.topRy : center.bottomRy;
      var px = center.x + X * radiusX * perspective + pointer.yaw * 10 * (1-Z);
      var py = center.y + Y * radiusY * perspective + pointer.pitch * 7 * (1-Z);
      px = Math.max(5, Math.min(W - 5, px));
      py = Math.max(5, Math.min(H - 5, py));
      return warpPoint({x:px,y:py,z:Z,scale:perspective}, Z);
    }

    function drawSky(time) {
      sctx.clearRect(0,0,W,H);
      var r = Math.max(center.rx,center.ry)*1.82;
      var g = sctx.createRadialGradient(center.x,center.y,0,center.x,center.y,r);
      if(lightMode){
        g.addColorStop(0,'rgba(102,133,201,.17)');
        g.addColorStop(.18,'rgba(124,139,205,.15)');
        g.addColorStop(.43,'rgba(151,127,191,.095)');
        g.addColorStop(.72,'rgba(125,158,207,.035)');
        g.addColorStop(1,'rgba(112,139,190,0)');
      }else{
        g.addColorStop(0,'rgba(102,157,255,.24)');
        g.addColorStop(.20,'rgba(72,112,226,.16)');
        g.addColorStop(.47,'rgba(61,75,167,.085)');
        g.addColorStop(.76,'rgba(25,36,86,.025)');
        g.addColorStop(1,'rgba(4,8,20,0)');
      }
      sctx.fillStyle=g; sctx.fillRect(0,0,W,H);
      var core=sctx.createRadialGradient(center.x,center.y,0,center.x,center.y,center.rx*.56);
      if(lightMode){
        core.addColorStop(0,'rgba(255,255,255,.12)');
        core.addColorStop(.16,'rgba(113,153,211,.15)');
        core.addColorStop(.42,'rgba(124,112,183,.09)');
        core.addColorStop(1,'rgba(124,112,183,0)');
      }else{
        core.addColorStop(0,'rgba(235,246,255,.28)');
        core.addColorStop(.15,'rgba(145,193,255,.20)');
        core.addColorStop(.44,'rgba(91,144,255,.08)');
        core.addColorStop(1,'rgba(91,144,255,0)');
      }
      sctx.fillStyle=core; sctx.fillRect(center.x-center.rx,center.y-center.rx,center.rx*2,center.rx*2);
    }

    function drawNebula(time) {
      nctx.clearRect(0,0,W,H);
      nctx.save(); nctx.globalCompositeOperation=lightMode?'source-over':'lighter';
      var spin=time*.000036 + pointer.yaw*.30;
      dust.forEach(function(d){
        var p=project(d.x,d.y,d.z,spin*.25), pulse=.88+Math.sin(time*.00032+d.phase)*.12;
        var size=d.r*center.rx*(1+p.z*.22), alpha=d.alpha*pulse;
        var grad=nctx.createRadialGradient(p.x,p.y,0,p.x,p.y,Math.max(4,size));
        grad.addColorStop(0,'rgba('+d.hue+','+(alpha*(lightMode?1.15:1.8))+')');
        grad.addColorStop(.3,'rgba('+d.hue+','+(alpha*(lightMode?.52:.75))+')');
        grad.addColorStop(1,'rgba('+d.hue+',0)');
        nctx.fillStyle=grad; nctx.fillRect(p.x-size,p.y-size,size*2,size*2);
      });
      for(var arm=0;arm<5;arm++){
        nctx.beginPath();
        for(var j=0;j<=240;j++){
          var t=j/240, r=.025+t*1.13;
          var a=arm*Math.PI*2/5+r*6.35+spin+Math.sin(t*13+arm)*.018;
          var z=Math.sin(a*1.7+arm)*(.07+r*.035);
          var p=project(Math.cos(a)*r,Math.sin(a)*r*.42,z,spin*.23);
          if(j===0)nctx.moveTo(p.x,p.y);else nctx.lineTo(p.x,p.y);
        }
        var ribbon=nctx.createLinearGradient(center.x-center.rx,center.y-center.ry,center.x+center.rx,center.y+center.ry);
        if(lightMode){
          ribbon.addColorStop(0,'rgba(69,105,170,0)');
          ribbon.addColorStop(.18,'rgba(72,110,181,.18)');
          ribbon.addColorStop(.43,'rgba(111,119,183,.34)');
          ribbon.addColorStop(.68,'rgba(86,139,185,.22)');
          ribbon.addColorStop(1,'rgba(69,105,170,0)');
        }else{
          ribbon.addColorStop(0,'rgba(80,137,255,0)');
          ribbon.addColorStop(.22,'rgba(112,166,255,.05)');
          ribbon.addColorStop(.49,'rgba(179,207,255,.17)');
          ribbon.addColorStop(.72,'rgba(118,160,255,.08)');
          ribbon.addColorStop(1,'rgba(80,137,255,0)');
        }
        nctx.strokeStyle=ribbon;
        nctx.lineWidth=lightMode?(arm%2?7.2:4.5):(arm%2?5.5:3.4);
        nctx.shadowBlur=lightMode?9:17;
        nctx.shadowColor=lightMode?'rgba(82,103,163,.19)':'rgba(117,170,255,.27)';
        nctx.stroke();
      }
      nctx.shadowBlur=0;
      for(var ring=0;ring<4;ring++){
        nctx.save(); nctx.translate(center.x,center.y); nctx.rotate((ring-1.5)*.055+pointer.yaw*.1);
        nctx.beginPath(); nctx.ellipse(0,0,center.rx*(.38+ring*.17),center.ry*(.24+ring*.085),0,0,Math.PI*2);
        nctx.strokeStyle=lightMode
          ? 'rgba(77,106,166,'+(ring===1?.22:.12)+')'
          : 'rgba(164,204,255,'+(ring===1?.13:.065)+')';
        nctx.lineWidth=lightMode?1.05:.7;
        nctx.setLineDash(ring%2?[2,8]:[2,11]); nctx.stroke(); nctx.restore();
      }
      nctx.setLineDash([]); nctx.restore();
    }

    function flare(x,y,size,strength,time){
      var pulse=.86+.14*Math.sin(time*.0014), r=size*pulse;
      var grad=pctx.createRadialGradient(x,y,0,x,y,r*8);
      if(lightMode){
        grad.addColorStop(0,'rgba(49,77,133,'+(.42*strength)+')');
        grad.addColorStop(.10,'rgba(91,117,174,'+(.25*strength)+')');
        grad.addColorStop(.34,'rgba(145,118,177,'+(.12*strength)+')');
        grad.addColorStop(1,'rgba(120,132,184,0)');
      }else{
        grad.addColorStop(0,'rgba(255,255,255,'+(.95*strength)+')');
        grad.addColorStop(.07,'rgba(216,237,255,'+(.58*strength)+')');
        grad.addColorStop(.26,'rgba(102,170,255,'+(.2*strength)+')');
        grad.addColorStop(1,'rgba(102,170,255,0)');
      }
      pctx.fillStyle=grad; pctx.fillRect(x-r*8,y-r*8,r*16,r*16);
      pctx.globalAlpha=strength*(lightMode?.38:.8);
      pctx.strokeStyle=lightMode?'rgba(51,79,137,.76)':'rgba(244,250,255,.95)';
      pctx.lineWidth=lightMode?1.0:.7;
      pctx.beginPath(); pctx.moveTo(x-r*4.5,y); pctx.lineTo(x+r*4.5,y); pctx.moveTo(x,y-r*4.5); pctx.lineTo(x,y+r*4.5); pctx.stroke(); pctx.globalAlpha=1;
    }

    function drawParticles(time) {
      pctx.clearRect(0,0,W,H); pctx.globalCompositeOperation=lightMode?'source-over':'lighter';
      distant.forEach(function(d){
        var distantPoint=warpPoint({
          x:d.x*W+(pointer.x-.5)*12*d.z,
          y:d.y*H+(pointer.y-.5)*9*d.z
        }, d.z);
        pctx.globalAlpha=d.alpha*(.75+.25*Math.sin(time*.0007+d.phase));
        pctx.fillStyle=lightMode?(d.z>.65?'rgba(42,69,119,1)':'rgba(85,103,153,1)'):(d.z>.65?'rgba(218,235,255,1)':'rgba(184,205,255,1)');
        pctx.beginPath(); pctx.arc(distantPoint.x,distantPoint.y,d.size,0,Math.PI*2); pctx.fill();
      });
      var spin=time*.000036+pointer.yaw*.3;
      var bins=[]; for(var c=0;c<palette.length*4;c++) bins[c]=[];
      particles.forEach(function(part){
        var a=part.a+spin*part.direction*(.22+part.r*.58);
        var x=Math.cos(a)*part.r;
        var y=Math.sin(a)*part.r*.42+part.y*.22;
        var z=part.z+Math.sin(time*.00024+part.phase)*.018;
        var pos=project(x,y,z,spin*.3);
        var tw=.58+.42*Math.sin(time*(.00065+part.twinkle*.00025)+part.phase);
        var alpha=Math.min(1,part.alpha*tw*(.62+pos.scale*.42)*(1+pointer.power*.10));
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
        var color=palette[Math.floor(index/4)], alpha=lightMode?(.34+(index%4)*.18):(.23+(index%4)*.23);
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
      var coreR=Math.max(52,Math.min(124,center.rx*.22));
      var core=pctx.createRadialGradient(center.x,center.y,0,center.x,center.y,coreR);
      if(lightMode){
        core.addColorStop(0,'rgba(70,96,151,.17)');
        core.addColorStop(.15,'rgba(116,137,190,.13)');
        core.addColorStop(.42,'rgba(142,116,174,.065)');
        core.addColorStop(1,'rgba(142,116,174,0)');
      }else{
        core.addColorStop(0,'rgba(255,255,255,'+(.22+pulse*.07+pointer.power*.07)+')');
        core.addColorStop(.15,'rgba(206,230,255,.18)');
        core.addColorStop(.42,'rgba(113,169,255,.09)');
        core.addColorStop(1,'rgba(113,169,255,0)');
      }
      pctx.fillStyle=core; pctx.fillRect(center.x-coreR,center.y-coreR,coreR*2,coreR*2);
      pctx.globalCompositeOperation='source-over';
    }

    function render(time,dt){
      if(dead)return;
      dt=Math.min(.05,Math.max(.001,dt||1/60));
      pointer.x=smooth(pointer.x,pointer.tx,dt,9);
      pointer.y=smooth(pointer.y,pointer.ty,dt,9);
      pointer.yaw=smooth(pointer.yaw,pointer.tyaw,dt,5.2);
      pointer.pitch=smooth(pointer.pitch,pointer.tpitch,dt,5.2);
      pointer.power=smooth(pointer.power,pointer.tpower,dt,pointer.active?5.2:2.35);
      var recentMotion=(time-pointer.lastMoveAt)<160?pointer.tmotion:0;
      pointer.motion=smooth(pointer.motion,recentMotion,dt,5.4);
      pointer.dirX=smooth(pointer.dirX,pointer.tdirX,dt,7.2);
      pointer.dirY=smooth(pointer.dirY,pointer.tdirY,dt,7.2);
      var dirLength=Math.max(.001,Math.sqrt(pointer.dirX*pointer.dirX+pointer.dirY*pointer.dirY));
      pointer.dirX/=dirLength; pointer.dirY/=dirLength;
      drawSky(time); drawNebula(time); drawParticles(time);
      hero.style.setProperty('--galaxy-x',(pointer.x-.5).toFixed(3));
      hero.style.setProperty('--galaxy-y',(pointer.y-.5).toFixed(3));
      hero.style.setProperty('--galaxy-shift-x',((pointer.x-.5)*8).toFixed(2)+'px');
      hero.style.setProperty('--galaxy-tilt-x',(pointer.pitch*3.2).toFixed(2)+'deg');
      hero.style.setProperty('--galaxy-tilt-y',(pointer.yaw*4.2).toFixed(2)+'deg');
    }

    function syncThemeMode(){
      var next=!!(document.documentElement && document.documentElement.getAttribute('data-theme')==='light');
      if(next===lightMode)return;
      lightMode=next;
      palette=lightMode?paletteDay:paletteNight;
      rand=rng(lightMode?0xA7A7C0DF:0xA7A7C0DE);
      resize();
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
    function move(e){
      if(e.pointerType&&e.pointerType!=='mouse'&&e.pointerType!=='pen')return;
      var r=hero.getBoundingClientRect();if(!r.width||!r.height)return;
      var nx=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
      var ny=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));
      var now=performance.now();
      if(pointer.lastMoveAt>0){
        var elapsed=Math.max(8,now-pointer.lastMoveAt);
        var dx=e.clientX-pointer.lastClientX,dy=e.clientY-pointer.lastClientY;
        var distance=Math.sqrt(dx*dx+dy*dy);
        if(distance>.6){
          pointer.tdirX=dx/distance;
          pointer.tdirY=dy/distance;
          var speed=distance/elapsed;
          pointer.tmotion=Math.min(1,Math.pow(speed/1.15,.72));
        }
      }
      pointer.lastClientX=e.clientX; pointer.lastClientY=e.clientY; pointer.lastMoveAt=now;
      pointer.tx=nx;pointer.ty=ny;pointer.tyaw=(nx-.5)*1.22;pointer.tpitch=(ny-.5)*.86;
      pointer.active=true;pointer.tpower=1;
    }
    function leave(){
      pointer.active=false;pointer.tpower=0;pointer.tmotion=0;
      pointer.tx=.5;pointer.ty=.5;pointer.tyaw=0;pointer.tpitch=0;
      hero.classList.remove('atrak-galaxy-hover');
    }
    function visibility(){if(document.visibilityState==='hidden')stop();else start();}
    function destroy(){
      if(dead)return;dead=true;stop();if(ro)ro.disconnect();if(io)io.disconnect();if(themeObserver)themeObserver.disconnect();
      hero.removeEventListener('pointerenter',enter);hero.removeEventListener('pointermove',move);hero.removeEventListener('pointerleave',leave);
      document.removeEventListener('visibilitychange',visibility);window.removeEventListener('resize',resize);
      [sky,nebula,stars].forEach(function(c){if(c.parentNode)c.remove();});
      hero.classList.remove('atrak-galaxy-hover');hero.dataset.atGalaxy='0';scenes.delete(scene);
    }
    var scene={hero:hero,destroy:destroy};scenes.add(scene);
    hero.addEventListener('pointerenter',enter,{passive:true});hero.addEventListener('pointermove',move,{passive:true});hero.addEventListener('pointerleave',leave,{passive:true});
    document.addEventListener('visibilitychange',visibility);
    if('ResizeObserver'in window){ro=new ResizeObserver(resize);ro.observe(hero);ro.observe(wrap);}else window.addEventListener('resize',resize,{passive:true});
    if('IntersectionObserver'in window){io=new IntersectionObserver(function(entries){entries.forEach(function(e){visible=e.isIntersecting;if(visible)start();else stop();});},{threshold:.02});io.observe(hero);}
    var themeObserver = null;
    if('MutationObserver' in window){
      themeObserver=new MutationObserver(syncThemeMode);
      if(document.documentElement)themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
      if(document.body)themeObserver.observe(document.body,{attributes:true,attributeFilter:['data-theme']});
    }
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
