/* ══════════════════════════════════════════════════════════════
   피클 비서실 v2 — app.js
   · 대시보드: 진행/일정/완료/보류 + 분류·검색 필터 + 타임라인
   · 비서실: 직접 그린 아이소메트릭 방(room.svg) 위 인터랙션
   · 회의실·작업실·실시간 DB 동기화는 v1 그대로 유지
   저장 방식: 기본 localStorage, Firebase RTDB 주소를 연결하면
   자동으로 실시간 동기화(REST + 4초 폴링)로 바뀝니다.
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

  // 방 안의 구역 → 대시보드 분류
  var ROOM_ZONES = {
    career: { cats: ['career'], icon: '💼', name: '채용·커리어' },
    beauty: { cats: ['beauty'], icon: '💄', name: '뷰티·일정' },
    studio: { cats: ['shorts'], icon: '🎬', name: '쇼츠·스튜디오' },
    archive: { cats: ['archive'], icon: '🗺️', name: '지도·생활정리' },
    lounge: { cats: ['money', 'trip'], icon: '✈️', name: '여행·쇼핑·수익화' },
    desk: { cats: null, icon: '🟢', name: '피클이의 데스크' },
    meeting: { tab: 'meeting', icon: '🗣️', name: '회의 테이블' }
  };

  var STATUS_ORDER = { active: 0, upcoming: 1, hold: 2, done: 3 };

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
      zones[z.id] = { status: ZONE_DEFAULTS[z.id].status, note: ZONE_DEFAULTS[z.id].note };
    });
    return {
      v: 1,
      zones: zones,
      members: [{
        id: 'm_pickle',
        name: '피클이',
        initial: 'ㅍ',
        state: 'active',
        bubble: '오늘은 비서실을 v2로 올렸어요',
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
    lastFocus: null,
    dash: { status: 'all', cats: [], q: '' }
  };

  /* ── 저장 ────────────────────────────────── */

  function persistLocal() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(app.state));
    } catch (e) { /* 저장 공간이 가득 찬 경우 조용히 넘어간다. */ }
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

  /* ── Firebase REST 동기화 (v1 그대로) ────── */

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

  /* ══════════════════════════════════════════
     대시보드
     ══════════════════════════════════════════ */

  function D() {
    return window.PICKLE_DATA || { items: [], categories: [], status: {}, timeline: [] };
  }

  function catById(id) {
    var found = null;
    D().categories.forEach(function (c) { if (c.id === id) found = c; });
    return found;
  }

  function parseDate(value) {
    if (!value) return null;
    var m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (!m) {
      var d = new Date(value);
      return isNaN(d.getTime()) ? null : d;
    }
    return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
  }

  function dayDiff(date) {
    if (!date) return null;
    var now = new Date();
    var a = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var b = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    return Math.round((b - a) / 86400000);
  }

  function dueLabel(item) {
    if (item.status === 'done') {
      var d = parseDate(item.date);
      return d ? (d.getMonth() + 1) + '/' + d.getDate() + ' 완료' : '';
    }
    if (!item.due) return '';
    var due = parseDate(item.due);
    var diff = dayDiff(due);
    if (diff === null) return '';
    var hm = item.due.length > 10 ? ' ' + pad2(due.getHours()) + ':' + pad2(due.getMinutes()) : '';
    if (diff === 0) return 'D-DAY' + hm;
    if (diff > 0) return 'D-' + diff + hm;
    return 'D+' + Math.abs(diff) + ' 지남';
  }

  function dueSoon(item) {
    if (!item.due) return false;
    var diff = dayDiff(parseDate(item.due));
    return diff !== null && diff <= 7;
  }

  function matchQuery(item, q) {
    if (!q) return true;
    var linkText = (item.links || []).map(function (l) { return l.label; }).join(' ');
    var hay = (item.title + ' ' + (item.detail || '') + ' ' + (item.tags || []).join(' ') + ' ' +
      (item.location || '') + ' ' + linkText + ' ' +
      (catById(item.cat) ? catById(item.cat).name : '')).toLowerCase();
    return hay.indexOf(q.toLowerCase()) >= 0;
  }

  function dashItems() {
    var d = app.dash;
    return D().items.filter(function (it) {
      if (d.status !== 'all' && it.status !== d.status) return false;
      if (d.cats.length && d.cats.indexOf(it.cat) < 0) return false;
      if (!matchQuery(it, d.q)) return false;
      return true;
    });
  }

  function countBy(status) {
    return D().items.filter(function (it) { return it.status === status; }).length;
  }

  function nearestDue() {
    var best = null;
    D().items.forEach(function (it) {
      if (it.status !== 'upcoming' || !it.due) return;
      var d = parseDate(it.due);
      if (!best || d < best.date) best = { date: d, item: it };
    });
    return best;
  }

  function renderDate() {
    var el = $('#dash-date');
    if (!el) return;
    var now = new Date();
    var days = ['일', '월', '화', '수', '목', '금', '토'];
    el.textContent = now.getFullYear() + '년 ' + (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' +
      days[now.getDay()] + '요일';
  }

  function renderKPIs() {
    var box = $('#kpis');
    if (!box) return;
    var active = countBy('active');
    var upcoming = countBy('upcoming');
    var done = countBy('done');
    var hold = countBy('hold');
    var near = nearestDue();

    var nearCap = '예정된 일정 없음';
    if (near) {
      var dd = near.date;
      var timePart = near.item.due.indexOf('T') > 0
        ? ' ' + pad2(dd.getHours()) + ':' + pad2(dd.getMinutes()) : '';
      nearCap = (dd.getMonth() + 1) + '/' + dd.getDate() + timePart + ' · ' +
        dueLabel(near.item).replace(/\s*\d+:\d+$/, '');
    }

    var cards = [
      { key: 'active', icon: '🟢', label: '진행 중', n: active, cap: '지금 피클이가 굴리는 중', tone: 'active' },
      { key: 'upcoming', icon: '🔔', label: '다가오는 일정', n: upcoming, tone: 'upcoming', cap: nearCap },
      { key: 'done', icon: '✅', label: '완료한 일', n: done, cap: '비서실에 쌓인 성과', tone: 'done' },
      { key: 'hold', icon: '⏸️', label: '보류·대기', n: hold, cap: '케이님 결정을 기다리는 중', tone: 'hold' }
    ];

    box.innerHTML = cards.map(function (c) {
      var on = app.dash.status === c.key;
      return '' +
        '<button type="button" class="kpi kpi-' + c.tone + (on ? ' is-on' : '') + '" data-kpi="' + c.key + '" ' +
          'aria-pressed="' + (on ? 'true' : 'false') + '">' +
          '<span class="kpi-ico" aria-hidden="true">' + c.icon + '</span>' +
          '<span class="kpi-body">' +
            '<span class="kpi-label">' + esc(c.label) + '</span>' +
            '<span class="kpi-n">' + c.n + '</span>' +
          '</span>' +
          '<span class="kpi-cap">' + esc(c.cap) + '</span>' +
        '</button>';
    }).join('');

    var sub = $('#dash-sub');
    if (sub) {
      var nearest = '';
      if (near) {
        var dd = dueLabel(near.item);
        nearest = ' · 다음 일정 ' + dd;
      }
      sub.textContent = '비서실에 정리된 ' + D().items.length + '건 가운데 ' + active + '건이 진행 중' + nearest;
    }
  }

  function renderStatusChips() {
    var box = $('#status-chips');
    if (!box) return;
    var counts = { all: D().items.length, active: countBy('active'), upcoming: countBy('upcoming'), hold: countBy('hold'), done: countBy('done') };
    $all('.chip2', box).forEach(function (btn) {
      var key = btn.getAttribute('data-status');
      btn.classList.toggle('is-active', app.dash.status === key);
      btn.setAttribute('aria-pressed', app.dash.status === key ? 'true' : 'false');
      var n = btn.querySelector('[data-n]');
      if (n) n.textContent = counts[key] || 0;
    });
  }

  function renderCatChips() {
    var box = $('#cat-chips');
    if (!box) return;
    var active = app.dash.cats;
    box.innerHTML = D().categories.map(function (c) {
      var n = D().items.filter(function (it) { return it.cat === c.id; }).length;
      var on = active.indexOf(c.id) >= 0;
      return '<button type="button" class="chip2 chip2-cat' + (on ? ' is-active' : '') + '" ' +
        'data-cat="' + esc(c.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span class="chip2-ico" aria-hidden="true">' + c.icon + '</span>' + esc(c.name) +
        ' <span class="chip2-n">' + n + '</span></button>';
    }).join('');
  }

  function itemLinks(it) {
    var links = it.links || [];
    if (!links.length) return '';
    return '<div class="item-links">' + links.map(function (l) {
      return '<a class="item-link" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer" ' +
        'title="' + esc(l.label) + ' — 새 창에서 열기">' +
        '<span class="il-ico" aria-hidden="true">↗</span>' + esc(l.label) + '</a>';
    }).join('') + '</div>';
  }

  function itemCard(it) {
    var cat = catById(it.cat);
    var due = dueLabel(it);
    var st = D().status[it.status] || { label: it.status, tone: it.status };
    var tags = (it.tags || []).map(function (t) { return '<span class="tag">#' + esc(t) + '</span>'; }).join('');
    var dueCls = '';
    if (it.status === 'upcoming') {
      var diff = dayDiff(parseDate(it.due));
      if (diff !== null && diff <= 2) dueCls = ' is-soon';
    }
    var hasFoot = !!(it.location || (it.links && it.links.length));
    var foot = hasFoot ? '' +
      '<div class="item-foot">' +
        (it.location ? '<p class="item-loc"><span class="item-loc-tag">위치</span>' +
          '<span class="item-loc-text">' + esc(it.location) + '</span></p>' : '') +
        itemLinks(it) +
      '</div>' : '';
    return '' +
      '<article class="item item-' + esc(it.status) + '" data-item="' + esc(it.id) + '">' +
        '<div class="item-top">' +
          '<span class="pill pill-' + esc(st.tone) + '"><i aria-hidden="true"></i>' + esc(st.label) + '</span>' +
          (due ? '<span class="item-due' + dueCls + '">' + esc(due) + '</span>' : '') +
          '<span class="item-cat" title="' + esc(cat ? cat.name : '') + '" aria-hidden="true">' + (cat ? cat.icon : '') + '</span>' +
        '</div>' +
        '<h4 class="item-title">' + esc(it.title) + '</h4>' +
        (it.detail ? '<p class="item-detail">' + esc(it.detail) + '</p>' : '') +
        (tags ? '<div class="item-tags">' + tags + '</div>' : '') +
        foot +
      '</article>';
  }

  function renderResults() {
    var box = $('#dash-results');
    if (!box) return;
    var list = dashItems();
    var countEl = $('#dash-count');
    if (countEl) {
      countEl.textContent = list.length === D().items.length
        ? '전체 ' + list.length + '건'
        : list.length + '건 / 전체 ' + D().items.length + '건';
    }
    var reset = $('#dash-reset');
    if (reset) reset.hidden = !(app.dash.status !== 'all' || app.dash.cats.length || app.dash.q);

    if (!list.length) {
      box.innerHTML = '<div class="empty empty-big"><strong>조건에 맞는 일이 없어요.</strong>' +
        '검색어를 줄이거나 필터를 풀어 보세요.</div>';
      return;
    }

    var cats = D().categories.filter(function (c) {
      return list.some(function (it) { return it.cat === c.id; });
    });

    box.innerHTML = cats.map(function (c) {
      var items = list.filter(function (it) { return it.cat === c.id; })
        .sort(function (a, b) {
          var s = (STATUS_ORDER[a.status] || 9) - (STATUS_ORDER[b.status] || 9);
          if (s !== 0) return s;
          var da = a.due ? parseDate(a.due).getTime() : 0;
          var db = b.due ? parseDate(b.due).getTime() : 0;
          if (da && db) return da - db;
          var xa = a.date ? parseDate(a.date).getTime() : 0;
          var xb = b.date ? parseDate(b.date).getTime() : 0;
          return xb - xa;
        });
      var nActive = items.filter(function (i) { return i.status === 'active'; }).length;
      return '' +
        '<section class="cat-group">' +
          '<div class="cat-head">' +
            '<span class="cat-ico" aria-hidden="true">' + c.icon + '</span>' +
            '<h3>' + esc(c.name) + '</h3>' +
            '<span class="cat-n">' + items.length + '</span>' +
            (nActive ? '<span class="cat-live">진행 중 ' + nActive + '</span>' : '') +
            '<span class="cat-desc">' + esc(c.desc) + '</span>' +
          '</div>' +
          '<div class="cat-items">' + items.map(itemCard).join('') + '</div>' +
        '</section>';
    }).join('');
  }

  function renderCatBanner() {
    var el = $('#cat-banner');
    if (!el) return;
    if (!app.dash.cats.length) { el.hidden = true; el.innerHTML = ''; return; }
    var cats = app.dash.cats.map(catById).filter(Boolean);
    var list = dashItems();
    var n = list.length;
    var nActive = list.filter(function (i) { return i.status === 'active'; }).length;
    var nSoon = list.filter(function (i) { return i.status === 'upcoming' && dueSoon(i); }).length;
    el.hidden = false;
    el.innerHTML = '<span class="banner-ico" aria-hidden="true">' + cats.map(function (c) { return c.icon; }).join('') + '</span>' +
      '<span class="banner-text"><strong>' + cats.map(function (c) { return esc(c.name); }).join(' + ') + '</strong>' +
      '<span>' + n + '건' + (nActive ? ' · 진행 중 ' + nActive : '') + (nSoon ? ' · 이번 주 마감 ' + nSoon : '') + '</span></span>' +
      '<button type="button" class="banner-x" id="banner-x" aria-label="분류 필터 닫기">✕</button>';
  }

  function renderTimeline() {
    var box = $('#timeline');
    if (!box) return;
    box.innerHTML = D().timeline.map(function (t, i) {
      var d = parseDate(t.date);
      var day = d ? (d.getMonth() + 1) + '/' + d.getDate() : '';
      var cat = catById(t.cat);
      return '' +
        '<details class="tl-item"' + (i === 0 ? ' open' : '') + '>' +
          '<summary class="tl-summary">' +
            '<span class="tl-date">' + esc(day) + '</span>' +
            '<span class="tl-dot" aria-hidden="true">' + (cat ? cat.icon : '•') + '</span>' +
            '<span class="tl-title">' + esc(t.title) + '</span>' +
            '<span class="tl-chev" aria-hidden="true">⌄</span>' +
          '</summary>' +
          '<p class="tl-body">' + esc(t.detail) + '</p>' +
        '</details>';
    }).join('');
  }

  function renderDashboard() {
    renderDate();
    renderKPIs();
    renderStatusChips();
    renderCatChips();
    renderResults();
    renderCatBanner();
    renderTimeline();
  }

  function setDash(patch, opts) {
    Object.keys(patch).forEach(function (k) { app.dash[k] = patch[k]; });
    renderKPIs();
    renderStatusChips();
    renderCatChips();
    renderResults();
    renderCatBanner();
    if (opts && opts.scroll) {
      var el = $('#cat-banner');
      var target = (el && !el.hidden) ? el : $('#dash-results');
      if (target && target.scrollIntoView) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }

  /* ══════════════════════════════════════════
     비서실 — 아이소메트릭 방
     ══════════════════════════════════════════ */

  function setHot(zone, on) {
    $all('[data-zone="' + zone + '"]').forEach(function (el) {
      el.classList.toggle('is-hot', on);
    });
  }

  function openRoomZone(key) {
    var meta = ROOM_ZONES[key];
    if (!meta) return;
    if (meta.tab) {
      selectTab(meta.tab);
      toast('회의 테이블 — 회의실로 왔어요');
      return;
    }
    app.dash.status = 'all';
    app.dash.q = '';
    var q = $('#dash-q');
    if (q) q.value = '';
    app.dash.cats = meta.cats ? meta.cats.slice() : [];
    selectTab('dashboard');
    renderDashboard();
    var target = $('#cat-banner');
    if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast(meta.name + (meta.cats ? ' 카드를 펼쳤어요' : ' — 전체 보기'));
  }

  function buildRoomLabels() {
    var layer = $('#room-labels');
    if (!layer) return;
    var zones = $all('.rzone').filter(function (z) { return !z.getAttribute('data-nolabel'); });
    layer.innerHTML = zones.map(function (z) {
      var key = z.getAttribute('data-zone');
      var label = z.getAttribute('data-label') || key;
      var lx = parseFloat(z.getAttribute('data-lx') || '0');
      var ly = parseFloat(z.getAttribute('data-ly') || '0');
      return '<button type="button" class="room-label" data-zone="' + esc(key) + '" ' +
        'style="left:' + (lx / 1000 * 100).toFixed(3) + '%;top:' + (ly / 610 * 100).toFixed(3) + '%" ' +
        'aria-label="' + esc(label.replace(/^[^\s]+\s/, '')) + ' 구역 열기">' +
        '<span class="rl-ico" aria-hidden="true">' + esc(label.split(' ')[0]) + '</span>' +
        '<span class="rl-txt">' + esc(label.split(' ').slice(1).join(' ')) + '</span>' +
        (label.indexOf('데스크') >= 0 ? '<span class="rl-dot" data-state="active"></span>' : '') +
        '</button>';
    }).join('');

    layer.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-zone]');
      if (btn) openRoomZone(btn.getAttribute('data-zone'));
    });
    layer.addEventListener('mouseover', function (e) {
      var btn = e.target.closest('[data-zone]');
      if (btn) setHot(btn.getAttribute('data-zone'), true);
    });
    layer.addEventListener('mouseout', function (e) {
      var btn = e.target.closest('[data-zone]');
      if (btn) setHot(btn.getAttribute('data-zone'), false);
    });
  }

  function centerRoomStage() {
    var stage = $('#room-stage');
    var wrap = $('.room-svg-wrap');
    if (!stage || !wrap) return;
    if (stage.scrollWidth > stage.clientWidth + 4) {
      stage.scrollLeft = Math.max(0, (wrap.scrollWidth - stage.clientWidth) / 2);
    }
  }

  function renderRoomChips() {
    var box = $('#room-chips');
    if (!box) return;
    var order = ['career', 'beauty', 'studio', 'archive', 'lounge', 'meeting'];
    box.innerHTML = order.map(function (key) {
      var meta = ROOM_ZONES[key];
      var n = '';
      if (meta.cats) {
        n = D().items.filter(function (it) { return meta.cats.indexOf(it.cat) >= 0; }).length;
      } else if (key === 'meeting') {
        n = app.state.messages.length ? app.state.messages.length : '→';
      }
      return '<button type="button" class="room-chip" data-zone="' + key + '">' +
        '<span class="rc-ico" aria-hidden="true">' + meta.icon + '</span>' +
        '<span class="rc-name">' + esc(meta.name) + '</span>' +
        '<span class="rc-n">' + (n === '' ? '→' : n) + '</span></button>';
    }).join('');
  }

  function renderRoomLive() {
    var member = app.state.members[0];
    var text = $('#room-live-text');
    var dot = $('.room-live-dot');
    if (!member) return;
    if (text) text.textContent = member.name + ' · ' + (STATE_LABEL[member.state] || '대기 중') +
      (member.bubble ? ' — ' + member.bubble : '');
    if (dot) dot.setAttribute('data-state', member.state);
    var rl = $('.rl-dot');
    if (rl) rl.setAttribute('data-state', member.state);
  }

  function bindRoom() {
    var stage = $('#room-stage');
    if (!stage) return;
    stage.addEventListener('click', function (e) {
      var zone = e.target.closest('.rzone');
      if (zone) openRoomZone(zone.getAttribute('data-zone'));
    });
    stage.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var zone = e.target.closest('.rzone');
      if (!zone) return;
      e.preventDefault();
      openRoomZone(zone.getAttribute('data-zone'));
    });
    stage.addEventListener('mouseover', function (e) {
      var zone = e.target.closest('.rzone');
      if (zone) setHot(zone.getAttribute('data-zone'), true);
    });
    stage.addEventListener('mouseout', function (e) {
      var zone = e.target.closest('.rzone');
      if (zone) setHot(zone.getAttribute('data-zone'), false);
    });
    var chips = $('#room-chips');
    if (chips) {
      chips.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-zone]');
        if (btn) openRoomZone(btn.getAttribute('data-zone'));
      });
    }
  }

  /* ── 렌더: 자리(좌석) ────────────────────── */

  function zoneTone(status) {
    var s = String(status || '');
    if (/비어|여유|없음|미사용/.test(s)) return 'free';
    if (/자리\s*비|외출|잠시|부재/.test(s)) return 'away';
    return 'busy';
  }

  function renderSeats() {
    var wrap = $('#seats');
    if (!wrap) return;
    var pickle = app.state.members[0] || null;

    wrap.innerHTML = ZONE_META.map(function (meta) {
      var zone = app.state.zones[meta.id] || { status: '', note: '' };
      var tone = zoneTone(zone.status);
      var occupant = '';
      if (meta.id === 'desk' && pickle) {
        occupant = '<span class="zone-occupant"><span class="mini-ava">' + esc(pickle.initial) + '</span>' + esc(pickle.name) + '</span>';
      }
      return '' +
        '<button type="button" class="zone' + (meta.wide ? ' zone-wide' : '') +
          (tone === 'busy' ? ' is-busy' : tone === 'away' ? ' is-away' : '') + '"' +
          ' data-seat="' + esc(meta.id) + '" aria-label="' + esc(meta.name + ' 상태 바꾸기') + '">' +
          '<span class="zone-top"><span class="zone-ico" aria-hidden="true">' + meta.icon + '</span>' +
            '<span class="zone-name">' + esc(meta.name) + '</span></span>' +
          '<span class="zone-status">' + esc(zone.status || '상태 없음') + '</span>' +
          occupant +
          (zone.note ? '<span class="zone-note">' + esc(zone.note) + '</span>' : '') +
        '</button>';
    }).join('');
  }

  /* ── 렌더: 멤버 ──────────────────────────── */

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
    renderRoomLive();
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
      var msg = app.state.messages.length ? '이 종류의 글은 아직 없어요.' : '아직 회의실이 조용해요.';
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
    renderSeats();
    renderMembers();
    renderAuthorSelects();
    renderMeeting();
    renderWork();
    renderRoomChips();
    if (window.PICKLE_DATA) renderDashboard();
    updateFooter();
  }

  /* ── 탭 ──────────────────────────────────── */

  var TAB_IDS = ['dashboard', 'office', 'meeting', 'work'];

  function selectTab(id) {
    if (TAB_IDS.indexOf(id) < 0) id = 'dashboard';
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
    if (id === 'office') {
      centerRoomStage();
      setTimeout(centerRoomStage, 120);
    }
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

  /* ── 자리(좌석) 편집 ─────────────────────── */

  function openSeat(zoneId) {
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
    renderSeats();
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
        id: uid('m'), name: name, initial: initial, state: state, bubble: bubble,
        role: '합류한 피클', fixed: false
      });
    }

    save();
    renderMembers();
    renderSeats();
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
      id: uid('msg'), author: author, kind: currentKind, text: text, createdAt: Date.now()
    });
    save();
    $('#msg-text').value = '';
    $('#msg-counter').textContent = '0 / 300';
    renderMeeting();
    renderRoomChips();
    toast('회의실에 남겼어요');
  }

  function deleteMessage(id) {
    var target = app.state.messages.filter(function (m) { return m.id === id; })[0];
    if (!target) return;
    if (!window.confirm('이 글을 지울까요?\n\n' + target.text.slice(0, 60))) return;
    app.state.messages = app.state.messages.filter(function (m) { return m.id !== id; });
    save();
    renderMeeting();
    renderRoomChips();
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
      id: uid('task'), title: title, owner: $('#task-owner').value || '',
      col: 'todo', createdAt: Date.now(), movedAt: Date.now()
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
    if (problem) { dbStatus(problem, 'err'); return; }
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
    if (problem) { dbStatus(problem, 'err'); return; }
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

    // 대시보드: KPI
    var kpis = $('#kpis');
    if (kpis) {
      kpis.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-kpi]');
        if (!btn) return;
        var key = btn.getAttribute('data-kpi');
        setDash({ status: app.dash.status === key ? 'all' : key }, { scroll: true });
      });
    }

    // 대시보드: 상태 칩
    var statusChips = $('#status-chips');
    if (statusChips) {
      statusChips.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-status]');
        if (!btn) return;
        setDash({ status: btn.getAttribute('data-status') });
      });
    }

    // 대시보드: 분류 칩 (다중 선택)
    var catChips = $('#cat-chips');
    if (catChips) {
      catChips.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-cat]');
        if (!btn) return;
        var id = btn.getAttribute('data-cat');
        var next = app.dash.cats.slice();
        var at = next.indexOf(id);
        if (at >= 0) next.splice(at, 1); else next.push(id);
        setDash({ cats: next });
      });
    }

    // 대시보드: 검색
    var q = $('#dash-q');
    if (q) {
      var timer = null;
      q.addEventListener('input', function () {
        var clearBtn = $('#dash-q-clear');
        if (clearBtn) clearBtn.hidden = !q.value;
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () { setDash({ q: q.value.trim() }); }, 140);
      });
      q.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { q.value = ''; setDash({ q: '' }); }
      });
    }
    var qClear = $('#dash-q-clear');
    if (qClear) {
      qClear.addEventListener('click', function () {
        var input = $('#dash-q');
        if (input) { input.value = ''; input.focus(); }
        qClear.hidden = true;
        setDash({ q: '' });
      });
    }

    var reset = $('#dash-reset');
    if (reset) {
      reset.addEventListener('click', function () {
        var input = $('#dash-q');
        if (input) input.value = '';
        var clearBtn = $('#dash-q-clear');
        if (clearBtn) clearBtn.hidden = true;
        setDash({ status: 'all', cats: [], q: '' });
      });
    }

    var banner = $('#cat-banner');
    if (banner) {
      banner.addEventListener('click', function (e) {
        if (e.target.closest('#banner-x')) setDash({ cats: [] });
      });
    }

    // 자리(좌석)
    var seats = $('#seats');
    if (seats) {
      seats.addEventListener('click', function (e) {
        var seat = e.target.closest('[data-seat]');
        if (seat) openSeat(seat.getAttribute('data-seat'));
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
    if (msgForm) msgForm.addEventListener('submit', function (e) { e.preventDefault(); submitMessage(); });
    var msgText = $('#msg-text');
    if (msgText) {
      msgText.addEventListener('input', function () {
        $('#msg-counter').textContent = msgText.value.length + ' / 300';
      });
      msgText.addEventListener('keydown', function (e) {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); submitMessage(); }
      });
    }
    var kindChips = $('#kind-chips');
    if (kindChips) {
      kindChips.addEventListener('click', function (e) {
        var chip = e.target.closest('[data-kind]');
        if (!chip) return;
        currentKind = chip.getAttribute('data-kind');
        $all('.chip', kindChips).forEach(function (c) { c.classList.toggle('is-active', c === chip); });
      });
    }
    var filters = $('#msg-filters');
    if (filters) {
      filters.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-filter]');
        if (!btn) return;
        app.filter = btn.getAttribute('data-filter');
        $all('.filter', filters).forEach(function (f) { f.classList.toggle('is-active', f === btn); });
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
    if (taskForm) taskForm.addEventListener('submit', function (e) { e.preventDefault(); addTask(); });

    var kanban = $('#kanban');
    if (kanban) {
      kanban.addEventListener('click', function (e) {
        var mv = e.target.closest('[data-task-move]');
        if (mv) { moveTask(mv.getAttribute('data-task-move'), Number(mv.getAttribute('data-dir'))); return; }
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

    // 자리 저장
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

    // 주소의 #해시로 화면 바로 열기
    window.addEventListener('hashchange', function () {
      selectTab(window.location.hash.replace('#', '') || 'dashboard');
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

  /* ── 주소로 DB 연결 (?db=...) ─────────────── */

  function readDbParam() {
    try {
      var params = new URLSearchParams(window.location.search);
      var raw = params.get('db');
      return raw ? normalizeDbUrl(raw) : '';
    } catch (e) {
      return '';
    }
  }

  function clearDbParam() {
    try {
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, '', window.location.pathname + window.location.hash);
      }
    } catch (e) { /* file:// 등에서 무시 */ }
  }

  function connectStored() {
    if (!app.dbUrl) {
      setMode('local', '로컬 저장 모드');
      return;
    }
    setMode('syncing', '연결 확인 중…');
    pollOnce().then(function () {
      setMode('live', '실시간 연결됨');
      startPolling();
    }).catch(function () {
      setMode('error', '연결 오류');
    });
  }

  function connectFromParam(url) {
    var problem = validateDbUrl(url);
    if (problem) {
      clearDbParam();
      toast('주소의 DB 연결 주소를 쓸 수 없어요 — ' + problem);
      connectStored();
      return;
    }
    setMode('syncing', '연결 확인 중…');
    connect(url).then(function () {
      clearDbParam();
      toast('주소에 담긴 DB로 연결했어요');
    }).catch(function (err) {
      clearDbParam();
      toast('주소의 DB에 연결하지 못했어요 — ' + (err.message || '연결 오류'));
      if (app.dbUrl) {
        connectStored();
      } else {
        setMode('local', '로컬 저장 모드');
      }
    });
  }

  function start() {
    loadLocal();
    try { app.dbUrl = normalizeDbUrl(localStorage.getItem(DB_KEY) || ''); } catch (e) { app.dbUrl = ''; }

    var paramDb = readDbParam();

    renderAll();
    buildRoomLabels();
    bindRoom();
    bind();
    centerRoomStage();
    setTimeout(centerRoomStage, 120);
    window.addEventListener('resize', centerRoomStage);

    if (window.location.hash) {
      selectTab(window.location.hash.replace('#', ''));
    } else {
      selectTab('dashboard');
    }

    if (paramDb) connectFromParam(paramDb);
    else connectStored();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
