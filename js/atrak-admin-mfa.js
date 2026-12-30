/* Atrak administrator MFA: TOTP enrollment + AAL2 sign-in challenge.
 * Uses Supabase Auth MFA endpoints with the user's short-lived bearer session.
 * Secrets and QR material are kept only in the current page memory.
 */
(function () {
  'use strict';
  if (window.__AtrakAdminMfaLoaded) return;
  window.__AtrakAdminMfaLoaded = true;

  var SUPABASE_URL = 'https://ynbtegberxjesxvjevoi.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_IO2OKA-9uPneVIDfL3avJg_fsKbPlHG';
  var dialogRoot = null;

  function jwtClaims(token) {
    try {
      var part = String(token || '').split('.')[1] || '';
      var base64 = part.replace(/-/g, '+').replace(/_/g, '/');
      while (base64.length % 4) base64 += '=';
      return JSON.parse(atob(base64));
    } catch (e) { return {}; }
  }

  async function authRequest(path, token, method, body) {
    var response = await fetch(SUPABASE_URL + '/auth/v1/' + path, {
      method: method || 'GET',
      cache: 'no-store',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    var raw = await response.text();
    var payload = {};
    try { payload = raw ? JSON.parse(raw) : {}; } catch (e) {
      throw new Error('پاسخ سرویس احراز هویت قابل‌خواندن نیست.');
    }
    if (!response.ok) {
      throw new Error(payload.msg || payload.message || payload.error_description || ('خطای احراز هویت: ' + response.status));
    }
    return payload;
  }

  function verifiedTotp(factors) {
    var rows = factors && Array.isArray(factors.totp) ? factors.totp : [];
    return rows.filter(function (factor) {
      return factor && factor.status === 'verified' && factor.id;
    });
  }

  function unverifiedTotp(factors) {
    var rows = factors && Array.isArray(factors.totp) ? factors.totp : [];
    return rows.filter(function (factor) {
      return factor && factor.status !== 'verified' && factor.id;
    });
  }

  function qrSource(value) {
    var raw = String(value || '').trim();
    if (/^data:image\/svg\+xml/i.test(raw)) return raw;
    if (/^<svg[\s>]/i.test(raw)) return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(raw);
    return '';
  }

  function removeDialog() {
    if (dialogRoot && dialogRoot.parentNode) dialogRoot.parentNode.removeChild(dialogRoot);
    dialogRoot = null;
  }

  function showDialog(options) {
    removeDialog();
    options = options || {};
    return new Promise(function (resolve) {
      var overlay = document.createElement('div');
      overlay.className = 'atrak-admin-mfa-overlay';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483600;background:rgba(8,15,32,.72);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:18px;direction:rtl;';
      var card = document.createElement('section');
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-modal', 'true');
      card.setAttribute('aria-labelledby', 'atrakAdminMfaTitle');
      card.style.cssText = 'width:min(100%,520px);max-height:min(92vh,760px);overflow:auto;background:#fff;color:#152033;border:1px solid rgba(148,163,184,.35);border-radius:22px;padding:24px;box-shadow:0 28px 90px rgba(0,0,0,.32);font-family:inherit;';
      var heading = document.createElement('h2');
      heading.id = 'atrakAdminMfaTitle';
      heading.textContent = options.title || 'تأیید دومرحله‌ای مدیریت';
      heading.style.cssText = 'font-size:20px;margin:0 0 8px;font-weight:800;';
      var description = document.createElement('p');
      description.textContent = options.description || '';
      description.style.cssText = 'font-size:14px;line-height:1.9;color:#526174;margin:0 0 16px;';
      card.appendChild(heading);
      card.appendChild(description);

      if (options.qr) {
        var qr = document.createElement('img');
        qr.alt = 'کد QR اتصال برنامه احراز هویت';
        qr.src = options.qr;
        qr.style.cssText = 'display:block;width:190px;height:190px;object-fit:contain;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:8px;margin:8px auto 14px;';
        card.appendChild(qr);
      }

      if (options.secret) {
        var secretLabel = document.createElement('div');
        secretLabel.textContent = 'کلید پشتیبان برای ورود دستی';
        secretLabel.style.cssText = 'font-size:12px;color:#64748b;font-weight:700;margin-bottom:6px;';
        var secret = document.createElement('code');
        secret.textContent = options.secret;
        secret.dir = 'ltr';
        secret.style.cssText = 'display:block;direction:ltr;unicode-bidi:plaintext;text-align:center;word-break:break-all;background:#f1f5f9;border-radius:10px;padding:10px;font-size:13px;color:#0f172a;user-select:all;';
        card.appendChild(secretLabel);
        card.appendChild(secret);
      }

      var label = document.createElement('label');
      label.textContent = options.setup ? 'کد شش‌رقمی برنامه احراز هویت' : 'کد شش‌رقمی برنامه احراز هویت';
      label.style.cssText = 'display:block;font-size:13px;font-weight:700;margin:18px 0 7px;';
      var input = document.createElement('input');
      input.type = 'text';
      input.inputMode = 'numeric';
      input.autocomplete = 'one-time-code';
      input.maxLength = 6;
      input.placeholder = '۰۰۰۰۰۰';
      input.setAttribute('aria-label', 'کد شش‌رقمی');
      input.style.cssText = 'box-sizing:border-box;width:100%;height:50px;border:1px solid #cbd5e1;border-radius:12px;padding:0 14px;direction:ltr;text-align:center;font-size:22px;letter-spacing:7px;font-weight:800;outline:none;';
      input.addEventListener('input', function () { input.value = input.value.replace(/\D/g, '').slice(0, 6); });
      card.appendChild(label);
      card.appendChild(input);

      var error = document.createElement('div');
      error.setAttribute('aria-live', 'polite');
      error.style.cssText = 'min-height:22px;color:#b91c1c;font-size:12px;line-height:1.7;margin-top:8px;';
      card.appendChild(error);

      var actions = document.createElement('div');
      actions.style.cssText = 'display:flex;gap:10px;margin-top:16px;';
      var submit = document.createElement('button');
      submit.type = 'button';
      submit.textContent = options.setup ? 'تأیید و فعال‌سازی' : 'تأیید کد و ورود';
      submit.style.cssText = 'flex:1;min-height:46px;border:0;border-radius:12px;background:#172b4d;color:#fff;font:inherit;font-weight:800;cursor:pointer;';
      var cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = 'انصراف';
      cancel.style.cssText = 'min-width:90px;min-height:46px;border:1px solid #cbd5e1;border-radius:12px;background:#fff;color:#334155;font:inherit;font-weight:700;cursor:pointer;';
      actions.appendChild(submit);
      actions.appendChild(cancel);
      card.appendChild(actions);
      overlay.appendChild(card);
      document.body.appendChild(overlay);
      dialogRoot = overlay;

      var settled = false;
      function finish(value) {
        if (settled) return;
        settled = true;
        removeDialog();
        resolve(value);
      }
      cancel.addEventListener('click', function () { finish(null); });
      overlay.addEventListener('click', function (event) {
        if (event.target === overlay) finish(null);
      });
      submit.addEventListener('click', async function () {
        var code = input.value.trim();
        if (!/^\d{6}$/.test(code)) {
          error.textContent = 'کد باید دقیقاً شش رقم باشد.';
          input.focus();
          return;
        }
        submit.disabled = true;
        submit.textContent = 'در حال بررسی...';
        error.textContent = '';
        finish({ code: code });
      });
      setTimeout(function () { input.focus(); }, 40);
    });
  }

  async function verifyFactor(token, factorId, setupDetails) {
    while (true) {
      var input = await showDialog({
        setup: !!setupDetails,
        title: setupDetails ? 'فعال‌سازی ورود دومرحله‌ای' : 'تأیید هویت مدیر',
        description: setupDetails
          ? 'این QR را با برنامه احراز هویت اسکن کن. سپس کد شش‌رقمی نمایش‌داده‌شده را وارد کن. این مرحله فقط یک بار برای ثبت عامل دوم انجام می‌شود.'
          : 'برای ورود به پنل مدیریت، کد فعلی برنامه احراز هویت را وارد کن.',
        qr: setupDetails && qrSource(setupDetails.qr_code),
        secret: setupDetails && setupDetails.secret
      });
      if (!input) return null;
      try {
        var challenge = await authRequest('factors/' + encodeURIComponent(factorId) + '/challenge', token, 'POST', {});
        var result = await authRequest('factors/' + encodeURIComponent(factorId) + '/verify', token, 'POST', {
          challenge_id: challenge.id,
          code: input.code
        });
        if (!result.access_token) {
          throw new Error('تأیید کد انجام شد، اما توکن نشست جدید دریافت نشد. دوباره وارد مدیریت شو.');
        }
        return result;
      } catch (error) {
        var again = await showDialog({
          title: 'کد تأیید پذیرفته نشد',
          description: (error && error.message ? error.message : 'کد معتبر نیست.') + ' کد شش‌رقمی تازه را از برنامه احراز هویت بردار و دوباره وارد کن.'
        });
        if (!again) return null;
        // The confirmation entered in the error modal is re-used on the next loop.
        // A fresh challenge is created on every attempt.
        try {
          var retryChallenge = await authRequest('factors/' + encodeURIComponent(factorId) + '/challenge', token, 'POST', {});
          var retry = await authRequest('factors/' + encodeURIComponent(factorId) + '/verify', token, 'POST', {
            challenge_id: retryChallenge.id,
            code: again.code
          });
          if (retry.access_token) return retry;
        } catch (retryError) {}
      }
    }
  }

  async function ensureMfa(token) {
    var factors = await authRequest('factors', token, 'GET');
    var verified = verifiedTotp(factors);
    if (verified.length) {
      var challengeResult = await verifyFactor(token, verified[0].id, null);
      if (!challengeResult) throw new Error('برای ورود مدیریت باید تأیید دومرحله‌ای را کامل کنی.');
      return challengeResult;
    }

    var unfinished = unverifiedTotp(factors);
    if (unfinished.length) {
      throw new Error('یک ثبت‌نام دومرحله‌ای ناتمام روی حساب وجود دارد. برای حفظ امنیت، آن را خودکار حذف نکردم؛ مدیر باید عامل ناتمام را از تنظیمات Auth بررسی کند.');
    }

    var enrolled = await authRequest('factors', token, 'POST', {
      factor_type: 'totp',
      friendly_name: 'Atrak Administrator'
    });
    var factorId = enrolled && enrolled.id;
    var totp = enrolled && enrolled.totp;
    if (!factorId || !totp || !totp.qr_code || !totp.secret) {
      throw new Error('سرویس MFA اطلاعات QR کامل برنگرداند.');
    }
    var verifiedResult = await verifyFactor(token, factorId, {
      qr_code: totp.qr_code,
      secret: totp.secret
    });
    if (!verifiedResult) {
      try { await authRequest('factors/' + encodeURIComponent(factorId), token, 'DELETE'); } catch (e) {}
      throw new Error('ثبت عامل دوم لغو شد؛ پنل مدیریت باز نشد.');
    }
    return verifiedResult;
  }

  function jwtAal(token) {
    return String(jwtClaims(token).aal || 'aal1');
  }

  window.atrakAdminMfaAfterPassword = async function (session) {
    if (!session || !session.access_token) throw new Error('نشست اولیه مدیریت معتبر نیست.');
    var verifiedSession = await ensureMfa(session.access_token);
    return {
      access_token: verifiedSession.access_token,
      refresh_token: verifiedSession.refresh_token || session.refresh_token || ''
    };
  };

  window.atrakAdminMfaResume = async function (accessToken, refreshToken) {
    if (!accessToken) return null;
    // Before MFA enrollment exists, old browser sessions remain usable until the next password sign-in.
    // Once enrolled, an expired or AAL1 token must be challenged again.
    var factors = await authRequest('factors', accessToken, 'GET');
    var verified = verifiedTotp(factors);
    if (!verified.length) return null;
    if (jwtAal(accessToken) === 'aal2') return { access_token: accessToken, refresh_token: refreshToken || '' };
    if (!refreshToken) {
      throw new Error('برای تکمیل ورود دومرحله‌ای، یک بار از مدیریت خارج شو و دوباره با ایمیل و رمز عبور وارد شو.');
    }
    var refreshed = await ensureMfa(accessToken);
    return {
      access_token: refreshed.access_token,
      refresh_token: refreshed.refresh_token || refreshToken
    };
  };
})();
