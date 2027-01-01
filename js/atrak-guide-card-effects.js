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
      '<defs>' +
        '<filter id="atrakGuideAccentGlow" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB">' +
          '<feGaussianBlur in="SourceAlpha" stdDeviation="2.4" result="softBlur"/>' +
          '<feFlood flood-color="#cf58a8" flood-opacity=".22" result="glowColor"/>' +
          '<feComposite in="glowColor" in2="softBlur" operator="in" result="softGlow"/>' +
          '<feMerge><feMergeNode in="softGlow"/><feMergeNode in="SourceGraphic"/></feMerge>' +
        '</filter>' +
      '</defs>';
    document.body.appendChild(svg);
    svgFilterInstalled = true;
  }

  function resetTilt(card) {
    card.style.setProperty('--tilt-x', '0deg');
    card.style.setProperty('--tilt-y', '0deg');
    card.style.setProperty('--pointer-x', '50%');
    card.style.setProperty('--pointer-y', '50%');
    card.removeAttribute('data-guide-pointer-active');
  }

  function updateTilt(card, event) {
    if (!motionAllowed() || !finePointer || !finePointer.matches) return;
    var rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    var y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    card.style.setProperty('--tilt-y', ((x - .5) * 8).toFixed(2) + 'deg');
    card.style.setProperty('--tilt-x', ((.5 - y) * 6).toFixed(2) + 'deg');
    card.style.setProperty('--pointer-x', (x * 100).toFixed(1) + '%');
    card.style.setProperty('--pointer-y', (y * 100).toFixed(1) + '%');
    card.setAttribute('data-guide-pointer-active', 'true');
  }

  function createParticle(layer, x, y, index) {
    if (!layer || !motionAllowed()) return;
    var existing = layer.querySelectorAll('.atrak-guide-particle');
    if (existing.length >= 15) existing[0].remove();

    var particle = document.createElement('span');
    particle.className = 'atrak-guide-particle';
    particle.setAttribute('aria-hidden', 'true');
    particle.textContent = ['✦', '✧', '·', '＋'][Math.floor(Math.random() * 4)];
    particle.style.left = Math.round(x) + 'px';
    particle.style.top = Math.round(y) + 'px';
    particle.style.setProperty('--spark-drift', Math.round((Math.random() - .5) * 54) + 'px');
    particle.style.setProperty('--spark-fall', Math.round(28 + Math.random() * 58) + 'px');
    particle.style.setProperty('--spark-duration', (1.05 + Math.random() * .8).toFixed(2) + 's');
    particle.style.setProperty('--spark-size', (9 + Math.random() * 8).toFixed(1) + 'px');
    particle.style.setProperty('--spark-delay', (index ? index * 24 : 0) + 'ms');
    particle.style.setProperty('--spark-hue', Math.random() > .5 ? '330' : '268');
    layer.appendChild(particle);

    particle.addEventListener('animationend', function () {
      particle.remove();
    }, { once: true });
    window.setTimeout(function () {
      if (particle.isConnected) particle.remove();
    }, 2300);
  }

  function bindInteractivePanel(panel) {
    if (!panel || boundPanels.has(panel)) return;
    boundPanels.add(panel);

    var layer = document.createElement('div');
    layer.className = 'atrak-guide-particle-layer';
    layer.setAttribute('aria-hidden', 'true');
    panel.insertBefore(layer, panel.firstChild);

    var header = panel.querySelector('.atrak-guide-toc-header');
    var grid = panel.querySelector('.atrak-guide-toc-grid');
    if (header) {
      header.style.position = 'relative';
      header.style.zIndex = '1';
    }
    if (grid) {
      grid.style.position = 'relative';
      grid.style.zIndex = '1';
    }

    var lastParticle = null;
    var pendingPoint = null;
    var frame = 0;
    var touchTimer = 0;

    function updatePanelPoint(clientX, clientY, shouldSpark) {
      var rect = panel.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var x = Math.max(0, Math.min(rect.width, clientX - rect.left));
      var y = Math.max(0, Math.min(rect.height, clientY - rect.top));
      panel.style.setProperty('--panel-x', (x / rect.width * 100).toFixed(2) + '%');
      panel.style.setProperty('--panel-y', (y / rect.height * 100).toFixed(2) + '%');
      panel.classList.add('is-pointer-active');

      if (shouldSpark) {
        var farEnough = !lastParticle ||
          Math.pow(x - lastParticle.x, 2) + Math.pow(y - lastParticle.y, 2) > 58 * 58;
        if (farEnough) {
          createParticle(layer, x, y, 0);
          lastParticle = { x: x, y: y };
        }
      }
    }

    if (finePointer && finePointer.matches && motionAllowed()) {
      panel.addEventListener('pointermove', function (event) {
        if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
        pendingPoint = { x: event.clientX, y: event.clientY };
        if (frame) return;
        frame = window.requestAnimationFrame(function () {
          frame = 0;
          if (pendingPoint) {
            updatePanelPoint(pendingPoint.x, pendingPoint.y, true);
            pendingPoint = null;
          }
        });
      }, { passive: true });

      panel.addEventListener('pointerleave', function () {
        panel.classList.remove('is-pointer-active');
        panel.style.setProperty('--panel-x', '50%');
        panel.style.setProperty('--panel-y', '25%');
        lastParticle = null;
      }, { passive: true });
    }

    panel.addEventListener('pointerdown', function (event) {
      if (event.pointerType === 'mouse' || !motionAllowed()) return;
      updatePanelPoint(event.clientX, event.clientY, false);
      var rect = panel.getBoundingClientRect();
      var x = event.clientX - rect.left;
      var y = event.clientY - rect.top;
      for (var i = 0; i < 4; i++) {
        createParticle(layer, x + (Math.random() - .5) * 34, y + (Math.random() - .5) * 18, i);
      }
      panel.classList.add('is-touch-active');
      window.clearTimeout(touchTimer);
      touchTimer = window.setTimeout(function () {
        panel.classList.remove('is-touch-active');
        panel.classList.remove('is-pointer-active');
        panel.style.setProperty('--panel-x', '50%');
        panel.style.setProperty('--panel-y', '25%');
      }, 1150);
    }, { passive: true });
  }

  function scrollToTarget(card, target) {
    target.classList.add('is-guide-target');
    try {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      target.scrollIntoView(true);
    }
    window.setTimeout(function () {
      target.classList.remove('is-guide-target');
    }, 1300);
  }

  function navigate(card, heading) {
    if (!card || !heading) return;
    var target = heading.closest('.atrak-guide-section, .atrak-guide-start') || heading;
    if (!motionAllowed() || typeof document.startViewTransition !== 'function') {
      scrollToTarget(card, target);
      return;
    }

    var transition;
    try {
      card.style.viewTransitionName = 'atrak-guide-nav-source';
      transition = document.startViewTransition(function () {
        card.style.viewTransitionName = 'none';
        target.style.viewTransitionName = 'atrak-guide-nav-target';
        target.classList.add('is-guide-target');
        target.scrollIntoView({ behavior: 'instant', block: 'start' });
      });
    } catch (error) {
      card.style.removeProperty('view-transition-name');
      scrollToTarget(card, target);
      return;
    }

    transition.finished.then(function () {
      card.style.removeProperty('view-transition-name');
      target.style.removeProperty('view-transition-name');
      window.setTimeout(function () {
        target.classList.remove('is-guide-target');
      }, 850);
    }).catch(function () {
      card.style.removeProperty('view-transition-name');
      target.style.removeProperty('view-transition-name');
      target.classList.remove('is-guide-target');
    });
  }

  function bindCard(card) {
    if (!card || boundCards.has(card)) return;
    boundCards.add(card);
    if (finePointer && finePointer.matches && motionAllowed()) {
      card.addEventListener('pointermove', function (event) {
        if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
        updateTilt(card, event);
      }, { passive: true });
      card.addEventListener('pointerleave', function () {
        resetTilt(card);
      }, { passive: true });
      card.addEventListener('pointercancel', function () {
        resetTilt(card);
      }, { passive: true });
    }
  }

  function scan(root) {
    if (!root) return;
    root.querySelectorAll(CARD_SELECTOR).forEach(bindCard);
    root.querySelectorAll('.atrak-guide-toc').forEach(bindInteractivePanel);
  }

  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    window.requestAnimationFrame(function () {
      scanQueued = false;
      document.querySelectorAll(ROOT_SELECTOR).forEach(scan);
    });
  }

  function init() {
    installSvgFilter();
    document.querySelectorAll(ROOT_SELECTOR).forEach(scan);

    var host = document.getElementById('mainAppContent');
    if (host && 'MutationObserver' in window) {
      var observer = new MutationObserver(function () {
        scheduleScan();
      });
      observer.observe(host, { childList: true, subtree: true });
    }

    if (reducedMotion && typeof reducedMotion.addEventListener === 'function') {
      reducedMotion.addEventListener('change', function (event) {
        if (event.matches) {
          document.querySelectorAll(ROOT_SELECTOR + ' ' + CARD_SELECTOR).forEach(resetTilt);
          document.querySelectorAll(ROOT_SELECTOR + ' .atrak-guide-particle-layer').forEach(function (layer) {
            layer.replaceChildren();
          });
        }
      });
    }

    if (finePointer && typeof finePointer.addEventListener === 'function') {
      finePointer.addEventListener('change', scheduleScan);
    }

    window.AtrakGuideEffects = {
      navigate: navigate,
      refresh: scheduleScan
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
