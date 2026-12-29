/*
 * Atrak theme controller — circular reveal transition.
 * Preserves the original round reveal from the clicked theme button and keeps
 * the main site and external student dashboard on the same saved theme.
 */
(function () {
  'use strict';

  var DURATION = 1480;
  var RUNNING_CLASS = 'atrak-theme-toggle-running';
  var REVEAL_CLASS = 'atrak-theme-reveal-active';
  var ICON_NAME = 'atrak-theme-toggle-icon';
  var cleanupTimer = null;

  function currentTheme() {
    var bodyTheme = document.body && document.body.getAttribute('data-theme');
    var rootTheme = document.documentElement && document.documentElement.getAttribute('data-theme');
    if (bodyTheme === 'dark' || bodyTheme === 'light') return bodyTheme;
    if (rootTheme === 'dark' || rootTheme === 'light') return rootTheme;
    try {
      if (typeof state !== 'undefined' && state && (state.theme === 'dark' || state.theme === 'light')) {
        return state.theme;
      }
      return localStorage.getItem('atrak_theme') === 'dark' ? 'dark' : 'light';
    } catch (error) {
      return 'light';
    }
  }

  function applyAndSave(theme) {
    theme = theme === 'dark' ? 'dark' : 'light';
    try { localStorage.setItem('atrak_theme', theme); } catch (error) {}

    try {
      if (typeof state !== 'undefined' && state) state.theme = theme;
      if (typeof window.applyTheme === 'function') window.applyTheme(theme);
    } catch (error) {
      console.warn('Atrak applyTheme fallback was used.', error);
    }

    var root = document.documentElement;
    if (root) {
      root.setAttribute('data-theme', theme);
      root.style.colorScheme = theme;
    }
    if (document.body) {
      document.body.setAttribute('data-theme', theme);
      document.body.style.colorScheme = theme;
    }

    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#160b20' : '#f9e8f1');

    document.querySelectorAll('.atrak-ext-topbar-theme').forEach(function (button) {
      var svg = button.querySelector('svg');
      if (svg) {
        svg.innerHTML = theme === 'dark'
          ? '<path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.7 8.7 0 1 0 20.5 14.2Z"></path>'
          : '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"></path>';
      }
      button.setAttribute('aria-label', theme === 'dark' ? 'تغییر به پوسته روشن' : 'تغییر به پوسته تاریک');
      button.setAttribute('title', theme === 'dark' ? 'تغییر به پوسته روشن' : 'تغییر به پوسته تاریک');
    });

    try {
      if (typeof state !== 'undefined' && state && state.isAdmin === true &&
          typeof syncStateToCloud === 'function') {
        syncStateToCloud();
      }
    } catch (error) {}
  }

  function findButton(event) {
    var target = event && event.currentTarget;
    if (target && target.matches && target.matches(
      '#themeToggleBtn,.theme-toggle-btn,#compactThemeToggleBtn,.compact-theme-toggle,.atrak-ext-topbar-theme,[data-theme-toggle],[data-ext-action="theme-toggle"]'
    )) return target;

    target = event && event.target;
    if (target && target.closest) {
      return target.closest(
        '#themeToggleBtn,.theme-toggle-btn,#compactThemeToggleBtn,.compact-theme-toggle,.atrak-ext-topbar-theme,[data-theme-toggle],[data-ext-action="theme-toggle"]'
      );
    }
    return null;
  }

  function setRevealOrigin(button) {
    var root = document.documentElement;
    var x = window.innerWidth / 2;
    var y = window.innerHeight / 2;

    if (button && button.getBoundingClientRect) {
      var rect = button.getBoundingClientRect();
      x = rect.left + rect.width / 2;
      y = rect.top + rect.height / 2;
    }

    var width = Math.max(1, window.innerWidth);
    var height = Math.max(1, window.innerHeight);
    var farX = Math.max(x, width - x);
    var farY = Math.max(y, height - y);
    var radius = Math.ceil(Math.sqrt(farX * farX + farY * farY) + 32);

    root.style.setProperty('--atrak-theme-reveal-x', x + 'px');
    root.style.setProperty('--atrak-theme-reveal-y', y + 'px');
    root.style.setProperty('--atrak-theme-reveal-radius', radius + 'px');
    root.style.setProperty('--atrak-theme-reveal-settle', (radius - 10) + 'px');
    root.style.setProperty('--atrak-theme-reveal-over', (radius + 12) + 'px');
  }

  function cleanup(button, svg, originalName) {
    var root = document.documentElement;
    if (root) {
      root.classList.remove(REVEAL_CLASS);
      root.style.removeProperty('--atrak-theme-reveal-x');
      root.style.removeProperty('--atrak-theme-reveal-y');
      root.style.removeProperty('--atrak-theme-reveal-radius');
      root.style.removeProperty('--atrak-theme-reveal-settle');
      root.style.removeProperty('--atrak-theme-reveal-over');
    }
    if (button) button.classList.remove(RUNNING_CLASS);
    if (svg) {
      svg.style.viewTransitionName = originalName || '';
      svg.classList.remove('atrak-theme-icon-live-morph');
    }
    if (cleanupTimer) {
      window.clearTimeout(cleanupTimer);
      cleanupTimer = null;
    }
  }

  window.toggleTheme = function toggleAtrakTheme(event) {
    var button = findButton(event);
    if (button && button.classList.contains(RUNNING_CLASS)) return false;

    var nextTheme = currentTheme() === 'dark' ? 'light' : 'dark';
    var root = document.documentElement;
    var svg = button && button.querySelector ? button.querySelector('svg') : null;
    var originalName = svg ? svg.style.viewTransitionName : '';

    if (button) button.classList.add(RUNNING_CLASS);

    var canReveal = !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      root && typeof document.startViewTransition === 'function';

    if (canReveal) {
      setRevealOrigin(button);
      root.classList.add(REVEAL_CLASS);
      if (svg) svg.style.viewTransitionName = ICON_NAME;

      try {
        var transition = document.startViewTransition(function () {
          applyAndSave(nextTheme);
        });

        transition.finished.then(function () {
          cleanup(button, svg, originalName);
        }).catch(function () {
          cleanup(button, svg, originalName);
        });

        return false;
      } catch (error) {
        console.warn('Atrak circular theme reveal fallback was used.', error);
        cleanup(button, svg, originalName);
      }
    }

    applyAndSave(nextTheme);
    if (svg && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      svg.classList.remove('atrak-theme-icon-live-morph');
      void svg.getBoundingClientRect();
      svg.classList.add('atrak-theme-icon-live-morph');
    }
    cleanupTimer = window.setTimeout(function () {
      cleanup(button, svg, originalName);
    }, DURATION);
    return false;
  };

  /* Apply the saved theme without animating the initial page paint. */
  try {
    var initial = currentTheme();
    if (document.documentElement) document.documentElement.style.colorScheme = initial;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', initial === 'dark' ? '#160b20' : '#f9e8f1');
  } catch (error) {}
})();
