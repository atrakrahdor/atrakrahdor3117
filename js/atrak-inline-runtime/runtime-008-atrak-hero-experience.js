/* Atrak hero — interactive stellar dome.
   Three canvas layers: a low-resolution sky field, luminous dome filaments,
   and independently animated blue-white particles. Isolated to #atrakHero. */
(function () {
  'use strict';

  var icons = {
    book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 5.5v16M8 7h8M8 11h8M8 15h5"/></svg>',
    cap: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11v5c3.8 3 8.2 3 12 0v-5M22 9v6"/></svg>',
    screen: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4M7 8h10M7 11h6"/></svg>'
  };

  var scenes = new Set();
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  function addSatellite(wrap, name, label, svg) {
    var node = document.createElement('span');
    node.className = 'atrak-emblem-satellite satellite-' + name;
    node.setAttribute('aria-hidden', 'true');
    node.setAttribute('title', label);
    node.innerHTML = svg;
    wrap.insertBefore(node, wrap.querySelector('.atrak-hero-emblem'));
  }

  function seededRandom(seed) {
    var value = seed >>> 0;
    return function () {
      value = (value * 1664525 + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  function mountSky(hero) {
    if (!hero || hero.dataset.atrakAstralMounted === 'true') return null;
    var ambient = hero.querySelector('.atrak-hero-ambient');
    if (!ambient) return null;

    hero.dataset.atrakAstralMounted = 'true';

    /* Mirrors the reference structure: three separately rendered canvas layers. */
    var skyCanvas = document.createElement('canvas');
    skyCanvas.className = 'atrak-hero-astral-canvas canvas-sky';
    skyCanvas.width = 192;
    skyCanvas.height = 100;
    skyCanvas.setAttribute('aria-hidden', 'true');

    var domeCanvas = document.createElement('canvas');
    domeCanvas.className = 'atrak-hero-astral-canvas canvas-filaments';
    domeCanvas.setAttribute('aria-hidden', 'true');

    var starCanvas = document.createElement('canvas');
    starCanvas.className = 'atrak-hero-astral-canvas canvas-stars';
    starCanvas.setAttribute('aria-hidden', 'true');

    ambient.insertBefore(skyCanvas, ambient.firstChild);
    ambient.insertBefore(domeCanvas, ambient.firstChild);
    ambient.insertBefore(starCanvas, ambient.firstChild);

    var skyCtx = skyCanvas.getContext('2d', { alpha: true });
    var domeCtx = domeCanvas.getContext('2d', { alpha: true });
    var starCtx = starCanvas.getContext('2d', { alpha: true });

    if (!skyCtx || !domeCtx || !starCtx) {
      [skyCanvas, domeCanvas, starCanvas].forEach(function (canvas) {
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      });
      hero.dataset.atrakAstralMounted = 'false';
      return null;
    }

    var width = 1;
    var height = 1;
    var dpr = 1;
    var random = seededRandom(0xA57A2027);
    var stars = [];
    var farStars = [];
    var arcNodes = [];
    var raf = 0;
    var running = false;
    var visible = true;
    var destroyed = false;
    var lastFrame = 0;
    var resizeObserver = null;
    var intersectionObserver = null;
    var pointer = {
      x: 0.5, y: 0.5,
      targetX: 0.5, targetY: 0.5,
      active: false
    };

    var colors = [
      [233, 247, 255],
      [190, 225, 255],
      [145, 198, 255],
      [218, 233, 255],
      [167, 183, 255]
    ];

    function geometry() {
      var compact = width < 650;
      var cx = width * 0.5;
      var base = compact ? height * 0.86 : height * 0.91;
      var rx = width * (compact ? 0.56 : 0.545);
      var ry = height * (compact ? 0.70 : 0.79);
      return { cx: cx, base: base, rx: rx, ry: ry, compact: compact };
    }

    function makeField() {
      stars = [];
      farStars = [];
      arcNodes = [];

      var count = width < 420 ? 460 : (width < 700 ? 680 : (width < 1100 ? 960 : 1320));
      for (var i = 0; i < count; i++) {
        /* Uniform position across a half-dome, with extra density close to its rim. */
        var u = random() * 2 - 1;
        var edge = Math.sqrt(Math.max(0, 1 - u * u));
        var depth = Math.pow(random(), 0.72);
        var inward = 0.10 + Math.pow(random(), 1.8) * 0.57;
        var color = colors[Math.floor(random() * colors.length)];
        var cluster = random() > 0.91;
        stars.push({
          u: u,
          edge: edge,
          depth: depth,
          inward: inward,
          jitter: (random() - 0.5) * (0.009 + random() * 0.025),
          size: 0.22 + Math.pow(random(), 2.2) * 1.75,
          alpha: 0.25 + random() * 0.72,
          phase: random() * Math.PI * 2,
          twinkle: 0.5 + random() * 1.7,
          speed: (random() - 0.5) * 0.014,
          color: color,
          flare: random() > 0.989,
          cluster: cluster
        });
      }

      var fieldCount = width < 650 ? 120 : 250;
      for (var j = 0; j < fieldCount; j++) {
        farStars.push({
          x: random(),
          y: random(),
          z: 0.12 + random() * 0.88,
          size: 0.2 + random() * 0.78,
          alpha: 0.12 + random() * 0.42,
          phase: random() * Math.PI * 2,
          color: random() > 0.75 ? '208,229,255' : '238,246,255'
        });
      }

      /* Fine points on the outer dome arcs make the curved silhouette read clearly. */
      for (var ring = 0; ring < 6; ring++) {
        var scale = 1 - ring * 0.075;
        var samples = Math.round((width < 650 ? 105 : 190) * (1 - ring * 0.035));
        for (var k = 0; k < samples; k++) {
          var t = k / (samples - 1);
          var angle = Math.PI * (1 - t);
          arcNodes.push({
            angle: angle,
            scale: scale,
            ring: ring,
            phase: random() * Math.PI * 2,
            size: 0.25 + random() * (ring === 0 ? 1.15 : 0.75),
            alpha: 0.12 + random() * (ring === 0 ? 0.47 : 0.24),
            color: random() > 0.62 ? '188,220,255' : '232,244,255'
          });
        }
      }
    }

    function resize() {
      if (destroyed) return;
      var rect = hero.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(1.6, Math.max(1, window.devicePixelRatio || 1));

      skyCanvas.style.width = '100%';
      skyCanvas.style.height = '100%';

      domeCanvas.width = Math.max(1, Math.round(width * dpr));
      domeCanvas.height = Math.max(1, Math.round(height * dpr));
      starCanvas.width = Math.max(1, Math.round(width * dpr));
      starCanvas.height = Math.max(1, Math.round(height * dpr));

      domeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      starCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      skyCtx.setTransform(skyCanvas.width / width, 0, 0, skyCanvas.height / height, 0, 0);

      makeField();
      draw(performance.now());
    }

    function drawSky(time, g) {
      skyCtx.clearRect(0, 0, width, height);

      var haze = skyCtx.createRadialGradient(g.cx, g.base - g.ry * 0.84, 0, g.cx, g.base - g.ry * 0.84, g.rx * 0.82);
      haze.addColorStop(0, 'rgba(105,160,255,0.18)');
      haze.addColorStop(0.28, 'rgba(64,119,218,0.12)');
      haze.addColorStop(0.62, 'rgba(59,77,159,0.055)');
      haze.addColorStop(1, 'rgba(8,12,28,0)');
      skyCtx.fillStyle = haze;
      skyCtx.fillRect(0, 0, width, height);

      var apex = skyCtx.createRadialGradient(g.cx, g.base - g.ry, 0, g.cx, g.base - g.ry, g.ry * 0.42);
      apex.addColorStop(0, 'rgba(224,243,255,0.26)');
      apex.addColorStop(0.14, 'rgba(117,183,255,0.16)');
      apex.addColorStop(0.5, 'rgba(73,134,236,0.065)');
      apex.addColorStop(1, 'rgba(73,134,236,0)');
      skyCtx.fillStyle = apex;
      skyCtx.fillRect(0, 0, width, height);

      var ambient = skyCtx.createLinearGradient(0, 0, width, height);
      ambient.addColorStop(0, 'rgba(20,31,67,0.02)');
      ambient.addColorStop(0.5, 'rgba(7,13,31,0.11)');
      ambient.addColorStop(1, 'rgba(22,33,70,0.015)');
      skyCtx.fillStyle = ambient;
      skyCtx.fillRect(0, 0, width, height);

      if (pointer.active) {
        var px = pointer.x * width;
        var py = pointer.y * height;
        var cursorLight = skyCtx.createRadialGradient(px, py, 0, px, py, Math.min(250, width * 0.25));
        cursorLight.addColorStop(0, 'rgba(194,226,255,0.11)');
        cursorLight.addColorStop(0.35, 'rgba(90,164,255,0.055)');
        cursorLight.addColorStop(1, 'rgba(90,164,255,0)');
        skyCtx.fillStyle = cursorLight;
        skyCtx.fillRect(0, 0, width, height);
      }

      var pulse = 0.5 + Math.sin(time * 0.00055) * 0.5;
      var lowerBloom = skyCtx.createRadialGradient(g.cx, g.base - g.ry * 0.22, 0, g.cx, g.base - g.ry * 0.22, g.rx * 0.7);
      lowerBloom.addColorStop(0, 'rgba(62,112,207,' + (0.03 + pulse * 0.025) + ')');
      lowerBloom.addColorStop(1, 'rgba(62,112,207,0)');
      skyCtx.fillStyle = lowerBloom;
      skyCtx.fillRect(0, 0, width, height);
    }

    function drawDome(time, g) {
      domeCtx.clearRect(0, 0, width, height);
      var mx = (pointer.x - 0.5) * 23;
      var my = (pointer.y - 0.5) * 15;
      var tilt = (pointer.x - 0.5) * 0.045;

      domeCtx.save();
      domeCtx.translate(g.cx + mx, g.base + my);
      domeCtx.transform(1, 0, tilt, 1, 0, 0);
      domeCtx.globalCompositeOperation = 'lighter';

      /* Nested dome arcs, not a spiral: a clean, luminous particle arch. */
      for (var i = 0; i < 7; i++) {
        var scale = 1 - i * 0.075;
        domeCtx.beginPath();
        domeCtx.ellipse(0, 0, g.rx * scale, g.ry * scale, 0, Math.PI, Math.PI * 2, false);
        var arcAlpha = 0.035 + (1 - i / 7) * 0.09;
        domeCtx.strokeStyle = 'rgba(141,196,255,' + arcAlpha + ')';
        domeCtx.lineWidth = i === 0 ? 1.05 : 0.55;
        domeCtx.setLineDash(i % 2 ? [1, 8] : [1, 5]);
        domeCtx.stroke();
      }

      domeCtx.setLineDash([]);
      /* Radial meridians add a subtle 3D dome/shell, visible mostly near the apex. */
      for (var meridian = 0; meridian < 15; meridian++) {
        var angle = Math.PI + (Math.PI * meridian / 14);
        var x = Math.cos(angle) * g.rx;
        var y = Math.sin(angle) * g.ry;
        domeCtx.beginPath();
        domeCtx.moveTo(0, -g.ry);
        domeCtx.quadraticCurveTo(x * 0.44, y * 0.52 - g.ry * 0.2, x, 0);
        domeCtx.strokeStyle = 'rgba(126,181,255,' + (0.018 + (meridian % 3) * 0.008) + ')';
        domeCtx.lineWidth = 0.45;
        domeCtx.stroke();
      }

      /* Fine arc nodes follow the same shell, each with its own twinkle. */
      arcNodes.forEach(function (node) {
        var angle = node.angle + Math.sin(time * 0.0003 + node.phase) * 0.0018;
        var x = Math.cos(angle) * g.rx * node.scale;
        var y = -Math.sin(angle) * g.ry * node.scale;
        var twinkle = 0.62 + 0.38 * Math.sin(time * 0.0008 + node.phase);
        domeCtx.globalAlpha = node.alpha * twinkle;
        domeCtx.fillStyle = 'rgba(' + node.color + ',1)';
        domeCtx.beginPath();
        domeCtx.arc(x, y, node.size, 0, Math.PI * 2);
        domeCtx.fill();
      });

      domeCtx.globalAlpha = 1;
      domeCtx.restore();
      domeCtx.globalCompositeOperation = 'source-over';
    }

    function starPosition(star, g, time) {
      var u = star.u + Math.sin(time * 0.00012 + star.phase) * star.speed;
      u = Math.max(-1, Math.min(1, u));
      var edge = Math.sqrt(Math.max(0, 1 - u * u));
      var depthScale = 0.72 + star.inward * 0.28;
      var x = g.cx + u * g.rx * (0.94 + star.depth * 0.06);
      var y = g.base - edge * g.ry * depthScale;

      /* A barely perceptible breathing motion makes the cloud feel alive. */
      y += Math.sin(time * 0.00028 + star.phase) * (0.8 + star.depth * 1.2);
      x += (pointer.x - 0.5) * (7 + star.depth * 31);
      y += (pointer.y - 0.5) * (4 + star.depth * 22);
      return { x: x, y: y };
    }

    function drawFlare(ctx, x, y, strength, time, size) {
      var pulse = 0.8 + 0.2 * Math.sin(time * 0.0011);
      var radius = size * pulse;
      var glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 8);
      glow.addColorStop(0, 'rgba(255,255,255,' + (0.78 * strength) + ')');
      glow.addColorStop(0.055, 'rgba(219,240,255,' + (0.46 * strength) + ')');
      glow.addColorStop(0.22, 'rgba(104,174,255,' + (0.16 * strength) + ')');
      glow.addColorStop(1, 'rgba(74,145,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius * 8, y - radius * 8, radius * 16, radius * 16);

      ctx.globalAlpha = strength * 0.9;
      ctx.strokeStyle = 'rgba(238,248,255,0.95)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(x - radius * 5, y);
      ctx.lineTo(x + radius * 5, y);
      ctx.moveTo(x, y - radius * 5);
      ctx.lineTo(x, y + radius * 5);
      ctx.stroke();

      ctx.globalAlpha = strength * 0.48;
      ctx.beginPath();
      ctx.moveTo(x - radius * 2.8, y - radius * 2.8);
      ctx.lineTo(x + radius * 2.8, y + radius * 2.8);
      ctx.moveTo(x + radius * 2.8, y - radius * 2.8);
      ctx.lineTo(x - radius * 2.8, y + radius * 2.8);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    function drawStars(time, g) {
      starCtx.clearRect(0, 0, width, height);
      starCtx.globalCompositeOperation = 'lighter';

      farStars.forEach(function (star) {
        var alpha = star.alpha * (0.72 + Math.sin(time * 0.00065 + star.phase) * 0.28);
        var x = star.x * width + (pointer.x - 0.5) * star.z * 22;
        var y = star.y * height + (pointer.y - 0.5) * star.z * 15;
        starCtx.globalAlpha = alpha;
        starCtx.fillStyle = 'rgba(' + star.color + ',1)';
        starCtx.beginPath();
        starCtx.arc(x, y, star.size, 0, Math.PI * 2);
        starCtx.fill();
      });

      var pointerX = pointer.x * width;
      var pointerY = pointer.y * height;
      var localRadius = Math.max(90, Math.min(width * 0.12, 170));

      stars.forEach(function (star) {
        var pos = starPosition(star, g, time);
        var x = pos.x;
        var y = pos.y;

        if (pointer.active) {
          var dx = pointerX - x;
          var dy = pointerY - y;
          var dist = Math.sqrt(dx * dx + dy * dy);
          var influence = Math.max(0, 1 - dist / localRadius);
          var force = influence * influence * 0.13 * (0.35 + star.depth * 0.65);
          x += dx * force;
          y += dy * force;
        }

        var twinkle = 0.54 + 0.46 * Math.sin(time * (0.00065 + star.twinkle * 0.00032) + star.phase);
        var alpha = star.alpha * twinkle;
        var radius = star.size * (0.77 + twinkle * 0.42);

        starCtx.globalAlpha = alpha;
        starCtx.fillStyle = 'rgba(' + star.color.join(',') + ',1)';
        if (star.flare || star.cluster) {
          starCtx.shadowColor = 'rgba(166,211,255,0.95)';
          starCtx.shadowBlur = 5 + radius * 4;
        }
        starCtx.beginPath();
        starCtx.arc(x, y, radius, 0, Math.PI * 2);
        starCtx.fill();
        starCtx.shadowBlur = 0;

        if (star.flare) {
          starCtx.globalAlpha = alpha * 0.52;
          starCtx.strokeStyle = 'rgba(224,243,255,0.9)';
          starCtx.lineWidth = 0.55;
          starCtx.beginPath();
          starCtx.moveTo(x - radius * 3.2, y);
          starCtx.lineTo(x + radius * 3.2, y);
          starCtx.moveTo(x, y - radius * 3.2);
          starCtx.lineTo(x, y + radius * 3.2);
          starCtx.stroke();
        }
      });

      /* The brightest star sits at the dome's apex, as in the reference. */
      var apexX = g.cx + (pointer.x - 0.5) * 34;
      var apexY = g.base - g.ry + (pointer.y - 0.5) * 16;
      drawFlare(starCtx, apexX, apexY, 1, time, width < 650 ? 3.2 : 4.1);

      /* A few restrained highlights travel along the outer arc. */
      for (var i = 0; i < 3; i++) {
        var phase = time * 0.00008 + i * 2.1;
        var angle = Math.PI + (phase % 1) * Math.PI;
        var fx = g.cx + Math.cos(angle) * g.rx * 0.96;
        var fy = g.base + Math.sin(angle) * g.ry * 0.96;
        drawFlare(starCtx, fx, fy, 0.20, time + i * 500, 1.5);
      }

      starCtx.globalAlpha = 1;
      starCtx.globalCompositeOperation = 'source-over';
    }

    function draw(time) {
      if (destroyed) return;
      pointer.x += (pointer.targetX - pointer.x) * 0.072;
      pointer.y += (pointer.targetY - pointer.y) * 0.072;
      var g = geometry();
      drawSky(time, g);
      drawDome(time, g);
      drawStars(time, g);

      var tiltX = (pointer.y - 0.5) * -1.5;
      var tiltY = (pointer.x - 0.5) * 2.1;
      hero.style.setProperty('--astral-rotate-x', tiltX.toFixed(2) + 'deg');
      hero.style.setProperty('--astral-rotate-y', tiltY.toFixed(2) + 'deg');
      hero.style.setProperty('--astral-shift-x', ((pointer.x - 0.5) * 4).toFixed(1) + 'px');
      hero.style.setProperty('--astral-shift-y', ((pointer.y - 0.5) * 3).toFixed(1) + 'px');
    }

    function stop() {
      running = false;
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
    }

    function frame(time) {
      if (destroyed || !hero.isConnected) {
        destroy();
        return;
      }
      if (!visible || document.visibilityState === 'hidden') {
        stop();
        return;
      }
      if (time - lastFrame >= 1000 / 48) {
        draw(time);
        lastFrame = time;
      }
      raf = window.requestAnimationFrame(frame);
    }

    function start() {
      if (destroyed || running || !visible || document.visibilityState === 'hidden' || (reducedMotion && reducedMotion.matches)) return;
      running = true;
      lastFrame = 0;
      raf = window.requestAnimationFrame(frame);
    }

    function onPointerMove(event) {
      if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      var rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.targetX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      pointer.targetY = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
      pointer.active = true;
      if (reducedMotion && reducedMotion.matches) {
        pointer.x = pointer.targetX;
        pointer.y = pointer.targetY;
        draw(performance.now());
      }
    }

    function onPointerLeave() {
      pointer.targetX = 0.5;
      pointer.targetY = 0.5;
      pointer.active = false;
      if (reducedMotion && reducedMotion.matches) {
        pointer.x = 0.5;
        pointer.y = 0.5;
        draw(performance.now());
      }
    }

    function onVisibility() {
      if (document.visibilityState === 'hidden') stop();
      else start();
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      stop();
      if (resizeObserver) resizeObserver.disconnect();
      if (intersectionObserver) intersectionObserver.disconnect();
      hero.removeEventListener('pointermove', onPointerMove);
      hero.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', resize);
      [skyCanvas, domeCanvas, starCanvas].forEach(function (canvas) {
        if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
      });
      scenes.delete(scene);
    }

    var scene = { hero: hero, destroy: destroy };
    scenes.add(scene);
    hero.addEventListener('pointermove', onPointerMove, { passive: true });
    hero.addEventListener('pointerleave', onPointerLeave, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    if ('ResizeObserver' in window) {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(hero);
    } else {
      window.addEventListener('resize', resize, { passive: true });
    }

    if ('IntersectionObserver' in window) {
      intersectionObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          visible = entry.isIntersecting;
          if (visible) start();
          else stop();
        });
      }, { threshold: 0.02 });
      intersectionObserver.observe(hero);
    }

    resize();
    start();
    return scene;
  }

  function enhance(hero) {
    if (!hero) return;
    var wrap = hero.querySelector('.atrak-hero-emblem-wrap');
    if (wrap && wrap.querySelector('.atrak-hero-emblem img') && hero.dataset.atrakHeroEnhanced !== 'true') {
      hero.dataset.atrakHeroEnhanced = 'true';
      hero.classList.add('atrak-hero-enhanced');

      var orbitC = document.createElement('span');
      orbitC.className = 'atrak-emblem-orbit orbit-c';
      orbitC.setAttribute('aria-hidden', 'true');
      var orbitD = document.createElement('span');
      orbitD.className = 'atrak-emblem-orbit orbit-d';
      orbitD.setAttribute('aria-hidden', 'true');
      var emblem = wrap.querySelector('.atrak-hero-emblem');
      wrap.insertBefore(orbitC, emblem);
      wrap.insertBefore(orbitD, emblem);

      addSatellite(wrap, 'book', 'منابع درسی', icons.book);
      addSatellite(wrap, 'cap', 'مسیر تحصیلی', icons.cap);
      addSatellite(wrap, 'screen', 'آموزش مجازی', icons.screen);

      window.requestAnimationFrame(function () {
        if (hero.isConnected) hero.classList.add('atrak-hero-ready');
      });
    }
    mountSky(hero);
  }

  function scan(root) {
    var scope = root && root.querySelectorAll ? root : document;
    if (scope.matches && scope.matches('#atrakHero')) enhance(scope);
    scope.querySelectorAll('#atrakHero').forEach(enhance);
  }

  function cleanupDetached() {
    scenes.forEach(function (scene) {
      if (!scene.hero.isConnected) scene.destroy();
    });
  }

  function boot() {
    scan(document);
    var host = document.getElementById('mainAppContent') || document.body;
    if (!host || !window.MutationObserver) return;

    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        mutations[i].addedNodes.forEach(function (node) {
          if (node.nodeType === 1) scan(node);
        });
      }
      cleanupDetached();
      scan(host);
    });
    observer.observe(host, { childList: true, subtree: true });
    window.addEventListener('pageshow', function () {
      scan(host);
      cleanupDetached();
    }, { passive: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
