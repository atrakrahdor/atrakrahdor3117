(function () {
  'use strict';

  var ROOT_SELECTOR = '.atrak-site-guide';
  var CARD_SELECTOR = [
    '.atrak-guide-toc-card',
    '.atrak-guide-feature-grid > article',
    '.atrak-guide-start-grid > article',
    '.atrak-guide-steps > div'
  ].join(',');
  var bound = new WeakSet();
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
    var rotateY = (x - .5) * 8;
    var rotateX = (.5 - y) * 6;

    card.style.setProperty('--tilt-x', rotateX.toFixed(2) + 'deg');
    card.style.setProperty('--tilt-y', rotateY.toFixed(2) + 'deg');
    card.style.setProperty('--pointer-x', (x * 100).toFixed(1) + '%');
    card.style.setProperty('--pointer-y', (y * 100).toFixed(1) + '%');
    card.setAttribute('data-guide-pointer-active', 'true');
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
    if (!card || bound.has(card)) return;
    bound.add(card);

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