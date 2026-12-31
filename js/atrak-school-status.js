(function () {
  'use strict';

  var TABLE = 'atrak_school_status';
  var ROOT_ID = 'atrakSchoolStatusRoot';
  var state = {
    status: 'unknown',
    updatedAt: null,
    loaded: false,
    failed: false,
    saving: false,
    admin: false,
    feedback: ''
  };
  var root = null;
  var client = null;
  var pollTimer = null;
  var adminTimer = null;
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

  function safeText(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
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
    root = document.createElement('section');
    root.id = ROOT_ID;
    root.setAttribute('aria-label', 'وضعیت باز یا تعطیل بودن مدرسه');
    root.innerHTML =
      '<div class="atrak-school-status-card">' +
        '<div class="atrak-school-status-head">' +
          '<div class="atrak-school-status-copy">' +
            '<span class="atrak-school-status-emblem" aria-hidden="true">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
                '<path d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6"/>' +
                '<path d="M9 10h.01M15 10h.01M12 8v.01"/>' +
              '</svg>' +
            '</span>' +
            '<div>' +
              '<p class="atrak-school-status-eyebrow">اطلاعیهٔ رسمی مدرسه اترک</p>' +
              '<h2 class="atrak-school-status-title" id="atrakSchoolStatusTitle">در حال دریافت وضعیت مدرسه…</h2>' +
              '<p class="atrak-school-status-description" id="atrakSchoolStatusDescription">وضعیت فعالیت مدرسه توسط مدیریت اعلام می‌شود.</p>' +
            '</div>' +
          '</div>' +
          '<div class="atrak-school-status-badge is-unknown" id="atrakSchoolStatusBadge" role="status" aria-live="polite">' +
            '<span class="atrak-school-status-dot"></span><span id="atrakSchoolStatusBadgeText">در حال بررسی</span>' +
          '</div>' +
        '</div>' +
        '<div class="atrak-school-status-admin" id="atrakSchoolStatusAdmin" hidden>' +
          '<div class="atrak-school-status-admin-copy">' +
            '<strong>مدیریت وضعیت مدرسه</strong>' +
            '<small>با انتخاب هر دکمه، وضعیت برای همهٔ بازدیدکنندگان به‌روزرسانی می‌شود.</small>' +
          '</div>' +
          '<div class="atrak-school-status-actions">' +
            '<button type="button" class="atrak-school-status-action is-open" data-school-status="open">مدرسه باز است</button>' +
            '<button type="button" class="atrak-school-status-action is-closed" data-school-status="closed">مدرسه تعطیل است</button>' +
          '</div>' +
          '<div class="atrak-school-status-feedback" id="atrakSchoolStatusFeedback" aria-live="polite"></div>' +
        '</div>' +
        '<div class="atrak-school-status-foot">' +
          '<span>وضعیت اعلام‌شده از سوی مدیریت مدرسه</span>' +
          '<span id="atrakSchoolStatusUpdated">زمان آخرین تغییر ثبت نشده است</span>' +
        '</div>' +
      '</div>';

    root.addEventListener('click', function (event) {
      var button = event.target.closest('[data-school-status]');
      if (!button) return;
      var nextStatus = button.getAttribute('data-school-status');
      if (nextStatus === 'open' || nextStatus === 'closed') {
        saveStatus(nextStatus);
      }
    });

    var main = document.getElementById('mainAppContent');
    if (main && main.parentNode) main.parentNode.insertBefore(root, main);
    else document.body.appendChild(root);

    return root;
  }

  function render() {
    if (!root) return;
    var title = root.querySelector('#atrakSchoolStatusTitle');
    var description = root.querySelector('#atrakSchoolStatusDescription');
    var badge = root.querySelector('#atrakSchoolStatusBadge');
    var badgeText = root.querySelector('#atrakSchoolStatusBadgeText');
    var updated = root.querySelector('#atrakSchoolStatusUpdated');
    var adminPanel = root.querySelector('#atrakSchoolStatusAdmin');
    var feedback = root.querySelector('#atrakSchoolStatusFeedback');

    var info = {
      open: {
        title: 'مدرسه باز است',
        badge: 'باز است',
        desc: 'مدرسه طبق آخرین اعلام مدیریت، آمادهٔ مراجعهٔ حضوری است.',
        cls: 'is-open'
      },
      closed: {
        title: 'مدرسه تعطیل است',
        badge: 'تعطیل است',
        desc: 'طبق آخرین اعلام مدیریت، مدرسه در حال حاضر تعطیل است.',
        cls: 'is-closed'
      },
      unknown: {
        title: state.failed ? 'وضعیت مدرسه دریافت نشد' : 'وضعیت مدرسه هنوز اعلام نشده است',
        badge: state.failed ? 'اتصال ناموفق' : 'اعلام‌نشده',
        desc: state.failed
          ? 'برای مشاهدهٔ وضعیت دقیق، اتصال اینترنت را بررسی و صفحه را دوباره بارگذاری کنید.'
          : 'به‌محض ثبت وضعیت توسط مدیریت، همین‌جا برای همه نمایش داده می‌شود.',
        cls: 'is-unknown'
      }
    }[state.status] || {
      title: 'وضعیت مدرسه هنوز اعلام نشده است',
      badge: 'اعلام‌نشده',
      desc: 'به‌محض ثبت وضعیت توسط مدیریت، همین‌جا برای همه نمایش داده می‌شود.',
      cls: 'is-unknown'
    };

    title.textContent = state.loaded || state.failed ? info.title : 'در حال دریافت وضعیت مدرسه…';
    description.textContent = info.desc;
    badge.className = 'atrak-school-status-badge ' + info.cls;
    badgeText.textContent = state.loaded || state.failed ? info.badge : 'در حال بررسی';
    updated.textContent = dateLabel(state.updatedAt);
    adminPanel.hidden = !state.admin;
    feedback.textContent = state.feedback || '';
    root.querySelectorAll('[data-school-status]').forEach(function (button) {
      var current = button.getAttribute('data-school-status');
      button.disabled = state.saving;
      button.classList.toggle('is-current', current === state.status);
      if (state.saving) button.textContent = current === 'open' ? 'در حال ثبت…' : 'در حال ثبت…';
      else button.textContent = current === 'open' ? 'مدرسه باز است' : 'مدرسه تعطیل است';
    });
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
      state.feedback = 'تنظیمات اتصال سامانه در دسترس نیست.';
      render();
      return;
    }
    if (typeof window.getSupabaseWriteHeaders !== 'function') {
      state.feedback = 'نشست امن مدیریت پیدا نشد؛ دوباره وارد مدیریت شوید.';
      render();
      return;
    }

    state.saving = true;
    state.feedback = 'در حال ثبت وضعیت برای همهٔ دانش‌آموزان…';
    render();

    try {
      var headers = window.getSupabaseWriteHeaders() || {};
      headers.apikey = cfg.key;
      headers.Authorization = headers.Authorization || '';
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
      if (Array.isArray(rows) && rows[0]) {
        state.status = rows[0].status || nextStatus;
        state.updatedAt = rows[0].updated_at || null;
      } else {
        state.status = nextStatus;
        await loadStatus();
      }
      state.failed = false;
      state.loaded = true;
      state.feedback = nextStatus === 'open'
        ? 'وضعیت «مدرسه باز است» برای همه ثبت شد.'
        : 'وضعیت «مدرسه تعطیل است» برای همه ثبت شد.';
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
        .subscribe(function (status) {
          if (status !== 'SUBSCRIBED') {
            console.info('وضعیت لحظه‌ای مدرسه فعال نشد؛ دریافت دوره‌ای ادامه دارد.');
          }
        });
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
    adminTimer = window.setInterval(function () {
      wrapAdminToggle();
      syncAdminMode();
    }, 1800);
    pollTimer = window.setInterval(function () {
      if (document.visibilityState !== 'hidden') loadStatus();
    }, 60000);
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