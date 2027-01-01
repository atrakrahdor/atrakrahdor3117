/* Atrak — astral hero scene.
   Three independent canvas layers create a slow spiral galaxy around the school mark.
   Pointer movement shifts the scene, bends nearby particles, and adds a soft light field.
   The implementation is isolated to #atrakHero and does not touch other site hover effects. */
(function () {
  'use strict';

  var icons = {
    book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 5.5v16M8 7h8M8 11h8M8 15h5"/></svg>',
    cap: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11v5c3.8 3 8.2 3 12 0v-5M22 9v6"/></svg>',
    screen: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4M7 8h10M7 11h6"/></svg>'
  };

  var activeScenes = new Set();
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  function addSatellite(wrap, name, label, svg) {
    var node = document.createElement('span');
    node.className = 'atrak-emblem-satellite satellite-' + name;
    node.setAttribute('aria-hidden', 'true');
    node.setAttribute('title', label);
    node.innerHTML = svg;
    wrap.insertBefore(node, wrap.querySelector('.atrak-hero-emblem'));
  }

  function randomGenerator(seed) {
    var value = seed >>> 0;
    return function () {
      value = (value * 1664525 + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  function mountAstralScene(hero) {
    if (!hero || hero.dataset.atrakAstralMounted === 'true') return null;

    var ambient = hero.querySelector('.atrak-hero-ambient');
    var emblemWrap = hero.querySelector('.atrak-hero-emblem-wrap');
    if (!ambient || !emblemWrap) return null;

    hero.dataset.atrakAstralMounted = 'true';

    var layers = [
      { name: 'sky', className: 'atrak-hero-astral-canvas canvas-sky' },
      { name: 'filaments', className: 'atrak-hero-astral-canvas canvas-filaments' },
      { name: 'stars', className: 'atrak-hero-astral-canvas canvas-stars' }
    ];
    var canvases = {};
    var contexts = {};
    layers.forEach(function (layer) {
      var canvas = document.createElement('canvas');
      canvas.className = layer.className;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.setAttribute('role', 'presentation');
      canvas.dataset.astralLayer = layer.name;
      ambient.insertBefore(canvas, ambient.firstChild);
      canvases[layer.name] = canvas;
      contexts[layer.name] = canvas.getContext('2d', { alpha: true });
    });

    if (!contexts.sky || !contexts.filaments || !contexts.stars) {
      layers.forEach(function (layer) {
        if (canvases[layer.name] && canvases[layer.name].parentNode) {
          canvases[layer.name].parentNode.removeChild(canvases[layer.name]);
        }
      });
      hero.dataset.atrakAstralMounted = 'false';
      return null;
    }

    var width = 1;
    var height = 1;
    var dpr = 1;
    var particles = [];
    var backgroundStars = [];
    var frameId = 0;
    var running = false;
    var visible = true;
    var destroyed = false;
    var lastFrame = 0;
    var resizeObserver = null;
    var intersectionObserver = null;
    var palette = ['#fff8ff', '#ffd0eb', '#e4caff', '#a8e9f2', '#ffe4d2'];
    var pointer = {
      x: 0.5,
      y: 0.5,
      targetX: 0.5,
      targetY: 0.5,
      active: false
    };
    var random = randomGenerator(0xA71A2027);

    function sceneGeometry() {
      var compact = width < 650;
      var cx = compact ? width * 0.5 : width * 0.275;
      var cy = compact ? Math.min(height * 0.29, 230) : height * 0.485;
      var rx = compact ? Math.min(width * 0.47, 265) : Math.min(width * 0.315, 430);
      var ry = compact ? Math.min(height * 0.205, 145) : Math.min(height * 0.405, 238);
      return { x: cx, y: cy, rx: rx, ry: ry, compact: compact };
    }

    function makeParticles() {
      particles = [];
      backgroundStars = [];
      var count = width < 420 ? 320 : (width < 700 ? 500 : (width < 1100 ? 760 : 980));

      for (var i = 0; i < count; i++) {
        var arm = i % 3;
        var radius = 0.035 + Math.pow(random(), 0.84) * 0.96;
        var angle = arm * (Math.PI * 2 / 3) + radius * 5.05 + (random() - 0.5) * (0.17 + radius * 0.19);
        particles.push({
          arm: arm,
          radius: radius,
          angle: angle,
          size: 0.28 + Math.pow(random(), 2.7) * 1.8,
          alpha: 0.22 + random() * 0.68,
          phase: random() * Math.PI * 2,
          speed: 0.3 + random() * 1.15,
          color: palette[Math.floor(random() * palette.length)],
          sparkle: random() > 0.91,
          glow: random() > 0.965,
          depth: 0.25 + random() * 0.75
        });
      }

      var farCount = width < 650 ? 85 : 190;
      for (var j = 0; j < farCount; j++) {
        backgroundStars.push({
          x: random() * width,
          y: random() * height,
          size: 0.25 + random() * 0.85,
          alpha: 0.12 + random() * 0.34,
          phase: random() * Math.PI * 2,
          color: random() > 0.76 ? '#e8d7ff' : '#fff8ff'
        });
      }
    }

    function resize() {
      if (destroyed) return;
      var rect = hero.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(1.45, Math.max(1, window.devicePixelRatio || 1));

      layers.forEach(function (layer) {
        var canvas = canvases[layer.name];
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round(height * dpr));
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        var ctx = contexts[layer.name];
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
      });

      makeParticles();
      draw(performance.now());
    }

    function drawSky(time, geometry) {
      var ctx = contexts.sky;
      ctx.clearRect(0, 0, width, height);

      var center = ctx.createRadialGradient(geometry.x, geometry.y, 0, geometry.x, geometry.y, Math.max(geometry.rx, geometry.ry) * 1.42);
      center.addColorStop(0, 'rgba(246, 187, 255, 0.23)');
      center.addColorStop(0.16, 'rgba(171, 99, 235, 0.19)');
      center.addColorStop(0.42, 'rgba(108, 67, 188, 0.11)');
      center.addColorStop(0.74, 'rgba(58, 50, 111, 0.045)');
      center.addColorStop(1, 'rgba(12, 10, 25, 0)');
      ctx.fillStyle = center;
      ctx.fillRect(0, 0, width, height);

      var secondary = ctx.createRadialGradient(
        geometry.x + geometry.rx * 0.58,
        geometry.y - geometry.ry * 0.46,
        0,
        geometry.x + geometry.rx * 0.58,
        geometry.y - geometry.ry * 0.46,
        geometry.rx * 0.8
      );
      secondary.addColorStop(0, 'rgba(235, 105, 187, 0.105)');
      secondary.addColorStop(0.44, 'rgba(127, 88, 213, 0.055)');
      secondary.addColorStop(1, 'rgba(127, 88, 213, 0)');
      ctx.fillStyle = secondary;
      ctx.fillRect(0, 0, width, height);

      if (pointer.active) {
        var mx = pointer.x * width;
        var my = pointer.y * height;
        var cursorGlow = ctx.createRadialGradient(mx, my, 0, mx, my, Math.min(230, width * 0.24));
        cursorGlow.addColorStop(0, 'rgba(255, 217, 247, 0.12)');
        cursorGlow.addColorStop(0.32, 'rgba(189, 134, 255, 0.065)');
        cursorGlow.addColorStop(1, 'rgba(189, 134, 255, 0)');
        ctx.fillStyle = cursorGlow;
        ctx.fillRect(0, 0, width, height);
      }

      var pulse = 0.5 + Math.sin(time * 0.00042) * 0.5;
      var core = ctx.createRadialGradient(
        geometry.x, geometry.y, 0,
        geometry.x, geometry.y, Math.max(18, geometry.rx * 0.22)
      );
      core.addColorStop(0, 'rgba(255, 255, 255, ' + (0.085 + pulse * 0.035) + ')');
      core.addColorStop(0.18, 'rgba(255, 189, 236, 0.075)');
      core.addColorStop(1, 'rgba(255, 189, 236, 0)');
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, width, height);
    }

    function drawFilaments(time, geometry) {
      var ctx = contexts.filaments;
      ctx.clearRect(0, 0, width, height);
      var drift = time * 0.000012;
      var mx = (pointer.x - 0.5) * 14;
      var my = (pointer.y - 0.5) * 10;

      ctx.save();
      ctx.translate(geometry.x + mx, geometry.y + my);

      for (var arm = 0; arm < 3; arm++) {
        ctx.beginPath();
        for (var step = 0; step <= 128; step++) {
          var t = step / 128;
          var r = 0.025 + t * 0.98;
          var a = arm * (Math.PI * 2 / 3) + r * 5.05 + drift;
          var x = Math.cos(a) * geometry.rx * r;
          var y = Math.sin(a) * geometry.ry * r;
          if (step === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        var filament = ctx.createLinearGradient(-geometry.rx, -geometry.ry, geometry.rx, geometry.ry);
        filament.addColorStop(0, 'rgba(188, 151, 255, 0)');
        filament.addColorStop(0.32, 'rgba(229, 175, 248, 0.14)');
        filament.addColorStop(0.62, 'rgba(255, 197, 232, 0.19)');
        filament.addColorStop(1, 'rgba(163, 146, 255, 0.015)');
        ctx.strokeStyle = filament;
        ctx.lineWidth = arm === 1 ? 0.9 : 0.65;
        ctx.globalAlpha = 0.72;
        ctx.stroke();
      }

      for (var ring = 0; ring < 3; ring++) {
        ctx.beginPath();
        ctx.ellipse(0, 0, geometry.rx * (0.12 + ring * 0.065), geometry.ry * (0.12 + ring * 0.065), drift * 0.6, 0, Math.PI * 2);
        ctx.strokeStyle = ring === 0 ? 'rgba(255,255,255,0.10)' : 'rgba(206,174,255,0.045)';
        ctx.lineWidth = 0.55;
        ctx.setLineDash(ring === 0 ? [1.2, 5.5] : [1, 9]);
        ctx.stroke();
      }

      ctx.restore();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    function drawStars(time, geometry) {
      var ctx = contexts.stars;
      ctx.clearRect(0, 0, width, height);
      var rotation = time * 0.000014;

      backgroundStars.forEach(function (star) {
        var alpha = star.alpha * (0.7 + Math.sin(time * 0.0008 + star.phase) * 0.3);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = star.color;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
        ctx.fill();
      });

      var px = pointer.x * width;
      var py = pointer.y * height;

      particles.forEach(function (particle) {
        var angle = particle.angle + rotation * particle.speed + (pointer.x - 0.5) * 0.055 * particle.depth;
        var r = particle.radius * (1 + Math.sin(time * 0.00031 + particle.phase) * 0.002);
        var x = geometry.x + Math.cos(angle) * geometry.rx * r;
        var y = geometry.y + Math.sin(angle) * geometry.ry * r;

        x += (pointer.x - 0.5) * 18 * particle.depth;
        y += (pointer.y - 0.5) * 13 * particle.depth;

        var dx = px - x;
        var dy = py - y;
        var distance2 = dx * dx + dy * dy;
        var pull = pointer.active ? Math.exp(-distance2 / 14500) * 0.052 : 0;
        x += dx * pull;
        y += dy * pull;

        var twinkle = 0.64 + 0.36 * Math.sin(time * (0.00075 + particle.speed * 0.00024) + particle.phase);
        var alpha = Math.min(1, particle.alpha * twinkle);
        var size = particle.size * (0.82 + twinkle * 0.26);

        ctx.globalAlpha = alpha;
        ctx.fillStyle = particle.color;
        if (particle.glow) {
          ctx.shadowBlur = 10 + size * 5;
          ctx.shadowColor = particle.color;
        }
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        if (particle.sparkle) {
          var glint = size * (2.2 + twinkle);
          ctx.globalAlpha = alpha * 0.6;
          ctx.strokeStyle = particle.color;
          ctx.lineWidth = 0.55;
          ctx.beginPath();
          ctx.moveTo(x - glint, y);
          ctx.lineTo(x + glint, y);
          ctx.moveTo(x, y - glint);
          ctx.lineTo(x, y + glint);
          ctx.stroke();
        }
      });

      var coreGlow = ctx.createRadialGradient(geometry.x, geometry.y, 0, geometry.x, geometry.y, Math.max(10, geometry.rx * 0.13));
      coreGlow.addColorStop(0, 'rgba(255,255,255,0.30)');
      coreGlow.addColorStop(0.2, 'rgba(255,218,246,0.12)');
      coreGlow.addColorStop(1, 'rgba(255,218,246,0)');
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = coreGlow;
      ctx.fillRect(geometry.x - geometry.rx * 0.15, geometry.y - geometry.rx * 0.15, geometry.rx * 0.3, geometry.rx * 0.3);
      ctx.globalAlpha = 1;
    }

    function draw(time) {
      if (destroyed || !width || !height) return;
      pointer.x += (pointer.targetX - pointer.x) * 0.075;
      pointer.y += (pointer.targetY - pointer.y) * 0.075;
      var geometry = sceneGeometry();
      drawSky(time, geometry);
      drawFilaments(time, geometry);
      drawStars(time, geometry);
    }

    function stopLoop() {
      running = false;
      if (frameId) window.cancelAnimationFrame(frameId);
      frameId = 0;
    }

    function loop(time) {
      if (destroyed || !hero.isConnected) {
        destroy();
        return;
      }
      if (!visible || document.visibilityState === 'hidden') {
        stopLoop();
        return;
      }
      if (time - lastFrame >= 1000 / 48) {
        draw(time);
        lastFrame = time;
      }
      frameId = window.requestAnimationFrame(loop);
    }

    function startLoop() {
      if (destroyed || running || !visible || document.visibilityState === 'hidden' || (reducedMotion && reducedMotion.matches)) return;
      running = true;
      lastFrame = 0;
      frameId = window.requestAnimationFrame(loop);
    }

    function onPointerMove(event) {
      if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      var rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.targetX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      pointer.targetY = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
      pointer.active = true;

      var tx = (pointer.targetX - 0.5);
      var ty = (pointer.targetY - 0.5);
      hero.style.setProperty('--astral-rotate-x', (ty * -2.4).toFixed(2) + 'deg');
      hero.style.setProperty('--astral-rotate-y', (tx * 3.2).toFixed(2) + 'deg');
      hero.style.setProperty('--astral-shift-x', (tx * 5).toFixed(1) + 'px');
      hero.style.setProperty('--astral-shift-y', (ty * 4).toFixed(1) + 'px');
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
      hero.style.setProperty('--astral-rotate-x', '0deg');
      hero.style.setProperty('--astral-rotate-y', '0deg');
      hero.style.setProperty('--astral-shift-x', '0px');
      hero.style.setProperty('--astral-shift-y', '0px');
      if (reducedMotion && reducedMotion.matches) {
        pointer.x = 0.5;
        pointer.y = 0.5;
        draw(performance.now());
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') stopLoop();
      else startLoop();
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      stopLoop();
      if (resizeObserver) resizeObserver.disconnect();
      if (intersectionObserver) intersectionObserver.disconnect();
      hero.removeEventListener('pointermove', onPointerMove);
      hero.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', resize);
      layers.forEach(function (layer) {
        var canvas = canvases[layer.name];
        if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
      });
      activeScenes.delete(scene);
    }

    var scene = { hero: hero, destroy: destroy };
    activeScenes.add(scene);

    hero.addEventListener('pointermove', onPointerMove, { passive: true });
    hero.addEventListener('pointerleave', onPointerLeave, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);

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
          if (visible) startLoop();
          else stopLoop();
        });
      }, { threshold: 0.02 });
      intersectionObserver.observe(hero);
    }

    resize();
    startLoop();
    return scene;
  }

  function enhance(hero) {
    if (!hero) return;
    var wrap = hero.querySelector('.atrak-hero-emblem-wrap');
    if (!wrap || !wrap.querySelector('.atrak-hero-emblem img')) return;

    if (hero.dataset.atrakHeroEnhanced !== 'true') {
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

    mountAstralScene(hero);
  }

  function scan(root) {
    var scope = root && root.querySelectorAll ? root : document;
    if (scope.matches && scope.matches('#atrakHero')) enhance(scope);
    scope.querySelectorAll('#atrakHero').forEach(enhance);
  }

  function cleanDetachedScenes() {
    activeScenes.forEach(function (scene) {
      if (!scene.hero.isConnected) scene.destroy();
    });
  }

  function boot() {
    scan(document);
    var host = document.getElementById('mainAppContent') || document.body;
    if (!host || !window.MutationObserver) return;

    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var mutation = mutations[i];
        if (mutation.type !== 'childList') continue;
        mutation.addedNodes.forEach(function (node) {
          if (node.nodeType === 1) scan(node);
        });
      }
      cleanDetachedScenes();
      scan(host);
    });
    observer.observe(host, { childList: true, subtree: true });
    window.addEventListener('pageshow', function () {
      scan(host);
      cleanDetachedScenes();
    }, { passive: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
