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

    var W = 1, H = 1, DPR = 1, center = { x: 0, y: 0, rx: 250, ry: 180 };
    var rand = rng(0xA7A7C0DE), particles = [], dust = [], distant = [], flares = [];
    var raf = 0, running = false, visible = true, dead = false, last = 0;
    var ro = null, io = null;
    var pointer = { x:.5, y:.5, tx:.5, ty:.5, yaw:0, pitch:0, tyaw:0, tpitch:0, power:0, tpower:0, active:false, motion:0, tmotion:0, dirX:1, dirY:0, tdirX:1, tdirY:0, lastMoveAt:0, lastClientX:0, lastClientY:0, wakeSegments:[] };
    var lightMode = !!(document.documentElement && document.documentElement.getAttribute('data-theme') === 'light');
    var paletteNight = [[237,247,255],[200,225,255],[153,191,255],[126,150,255],[216,204,255],[245,218,247],[255,255,255]];
    var paletteDay = [[35,62,112],[49,83,145],[65,105,174],[91,104,174],[119,91,161],[62,126,169],[37,86,135]];

    var palette = lightMode ? paletteDay : paletteNight;
    var starSprites = [];
    function rebuildStarSprites() {
      starSprites = palette.map(function(color) {
        var sprite = document.createElement('canvas');
        sprite.width = 64; sprite.height = 64;
        var ctx = sprite.getContext('2d');
        if (!ctx) return sprite;
        var g = ctx.createRadialGradient(32,32,0,32,32,31);
        g.addColorStop(0,'rgba(255,255,255,1)');
        g.addColorStop(.075,'rgba(255,255,255,.98)');
        g.addColorStop(.18,'rgba('+color.join(',')+',.86)');
        g.addColorStop(.36,'rgba('+color.join(',')+',.42)');
        g.addColorStop(.62,'rgba('+color.join(',')+',.13)');
        g.addColorStop(.84,'rgba('+color.join(',')+',.035)');
        g.addColorStop(1,'rgba('+color.join(',')+',0)');
        ctx.fillStyle=g;
        ctx.fillRect(0,0,64,64);
        return sprite;
      });
    }
    rebuildStarSprites();

    function locateCenter() {
      var a = hero.getBoundingClientRect(), b = wrap.getBoundingClientRect();
      if (a.width && b.width) {
        center.x = b.left + b.width / 2 - a.left;
        center.y = b.top + b.height / 2 - a.top;
      } else {
        center.x = W * .5; center.y = H * .48;
      }
      var edge = Math.max(18, Math.min(30, W * .022));
      var freeX = Math.max(30, Math.min(center.x - edge, W - center.x - edge));
      var freeY = Math.max(28, Math.min(center.y - edge, H - center.y - edge));
      /* A compact but full-bodied ellipse with identical horizontal clearance. */
      center.rx = Math.max(22, freeX * .67);
      center.ry = Math.max(20, Math.min(freeY * .70, center.rx * .78));
    }

    function buildField() {
      particles = []; dust = []; distant = []; flares = [];
      var mobile = W < 650;
      var cores = navigator.hardwareConcurrency || 4;
      var count = mobile ? 1500 : (W < 1050 ? 3600 : (cores <= 4 ? 5200 : 6400));
      var arms = 8;
      var coreCount = Math.floor(count * .10);
      var haloCount = Math.floor(count * .10);
      var armStarCount = count - coreCount - haloCount;

      function makeStar(radius, angle, arm, core, diffuse) {
        var color = Math.floor(rand() * palette.length);
        var special = rand();
        var size = core
          ? (lightMode ? .62 + Math.pow(rand(),1.55)*1.52 : .72 + Math.pow(rand(),1.55)*1.82)
          : diffuse
            ? (lightMode ? .34 + Math.pow(rand(),1.7)*.92 : .38 + Math.pow(rand(),1.7)*1.18)
            : (lightMode ? .48 + Math.pow(rand(),1.65)*1.74 : .52 + Math.pow(rand(),1.65)*2.02);
        var alpha = core
          ? (lightMode ? .58 + rand()*.34 : .62 + rand()*.36)
          : diffuse
            ? (lightMode ? .12 + rand()*.15 : .16 + rand()*.22)
            : (lightMode ? .45 + rand()*.48 : .49 + rand()*.49);
        var thickness = core ? .10 : diffuse ? (.10 + radius*.11) : (.075 + radius*.16);
        return {
          r: radius, a: angle, ca: Math.cos(angle), sa: Math.sin(angle), arm: arm,
          y: gauss(rand) * (core ? .016 + radius*.018 : diffuse ? .022 + radius*.018 : .012 + radius*.021),
          z: gauss(rand) * thickness,
          size: size, alpha: alpha, color: color, phase: rand() * Math.PI * 2,
          twinkle: .45 + rand() * 2.1,
          speed: .035 + (1 - radius / 1.4) * .095,
          direction: 1,
          glow: special > (diffuse ? .989 : .963),
          flare: special > (diffuse ? .997 : .991),
          diffuse: !!diffuse, seed: rand() * 6.28, core: !!core,
          flowX: 0, flowY: 0, flowVX: 0, flowVY: 0,
          drawX: 0, drawY: 0
        };
      }

      /* Compact nucleus. */
      for (var c = 0; c < coreCount; c++) {
        var coreRadius = .008 + Math.sqrt(rand()) * .19;
        particles.push(makeStar(coreRadius, rand() * Math.PI * 2, c % arms, true, false));
      }

      /* A faint, stratified 360-degree halo fills every side equally without erasing the arms. */
      for (var h = 0; h < haloCount; h++) {
        var haloAngle = ((h + .18 + rand() * .64) / haloCount) * Math.PI * 2;
        var haloRadius = .16 + Math.pow(rand(), .72) * 1.20;
        particles.push(makeStar(haloRadius, haloAngle, h % arms, false, true));
      }

      /* Equal populations in all eight arms, with a complete radial distribution in each one. */
      var basePerArm = Math.floor(armStarCount / arms);
      var extraArms = armStarCount % arms;
      for (var arm = 0; arm < arms; arm++) {
        var armCount = basePerArm + (arm < extraArms ? 1 : 0);
        for (var slot = 0; slot < armCount; slot++) {
          var radialUnit = (slot + rand()) / armCount;
          var radius = .16 + Math.pow(radialUnit, .94) * 1.22;
          var spiralAngle = Math.log((radius + .16) / .32) / .52;
          var armWidth = .013 + radialUnit * .035;
          var theta = arm * Math.PI * 2 / arms + spiralAngle + gauss(rand) * armWidth;
          radius = Math.max(.01, radius + gauss(rand) * (.002 + radialUnit * .004));
          particles.push(makeStar(radius, theta, arm, false, false));
        }
      }

      /* Nebula filaments use the same balanced eight-arm geometry. */
      var dustCount = lightMode ? (mobile ? 32 : 80) : (mobile ? 96 : 288);
      var dustPerArm = Math.ceil(dustCount / arms);
      for (var d = 0; d < dustCount; d++) {
        var haloCloud = (d % 6 === 0);
        var dustArm = d % arms;
        var dustSlot = Math.floor(d / arms);
        var dustUnit = Math.min(.999, (dustSlot + rand()) / dustPerArm);
        var dr = .16 + dustUnit * 1.16;
        var da = haloCloud
          ? rand() * Math.PI * 2
          : dustArm * Math.PI * 2 / arms
            + Math.log((dr + .16) / .32) / .52
            + gauss(rand) * (.035 + dr * .018);
        dust.push({
          x: Math.cos(da) * dr,
          y: Math.sin(da) * dr,
          z: gauss(rand) * (lightMode ? .10 : (.11 + dr * .17)),
          r: lightMode ? .022 + rand() * .048 : .034 + rand() * .112,
          alpha: lightMode ? .012 + rand() * .034 : .026 + rand() * .092,
          phase: rand() * 6.28,
          hue: lightMode
            ? (rand() > .5 ? '93,111,171' : '118,95,161')
            : (rand() > .78 ? '170,155,255' : (rand() > .42 ? '90,155,255' : '190,215,255'))
        });
      }

      var farCount = lightMode ? (mobile ? 220 : 1050) : (mobile ? 300 : (cores <= 4 ? 1150 : 1550));
      for (var f = 0; f < farCount; f++) {
        distant.push({
          x: rand(), y: rand(), z: .1 + rand() * .9,
          size: lightMode ? .48 + rand() * 1.20 : .42 + rand() * 1.12,
          alpha: lightMode ? .28 + rand() * .42 : .28 + rand() * .48,
          phase: rand() * 6.28,
          flowX: 0, flowY: 0, flowVX: 0, flowVY: 0
        });
      }
      for (var q = 0; q < 24; q++) {
        var a = ((q + rand() * .7) / 24) * Math.PI * 2;
        var r = .70 + rand() * .38;
        flares.push({
          x: Math.cos(a) * r, y: Math.sin(a) * r * .76,
          z: gauss(rand) * .20, size: 1.2 + rand() * 2.1,
          phase: rand() * 6.28
        });
      }
    }

    /* Cursor wake: a compact, direction-led eddy trails the pointer instead of forming a radial force ring. */
    function flowPoint(state, point, dt, maxFlow, time, motion) {
      motion = motion || 0;
      var targetX = 0, targetY = 0;

      /* Most frames have no active cursor wake. In that case, skip the spring
         math for every star; settle only sub-pixel residuals that cannot be seen. */
      if (motion <= .006 && pointer.wakeSegments.length === 0) {
        if (Math.abs(state.flowX) < .01 && Math.abs(state.flowY) < .01 &&
            Math.abs(state.flowVX) < .05 && Math.abs(state.flowVY) < .05) {
          state.flowX = state.flowY = state.flowVX = state.flowVY = 0;
          return point;
        }
      }
      var blendedX = 0, blendedY = 0, totalWeight = 0;

      /* Feathered path wake: each recent mouse stroke casts a soft, Gaussian-like shadow.
         There is no visible circular border; overlapping strokes blend naturally on curves. */
      if (motion > .006 && pointer.wakeSegments.length) {
        var scale = Math.min(W, H);
        var wakeWidth = Math.max(22, Math.min(36, scale * .045));
        var endSoft = Math.max(18, wakeWidth * .72);
        for (var wi = pointer.wakeSegments.length - 1; wi >= 0; wi--) {
          var seg = pointer.wakeSegments[wi];
          var age = Math.max(0, time - seg.at);
          var ageUnit = Math.max(0, 1 - age / 185);
          if (ageUnit <= 0) continue;

          var sx = seg.x1 - seg.x0, sy = seg.y1 - seg.y0;
          var segLength = Math.sqrt(sx * sx + sy * sy);
          if (segLength < 1) continue;
          var dirX = sx / segLength, dirY = sy / segLength;
          var normalX = -dirY, normalY = dirX;
          var relX = point.x - seg.x0, relY = point.y - seg.y0;
          var along = relX * dirX + relY * dirY;
          var side = relX * normalX + relY * normalY;
          var before = Math.max(0, -along);
          var after = Math.max(0, along - segLength);

          /* This numerical cutoff is far into the invisible Gaussian tail, not a visual edge. */
          if (Math.abs(side) > wakeWidth * 3.6 ||
              before > endSoft * 3.6 || after > endSoft * 3.6) continue;

          var sideUnit = side / wakeWidth;
          var beforeUnit = before / endSoft;
          var afterUnit = after / endSoft;
          var gaussian = Math.exp(-.5 * (
            sideUnit * sideUnit +
            beforeUnit * beforeUnit +
            afterUnit * afterUnit
          ));
          var ageFade = ageUnit * ageUnit * (3 - 2 * ageUnit);
          var weight = gaussian * ageFade * seg.power;
          if (weight < .0015) continue;

          var alongUnit = Math.max(0, Math.min(1, along / segLength));
          var phase = Number.isFinite(state.phase) ? state.phase : (state.seed || 0);
          /* Tiny per-star phase differences prevent a rigid sheet-like movement. */
          var ripple = Math.sin(alongUnit * 6.2 + sideUnit * 2.4 + phase) * .14;
          var shear = Math.sin(alongUnit * 4.6 - sideUnit * 3.3 + phase * .73) * .12;
          var forward = .72 + ripple - sideUnit * .07;
          var lateral = -.19 * sideUnit + shear;

          blendedX += (dirX * forward + normalX * lateral) * weight;
          blendedY += (dirY * forward + normalY * lateral) * weight;
          totalWeight += weight;
        }

        if (totalWeight > .0015) {
          var blend = 1 - Math.exp(-totalWeight * 1.25);
          targetX = (blendedX / totalWeight) * maxFlow * blend * motion;
          targetY = (blendedY / totalWeight) * maxFlow * blend * motion;
        }
      }

      /* Critically damped spring returns each star to its own undisturbed orbit. */
      var step = Math.min(.020, Math.max(.001, dt || 1/60));
      var spring = 600, damping = 48.9;
      var ax = (targetX - state.flowX) * spring - state.flowVX * damping;
      var ay = (targetY - state.flowY) * spring - state.flowVY * damping;
      state.flowVX = Math.max(-4800, Math.min(4800, state.flowVX + ax * step));
      state.flowVY = Math.max(-4800, Math.min(4800, state.flowVY + ay * step));
      state.flowX += state.flowVX * step;
      state.flowY += state.flowVY * step;

      /* Clamp the actual vector magnitude, not each axis independently. */
      var offsetLength = Math.sqrt(state.flowX * state.flowX + state.flowY * state.flowY);
      if (offsetLength > maxFlow) {
        var ratio = maxFlow / offsetLength;
        state.flowX *= ratio;
        state.flowY *= ratio;
      }
      if (!Number.isFinite(state.flowX) || !Number.isFinite(state.flowY) ||
          !Number.isFinite(state.flowVX) || !Number.isFinite(state.flowVY)) {
        state.flowX = state.flowY = state.flowVX = state.flowVY = 0;
      }
      point.x += state.flowX;
      point.y += state.flowY;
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

    var cachedProjectSpin = NaN, cachedProjectCos = 1, cachedProjectSin = 0;
    var cachedProjectPitch = NaN, cachedProjectCosPitch = 1, cachedProjectSinPitch = 0;
    function project(x, y, z, spin) {
      if (spin !== cachedProjectSpin) {
        cachedProjectSpin = spin;
        cachedProjectCos = Math.cos(spin);
        cachedProjectSin = Math.sin(spin);
      }
      if (pointer.pitch !== cachedProjectPitch) {
        cachedProjectPitch = pointer.pitch;
        cachedProjectCosPitch = Math.cos(pointer.pitch);
        cachedProjectSinPitch = Math.sin(pointer.pitch);
      }
      var X = x*cachedProjectCos - z*cachedProjectSin;
      var Z = x*cachedProjectSin + z*cachedProjectCos;
      var Y = y*cachedProjectCosPitch - Z*cachedProjectSinPitch;
      Z = y*cachedProjectSinPitch + Z*cachedProjectCosPitch;
      var perspective = 1 / Math.max(.55, 1 + Z*.44);
      var px = center.x + X * center.rx * perspective + pointer.yaw * 5 * (1-Z);
      var py = center.y + Y * center.ry * perspective + pointer.pitch * 4 * (1-Z);
      px = Math.max(5, Math.min(W - 5, px));
      py = Math.max(5, Math.min(H - 5, py));
      return {x:px,y:py,z:Z,scale:perspective};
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
      nctx.save();
      nctx.globalCompositeOperation=lightMode?'source-over':'lighter';

      /* Diffuse gas only. No orbital ellipses or drawn spiral tracks:
         the spiral structure is made exclusively from the stars themselves. */
      dust.forEach(function(d){
        var p=project(d.x,d.y,d.z,time*.000009);
        var pulse=.88+Math.sin(time*.00032+d.phase)*.12;
        var size=d.r*center.rx*(1+p.z*.22), alpha=d.alpha*pulse;
        var grad=nctx.createRadialGradient(p.x,p.y,0,p.x,p.y,Math.max(4,size));
        grad.addColorStop(0,'rgba('+d.hue+','+(alpha*(lightMode?1.15:1.8))+')');
        grad.addColorStop(.3,'rgba('+d.hue+','+(alpha*(lightMode?.52:.75))+')');
        grad.addColorStop(1,'rgba('+d.hue+',0)');
        nctx.fillStyle=grad;
        nctx.fillRect(p.x-size,p.y-size,size*2,size*2);
      });
      nctx.restore();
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

    function drawParticles(time, dt, frameMotion) {
      pctx.clearRect(0,0,W,H);
      pctx.globalCompositeOperation=lightMode?'screen':'lighter';

      distant.forEach(function(d){
        var pos = flowPoint(d,{x:d.x*W,y:d.y*H},dt,W<650?21:33,time,frameMotion);
        var sprite = starSprites[d.z>.68?0:2] || starSprites[0];
        var diameter = Math.max(2.2,Math.min(7.2,d.size*3.7));
        pctx.globalAlpha=d.alpha*(.74+.26*Math.sin(time*.0007+d.phase));
        pctx.drawImage(sprite,pos.x-diameter/2,pos.y-diameter/2,diameter,diameter);
      });

      /* Keep the phase bounded so the spiral never accumulates huge angles. */
      var spin=((time*.000085)%(Math.PI*2))+pointer.yaw*.3;
      var spinCos = Math.cos(spin), spinSin = Math.sin(spin);
      var particleProjectionSpin = spin * .3;
      particles.forEach(function(part){
        var direction = part.direction;
        var angleCos, angleSin;
        if (direction === 1) {
          angleCos = part.ca*spinCos - part.sa*spinSin;
          angleSin = part.sa*spinCos + part.ca*spinSin;
        } else {
          var angle = part.a + spin*direction;
          angleCos = Math.cos(angle);
          angleSin = Math.sin(angle);
        }
        var radialBreath=Math.sin((time%1000000)*.00042+part.arm*.24+part.r*2.6)*(.008+part.r*.018);
        var orbitRadius=Math.max(.01,part.r+radialBreath);
        var x=angleCos*orbitRadius;
        var y=angleSin*orbitRadius+part.y*.16;
        var z=part.z+Math.sin((time%1000000)*.00024+part.phase)*.018;
        var pos=project(x,y,z,particleProjectionSpin);
        pos=flowPoint(part,pos,dt,W<650?72:(W<1050?114:138),time,frameMotion);
        var tw=.58+.42*Math.sin((time%1000000)*(.00065+part.twinkle*.00025)+part.phase);
        var alpha=Math.min(1,part.alpha*tw*(.62+pos.scale*.42));
        var size=part.size*pos.scale*(.78+tw*.38);
        var diameter=Math.max(2.0,Math.min(15.5,size*5.2));
        var sprite=starSprites[part.color]||starSprites[0];

        pctx.globalAlpha=alpha;
        pctx.drawImage(sprite,pos.x-diameter/2,pos.y-diameter/2,diameter,diameter);

        /* Rare diffraction glints, never a generic circle or cursor halo. */
        if(part.flare && alpha>.34){
          pctx.globalAlpha=alpha*.46;
          pctx.strokeStyle=lightMode?'rgba(255,255,255,.78)':'rgba(238,247,255,.86)';
          pctx.lineWidth=.55;
          pctx.beginPath();
          pctx.moveTo(pos.x-diameter*.72,pos.y);
          pctx.lineTo(pos.x+diameter*.72,pos.y);
          pctx.moveTo(pos.x,pos.y-diameter*.72);
          pctx.lineTo(pos.x,pos.y+diameter*.72);
          pctx.stroke();
        }
        if(part.glow && tw>.94){
          flare(pos.x,pos.y,Math.max(.8,size*.42),.12,time%1000000);
        }
      });

      flares.forEach(function(f){
        var a=((time*.00011+f.phase)%(Math.PI*2));
        var pos=project(f.x*Math.cos(a*.17)-f.z*Math.sin(a*.17),f.y,f.z,spin*.25);
        flare(pos.x,pos.y,f.size,.22+.2*(.5+.5*Math.sin((time%1000000)*.001+f.phase)),time%1000000);
      });

      var pulse=.5+.5*Math.sin((time%1000000)*.0007);
      var coreR=Math.max(52,Math.min(124,center.rx*.22));
      var core=pctx.createRadialGradient(center.x,center.y,0,center.x,center.y,coreR);
      if(lightMode){
        core.addColorStop(0,'rgba(70,96,151,.17)');
        core.addColorStop(.15,'rgba(116,137,190,.13)');
        core.addColorStop(.42,'rgba(142,116,174,.065)');
        core.addColorStop(1,'rgba(142,116,174,0)');
      }else{
        core.addColorStop(0,'rgba(255,255,255,'+(.22+pulse*.07+pointer.motion*.035)+')');
        core.addColorStop(.15,'rgba(206,230,255,.18)');
        core.addColorStop(.42,'rgba(113,169,255,.09)');
        core.addColorStop(1,'rgba(113,169,255,0)');
      }
      pctx.globalAlpha=1;
      pctx.fillStyle=core;
      pctx.fillRect(center.x-coreR,center.y-coreR,coreR*2,coreR*2);
      pctx.globalCompositeOperation='source-over';
    }

    function render(time,dt){
      if(dead)return;
      dt=Math.min(.032,Math.max(.001,dt||1/60));
      pointer.x=pointer.tx;
      pointer.y=pointer.ty;
      pointer.yaw=smooth(pointer.yaw,pointer.tyaw,dt,5.2);
      pointer.pitch=smooth(pointer.pitch,pointer.tpitch,dt,5.2);
      pointer.power=smooth(pointer.power,pointer.tpower,dt,pointer.active?30:18);
      var wantedMotion=(time-pointer.lastMoveAt)<135?pointer.tmotion:0;
      pointer.wakeSegments=pointer.wakeSegments.filter(function(seg){return time-seg.at<185;});
      pointer.motion=smooth(pointer.motion,wantedMotion,dt,wantedMotion>pointer.motion?50:24);
      if(pointer.motion<.004)pointer.motion=0;
      pointer.dirX=pointer.tdirX;
      pointer.dirY=pointer.tdirY;
      var directionLength=Math.max(.001,Math.sqrt(pointer.dirX*pointer.dirX+pointer.dirY*pointer.dirY));
      pointer.dirX/=directionLength;pointer.dirY/=directionLength;
      var frameMotion = Math.max(0,Math.min(1,pointer.motion))*pointer.power;
      drawSky(time); drawNebula(time%1000000); drawParticles(time,dt,frameMotion);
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
      rebuildStarSprites();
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
    function enter(e){
      if(e&&e.pointerType&&e.pointerType!=='mouse'&&e.pointerType!=='pen')return;
      pointer.active=true;pointer.tpower=1;
      hero.classList.add('atrak-galaxy-hover');
    }
    function move(e){
      if(e.pointerType&&e.pointerType!=='mouse'&&e.pointerType!=='pen')return;
      var r=hero.getBoundingClientRect();if(!r.width||!r.height)return;
      var nx=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
      var ny=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));
      var localX=e.clientX-r.left, localY=e.clientY-r.top;
      var now=performance.now();
      if(pointer.lastMoveAt>0){
        var elapsed=Math.max(6,now-pointer.lastMoveAt);
        var dx=e.clientX-pointer.lastClientX;
        var dy=e.clientY-pointer.lastClientY;
        var distance=Math.sqrt(dx*dx+dy*dy);
        var speed=distance/elapsed;
        if(distance>.12){
          pointer.tdirX=dx/distance;
          pointer.tdirY=dy/distance;
          pointer.tmotion=Math.min(1,Math.pow(speed/.20,.48));

          /* Extend each real movement into a short trailing stroke. Several recent strokes
             form a curved wake instead of one round influence zone. */
          var trailLength=Math.max(56,Math.min(150,distance*3.1));
          pointer.wakeSegments.push({
            x0:localX-pointer.tdirX*trailLength,
            y0:localY-pointer.tdirY*trailLength,
            x1:localX,
            y1:localY,
            at:now,
            power:pointer.tmotion
          });
          if(pointer.wakeSegments.length>7)pointer.wakeSegments.shift();
        }else{
          pointer.tmotion=0;
        }
      }else{
        pointer.tmotion=0;
      }
      pointer.lastClientX=e.clientX;pointer.lastClientY=e.clientY;pointer.lastMoveAt=now;
      pointer.tx=nx;pointer.ty=ny;
      pointer.x=nx;pointer.y=ny;
      pointer.tyaw=(nx-.5)*.42;
      pointer.tpitch=(ny-.5)*.26;
      pointer.active=true;pointer.tpower=1;
    }
    function leave(){
      pointer.active=false;pointer.tpower=0;pointer.tmotion=0;pointer.lastMoveAt=0;pointer.wakeSegments.length=0;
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
