/* ══════════════════════════════════════════════════════════════
   피클 합동 비서실 — app.js
   저장 방식: 기본 localStorage, Firebase Realtime Database 주소를
   연결하면 자동으로 실시간 동기화(REST + 4초 폴링)로 바뀝니다.
   ══════════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  var STORE_KEY = 'pickle-office/state/v1';
  var DB_KEY = 'pickle-office/db-url/v1';
  var POLL_MS = 4000;

  var STATE_LABEL = {
    active: '일하는 중',
    meeting: '회의 중',
    away: '자리 비움',
    waiting: '대기 중'
  };

  var ZONE_META = [
    { id: 'meeting', icon: '🗓️', name: '회의 테이블', wide: true },
    { id: 'desk', icon: '🪑', name: '메인 데스크', wide: false },
    { id: 'booth', icon: '🛠️', name: '작업실 부스', wide: false },
    { id: 'lounge', icon: '☕', name: '라운지', wide: true }
  ];

  var ZONE_DEFAULTS = {
    meeting: { status: '비어 있음', note: '안건은 회의실 탭에 모아 두면 편해요.' },
    desk: { status: '피클이가 상주 중', note: '피클이의 자리예요. 눌러서 상태를 바꿀 수 있어요.' },
    booth: { status: '비어 있음', note: '작업실 탭에서 카드를 골라 시작해 보세요.' },
    lounge: { status: '여유', note: '잠깐 쉬어 가는 자리예요.' }
  };

  var ZONE_SUGGESTIONS = ['비어 있음', '사용 중', '회의 중', '자리 비움'];

  var COLS = [
    { id: 'todo', name: '할 일' },
    { id: 'doing', name: '진행 중' },
    { id: 'done', name: '완료' }
  ];

  /* ── 작은 도우미 ─────────────────────────── */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function clampText(value, max) {
    var text = String(value === null || value === undefined ? '' : value).trim();
    return text.length > max ? text.slice(0, max) : text;
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function timeLabel(ts) {
    if (!ts) return '';
    var now = new Date();
    var then = new Date(ts);
    var diff = now.getTime() - then.getTime();
    if (diff < 0) diff = 0;
    if (diff < 60000) return '방금 전';
    if (diff < 3600000) return Math.floor(diff / 60000) + '분 전';

    var sameDay = now.getFullYear() === then.getFullYear() &&
      now.getMonth() === then.getMonth() && now.getDate() === then.getDate();
    var hm = pad2(then.getHours()) + ':' + pad2(then.getMinutes());
    if (sameDay) return '오늘 ' + hm;

    var yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    var isYest = yest.getFullYear() === then.getFullYear() &&
      yest.getMonth() === then.getMonth() && yest.getDate() === then.getDate();
    if (isYest) return '어제 ' + hm;

    return (then.getMonth() + 1) + '월 ' + then.getDate() + '일 ' + hm;
  }

  var toastTimer = null;
  function toast(message) {
    var box = $('#toast');
    if (!box) return;
    box.textContent = message;
    box.hidden = false;
    // 레이아웃 확정 후 클래스 적용
    void box.offsetWidth;
    box.classList.add('is-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      box.classList.remove('is-show');
      setTimeout(function () { if (!box.classList.contains('is-show')) box.hidden = true; }, 240);
    }, 2200);
  }

  /* ── 상태 ────────────────────────────────── */

  function defaultState() {
    var zones = {};
    ZONE_META.forEach(function (z) {
      zones[z.id] = {
        status: ZONE_DEFAULTS[z.id].status,
        note: ZONE_DEFAULTS[z.id].note
      };
    });
    return {
      v: 1,
      zones: zones,
      members: [{
        id: 'm_pickle',
        name: '피클이',
        initial: 'ㅍ',
        state: 'active',
        bubble: '오늘도 사무실 지키는 중',
        role: '나의 피클',
        fixed: true
      }],
      messages: [],
      tasks: [],
      updatedAt: Date.now()
    };
  }

  function sanitize(raw) {
    var base = defaultState();
    if (!raw || typeof raw !== 'object') return base;

    var out = { v: 1, zones: {}, members: [], messages: [], tasks: [], updatedAt: Number(raw.updatedAt) || Date.now() };

    ZONE_META.forEach(function (z) {
      var src = raw.zones && raw.zones[z.id] ? raw.zones[z.id] : null;
      out.zones[z.id] = {
        status: src ? clampText(src.status, 40) || ZONE_DEFAULTS[z.id].status : ZONE_DEFAULTS[z.id].status,
        note: src ? clampText(src.note, 200) : ZONE_DEFAULTS[z.id].note
      };
    });

    if (Array.isArray(raw.members)) {
      raw.members.forEach(function (m) {
        if (!m || !m.id) return;
        out.members.push({
          id: String(m.id),
          name: clampText(m.name, 20) || '이름 없음',
          initial: clampText(m.initial, 2) || 'ㅍ',
          state: STATE_LABEL[m.state] ? m.state : 'waiting',
          bubble: clampText(m.bubble, 60),
          role: clampText(m.role, 20),
          fixed: !!m.fixed
        });
      });
    }
    if (!out.members.length) out.members = base.members;
    if (!out.members.some(function (m) { return m.fixed; })) {
      out.members.unshift(base.members[0]);
    }

    if (Array.isArray(raw.messages)) {
      raw.messages.forEach(function (m) {
        if (!m || !m.text) return;
        out.messages.push({
          id: String(m.id || uid('msg')),
          author: clampText(m.author, 20) || '이름 없음',
          kind: ['안건', '결정', '메모'].indexOf(m.kind) >= 0 ? m.kind : '메모',
          text: clampText(m.text, 300),
          createdAt: Number(m.createdAt) || Date.now()
        });
      });
      out.messages.sort(function (a, b) { return b.createdAt - a.createdAt; });
    }

    if (Array.isArray(raw.tasks)) {
      raw.tasks.forEach(function (t) {
        if (!t || !t.title) return;
        out.tasks.push({
          id: String(t.id || uid('task')),
          title: clampText(t.title, 80),
          owner: clampText(t.owner, 20),
          col: ['todo', 'doing', 'done'].indexOf(t.col) >= 0 ? t.col : 'todo',
          createdAt: Number(t.createdAt) || Date.now(),
          movedAt: Number(t.movedAt) || 0
        });
      });
    }

    return out;
  }

  var app = {
    state: defaultState(),
    dbUrl: '',
    mode: 'local',
    pollTimer: null,
    lastRemoteRaw: '',
    lastPushedRaw: '',
    pushTimer: null,
    filter: '전체',
    editingZone: null,
    editingMember: null,
    lastFocus: null
  };

  /* ── 저장 ────────────────────────────────── */

  function persistLocal() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(app.state));
    } catch (e) {
      // 저장 공간이 가득 찬 경우 조용히 넘어간다.
    }
    updateFooter();
  }

  function loadLocal() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return false;
      app.state = sanitize(JSON.parse(raw));
      return true;
    } catch (e) {
      return false;
    }
  }

  function updateFooter() {
    var el = $('#foot-save');
    if (!el) return;
    el.textContent = '저장 위치: ' + (app.dbUrl ? '실시간 DB (Firebase)' : '이 브라우저');
  }

  function save() {
    app.state.updatedAt = Date.now();
    persistLocal();
    schedulePush();
  }

  /* ── 동기화 모드 표시 ────────────────────── */

  function setMode(mode, text) {
    app.mode = mode;
    var pill = $('#sync-pill');
    var label = $('#sync-text');
    if (!pill || !label) return;
    pill.setAttribute('data-mode', mode);
    label.textContent = text;
    var titleMap = {
      local: '이 브라우저에만 저장 중',
      live: '실시간 DB와 연결됨',
      syncing: '실시간 DB 연결 확인 중',
      error: '실시간 DB 연결에 문제가 있어요'
    };
    pill.title = titleMap[mode] || '';
  }

  /* ── Firebase REST 동기화 ────────────────── */

  function normalizeDbUrl(raw) {
    var url = String(raw || '').trim();
    if (!url) return '';
    if (url.indexOf('http://') === 0) url = 'https://' + url.slice(7);
    if (url.charAt(url.length - 1) === '/') url = url.slice(0, -1);
    return url;
  }

  function validateDbUrl(url) {
    if (!url) return '주소를 입력해 주세요.';
    if (!/^https:\/\//i.test(url)) return 'https:// 로 시작하는 주소를 넣어 주세요.';
    try {
      var parsed = new URL(url);
      if (!parsed.hostname || parsed.hostname.indexOf('.') < 0) {
        return '주소 형식을 확인해 주세요. (예: https://내프로젝트-default-rtdb.firebaseio.com)';
      }
    } catch (e) {
      return '주소 형식을 확인해 주세요.';
    }
    return '';
  }

  function remoteGet(url) {
    return fetch(url + '/office.json', { cache: 'no-store' }).then(function (res) {
      if (res.status === 401 || res.status === 403) {
        throw new Error('권한이 없어요. Firebase 규칙(Rules)에서 office 경로의 읽기·쓰기를 허용해 주세요.');
      }
      if (res.status === 404) {
        throw new Error('그 주소에서 데이터베이스를 찾지 못했어요. URL을 다시 확인해 주세요.');
      }
      if (!res.ok) throw new Error('연결에 실패했어요. (HTTP ' + res.status + ')');
      return res.json();
    });
  }

  function remotePut(url, data) {
    return fetch(url + '/office.json', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }).then(function (res) {
      if (res.status === 401 || res.status === 403) {
        throw new Error('쓰기 권한이 없어요. Firebase 규칙(Rules)을 확인해 주세요.');
      }
      if (!res.ok) throw new Error('저장에 실패했어요. (HTTP ' + res.status + ')');
      return true;
    });
  }

  function schedulePush() {
    if (!app.dbUrl) return;
    if (app.pushTimer) clearTimeout(app.pushTimer);
    app.pushTimer = setTimeout(function () {
      app.pushTimer = null;
      pushNow();
    }, 600);
  }

  function pushNow() {
    if (!app.dbUrl) return Promise.resolve();
    var payload = JSON.parse(JSON.stringify(app.state));
    payload.updatedAt = Date.now();
    var raw = JSON.stringify(payload);
    return remotePut(app.dbUrl, payload).then(function () {
      app.lastPushedRaw = raw;
      app.lastRemoteRaw = raw;
      if (app.mode !== 'live') setMode('live', '실시간 연결됨');
    }).catch(function (err) {
      setMode('error', '연결 오류');
      toast(err.message || '실시간 저장에 실패했어요');
    });
  }

  function applyRemote(remote) {
    app.state = sanitize(remote);
    persistLocal();
    renderAll();
  }

  function pollOnce() {
    if (!app.dbUrl) return Promise.resolve();
    if (document.hidden) return Promise.resolve();
    return remoteGet(app.dbUrl).then(function (remote) {
      var raw = JSON.stringify(remote);
      if (raw === app.lastRemoteRaw) return;

      if (raw === app.lastPushedRaw) {
        app.lastRemoteRaw = raw;
        return;
      }

      app.lastRemoteRaw = raw;

      if (remote === null) {
        pushNow();
        return;
      }
      if (typeof remote === 'object') {
        applyRemote(remote);
        toast('다른 곳에서 바뀐 내용을 가져왔어요');
      }
      if (app.mode !== 'live') setMode('live', '실시간 연결됨');
    }).catch(function (err) {
      setMode('error', '연결 오류');
      if (!app.pollErrorShown) {
        app.pollErrorShown = true;
        toast(err.message || '실시간 연결이 끊겼어요');
      }
    });
  }

  function startPolling() {
    stopPolling();
    app.pollTimer = setInterval(function () { pollOnce(); }, POLL_MS);
  }

  function stopPolling() {
    if (app.pollTimer) clearInterval(app.pollTimer);
    app.pollTimer = null;
  }

  function connect(url) {
    var clean = normalizeDbUrl(url);
    var problem = validateDbUrl(clean);
    if (problem) return Promise.reject(new Error(problem));

    setMode('syncing', '연결 확인 중…');
    return remoteGet(clean).then(function (remote) {
      if (remote && typeof remote === 'object') {
        app.state = sanitize(remote);
        persistLocal();
        renderAll();
        app.lastRemoteRaw = JSON.stringify(remote);
        app.lastPushedRaw = app.lastRemoteRaw;
      } else {
        var payload = JSON.parse(JSON.stringify(app.state));
        payload.updatedAt = Date.now();
        return remotePut(clean, payload).then(function () {
          app.lastPushedRaw = JSON.stringify(payload);
          app.lastRemoteRaw = app.lastPushedRaw;
        });
      }
      return true;
    }).then(function () {
      app.dbUrl = clean;
      app.pollErrorShown = false;
      try { localStorage.setItem(DB_KEY, clean); } catch (e) { /* 무시 */ }
      setMode('live', '실시간 연결됨');
      updateFooter();
      startPolling();
      return true;
    }).catch(function (err) {
      setMode(app.dbUrl ? 'live' : 'local', app.dbUrl ? '실시간 연결됨' : '로컬 저장 모드');
      throw err;
    });
  }

  function disconnect() {
    stopPolling();
    app.dbUrl = '';
    app.lastRemoteRaw = '';
    app.lastPushedRaw = '';
    try { localStorage.removeItem(DB_KEY); } catch (e) { /* 무시 */ }
    setMode('local', '로컬 저장 모드');
    updateFooter();
  }

  /* ── 렌더: 오피스 맵 ─────────────────────── */

  function zoneTone(status) {
    var s = String(status || '');
    if (/비어|여유|없음|미사용/.test(s)) return 'free';
    if (/자리\s*비|외출|잠시|부재/.test(s)) return 'away';
    return 'busy';
  }

  function renderZones() {
    var wrap = $('#floorplan');
    if (!wrap) return;
    var pickle = app.state.members[0] || null;

    wrap.innerHTML = ZONE_META.map(function (meta) {
      var zone = app.state.zones[meta.id] || { status: '', note: '' };
      var tone = zoneTone(zone.status);
      var occupant = '';
      if (meta.id === 'desk' && pickle) {
        occupant = '<span class="zone-occupant">' +
          '<span class="mini-ava">' + esc(pickle.initial) + '</span>' + esc(pickle.name) + '</span>';
      }
      return '' +
        '<button type="button" class="zone' + (meta.wide ? ' zone-wide' : '') +
          (tone === 'busy' ? ' is-busy' : tone === 'away' ? ' is-away' : '') + '"' +
          ' data-zone="' + esc(meta.id) + '" aria-label="' + esc(meta.name + ' 상태 바꾸기') + '">' +
          '<span class="zone-top"><span class="zone-ico" aria-hidden="true">' + meta.icon + '</span>' +
            '<span class="zone-name">' + esc(meta.name) + '</span></span>' +
          '<span class="zone-status">' + esc(zone.status || '상태 없음') + '</span>' +
          occupant +
          (zone.note ? '<span class="zone-note">' + esc(zone.note) + '</span>' : '') +
        '</button>';
    }).join('');
  }

  function renderMembers() {
    var wrap = $('#members');
    if (!wrap) return;

    var members = app.state.members;
    var html = members.map(function (m) {
      var role = m.role ? '<span class="member-role">' + esc(m.role) + '</span>' : '';
      return '' +
        '<button type="button" class="member" data-member="' + esc(m.id) + '">' +
          '<span class="ava" data-state="' + esc(m.state) + '">' + esc(m.initial) +
            '<span class="ava-badge" aria-hidden="true"></span></span>' +
          '<span class="member-info">' +
            '<span class="member-name">' + esc(m.name) + role + '</span>' +
            '<span class="member-bubble">' + esc(m.bubble || STATE_LABEL[m.state] || '') + '</span>' +
          '</span>' +
        '</button>';
    }).join('');

    var guests = members.filter(function (m) { return !m.fixed; }).length;
    var slots = Math.max(1, 3 - guests);
    for (var i = 0; i < slots; i++) {
      html += '' +
        '<button type="button" class="member member-empty" data-member-new="1">' +
          '<span class="ava" aria-hidden="true">+</span>' +
          '<span class="member-info">' +
            '<span class="member-name">다른 피클 합류 대기</span>' +
            '<span class="member-bubble">눌러서 이름을 정해 두세요</span>' +
          '</span>' +
        '</button>';
    }

    wrap.innerHTML = html;
  }

  /* ── 렌더: 회의실 ────────────────────────── */

  function authorOptions() {
    var names = app.state.members.map(function (m) { return m.name; });
    names.push('나');
    return names;
  }

  function renderAuthorSelects() {
    var names = authorOptions();
    ['#msg-author', '#task-owner'].forEach(function (sel) {
      var el = $(sel);
      if (!el) return;
      var keep = el.value;
      el.innerHTML = names.map(function (n) {
        return '<option value="' + esc(n) + '">' + esc(n) + '</option>';
      }).join('');
      if (names.indexOf(keep) >= 0) el.value = keep;
    });
  }

  function renderMeeting() {
    var board = $('#meeting-board');
    if (!board) return;

    var counts = { '전체': app.state.messages.length, '안건': 0, '결정': 0, '메모': 0 };
    app.state.messages.forEach(function (m) { counts[m.kind] = (counts[m.kind] || 0) + 1; });

    $all('.filter-count').forEach(function (el) {
      var key = el.getAttribute('data-count');
      el.textContent = String(counts[key] || 0);
    });

    var list = app.state.messages.filter(function (m) {
      return app.filter === '전체' || m.kind === app.filter;
    });

    if (!list.length) {
      var msg = app.state.messages.length
        ? '이 종류의 글은 아직 없어요.'
        : '아직 회의실이 조용해요.';
      board.innerHTML = '<div class="empty"><strong>' + esc(msg) + '</strong>' +
        '위에 안건이나 메모를 남기면, 함께 쓰는 피클에게도 보여요.</div>';
      return;
    }

    board.innerHTML = list.map(function (m) {
      return '' +
        '<article class="msg" data-kind="' + esc(m.kind) + '" data-msg="' + esc(m.id) + '">' +
          '<div class="msg-body">' +
            '<div class="msg-head">' +
              '<span class="msg-author">' + esc(m.author) + '</span>' +
              '<span class="msg-kind" data-kind="' + esc(m.kind) + '">' + esc(m.kind) + '</span>' +
              '<span class="msg-time" title="' + esc(new Date(m.createdAt).toLocaleString('ko-KR')) + '">' +
                esc(timeLabel(m.createdAt)) + '</span>' +
            '</div>' +
            '<p class="msg-text">' + esc(m.text) + '</p>' +
          '</div>' +
          '<button type="button" class="msg-del" data-msg-del="' + esc(m.id) + '" aria-label="이 글 지우기">✕</button>' +
        '</article>';
    }).join('');
  }

  /* ── 렌더: 작업실 ────────────────────────── */

  function renderWork() {
    var wrap = $('#kanban');
    if (!wrap) return;

    var tasks = app.state.tasks;

    wrap.innerHTML = COLS.map(function (col) {
      var items = tasks.filter(function (t) { return t.col === col.id; })
        .sort(function (a, b) { return (b.movedAt || b.createdAt) - (a.movedAt || a.createdAt); });

      var cards = items.length ? items.map(function (t) {
        var idx = COLS.map(function (c) { return c.id; }).indexOf(t.col);
        var left = idx > 0
          ? '<button type="button" class="task-btn icon-only" data-task-move="' + esc(t.id) + '" data-dir="-1" aria-label="왼쪽 단계로 옮기기">◀</button>'
          : '<button type="button" class="task-btn icon-only" disabled aria-hidden="true">◀</button>';
        var right = idx < COLS.length - 1
          ? '<button type="button" class="task-btn icon-only" data-task-move="' + esc(t.id) + '" data-dir="1" aria-label="오른쪽 단계로 옮기기">▶</button>'
          : '<button type="button" class="task-btn icon-only" disabled aria-hidden="true">▶</button>';

        return '' +
          '<article class="task' + (t.col === 'done' ? ' is-done' : '') + '" draggable="true" data-task="' + esc(t.id) + '">' +
            '<div class="task-title">' + esc(t.title) + '</div>' +
            '<div class="task-foot">' +
              '<div class="task-meta">' +
                (t.owner ? '<span class="task-owner">' + esc(t.owner) + '</span>' : '') +
                '<span class="task-time">' + esc(timeLabel(t.createdAt)) + '</span>' +
              '</div>' +
              '<div class="task-actions">' + left + right +
                '<button type="button" class="task-btn icon-only" data-task-del="' + esc(t.id) + '" aria-label="할 일 지우기">🗑</button>' +
              '</div>' +
            '</div>' +
          '</article>';
      }).join('') : '<div class="empty">비어 있음</div>';

      return '' +
        '<section class="col" data-col="' + col.id + '" aria-label="' + esc(col.name) + '">' +
          '<div class="col-head">' +
            '<span class="col-dot" aria-hidden="true"></span>' +
            '<span class="col-title">' + esc(col.name) + '</span>' +
            '<span class="col-count">' + items.length + '</span>' +
          '</div>' +
          '<div class="col-body">' + cards + '</div>' +
        '</section>';
    }).join('');

    renderProgress();
  }

  function renderProgress() {
    var total = app.state.tasks.length;
    var done = app.state.tasks.filter(function (t) { return t.col === 'done'; }).length;
    var pct = total ? Math.round((done / total) * 100) : 0;

    var label = $('#progress-label');
    var fill = $('#progress-fill');
    var sub = $('#progress-sub');
    if (label) label.textContent = pct + '%';
    if (fill) fill.style.width = pct + '%';
    if (sub) {
      if (!total) sub.textContent = '아직 작업이 없어요. 첫 할 일을 추가해 보세요.';
      else if (done === total) sub.textContent = '모두 끝났어요. 오늘도 수고했어요!';
      else sub.textContent = total + '개 중 ' + done + '개 완료 · 남은 일 ' + (total - done) + '개';
    }
  }

  /* ── 전체 렌더 ───────────────────────────── */

  function renderAll() {
    renderZones();
    renderMembers();
    renderAuthorSelects();
    renderMeeting();
    renderWork();
    updateFooter();
  }

  /* ── 탭 ──────────────────────────────────── */

  var TAB_IDS = ['office', 'meeting', 'work'];

  function selectTab(id) {
    if (TAB_IDS.indexOf(id) < 0) id = 'office';
    TAB_IDS.forEach(function (key) {
      var tab = $('#tab-' + key);
      var panel = $('#panel-' + key);
      if (!tab || !panel) return;
      var on = key === id;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      panel.hidden = !on;
      panel.classList.toggle('is-active', on);
    });
    try {
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', '#' + id);
      }
    } catch (e) { /* file:// 등에서 무시 */ }
  }

  /* ── 모달 ────────────────────────────────── */

  var openModalEl = null;

  function openModal(id) {
    var modal = $('#modal-' + id);
    if (!modal) return;
    app.lastFocus = document.activeElement;
    modal.hidden = false;
    openModalEl = modal;
    document.body.style.overflow = 'hidden';
    var focusTarget = modal.querySelector('input, textarea, select, button');
    if (focusTarget) setTimeout(function () { focusTarget.focus(); }, 60);
  }

  function closeModal(id) {
    var modal = $('#modal-' + id);
    if (!modal) return;
    modal.hidden = true;
    if (openModalEl === modal) openModalEl = null;
    document.body.style.overflow = '';
    if (app.lastFocus && app.lastFocus.focus) {
      try { app.lastFocus.focus(); } catch (e) { /* 무시 */ }
    }
  }

  function closeTopModal() {
    if (!openModalEl) return;
    var id = openModalEl.id.replace('modal-', '');
    closeModal(id);
  }

  /* ── 자리(존) 편집 ───────────────────────── */

  function openZone(zoneId) {
    var meta = ZONE_META.filter(function (z) { return z.id === zoneId; })[0];
    if (!meta) return;
    var zone = app.state.zones[zoneId] || { status: '', note: '' };
    app.editingZone = zoneId;

    $('#modal-zone-title').textContent = meta.icon + ' ' + meta.name;
    $('#zone-status').value = zone.status || '';
    $('#zone-note').value = zone.note || '';
    $('#zone-suggest').innerHTML = ZONE_SUGGESTIONS.map(function (s) {
      return '<button type="button" class="suggest-btn" data-suggest="' + esc(s) + '">' + esc(s) + '</button>';
    }).join('');

    openModal('zone');
  }

  function saveZone() {
    if (!app.editingZone) return;
    var zone = app.state.zones[app.editingZone];
    if (!zone) return;
    zone.status = clampText($('#zone-status').value, 40) || '비어 있음';
    zone.note = clampText($('#zone-note').value, 200);
    save();
    renderZones();
    closeModal('zone');
    toast('자리 상태를 저장했어요');
  }

  /* ── 멤버 편집 ───────────────────────────── */

  function openMember(memberId) {
    var member = memberId ? app.state.members.filter(function (m) { return m.id === memberId; })[0] : null;
    app.editingMember = member ? member.id : null;

    var isNew = !member;
    $('#modal-member-title').textContent = isNew ? '다른 피클 합류시키기' : '멤버 상태';
    $('#member-name').value = member ? member.name : '';
    $('#member-initial').value = member ? member.initial : '';
    $('#member-state').value = member ? member.state : 'waiting';
    $('#member-bubble').value = member ? member.bubble : '';
    $('#btn-member-remove').hidden = !member || member.fixed;
    $('#member-name').readOnly = false;

    openModal('member');
  }

  function saveMember() {
    var name = clampText($('#member-name').value, 20);
    if (!name) {
      toast('이름을 적어 주세요');
      $('#member-name').focus();
      return;
    }
    var initial = clampText($('#member-initial').value, 2) || name.charAt(0);
    var state = $('#member-state').value;
    var bubble = clampText($('#member-bubble').value, 60);

    var existing = app.editingMember
      ? app.state.members.filter(function (m) { return m.id === app.editingMember; })[0]
      : null;

    if (existing) {
      existing.name = name;
      existing.initial = initial;
      existing.state = state;
      existing.bubble = bubble;
    } else {
      app.state.members.push({
        id: uid('m'),
        name: name,
        initial: initial,
        state: state,
        bubble: bubble,
        role: '합류한 피클',
        fixed: false
      });
    }

    save();
    renderMembers();
    renderZones();
    renderAuthorSelects();
    renderMeeting();
    closeModal('member');
    toast(existing ? '멤버 정보를 저장했어요' : name + ' 님이 합류했어요');
  }

  function removeMember() {
    if (!app.editingMember) return;
    var member = app.state.members.filter(function (m) { return m.id === app.editingMember; })[0];
    if (!member || member.fixed) return;
    if (!window.confirm('"' + member.name + '" 멤버를 이 사무실에서 뺄까요?')) return;
    app.state.members = app.state.members.filter(function (m) { return m.id !== member.id; });
    save();
    renderAll();
    closeModal('member');
    toast('멤버를 뺐어요');
  }

  /* ── 회의실 동작 ─────────────────────────── */

  var currentKind = '안건';

  function submitMessage() {
    var text = clampText($('#msg-text').value, 300);
    if (!text) {
      toast('내용을 적어 주세요');
      $('#msg-text').focus();
      return;
    }
    var author = $('#msg-author').value || '피클이';
    app.state.messages.unshift({
      id: uid('msg'),
      author: author,
      kind: currentKind,
      text: text,
      createdAt: Date.now()
    });
    save();
    $('#msg-text').value = '';
    $('#msg-counter').textContent = '0 / 300';
    renderMeeting();
    toast('회의실에 남겼어요');
  }

  function deleteMessage(id) {
    var target = app.state.messages.filter(function (m) { return m.id === id; })[0];
    if (!target) return;
    if (!window.confirm('이 글을 지울까요?\n\n' + target.text.slice(0, 60))) return;
    app.state.messages = app.state.messages.filter(function (m) { return m.id !== id; });
    save();
    renderMeeting();
    toast('글을 지웠어요');
  }

  /* ── 작업실 동작 ─────────────────────────── */

  function addTask() {
    var title = clampText($('#task-title').value, 80);
    if (!title) {
      toast('할 일을 적어 주세요');
      $('#task-title').focus();
      return;
    }
    app.state.tasks.unshift({
      id: uid('task'),
      title: title,
      owner: $('#task-owner').value || '',
      col: 'todo',
      createdAt: Date.now(),
      movedAt: Date.now()
    });
    save();
    $('#task-title').value = '';
    renderWork();
    toast('할 일을 추가했어요');
  }

  function moveTask(id, dir) {
    var task = app.state.tasks.filter(function (t) { return t.id === id; })[0];
    if (!task) return;
    var order = COLS.map(function (c) { return c.id; });
    var idx = order.indexOf(task.col) + dir;
    if (idx < 0 || idx >= order.length) return;
    task.col = order[idx];
    task.movedAt = Date.now();
    save();
    renderWork();
  }

  function setTaskCol(id, col) {
    var task = app.state.tasks.filter(function (t) { return t.id === id; })[0];
    if (!task || task.col === col) return;
    task.col = col;
    task.movedAt = Date.now();
    save();
    renderWork();
  }

  function deleteTask(id) {
    var task = app.state.tasks.filter(function (t) { return t.id === id; })[0];
    if (!task) return;
    if (!window.confirm('이 할 일을 지울까요?\n\n' + task.title)) return;
    app.state.tasks = app.state.tasks.filter(function (t) { return t.id !== id; });
    save();
    renderWork();
    toast('할 일을 지웠어요');
  }

  /* ── DB 모달 ─────────────────────────────── */

  function openDbModal() {
    $('#db-url').value = app.dbUrl || '';
    $('#btn-db-disconnect').hidden = !app.dbUrl;
    var status = $('#db-status');
    status.textContent = app.dbUrl ? '지금 실시간 DB에 연결되어 있어요.' : '아직 연결하지 않았어요. 지금은 이 브라우저에 저장됩니다.';
    status.className = 'db-status' + (app.dbUrl ? ' is-ok' : '');
    openModal('db');
  }

  function dbStatus(text, kind) {
    var el = $('#db-status');
    if (!el) return;
    el.textContent = text;
    el.className = 'db-status' + (kind ? ' is-' + kind : '');
  }

  function testDb() {
    var clean = normalizeDbUrl($('#db-url').value);
    var problem = validateDbUrl(clean);
    if (problem) {
      dbStatus(problem, 'err');
      return;
    }
    dbStatus('연결을 확인하는 중…', 'busy');
    remoteGet(clean).then(function (remote) {
      if (remote && typeof remote === 'object') {
        dbStatus('연결됐어요. 서버에 이미 사무실 데이터가 있습니다. (“연결하고 저장”을 누르면 그 내용을 가져옵니다.)', 'ok');
      } else {
        dbStatus('연결됐어요. 아직 서버가 비어 있습니다. (“연결하고 저장”을 누르면 이 브라우저 내용이 올라갑니다.)', 'ok');
      }
    }).catch(function (err) {
      dbStatus(err.message || '연결에 실패했어요.', 'err');
    });
  }

  function doConnect() {
    var clean = normalizeDbUrl($('#db-url').value);
    var problem = validateDbUrl(clean);
    if (problem) {
      dbStatus(problem, 'err');
      return;
    }
    dbStatus('연결하는 중…', 'busy');
    connect(clean).then(function () {
      dbStatus('실시간 DB에 연결됐어요. 이제 이 페이지를 여는 모든 피클이 같은 내용을 봅니다.', 'ok');
      $('#btn-db-disconnect').hidden = false;
      closeModal('db');
      toast('실시간 DB에 연결했어요');
    }).catch(function (err) {
      dbStatus(err.message || '연결에 실패했어요.', 'err');
    });
  }

  function doDisconnect() {
    if (!app.dbUrl) return;
    if (!window.confirm('실시간 DB 연결을 해제할까요?\n서버에 저장된 내용은 그대로 남고, 이 브라우저는 로컬 저장 모드로 돌아갑니다.')) return;
    disconnect();
    $('#btn-db-disconnect').hidden = true;
    dbStatus('연결을 해제했어요. 이제 이 브라우저에만 저장됩니다.', 'busy');
    toast('연결을 해제했어요');
  }

  function resetAll() {
    if (!window.confirm('이 브라우저의 내용을 모두 지우고 처음 상태로 돌아갈까요?\n되돌릴 수 없습니다.')) return;
    app.state = defaultState();
    persistLocal();
    renderAll();
    if (app.dbUrl) schedulePush();
    closeModal('db');
    toast('처음 상태로 되돌렸어요');
  }

  function copyRules() {
    var text = $('#rules-code').textContent;
    var done = function () { toast('규칙을 복사했어요'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { toast('직접 선택해서 복사해 주세요'); });
    } else {
      toast('직접 선택해서 복사해 주세요');
    }
  }

  /* ── 이벤트 연결 ─────────────────────────── */

  function bind() {
    // 탭
    $all('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () { selectTab(tab.getAttribute('data-tab')); });
      tab.addEventListener('keydown', function (e) {
        var idx = TAB_IDS.indexOf(tab.getAttribute('data-tab'));
        var next = -1;
        if (e.key === 'ArrowRight') next = (idx + 1) % TAB_IDS.length;
        if (e.key === 'ArrowLeft') next = (idx - 1 + TAB_IDS.length) % TAB_IDS.length;
        if (e.key === 'Home') next = 0;
        if (e.key === 'End') next = TAB_IDS.length - 1;
        if (next < 0) return;
        e.preventDefault();
        selectTab(TAB_IDS[next]);
        var target = $('#tab-' + TAB_IDS[next]);
        if (target) target.focus();
      });
    });

    // 오피스 맵
    var floor = $('#floorplan');
    if (floor) {
      floor.addEventListener('click', function (e) {
        var zone = e.target.closest('[data-zone]');
        if (zone) openZone(zone.getAttribute('data-zone'));
      });
    }

    var members = $('#members');
    if (members) {
      members.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-member], [data-member-new]');
        if (!btn) return;
        if (btn.hasAttribute('data-member-new')) openMember(null);
        else openMember(btn.getAttribute('data-member'));
      });
    }

    // 회의실
    var msgForm = $('#msg-form');
    if (msgForm) {
      msgForm.addEventListener('submit', function (e) { e.preventDefault(); submitMessage(); });
    }
    var msgText = $('#msg-text');
    if (msgText) {
      msgText.addEventListener('input', function () {
        $('#msg-counter').textContent = msgText.value.length + ' / 300';
      });
      msgText.addEventListener('keydown', function (e) {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          submitMessage();
        }
      });
    }
    var kindChips = $('#kind-chips');
    if (kindChips) {
      kindChips.addEventListener('click', function (e) {
        var chip = e.target.closest('[data-kind]');
        if (!chip) return;
        currentKind = chip.getAttribute('data-kind');
        $all('.chip', kindChips).forEach(function (c) {
          c.classList.toggle('is-active', c === chip);
        });
      });
    }
    var filters = $('#msg-filters');
    if (filters) {
      filters.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-filter]');
        if (!btn) return;
        app.filter = btn.getAttribute('data-filter');
        $all('.filter', filters).forEach(function (f) {
          f.classList.toggle('is-active', f === btn);
        });
        renderMeeting();
      });
    }
    var board = $('#meeting-board');
    if (board) {
      board.addEventListener('click', function (e) {
        var del = e.target.closest('[data-msg-del]');
        if (del) deleteMessage(del.getAttribute('data-msg-del'));
      });
    }

    // 작업실
    var taskForm = $('#task-form');
    if (taskForm) {
      taskForm.addEventListener('submit', function (e) { e.preventDefault(); addTask(); });
    }

    var kanban = $('#kanban');
    if (kanban) {
      kanban.addEventListener('click', function (e) {
        var mv = e.target.closest('[data-task-move]');
        if (mv) {
          moveTask(mv.getAttribute('data-task-move'), Number(mv.getAttribute('data-dir')));
          return;
        }
        var del = e.target.closest('[data-task-del]');
        if (del) deleteTask(del.getAttribute('data-task-del'));
      });

      kanban.addEventListener('dragstart', function (e) {
        var card = e.target.closest('[data-task]');
        if (!card) return;
        card.classList.add('is-dragging');
        try {
          e.dataTransfer.setData('text/plain', card.getAttribute('data-task'));
          e.dataTransfer.effectAllowed = 'move';
        } catch (err) { /* 무시 */ }
      });
      kanban.addEventListener('dragend', function (e) {
        var card = e.target.closest('[data-task]');
        if (card) card.classList.remove('is-dragging');
        $all('.col', kanban).forEach(function (c) { c.classList.remove('is-drop'); });
      });
      kanban.addEventListener('dragover', function (e) {
        var col = e.target.closest('[data-col]');
        if (!col) return;
        e.preventDefault();
        col.classList.add('is-drop');
      });
      kanban.addEventListener('dragleave', function (e) {
        var col = e.target.closest('[data-col]');
        if (col) col.classList.remove('is-drop');
      });
      kanban.addEventListener('drop', function (e) {
        var col = e.target.closest('[data-col]');
        if (!col) return;
        e.preventDefault();
        col.classList.remove('is-drop');
        var id = '';
        try { id = e.dataTransfer.getData('text/plain'); } catch (err) { /* 무시 */ }
        if (id) setTaskCol(id, col.getAttribute('data-col'));
      });
    }

    // 모달 공통
    $all('[data-close]').forEach(function (el) {
      el.addEventListener('click', function () { closeModal(el.getAttribute('data-close')); });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeTopModal();
    });

    // DB
    var btnDb = $('#btn-db');
    if (btnDb) btnDb.addEventListener('click', openDbModal);
    var btnTest = $('#btn-db-test');
    if (btnTest) btnTest.addEventListener('click', testDb);
    var btnConnect = $('#btn-db-connect');
    if (btnConnect) btnConnect.addEventListener('click', doConnect);
    var btnDisc = $('#btn-db-disconnect');
    if (btnDisc) btnDisc.addEventListener('click', doDisconnect);
    var btnReset = $('#btn-reset');
    if (btnReset) btnReset.addEventListener('click', resetAll);
    var btnCopy = $('#btn-copy-rules');
    if (btnCopy) btnCopy.addEventListener('click', copyRules);
    var dbUrl = $('#db-url');
    if (dbUrl) {
      dbUrl.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); doConnect(); }
      });
    }

    // 자리
    var zoneSave = $('#btn-zone-save');
    if (zoneSave) zoneSave.addEventListener('click', saveZone);
    var zoneSuggest = $('#zone-suggest');
    if (zoneSuggest) {
      zoneSuggest.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-suggest]');
        if (!btn) return;
        $('#zone-status').value = btn.getAttribute('data-suggest');
      });
    }

    // 멤버
    var memberSave = $('#btn-member-save');
    if (memberSave) memberSave.addEventListener('click', saveMember);
    var memberRemove = $('#btn-member-remove');
    if (memberRemove) memberRemove.addEventListener('click', removeMember);

    // 다른 탭의 변경 반영
    window.addEventListener('storage', function (e) {
      if (e.key !== STORE_KEY || app.dbUrl) return;
      loadLocal();
      renderAll();
      toast('다른 탭의 내용을 반영했어요');
    });

    // 주소의 #해시로 방을 바로 열기 (#meeting, #work)
    window.addEventListener('hashchange', function () {
      selectTab(window.location.hash.replace('#', '') || 'office');
    });

    // 화면 복귀 시 즉시 확인
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && app.dbUrl) pollOnce();
    });

    window.addEventListener('pagehide', function () {
      if (app.dbUrl && app.pushTimer) {
        clearTimeout(app.pushTimer);
        app.pushTimer = null;
        pushNow();
      }
    });
  }

  /* ── 시작 ────────────────────────────────── */

  function start() {
    var label = $('#today-label');
    if (label) {
      var now = new Date();
      label.textContent = now.getFullYear() + '.' + pad2(now.getMonth() + 1) + '.' + pad2(now.getDate()) +
        ' (' + ['일', '월', '화', '수', '목', '금', '토'][now.getDay()] + ')';
    }

    loadLocal();
    try { app.dbUrl = normalizeDbUrl(localStorage.getItem(DB_KEY) || ''); } catch (e) { app.dbUrl = ''; }

    renderAll();
    bind();

    if (window.location.hash) {
      selectTab(window.location.hash.replace('#', ''));
    } else {
      selectTab('office');
    }

    if (app.dbUrl) {
      setMode('syncing', '연결 확인 중…');
      pollOnce().then(function () {
        setMode('live', '실시간 연결됨');
        startPolling();
      }).catch(function () {
        setMode('error', '연결 오류');
      });
    } else {
      setMode('local', '로컬 저장 모드');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
