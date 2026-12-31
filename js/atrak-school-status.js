(function () {
  'use strict';

  var TABLE = 'atrak_school_status';
  var ROOT_ID = 'atrakSchoolStatusRoot';
  var MENU_ID = 'atrakSchoolStatusMenu';
  var state = {
    status: 'unknown',
    updatedAt: null,
    loaded: false,
    failed: false,
    saving: false,
    admin: false,
    menuOpen: false,
    feedback: ''
  };
  var root = null;
  var menu = null;
  var client = null;
  var loadInFlight = false;

  function config() {
    var url = '';
    var key = '';
    try { if (typeof SUPABASE_URL !== 'undefined') url = String(SUPABASE_URL || ''); } catch (e) {}
    try { if (typeof SUPABASE_ANON_KEY !== 'undefined') key = String(SUPABASE_ANON_KEY || ''); } catch (e) {}
    return { url: url.replace(/\/$/, ''), key: key };
  }

  function isAdmin() {
    try {
      return typeof window.atrakIsAdminNow === 'function' &&
        window.atrakIsAdminNow() === true;
    } catch (e) { return false; }
  }

  function dateLabel(value) {
    if (!value) return 'زمان آخرین تغییر ثبت نشده است';
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'زمان آخرین تغییر ثبت نشده است';
    try {
      return 'آخرین تغییر: ' + new Intl.DateTimeFormat('fa-IR', {
        dateStyle: 'medium',
        timeStyle: 'short'
      }).format(date);
    } catch (e) {
      return 'آخرین تغییر: ' + date.toLocaleString('fa-IR');
    }
  }

  function build() {
    if (root) return root;

    root = document.createElement('div');
    root.id = ROOT_ID;
    root.className = 'atrak-school-status';
    root.innerHTML =
      '<button type="button" class="atrak-school-status-trigger is-unknown" id="atrakSchoolStatusTrigger" aria-haspopup="true" aria-expanded="false" title="وضعیت اعلام‌شدهٔ مدرسه">' +
        '<span class="atrak-school-status-dot" aria-hidden="true"></span>' +
        '<span id="atrakSchoolStatusTriggerText">وضعیت مدرسه</span>' +
      '</button>';

    menu = document.createElement('div');
    menu.id = MENU_ID;
    menu.className = 'atrak-school-status-menu';
    menu.hidden = true;
    menu.setAttribute('role', 'group');
    menu.setAttribute('aria-label', 'تغییر وضعیت مدرسه');
    menu.innerHTML =
      '<div class="atrak-school-status-menu-title">تغییر وضعیت مدرسه</div>' +
      '<button type="button" class="atrak-school-status-option is-open" data-school-status="open">مدرسه باز است</button>' +
      '<button type="button" class="atrak-school-status-option is-closed" data-school-status="closed">مدرسه تعطیل است</button>' +
      '<div class="atrak-school-status-feedback" id="atrakSchoolStatusFeedback" aria-live="polite"></div>';

    root.addEventListener('click', function (event) {
      var trigger = event.target.closest('#atrakSchoolStatusTrigger');
      if (!trigger || !state.admin) return;
      state.menuOpen = !state.menuOpen;
      render();
    });

    document.addEventListener('click', function (event) {
      var option = event.target.closest('[data-school-status]');
      if (option && menu && menu.contains(option)) {
        var nextStatus = option.getAttribute('data-school-status');
        if (nextStatus === 'open' || nextStatus === 'closed') saveStatus(nextStatus);
        return;
      }

      if (root && root.contains(event.target)) return;
      if (menu && menu.contains(event.target)) return;
      closeMenu();
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && state.menuOpen) {
        closeMenu();
        var trigger = root && root.querySelector('#atrakSchoolStatusTrigger');
        if (trigger) trigger.focus();
      }
    });

    var headerSlot = document.querySelector('.top-navbar .nav-right');
    if (headerSlot) headerSlot.appendChild(root);
    else {
      var header = document.querySelector('.top-navbar');
      if (header) header.appendChild(root);
      else document.body.appendChild(root);
    }

    // The menu is portalled to body so header/page-navigation stacking contexts
    // cannot cover it on mobile or desktop.
    document.body.appendChild(menu);
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);

    return root;
  }

  function closeMenu() {
    if (!state.menuOpen && (!menu || menu.hidden)) return;
    state.menuOpen = false;
    render();
  }

  function positionMenu() {
    if (!menu || menu.hidden || !state.menuOpen) return;
    var trigger = root && root.querySelector('#atrakSchoolStatusTrigger');
    if (!trigger) return;

    var rect = trigger.getBoundingClientRect();
    var viewportWidth = Math.max(document.documentElement.clientWidth || 0, window.innerWidth || 0);
    var viewportHeight = Math.max(document.documentElement.clientHeight || 0, window.innerHeight || 0);
    var margin = 8;
    var width = Math.min(menu.offsetWidth || 218, Math.max(180, viewportWidth - margin * 2));
    var height = menu.offsetHeight || 120;

    // Align the popup's right edge with the trigger, then clamp it to the viewport.
    var left = rect.right - width;
    left = Math.max(margin, Math.min(left, viewportWidth - width - margin));

    var top = rect.bottom + 8;
    if (top + height > viewportHeight - margin) {
      top = rect.top - height - 8;
    }
    top = Math.max(margin, Math.min(top, viewportHeight - height - margin));

    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';
  }

  function render() {
    if (!root || !menu) return;
    var trigger = root.querySelector('#atrakSchoolStatusTrigger');
    var triggerText = root.querySelector('#atrakSchoolStatusTriggerText');
    var feedback = menu.querySelector('#atrakSchoolStatusFeedback');

    var labels = {
      open: { text: 'مدرسه باز است', cls: 'is-open' },
      closed: { text: 'مدرسه تعطیل است', cls: 'is-closed' },
      unknown: {
        text: state.failed ? 'وضعیت نامشخص' : 'وضعیت اعلام‌نشده',
        cls: 'is-unknown'
      }
    };
    var info = labels[state.status] || labels.unknown;

    trigger.className = 'atrak-school-status-trigger ' + info.cls;
    triggerText.textContent = state.loaded || state.failed ? info.text : 'در حال بررسی…';
    trigger.title = dateLabel(state.updatedAt);
    trigger.setAttribute('aria-label', info.text + (state.updatedAt ? '؛ ' + dateLabel(state.updatedAt) : ''));
    trigger.setAttribute('aria-expanded', state.admin && state.menuOpen ? 'true' : 'false');

    menu.hidden = !state.admin || !state.menuOpen;
    feedback.textContent = state.feedback || '';

    menu.querySelectorAll('[data-school-status]').forEach(function (button) {
      var current = button.getAttribute('data-school-status');
      button.disabled = state.saving;
      button.classList.toggle('is-current', current === state.status);
      button.textContent = state.saving
        ? 'در حال ثبت…'
        : (current === 'open' ? 'مدرسه باز است' : 'مدرسه تعطیل است');
    });

    if (!menu.hidden) {
      // Wait until the browser has applied the visible state before measuring.
      window.requestAnimationFrame(positionMenu);
    }
  }

  async function loadStatus() {
    if (loadInFlight) return;
    var cfg = config();
    if (!cfg.url || !cfg.key) {
      state.failed = true;
      state.loaded = true;
      render();
      return;
    }

    loadInFlight = true;
    try {
      var response = await fetch(
        cfg.url + '/rest/v1/' + TABLE + '?id=eq.main&select=status,updated_at&limit=1',
        {
          method: 'GET',
          headers: { apikey: cfg.key, Accept: 'application/json' },
          cache: 'no-store'
        }
      );
      if (!response.ok) throw new Error('status ' + response.status);
      var rows = await response.json();
      if (!Array.isArray(rows) || !rows.length) {
        state.status = 'unknown';
        state.updatedAt = null;
      } else {
        state.status = ['open', 'closed'].indexOf(rows[0].status) >= 0 ? rows[0].status : 'unknown';
        state.updatedAt = rows[0].updated_at || null;
      }
      state.failed = false;
      state.loaded = true;
    } catch (error) {
      state.failed = true;
      state.loaded = true;
      console.warn('دریافت وضعیت مدرسه اترک ناموفق بود:', error);
    } finally {
      loadInFlight = false;
      render();
    }
  }

  async function saveStatus(nextStatus) {
    if (!isAdmin() || state.saving) return;
    var cfg = config();
    if (!cfg.url || !cfg.key) {
      state.feedback = 'اتصال سامانه در دسترس نیست.';
      render();
      return;
    }
    if (typeof window.getSupabaseWriteHeaders !== 'function') {
      state.feedback = 'نشست امن مدیریت پیدا نشد؛ دوباره وارد مدیریت شوید.';
      render();
      return;
    }

    state.saving = true;
    state.feedback = 'در حال ثبت وضعیت…';
    render();

    try {
      var headers = window.getSupabaseWriteHeaders() || {};
      if (!headers.Authorization) throw new Error('نشست مدیریت معتبر نیست؛ دوباره وارد حساب مدیریت شوید.');
      headers.apikey = cfg.key;
      headers['Content-Type'] = 'application/json';
      headers.Prefer = 'return=representation';

      var response = await fetch(
        cfg.url + '/rest/v1/' + TABLE + '?id=eq.main',
        {
          method: 'PATCH',
          headers: headers,
          body: JSON.stringify({ status: nextStatus }),
          cache: 'no-store'
        }
      );
      var raw = await response.text();
      if (!response.ok) {
        var detail = raw;
        try {
          var parsed = JSON.parse(raw);
          detail = parsed.message || parsed.details || parsed.hint || parsed.code || raw;
        } catch (e) {}
        throw new Error('ثبت وضعیت انجام نشد (' + response.status + '): ' + detail);
      }

      var rows = [];
      try { rows = raw ? JSON.parse(raw) : []; } catch (e) {}
      if (!Array.isArray(rows) || !rows.length) {
        await loadStatus();
        if (state.status !== nextStatus) throw new Error('سرور تغییر وضعیت را تأیید نکرد.');
      } else {
        state.status = rows[0].status || nextStatus;
        state.updatedAt = rows[0].updated_at || null;
        state.loaded = true;
        state.failed = false;
      }
      state.feedback = 'وضعیت برای همهٔ بازدیدکنندگان ثبت شد.';
      state.menuOpen = false;
    } catch (error) {
      state.feedback = error && error.message ? error.message : 'ثبت وضعیت با خطا روبه‌رو شد.';
      console.error('ثبت وضعیت مدرسه اترک ناموفق بود:', error);
    } finally {
      state.saving = false;
      render();
    }
  }

  function syncAdminMode() {
    var current = isAdmin();
    if (current !== state.admin) {
      state.admin = current;
      if (!current) state.menuOpen = false;
      render();
    }
  }

  function wrapAdminToggle() {
    if (typeof window.toggleAdmin !== 'function' || window.toggleAdmin.__atrakSchoolStatusWrapped) return;
    var original = window.toggleAdmin;
    var wrapped = function () {
      var result = original.apply(this, arguments);
      window.setTimeout(syncAdminMode, 0);
      return result;
    };
    wrapped.__atrakSchoolStatusWrapped = true;
    window.toggleAdmin = wrapped;
  }

  function startRealtime() {
    var cfg = config();
    if (!window.supabase || typeof window.supabase.createClient !== 'function' || !cfg.url || !cfg.key) return;
    try {
      client = window.supabase.createClient(cfg.url, cfg.key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });
      client.channel('atrak-school-status-live')
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: TABLE,
          filter: 'id=eq.main'
        }, function () {
          loadStatus();
        })
        .subscribe();
    } catch (error) {
      console.warn('Realtime وضعیت مدرسه فعال نشد:', error);
    }
  }

  function init() {
    if (document.getElementById(ROOT_ID)) return;
    build();
    state.admin = isAdmin();
    render();
    loadStatus();
    startRealtime();
    wrapAdminToggle();

    window.setInterval(function () {
      wrapAdminToggle();
      syncAdminMode();
      if (document.visibilityState !== 'hidden') loadStatus();
    }, 60000);

    window.setInterval(function () {
      syncAdminMode();
    }, 1200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  window.atrakSchoolStatus = {
    refresh: loadStatus,
    set: saveStatus,
    getState: function () {
      return {
        status: state.status,
        updatedAt: state.updatedAt,
        admin: state.admin,
        loaded: state.loaded,
        failed: state.failed
      };
    }
  };
})();
