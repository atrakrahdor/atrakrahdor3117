/* Atrak Question/Text Persistence v1.0
 * Keeps question editor writes durable, verifies the public question record,
 * preserves a local admin recovery copy when Supabase rejects the save,
 * and reports the save state in the editor itself.
 */
(function () {
  'use strict';
  if (window.__AtrakQuestionTextPersistenceV1) return;
  window.__AtrakQuestionTextPersistenceV1 = true;

  var BACKUP_KEY = 'atrak_question_pending_v1';
  var saveQueue = Promise.resolve();

  function isAdmin() {
    try {
      return !!(typeof state !== 'undefined' && state && state.isAdmin === true);
    } catch (error) {
      return false;
    }
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function stable(value) {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === 'object') {
      var sorted = {};
      Object.keys(value).sort().forEach(function (key) {
        sorted[key] = stable(value[key]);
      });
      return sorted;
    }
    return value;
  }

  function sameJson(a, b) {
    try {
      return JSON.stringify(stable(a)) === JSON.stringify(stable(b));
    } catch (error) {
      return false;
    }
  }

  function getBackups() {
    try {
      var data = JSON.parse(localStorage.getItem(BACKUP_KEY) || '{}');
      return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    } catch (error) {
      return {};
    }
  }

  function keepRecoveryCopy(lessonId, questions, error) {
    if (!isAdmin()) return;
    try {
      var backups = getBackups();
      backups[String(lessonId)] = {
        savedAt: new Date().toISOString(),
        questions: clone(questions),
        error: String(error && error.message || error || 'save_failed').slice(0, 500)
      };
      localStorage.setItem(BACKUP_KEY, JSON.stringify(backups));
    } catch (storageError) {
      console.warn('[AtrakQuestionSave] recovery copy could not be stored locally:', storageError);
    }
  }

  function clearRecoveryCopy(lessonId) {
    try {
      var backups = getBackups();
      delete backups[String(lessonId)];
      if (Object.keys(backups).length) localStorage.setItem(BACKUP_KEY, JSON.stringify(backups));
      else localStorage.removeItem(BACKUP_KEY);
    } catch (error) {}
  }

  function showEditorStatus(modal, message, type) {
    if (!modal) return;
    var box = modal.querySelector('[data-atrak-question-save-status]');
    if (!box) {
      box = document.createElement('div');
      box.setAttribute('data-atrak-question-save-status', '1');
      box.setAttribute('role', type === 'error' ? 'alert' : 'status');
      box.setAttribute('aria-live', 'polite');
      box.style.cssText = 'margin-top:14px;padding:10px 13px;border-radius:10px;font:600 12px/1.9 Vazirmatn,Tahoma,sans-serif;text-align:center;';
      var actions = modal.querySelector('.modal-box') || modal;
      actions.appendChild(box);
    }
    box.textContent = message;
    box.style.display = 'block';
    box.style.background = type === 'error' ? 'rgba(220,38,38,.09)' : 'rgba(37,99,235,.08)';
    box.style.color = type === 'error' ? '#b91c1c' : '#1d4ed8';
    box.style.border = type === 'error' ? '1px solid rgba(220,38,38,.2)' : '1px solid rgba(37,99,235,.18)';
  }

  // Wrap the existing save path; it still performs the admin-only Supabase upsert
  // and anonymous read-back verification in the text-persistence repair module.
  var originalSaveLessonQuestions = window.saveLessonQuestions;
  if (typeof originalSaveLessonQuestions === 'function') {
    window.saveLessonQuestions = async function (lessonId, lessonQuestions) {
      var key = String(lessonId || '').trim();
      if (!key) throw new Error('شناسهٔ کتاب برای ذخیرهٔ سؤال مشخص نیست.');
      if (!lessonQuestions || typeof lessonQuestions !== 'object' || Array.isArray(lessonQuestions)) {
        throw new Error('ساختار سؤال‌های کتاب معتبر نیست.');
      }
      var payload = clone(lessonQuestions);
      var cache = window.__atrakQuestionsCloudCache || {};
      var hadOld = Object.prototype.hasOwnProperty.call(cache, key);
      var oldValue = hadOld ? clone(cache[key]) : null;

      var job = saveQueue.catch(function () {}).then(async function () {
        try {
          var saved = await originalSaveLessonQuestions.call(this, key, payload);
          if (saved !== true) throw new Error('ذخیرهٔ سؤال‌ها از تابع اصلی تأیید نشد.');

          if (typeof window.loadQuestionsLessonFromCloud !== 'function') {
            throw new Error('سرویس بازخوانی سؤال‌ها در دسترس نیست.');
          }
          var confirmed = await window.loadQuestionsLessonFromCloud(key);
          if (!confirmed || !sameJson(confirmed, payload)) {
            throw new Error('متن سؤال‌ها در بازخوانی عمومی با نسخهٔ ارسال‌شده یکسان نیست.');
          }

          window.__atrakQuestionsCloudCache = window.__atrakQuestionsCloudCache || {};
          window.__atrakQuestionsCloudCache[key] = confirmed;
          clearRecoveryCopy(key);
          return true;
        } catch (error) {
          keepRecoveryCopy(key, payload, error);
          window.__atrakQuestionsCloudCache = window.__atrakQuestionsCloudCache || {};
          if (hadOld) window.__atrakQuestionsCloudCache[key] = oldValue;
          else delete window.__atrakQuestionsCloudCache[key];
          throw error;
        }
      });

      saveQueue = job.catch(function (error) {
        console.error('[AtrakQuestionSave] question save queue failed:', error);
      });
      return job;
    };
  }

  // Show explicit save progress in the question editor instead of leaving users
  // unsure whether the question text was submitted.
  var originalSaveQuestionFromEditor = window.saveQuestionFromEditor;
  if (typeof originalSaveQuestionFromEditor === 'function') {
    window.saveQuestionFromEditor = async function () {
      var modal = document.getElementById('questionEditorModal');
      var button = modal && modal.querySelector('button[onclick*="saveQuestionFromEditor"]');
      var oldLabel = button ? button.textContent : '';
      if (button) {
        button.disabled = true;
        button.textContent = 'در حال ذخیرهٔ سؤال و پاسخ…';
        button.style.opacity = '.75';
        button.style.cursor = 'wait';
      }
      showEditorStatus(modal, 'در حال ارسال متن سؤال و پاسخ به پایگاه داده و بررسی نسخهٔ عمومی…', 'info');

      try {
        await originalSaveQuestionFromEditor.apply(this, arguments);
        if (modal && modal.style.display !== 'none') {
          showEditorStatus(modal, 'ذخیرهٔ آنلاین هنوز تأیید نشده است. متن در پنجره باقی مانده؛ اتصال را بررسی کن و دوباره ذخیره بزن.', 'error');
          if (button) {
            button.disabled = false;
            button.textContent = oldLabel || 'ذخیرهٔ دوباره';
            button.style.opacity = '';
            button.style.cursor = '';
          }
        }
      } catch (error) {
        showEditorStatus(modal, 'ذخیرهٔ سؤال ناموفق بود: ' + String(error && error.message || error), 'error');
        if (button) {
          button.disabled = false;
          button.textContent = oldLabel || 'ذخیرهٔ دوباره';
          button.style.opacity = '';
          button.style.cursor = '';
        }
        throw error;
      }
    };
  }

  window.AtrakQuestionTextPersistence = {
    version: '1.0.0',
    getRecoveryCopy: function (lessonId) {
      var entry = getBackups()[String(lessonId || '')];
      return entry ? clone(entry) : null;
    },
    clearRecoveryCopy: clearRecoveryCopy
  };

  console.info('[AtrakQuestionSave] v1.0.0 active: verified question writes, rollback-safe cache, and admin recovery copy.');
})();
