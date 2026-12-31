/* Atrak News — branded image fallback for articles without a cover. */
(function () {
  'use strict';
  var FALLBACK_ART = 'assets/images/atrak-news-fallback.webp';
  var OFFICIAL_LOGO = 'assets/images/atrak-school-logo.webp';
  var scheduled = false;

  function getNewsItems() {
    try {
      if (typeof getAtrakNews !== 'function') return [];
      var items = getAtrakNews();
      if (!Array.isArray(items)) return [];
      return typeof sortAtrakNews === 'function' ? sortAtrakNews(items) : items;
    } catch (error) { return []; }
  }

  function findNewsItem(id, items) {
    var key = String(id || '');
    return items.find(function (item) { return item && String(item.id || '') === key; }) || null;
  }

  function hasOfficialCover(item) {
    var url = String(item && item.image || '').trim();
    if (!url) return false;
    try {
      var legacyDefault = (typeof defaultImages !== 'undefined' && defaultImages)
        ? String(defaultImages.slide1 || '').trim()
        : 'assets/images/learning-gallery-01.webp';
      if (legacyDefault && url === legacyDefault) return false;
    } catch (error) {
      if (url === 'assets/images/learning-gallery-01.webp') return false;
    }
    return true;
  }

  function attachFallback(media) {
    if (!media || media.dataset.atrakNewsFallbackApplied === '1') return;
    var art = media.querySelector('img:not(.atrak-news-fallback-logo)');
    media.classList.add('atrak-news-branded-fallback');
    media.dataset.atrakNewsFallbackApplied = '1';

    if (!art) {
      art = document.createElement('img');
      art.alt = 'تصویر جایگزین اخبار مدرسه اترک';
      art.decoding = 'async';
      media.insertBefore(art, media.firstChild);
    }
    art.removeAttribute('onerror');
    art.classList.add('atrak-news-fallback-art');
    art.src = FALLBACK_ART;
    art.setAttribute('aria-hidden', 'true');

    var logo = document.createElement('img');
    logo.className = 'atrak-news-fallback-logo';
    logo.src = OFFICIAL_LOGO;
    logo.alt = 'نشان مدرسه آموزش از راه دور اترک';
    logo.loading = 'lazy';
    logo.decoding = 'async';
    media.appendChild(logo);
  }

  function watchForBrokenCover(media) {
    var art = media && media.querySelector('img:not(.atrak-news-fallback-logo)');
    if (!art || art.dataset.atrakNewsErrorBound === '1') return;
    art.dataset.atrakNewsErrorBound = '1';
    art.addEventListener('error', function () { attachFallback(media); }, { once: true });
  }

  function processMedia(media, item) {
    if (!media || !item) return;
    if (!hasOfficialCover(item)) attachFallback(media);
    else watchForBrokenCover(media);
  }

  function applyFallbacks() {
    scheduled = false;
    var items = getNewsItems();
    if (!items.length) return;

    document.querySelectorAll('#mainAppContent [data-news-id]').forEach(function (card) {
      var item = findNewsItem(card.getAttribute('data-news-id'), items);
      if (!item) return;
      var media = card.querySelector(
        '.atrak-news-featured-media, .atrak-news-side-thumb-wrap, .atrak-news-archive-media'
      );
      if (media) processMedia(media, item);
    });

    var homeGrid = document.getElementById('atrakHomeNewsTrack');
    if (homeGrid) {
      homeGrid.querySelectorAll('.atrak-home-news-card').forEach(function (card, index) {
        var item = items[index];
        var art = card.querySelector('img:not(.atrak-news-fallback-logo)');
        if (!item || !art) return;

        var media = art.parentElement;
        if (!media || media === card) {
          media = document.createElement('div');
          media.className = 'atrak-home-news-media';
          card.insertBefore(media, art);
          media.appendChild(art);
        } else if (!media.classList.contains('atrak-home-news-media')) {
          var wrapper = document.createElement('div');
          wrapper.className = 'atrak-home-news-media';
          media.insertBefore(wrapper, art);
          wrapper.appendChild(art);
          media = wrapper;
        }
        processMedia(media, item);
      });
    }

    var detailMedia = document.querySelector('#atrakNewsDetailContainer .atrak-news-detail-image-wrap');
    if (detailMedia) {
      var selectedId = '';
      try {
        selectedId = typeof atrakSelectedNewsId !== 'undefined' ? String(atrakSelectedNewsId || '') : '';
      } catch (error) {}
      var selectedItem = findNewsItem(selectedId, items);
      if (selectedItem) processMedia(detailMedia, selectedItem);
    }
  }

  function scheduleApply() {
    if (scheduled) return;
    scheduled = true;
    window.requestAnimationFrame(applyFallbacks);
  }

  function init() {
    applyFallbacks();
    var root = document.getElementById('mainAppContent') || document.body;
    if (root && typeof MutationObserver !== 'undefined') {
      var observer = new MutationObserver(scheduleApply);
      observer.observe(root, { childList: true, subtree: true });
    }
    window.addEventListener('atrak:news-loaded', scheduleApply);
    window.addEventListener('atrak:news-saved', scheduleApply);
    window.setTimeout(scheduleApply, 250);
    window.setTimeout(scheduleApply, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();