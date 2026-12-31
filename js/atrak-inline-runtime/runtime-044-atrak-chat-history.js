/* Atrak v44 unified chat UX, account-linked history, reliable Bale delivery. */
(function () {
  'use strict';
  if (window.__atrakChatV44Installed) return;
  window.__atrakChatV44Installed = true;

  var API_URL = 'https://ynbtegberxjesxvjevoi.supabase.co/functions/v1/atrak-chat-center';
  var PROJECT_URL = 'https://ynbtegberxjesxvjevoi.supabase.co';
  var PUBLIC_KEY = 'sb_publishable_IO2OKA-9uPneVIDfL3avJg_fsKbPlHG';
  var GUEST_KEY = 'atrak_chat_guest_id_v1';
  var SUPPORT_ID_KEY = 'atrak_chat_support_conversation_v1';
  var CONSULT_ID_KEY = 'atrak_chat_consultation_conversation_v1';
  var MAX_TEXT = 2000;
  var originalFetch = window.fetch.bind(window);
  var state = {
    identity: null,
    supportConversation: null,
    consultationConversation: null,
    supportMessages: [],
    supportBusy: false,
    transcriptTimer: 0,
    supportPoll: 0,
    authClient: null
  };

  function readStorage(key, fallback) {
    try {
      var value = localStorage.getItem(key);
      return value == null ? fallback : value;
    } catch (e) { return fallback; }
  }
  function writeStorage(key, value) {
    try { localStorage.setItem(key, value); return true; }
    catch (e) { return false; }
  }
  function parseJSON(value, fallback) {
    try { var result = JSON.parse(value); return result == null ? fallback : result; }
    catch (e) { return fallback; }
  }
  function guestId() {
    var current = readStorage(GUEST_KEY, '');
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(current)) return current;
    var created = '';
    try { created = window.crypto && typeof window.crypto.randomUUID === 'function' ? window.crypto.randomUUID() : ''; } catch (e) {}
    if (!created) created = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
    writeStorage(GUEST_KEY, created);
    return created;
  }
  function getAuthClient() {
    try {
      if (typeof window.getStudentAuthClient === 'function') {
        var client = window.getStudentAuthClient();
        if (client && client.auth) return client;
      }
    } catch (e) {}
    if (state.authClient) return state.authClient;
    try {
      if (window.supabase && typeof window.supabase.createClient === 'function') {
        state.authClient = window.supabase.createClient(PROJECT_URL, PUBLIC_KEY);
        return state.authClient;
      }
    } catch (e) {}
    return null;
  }
  async function getAccessToken() {
    try {
      if (window.__atrakStudentRestorePromise && typeof window.__atrakStudentRestorePromise.then === 'function') {
        await Promise.race([
          window.__atrakStudentRestorePromise,
          new Promise(function (resolve) { window.setTimeout(resolve, 1600); })
        ]);
      }
    } catch (e) {}
    try {
      var client = getAuthClient();
      if (!client || !client.auth || typeof client.auth.getSession !== 'function') return '';
      var result = await client.auth.getSession();
      var session = result && result.data && result.data.session;
      return !result.error && session && session.access_token ? session.access_token : '';
    } catch (e) { return ''; }
  }
  async function api(action, payload) {
    var token = await getAccessToken();
    var headers = { apikey: PUBLIC_KEY, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    var response;
    try {
      response = await originalFetch(API_URL, {
        method: 'POST', headers: headers,
        body: JSON.stringify(Object.assign({ action: action, guest_id: guestId() }, payload || {})),
        cache: 'no-store',
        signal: AbortSignal.timeout(18000)
      });
    } catch (error) {
      if (error && error.name === 'AbortError') throw new Error('اتصال به سامانه بیش از حد طول کشید؛ دوباره تلاش کنید.');
      throw new Error('اتصال اینترنت یا سرور گفت‌وگو برقرار نشد؛ دوباره تلاش کنید.');
    }
    var data = null;
    try { data = await response.json(); } catch (e) {}
    if (!response.ok || !data || data.ok !== true) {
      throw new Error(data && data.message ? data.message : 'درخواست در سامانه گفت‌وگو انجام نشد (' + response.status + ').');
    }
    if (data.identity) state.identity = data.identity;
    return data;
  }
  function faDigits(value) {
    return String(value == null ? '' : value).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[Number(d)]; });
  }
  function formatDate(value) {
    try { return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)); }
    catch (e) { return ''; }
  }
  function el(id) { return document.getElementById(id); }
  function addClass(node, name) { if (node && !node.classList.contains(name)) node.classList.add(name); }
  function setNotice(modal, message, isError) {
    if (!modal) return;
    var notice = modal.querySelector('.atrak-chat-notice');
    if (!notice) {
      notice = document.createElement('div');
      notice.className = 'atrak-chat-notice';
      var toolbar = modal.querySelector('.atrak-chat-toolbar');
      if (toolbar) toolbar.insertAdjacentElement('afterend', notice);
      else modal.insertBefore(notice, modal.firstChild);
    }
    notice.textContent = message || '';
    notice.classList.toggle('is-error', !!isError);
    notice.hidden = !message;
  }
  function identityPill(modal) {
    var pill = modal && modal.querySelector('.atrak-chat-user-label');
    if (pill && state.identity && state.identity.label) {
      pill.textContent = state.identity.label;
      pill.title = state.identity.account_linked ? 'شناسه ثابت متصل به حساب دانش‌آموز' : 'شناسه ثابت این مرورگر';
    }
  }
  function makeButton(label, action, className, iconMarkup) {
    var button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-atrak-chat-action', action);
    button.setAttribute('aria-label', label);
    button.setAttribute('title', label);
    button.className = className || '';
    if (iconMarkup) {
      var icon = document.createElement('span');
      icon.className = 'atrak-chat-action-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = iconMarkup;
      button.appendChild(icon);
    }
    var text = document.createElement('span');
    text.className = 'atrak-chat-action-label';
    text.textContent = label;
    button.appendChild(text);
    return button;
  }
  function ensureToolbar(modal, channel) {
    if (!modal) return null;
    var toolbar = modal.querySelector('.atrak-chat-toolbar');
    if (toolbar) return toolbar;
    toolbar = document.createElement('div');
    toolbar.className = 'atrak-chat-toolbar';
    toolbar.setAttribute('role', 'group');
    toolbar.setAttribute('aria-label', 'ابزارهای گفت‌وگو');
    var user = document.createElement('span');
    user.className = 'atrak-chat-user-label';
    user.textContent = 'شناسه کاربر…';
    user.setAttribute('role', 'status');
    var controls = document.createElement('div');
    controls.className = 'atrak-chat-toolbar-actions';
    var historyIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 2.64-6.36L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>';
    var newIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>';
    controls.appendChild(makeButton('تاریخچه', 'history-' + channel, 'atrak-chat-quiet-btn', historyIcon));
    controls.appendChild(makeButton('گفت‌وگوی تازه', 'new-' + channel, 'atrak-chat-new-btn', newIcon));
    toolbar.appendChild(user); toolbar.appendChild(controls);
    var header = modal.querySelector('.chat-header-bar, .form-chat-header');
    if (header) header.insertAdjacentElement('afterend', toolbar);
    else modal.insertBefore(toolbar, modal.firstChild);
    toolbar.addEventListener('click', function (event) {
      var button = event.target.closest('[data-atrak-chat-action]');
      if (!button) return;
      var action = button.getAttribute('data-atrak-chat-action');
      if (action === 'history-support') showHistory('support');
      else if (action === 'history-consultation') showHistory('consultation');
      else if (action === 'new-support') startNewSupport();
      else if (action === 'new-consultation') startNewConsultation();
    });
    identityPill(modal);
    return toolbar;
  }
  function ensureHistoryDrawer(modal, channel) {
    if (!modal) return null;
    var id = channel === 'support' ? 'atrakSupportHistoryDrawer' : 'atrakConsultHistoryDrawer';
    var drawer = el(id);
    if (drawer) return drawer;
    drawer = document.createElement('section');
    drawer.id = id;
    drawer.className = 'atrak-chat-history-drawer';
    drawer.hidden = true;
    drawer.setAttribute('dir', 'rtl');
    drawer.innerHTML = '<header class="atrak-chat-history-head"><div><strong>تاریخچه گفت‌وگوها</strong><small>پیام‌ها به حساب یا شناسه همین کاربر متصل‌اند.</small></div><button type="button" data-history-close aria-label="بستن تاریخچه">×</button></header><label class="atrak-chat-history-search-wrap"><span>جست‌وجو</span><input type="search" class="atrak-chat-history-search" placeholder="عنوان یا نوع گفت‌وگو…"></label><div class="atrak-chat-history-content"></div>';
    modal.appendChild(drawer);
    drawer.querySelector('[data-history-close]').addEventListener('click', function () { drawer.hidden = true; });
    drawer.querySelector('.atrak-chat-history-search').addEventListener('input', function () {
      var q = this.value.trim().toLocaleLowerCase();
      drawer.querySelectorAll('.atrak-chat-history-item').forEach(function (item) {
        item.hidden = q && item.textContent.toLocaleLowerCase().indexOf(q) === -1;
      });
    });
    return drawer;
  }
  function messageBubble(message, channel) {
    var row = document.createElement('article');
    var isStudent = message.sender === 'student';
    row.className = 'msg-bubble ' + (isStudent ? 'msg-user' : 'msg-bot') + ' atrak-chat-line';
    if (message.delivery_status) row.setAttribute('data-delivery', message.delivery_status);
    var text = document.createElement('div');
    text.className = 'atrak-chat-line-text';
    text.textContent = message.body || '';
    row.appendChild(text);
    var foot = document.createElement('div');
    foot.className = 'atrak-chat-line-foot';
    var time = document.createElement('time');
    time.textContent = formatDate(message.created_at);
    foot.appendChild(time);
    var status = document.createElement('span');
    var statusText = message.delivery_status === 'pending' ? 'در انتظار ارسال' :
      message.delivery_status === 'failed' ? 'ارسال ناموفق' :
      message.delivery_status === 'archived' ? 'ذخیره‌شده' :
      message.delivery_status === 'received' ? 'دریافت‌شده' :
      message.sender === 'student' ? 'ارسال‌شده' : '';
    status.textContent = statusText;
    if (statusText) foot.appendChild(status);
    if (channel === 'support' && isStudent && message.delivery_status === 'failed' && message.client_message_id) {
      var retry = document.createElement('button');
      retry.type = 'button'; retry.className = 'atrak-chat-retry';
      retry.textContent = 'تلاش دوباره';
      retry.setAttribute('data-retry-message', message.client_message_id);
      foot.appendChild(retry);
    }
    row.appendChild(foot);
    return row;
  }
  function renderSupportMessages(messages) {
    var box = el('chatMessages');
    if (!box) return;
    box.textContent = '';
    var list = Array.isArray(messages) ? messages.slice() : [];
    if (!list.length) {
      var welcome = document.createElement('div');
      welcome.className = 'msg-bubble msg-bot atrak-chat-welcome';
      welcome.textContent = 'سلام! پیام خود را برای پشتیبانی اترک بنویسید. پس از تحویل موفق به پیام‌رسان مدرسه، وضعیت ارسال نمایش داده می‌شود.';
      box.appendChild(welcome);
    } else {
      list.forEach(function (message) { box.appendChild(messageBubble(message, 'support')); });
    }
    box.scrollTop = box.scrollHeight;
  }
  function upsertSupportMessage(message) {
    var id = message.client_message_id || message.id;
    var index = state.supportMessages.findIndex(function (item) {
      return (item.client_message_id || item.id) === id;
    });
    if (index < 0) state.supportMessages.push(message);
    else state.supportMessages[index] = Object.assign({}, state.supportMessages[index], message);
    renderSupportMessages(state.supportMessages);
  }
  function mergeServerMessages(serverMessages) {
    var merged = Array.isArray(serverMessages) ? serverMessages.slice() : [];
    state.supportMessages.filter(function (local) {
      return local.delivery_status === 'failed' || local.delivery_status === 'pending';
    }).forEach(function (local) {
      if (!merged.some(function (server) { return server.client_message_id === local.client_message_id; })) merged.push(local);
    });
    merged.sort(function (a, b) { return String(a.created_at || '').localeCompare(String(b.created_at || '')); });
    state.supportMessages = merged;
    renderSupportMessages(merged);
  }
  async function openConversation(channel, newConversation) {
    var modal = channel === 'support' ? el('chatModal') : el('consultationModal');
    try {
      var result = await api('open', { channel: channel, new_conversation: !!newConversation });
      var conversation = result.conversation;
      if (channel === 'support') {
        state.supportConversation = conversation;
        writeStorage(SUPPORT_ID_KEY, conversation.id);
        mergeServerMessages(result.messages || []);
      } else {
        state.consultationConversation = conversation;
        writeStorage(CONSULT_ID_KEY, conversation.id);
        await syncConsultationTranscript();
      }
      identityPill(modal);
      setNotice(modal, '', false);
      return conversation;
    } catch (error) {
      setNotice(modal, error.message || 'اتصال به سامانه گفت‌وگو برقرار نشد.', true);
      throw error;
    }
  }
  async function selectConversation(channel, id) {
    var modal = channel === 'support' ? el('chatModal') : el('consultationModal');
    try {
      var result = await api('history', { conversation_id: id });
      if (channel === 'support') {
        state.supportConversation = result.conversation;
        writeStorage(SUPPORT_ID_KEY, id);
        mergeServerMessages(result.messages || []);
        var drawer = ensureHistoryDrawer(modal, channel); if (drawer) drawer.hidden = true;
      } else {
        var drawer2 = ensureHistoryDrawer(modal, channel);
        renderHistoryDetail(drawer2, channel, result.conversation, result.messages || []);
      }
      return result;
    } catch (error) { setNotice(modal, error.message, true); }
  }
  function renderHistoryDetail(drawer, channel, conversation, messages) {
    if (!drawer) return;
    var content = drawer.querySelector('.atrak-chat-history-content');
    content.textContent = '';
    var back = makeButton('بازگشت به فهرست', 'history-back', 'atrak-chat-quiet-btn');
    back.addEventListener('click', function () { showHistory(channel); });
    content.appendChild(back);
    var heading = document.createElement('div');
    heading.className = 'atrak-chat-history-detail-title';
    heading.textContent = (conversation.title || 'گفت‌وگو') + ' · ' + formatDate(conversation.created_at);
    content.appendChild(heading);
    (messages || []).forEach(function (message) { content.appendChild(messageBubble(message, channel)); });
  }
  async function showHistory(channel) {
    var modal = channel === 'support' ? el('chatModal') : el('consultationModal');
    var drawer = ensureHistoryDrawer(modal, channel);
    if (!drawer) return;
    drawer.hidden = false;
    var content = drawer.querySelector('.atrak-chat-history-content');
    content.textContent = 'در حال دریافت تاریخچه…';
    try {
      var result = await api('bootstrap', {});
      identityPill(modal);
      var rows = (result.conversations || []).filter(function (item) { return item.channel === channel; });
      content.textContent = '';
      if (!rows.length) {
        var empty = document.createElement('p'); empty.className = 'atrak-chat-history-empty';
        empty.textContent = 'هنوز گفت‌وگویی در این بخش ثبت نشده است.'; content.appendChild(empty); return;
      }
      rows.forEach(function (row) {
        var item = document.createElement('button');
        item.type = 'button'; item.className = 'atrak-chat-history-item';
        var title = document.createElement('strong'); title.textContent = row.title || (channel === 'support' ? 'گفت‌وگو با پشتیبانی' : 'گفت‌وگوی مشاوره');
        var meta = document.createElement('small'); meta.textContent = formatDate(row.last_message_at || row.created_at);
        var status = document.createElement('span'); status.textContent = row.status === 'closed' ? 'بسته‌شده' : 'فعال';
        item.appendChild(title); item.appendChild(meta); item.appendChild(status);
        item.addEventListener('click', function () { selectConversation(channel, row.id); });
        content.appendChild(item);
      });
    } catch (error) {
      content.textContent = error.message || 'دریافت تاریخچه انجام نشد.';
    }
  }
  async function initializeSupport() {
    var modal = el('chatModal');
    if (!modal) return;
    if (modal.dataset.atrakChatV44 !== '1') {
      modal.dataset.atrakChatV44 = '1';
      ensureToolbar(modal, 'support');
      ensureHistoryDrawer(modal, 'support');
      var box = el('chatMessages');
      if (box && !box.dataset.atrakChatRetryBound) {
        box.dataset.atrakChatRetryBound = '1';
        box.addEventListener('click', function (event) {
          var retry = event.target.closest('[data-retry-message]');
          if (retry) retrySupportMessage(retry.getAttribute('data-retry-message'));
        });
      }
    }
    if (isPanelOpen(modal) && !state.supportConversation) {
      try { await openConversation('support', false); } catch (e) {}
    }
    if (!state.supportPoll) {
      state.supportPoll = window.setInterval(function () {
        if (!isPanelOpen(modal) || !state.supportConversation || state.supportBusy) return;
        refreshSupportHistory();
      }, 6000);
    }
  }
  function isPanelOpen(modal) {
    if (!modal) return false;
    try { return getComputedStyle(modal).display !== 'none' || modal.classList.contains('active') || modal.classList.contains('atrak-mobile-fullscreen-active'); }
    catch (e) { return false; }
  }
  async function refreshSupportHistory() {
    if (!state.supportConversation) return;
    try {
      var result = await api('history', { conversation_id: state.supportConversation.id });
      mergeServerMessages(result.messages || []);
    } catch (e) {}
  }
  function newClientMessageId() {
    try { return window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : 'msg_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12); }
    catch (e) { return 'msg_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12); }
  }
  async function sendSupportMessage(text, clientId) {
    if (state.supportBusy) return;
    var message = String(text || '').trim();
    if (!state.supportConversation) {
      try { await openConversation('support', false); }
      catch (openError) {
        setNotice(el('chatModal'), openError.message || 'گفت‌وگوی پشتیبانی در دسترس نیست.', true);
        var restoreInput = el('chatInput');
        if (restoreInput && !restoreInput.value) restoreInput.value = message;
        return;
      }
    }
    if (!message) return;
    if (message.length > MAX_TEXT) {
      setNotice(el('chatModal'), 'پیام بیش از ۲۰۰۰ نویسه است.', true); return;
    }
    var id = clientId || newClientMessageId();
    var sendButton = document.querySelector('#chatModal .chat-send-btn');
    var input = el('chatInput');
    state.supportBusy = true;
    if (sendButton) { sendButton.disabled = true; sendButton.setAttribute('aria-busy', 'true'); }
    upsertSupportMessage({
      id: id, client_message_id: id, sender: 'student', body: message,
      delivery_status: 'pending', created_at: new Date().toISOString()
    });
    setNotice(el('chatModal'), 'در حال تحویل پیام به پشتیبانی…', false);
    try {
      var result = await api('send', {
        conversation_id: state.supportConversation.id,
        client_message_id: id,
        message: message
      });
      upsertSupportMessage(result.message);
      setNotice(el('chatModal'), 'پیام با موفقیت به سامانه پشتیبانی تحویل شد.', false);
    } catch (error) {
      upsertSupportMessage({
        id: id, client_message_id: id, sender: 'student', body: message,
        delivery_status: 'failed', created_at: new Date().toISOString()
      });
      setNotice(el('chatModal'), error.message || 'ارسال پیام انجام نشد؛ از گزینه تلاش دوباره استفاده کنید.', true);
    } finally {
      state.supportBusy = false;
      if (sendButton) { sendButton.disabled = false; sendButton.removeAttribute('aria-busy'); }
      if (input) input.focus();
    }
  }
  async function retrySupportMessage(id) {
    var item = state.supportMessages.find(function (m) { return m.client_message_id === id; });
    if (!item || !item.body) return;
    await sendSupportMessage(item.body, item.client_message_id);
  }
  window.sendChatMessage = function () {
    var input = el('chatInput');
    if (!input) return;
    var text = input.value.trim();
    if (!text || state.supportBusy) return;
    input.value = ''; input.style.height = '';
    sendSupportMessage(text);
  };
  window.handleChatEnter = function (event) {
    if (event && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      window.sendChatMessage();
    }
  };
  async function startNewSupport() {
    state.supportMessages = [];
    try { await openConversation('support', true); }
    catch (e) {}
  }

  function currentTranscript() {
    return parseJSON(readStorage('FORM_CHAT_MESSAGES_MODULAR', '[]'), []);
  }
  function currentConsultData() {
    return parseJSON(readStorage('FORM_CHAT_USER_DATA_MODULAR', '{}'), {}) || {};
  }
  function redactionValues() {
    var data = currentConsultData();
    return [data.name, data.phone, data.messengerId].filter(function (v) { return typeof v === 'string' && v.trim().length >= 3; });
  }
  async function ensureConsultConversation(newConversation) {
    return openConversation('consultation', !!newConversation);
  }
  async function syncConsultationTranscript() {
    if (!state.consultationConversation) return;
    var transcript = currentTranscript();
    if (!Array.isArray(transcript) || !transcript.length) return;
    var clean = transcript.slice(-100).map(function (item, index) {
      return {
        index: index,
        sender: item && item.sender === 'شما' ? 'شما' : 'سیستم',
        text: String(item && item.text != null ? item.text : '').slice(0, 2500)
      };
    });
    try {
      await api('sync_transcript', {
        conversation_id: state.consultationConversation.id,
        transcript: clean,
        redact_values: redactionValues()
      });
    } catch (error) {
      setNotice(el('consultationModal'), error.message || 'ذخیره تاریخچه مشاوره انجام نشد.', true);
    }
  }
  function scheduleTranscriptSync() {
    if (state.transcriptTimer) window.clearTimeout(state.transcriptTimer);
    state.transcriptTimer = window.setTimeout(function () { syncConsultationTranscript(); }, 900);
  }
  async function initializeConsultation() {
    var modal = el('consultationModal');
    if (!modal) return;
    if (modal.dataset.atrakChatV44 !== '1') {
      modal.dataset.atrakChatV44 = '1';
      ensureToolbar(modal, 'consultation');
      ensureHistoryDrawer(modal, 'consultation');
    }
    if (isPanelOpen(modal) && !state.consultationConversation) {
      try { await ensureConsultConversation(false); } catch (e) {}
    }
    if (state.consultationConversation) scheduleTranscriptSync();
  }
  var legacyStartConsultation = null;
  async function startNewConsultation() {
    try {
      if (typeof legacyStartConsultation === 'function') legacyStartConsultation.call(window);
    } catch (e) {}
    try { await ensureConsultConversation(true); }
    catch (error) { setNotice(el('consultationModal'), error.message, true); }
    scheduleTranscriptSync();
  }
  function submitLegacyConsultation(message) {
    return (async function () {
      try {
        if (!state.consultationConversation) await ensureConsultConversation(false);
        await api('consultation_submit', {
          conversation_id: state.consultationConversation.id,
          message: message,
          transcript: currentTranscript().slice(-100).map(function (item, index) {
            return { index: index, sender: item && item.sender === 'شما' ? 'شما' : 'سیستم', text: String(item && item.text != null ? item.text : '').slice(0, 2500) };
          }),
          redact_values: redactionValues()
        });
        setNotice(el('consultationModal'), 'درخواست مشاوره به سامانه مدرسه تحویل شد.', false);
        return new Response(JSON.stringify({ ok: true, message: 'درخواست با موفقیت تحویل شد.' }), {
          status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      } catch (error) {
        setNotice(el('consultationModal'), error.message || 'ارسال درخواست مشاوره انجام نشد.', true);
        return new Response(JSON.stringify({ ok: false, message: error.message || 'ارسال درخواست مشاوره انجام نشد.' }), {
          status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }
    })();
  }

  // The old consultation wizard is retained, but its transcript is synchronised to the
  // private database and its final Bale delivery is redirected through the secure chat API.
  var originalSetItem = Storage.prototype.setItem;
  if (!Storage.prototype.__atrakChatV44StoragePatched) {
    Storage.prototype.setItem = function (key, value) {
      var result = originalSetItem.apply(this, arguments);
      if (key === 'FORM_CHAT_MESSAGES_MODULAR') scheduleTranscriptSync();
      return result;
    };
    Storage.prototype.__atrakChatV44StoragePatched = true;
  }
  var oldFetch = window.fetch;
  window.fetch = function (resource, options) {
    var url = '';
    try { url = typeof resource === 'string' ? resource : (resource && resource.url) || ''; } catch (e) {}
    if (url.indexOf('/functions/v1/super-handler') !== -1 && options && typeof options.body === 'string') {
      try {
        var payload = JSON.parse(options.body);
        if (payload && typeof payload.message === 'string' && payload.message.indexOf('📋 درخواست مشاوره جدید از سایت') === 0) {
          return submitLegacyConsultation(payload.message);
        }
      } catch (e) {}
    }
    return oldFetch.apply(this, arguments);
  };

  function closeChatSurfaces(keep) {
    if (keep !== 'support') {
      var support = el('chatModal');
      if (support) {
        support.style.display = 'none';
        support.classList.remove('atrak-mobile-fullscreen-active');
        support.setAttribute('aria-hidden', 'true');
      }
    }
    if (keep !== 'consultation') {
      var consultation = el('consultationModal');
      if (consultation) {
        consultation.classList.remove('active', 'atrak-mobile-fullscreen-active');
        consultation.style.removeProperty('display');
        consultation.setAttribute('aria-hidden', 'true');
      }
    }
    if (keep !== 'ai') {
      var ai = el('atrakAiPanel');
      if (ai && ai.classList.contains('is-open')) {
        var close = el('atrakAiClose');
        if (close) close.click();
      }
    }
  }

  function bindExclusiveChatLaunchers() {
    if (document.documentElement.dataset.atrakExclusiveChatLaunchers === '1') return;
    document.documentElement.dataset.atrakExclusiveChatLaunchers = '1';
    document.addEventListener('click', function (event) {
      var target = event.target && event.target.closest
        ? event.target.closest('#atrakAiLauncher')
        : null;
      if (!target) return;
      var panel = el('atrakAiPanel');
      var alreadyOpen = !!(panel && panel.classList.contains('is-open'));
      if (!alreadyOpen) closeChatSurfaces('ai');
    }, true);
  }

  function wrapToggle(name, channel) {
    var old = window[name];
    if (typeof old !== 'function' || old.__atrakV44Wrapped) return;
    var wrapped = function () {
      var modal = el(channel === 'support' ? 'chatModal' : 'consultationModal');
      var wasOpen = !!(modal && isPanelOpen(modal));
      // Only one conversation surface may be visible at a time on desktop or mobile.
      if (!wasOpen) closeChatSurfaces(channel);
      var result = old.apply(this, arguments);
      window.setTimeout(function () {
        var current = el(channel === 'support' ? 'chatModal' : 'consultationModal');
        if (current && isPanelOpen(current)) {
          if (channel === 'support') initializeSupport();
          else initializeConsultation();
        }
      }, 90);
      return result;
    };
    wrapped.__atrakV44Wrapped = true;
    window[name] = wrapped;
  }

  function initAll() {
    initializeSupport();
    initializeConsultation();
    bindExclusiveChatLaunchers();
    wrapToggle('toggleChatModal', 'support');
    wrapToggle('toggleConsultationModal', 'consultation');
    if (typeof window.startNewAtrakConsultationRequest === 'function' && !window.startNewAtrakConsultationRequest.__atrakV44Wrapped) {
      legacyStartConsultation = window.startNewAtrakConsultationRequest;
      var newStart = function () {
        var result = legacyStartConsultation.apply(this, arguments);
        state.consultationConversation = null;
        window.setTimeout(function () {
          ensureConsultConversation(true).then(syncConsultationTranscript).catch(function (error) {
            setNotice(el('consultationModal'), error.message || 'گفت‌وگوی جدید ساخته نشد.', true);
          });
        }, 50);
        return result;
      };
      newStart.__atrakV44Wrapped = true;
      window.startNewAtrakConsultationRequest = newStart;
      var controls = el('form-chat-controls');
      if (controls && !controls.dataset.atrakNewBound) {
        controls.dataset.atrakNewBound = '1';
        controls.addEventListener('click', function (event) {
          if (event.target.closest('#fc-new-request')) {
            state.consultationConversation = null;
            window.setTimeout(function () { ensureConsultConversation(true).then(syncConsultationTranscript).catch(function () {}); }, 80);
          }
        }, true);
      }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll, { once: true });
  else initAll();

  // Re-bind after client auth changes; signed-in student history is account-linked.
  try {
    var authClient = getAuthClient();
    if (authClient && authClient.auth && typeof authClient.auth.onAuthStateChange === 'function') {
      authClient.auth.onAuthStateChange(function () {
        state.identity = null;
        state.supportConversation = null;
        state.consultationConversation = null;
        if (isPanelOpen(el('chatModal'))) initializeSupport();
        if (isPanelOpen(el('consultationModal'))) initializeConsultation();
      });
    }
  } catch (e) {}

  window.AtrakChatV44 = {
    refresh: function () { return Promise.all([refreshSupportHistory(), syncConsultationTranscript()]); },
    getIdentity: function () { return state.identity; },
    openHistory: showHistory
  };
})();