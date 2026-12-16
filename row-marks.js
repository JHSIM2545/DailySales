/* 행 설명마킹: 데이터 행 우클릭 → 색상(계약번호·계약처명 바탕) + 설명(계약처명 우측상단 점, 마우스 올리면 툴팁)
   모든 사용자 공통(Supabase row_marks 테이블). 수주개시/해약중지/인상인하/재개시/상품일보 그리드 공용. */
(function () {
  'use strict';
  var SUPABASE_URL = 'https://gpqlximhoqdybcewdfde.supabase.co';
  var SUPABASE_ANON_KEY = 'sb_publishable_xUnGxyLCc5TB5nv4keVQVw__grqGJkP';
  var TAB_SCOPE = { order_start: 'order', cancel: 'cancel', price_change: 'price', restart: 'restart', product_daily: 'productdaily' };
  var COLORS = [
    { c: '#fde2e4', n: '분홍' }, { c: '#ffe5d0', n: '살구' }, { c: '#fff3bf', n: '노랑' }, { c: '#d8f5d0', n: '연두' },
    { c: '#d0f0ec', n: '민트' }, { c: '#d6e8fb', n: '하늘' }, { c: '#e5dbf7', n: '연보라' }, { c: '#e6e6e6', n: '회색' }
  ];
  var MARKS = {};      // scope -> { rowId: {color, note} }
  var LOADED_AT = {};  // scope -> ms
  var obs = null, client = null, applying = false, menuEl = null, tipEl = null, ctx = null;

  function sb() {
    if (!client && window.supabase) client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    return client;
  }
  function curScope() { try { return TAB_SCOPE[currentTab] || null; } catch (e) { return null; } }
  function userName() { try { return (SESSION && SESSION.name) || ''; } catch (e) { return ''; } }

  /* ---------- 스타일 ---------- */
  var css = document.createElement('style');
  css.textContent =
    'td.mk-cell input,td.mk-cell select,td.mk-cell textarea{background:transparent !important;}' +
    'td.mk-has-note{position:relative;}' +
    '.mk-dot{position:absolute;top:2px;right:2px;width:8px;height:8px;border-radius:50%;background:#e11d48;box-shadow:0 0 0 1px #fff;cursor:help;z-index:3;}' +
    'tr.mk-pasted td{animation:mkPaste 1.2s ease-in-out 5;}@keyframes mkPaste{0%,100%{box-shadow:inset 0 0 0 9999px rgba(250,204,21,0);}50%{box-shadow:inset 0 0 0 9999px rgba(250,204,21,.55);}}' +
    '#mkTip{position:fixed;z-index:100000;max-width:300px;background:#1f2937;color:#fff;padding:8px 10px;border-radius:6px;font-size:12.5px;line-height:1.45;white-space:pre-wrap;word-break:break-all;box-shadow:0 4px 14px rgba(0,0,0,.3);pointer-events:none;display:none;}' +
    '#mkMenu{position:fixed;z-index:100001;width:248px;background:#fff;border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.22);padding:10px;font-size:13px;color:#1f2937;display:none;}' +
    '#mkMenu .mk-title{font-weight:700;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;}' +
    '#mkMenu .mk-sw{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;}' +
    '#mkMenu .mk-sw span{width:24px;height:24px;border-radius:6px;border:2px solid #fff;box-shadow:0 0 0 1px #cbd5e1;cursor:pointer;}' +
    '#mkMenu .mk-sw span.sel{box-shadow:0 0 0 2px #2563eb;}' +
    '#mkMenu .mk-sw span.none{background:repeating-linear-gradient(45deg,#fff,#fff 4px,#e5e7eb 4px,#e5e7eb 8px);}' +
    '#mkMenu textarea{width:100%;box-sizing:border-box;height:62px;resize:none;border:1px solid #cbd5e1;border-radius:6px;padding:6px;font-size:12.5px;font-family:inherit;}' +
    '#mkMenu .mk-btns{display:flex;gap:6px;margin-top:8px;}' +
    '#mkMenu button{flex:1;padding:6px 4px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;cursor:pointer;font-size:12px;}' +
    '#mkMenu button.mk-save{background:#2563eb;color:#fff;border-color:#2563eb;}' +
    '#mkMenu.mk-list{width:200px;padding:6px 0;}#mkMenu .mk-hd{padding:2px 12px 6px;font-size:11px;color:#64748b;border-bottom:1px solid #eef1f4;margin-bottom:4px;}#mkMenu .mk-item{padding:7px 14px;cursor:pointer;font-size:13px;}#mkMenu .mk-item:hover{background:#eef4ff;}#mkMenu .mk-item.dis{color:#b6bcc6;cursor:default;}#mkMenu .mk-item.dis:hover{background:transparent;}#mkMenu .mk-sep{height:1px;background:#e2e8f0;margin:4px 0;}' +
    '#mkMenu .mk-all{margin-top:6px;width:100%;color:#b91c1c;}';
  document.head.appendChild(css);

  /* ---------- 데이터 ---------- */
  function loadMarks(scope, force, cb) {
    if (!scope || !sb()) { if (cb) cb(); return; }
    if (!force && LOADED_AT[scope] && Date.now() - LOADED_AT[scope] < 20000) { if (cb) cb(); return; }
    sb().from('row_marks').select('row_id,color,note').eq('scope', scope).then(function (r) {
      if (r && !r.error) {
        var m = {};
        (r.data || []).forEach(function (x) { m[String(x.row_id)] = { color: x.color || '', note: x.note || '' }; });
        MARKS[scope] = m; LOADED_AT[scope] = Date.now();
      }
      if (cb) cb();
    });
  }

  /* ---------- 화면 반영 ---------- */
  function clearTable(tbl) {
    Array.prototype.forEach.call(tbl.querySelectorAll('td.mk-cell,td.mk-has-note'), function (td) {
      td.classList.remove('mk-cell', 'mk-has-note');
      td.style.removeProperty('background-color');
    });
    Array.prototype.forEach.call(tbl.querySelectorAll('.mk-dot'), function (d) { d.remove(); });
  }
  function applyMarks() {
    var scope = curScope();
    var content = document.getElementById('content');
    if (!scope || !content) return;
    var tbl = content.querySelector('table');
    if (!tbl) return;
    applying = true;
    try {
      clearTable(tbl);
      var m = MARKS[scope] || {};
      var ths = tbl.querySelectorAll('thead tr:first-child th');
      var iNo = -1, iNm = -1;
      Array.prototype.forEach.call(ths, function (th, i) {
        var t = (th.childNodes[0] && th.childNodes[0].nodeType === 3 ? th.childNodes[0].nodeValue : th.textContent || '').trim();
        if (t.indexOf('계약번호') === 0 && iNo < 0) iNo = i;
        if ((t.indexOf('계약처명') === 0 || t.indexOf('서비스제공처') === 0) && iNm < 0) iNm = i;
      });
      Array.prototype.forEach.call(tbl.querySelectorAll('tbody tr[data-id]'), function (tr) {
        var mk = m[String(tr.getAttribute('data-id'))];
        if (!mk) return;
        var tds = tr.children;
        [iNo, iNm].forEach(function (i) {
          if (i < 0 || !tds[i]) return;
          if (mk.color) { tds[i].classList.add('mk-cell'); tds[i].style.setProperty('background-color', mk.color, 'important'); }
        });
        if (mk.note && iNm >= 0 && tds[iNm]) {
          tds[iNm].classList.add('mk-has-note');
          var dot = document.createElement('span');
          dot.className = 'mk-dot'; dot.setAttribute('data-mknote', mk.note);
          tds[iNm].appendChild(dot);
        }
      });
    } finally { applying = false; if (obs) obs.takeRecords(); }
  }
  function refresh(force) { var s = curScope(); if (!s) return; loadMarks(s, force, applyMarks); }

  /* ---------- 툴팁 ---------- */
  function ensureTip() { if (!tipEl) { tipEl = document.createElement('div'); tipEl.id = 'mkTip'; document.body.appendChild(tipEl); } return tipEl; }
  var strippedTitles = [];
  function stripTitles(d) { // 점 위에서는 아래 필드의 기본 툴팁(title)이 겹쳐 뜨지 않도록 잠시 제거
    restoreTitles();
    var td = d.parentNode, nodes = [];
    for (var n = td; n && n !== document.body; n = n.parentNode) nodes.push(n);
    Array.prototype.forEach.call(td.querySelectorAll('[title]'), function (x) { nodes.push(x); });
    nodes.forEach(function (x) {
      if (x.hasAttribute && x.hasAttribute('title')) { strippedTitles.push([x, x.getAttribute('title')]); x.removeAttribute('title'); }
    });
  }
  function restoreTitles() {
    strippedTitles.forEach(function (a) { a[0].setAttribute('title', a[1]); });
    strippedTitles = [];
  }
  document.addEventListener('mouseover', function (e) {
    var d = e.target && e.target.classList && e.target.classList.contains('mk-dot') ? e.target : null;
    if (!d) return;
    stripTitles(d);
    var t = ensureTip(); t.textContent = d.getAttribute('data-mknote') || ''; t.style.display = 'block';
    var r = d.getBoundingClientRect();
    var x = Math.min(r.right + 6, window.innerWidth - t.offsetWidth - 8), y = r.bottom + 6;
    if (y + t.offsetHeight > window.innerHeight - 8) y = r.top - t.offsetHeight - 6;
    t.style.left = Math.max(4, x) + 'px'; t.style.top = Math.max(4, y) + 'px';
  });
  document.addEventListener('mouseout', function (e) {
    if (e.target && e.target.classList && e.target.classList.contains('mk-dot')) { restoreTitles(); if (tipEl) tipEl.style.display = 'none'; }
  });


  /* ---------- 필드 툴팁: 글자가 잘렸을 때만 표시 ---------- */
  document.addEventListener('mouseover', function (e) {
    var t = e.target;
    if (!t || !t.closest || (t.classList && t.classList.contains('mk-dot'))) return;
    var td = t.closest('#content tbody td');
    if (!td) return;
    var els = [];
    for (var n = t; n && n !== td.parentNode; n = n.parentNode) els.push(n);
    els.forEach(function (el) {
      var tag = el.tagName;
      if (tag === 'SELECT' || tag === 'TR' || tag === 'TBODY') return;
      var orig = el.getAttribute('data-mk-title');
      if (orig == null && el.hasAttribute('title')) { orig = el.getAttribute('title'); el.setAttribute('data-mk-title', orig); }
      var isInput = (tag === 'INPUT' || tag === 'TEXTAREA');
      var text = isInput ? el.value : (el.textContent || '').trim();
      var clipped = el.scrollWidth > el.clientWidth + 1;
      if (clipped && (isInput || tag === 'TD')) {
        var tip = orig != null && orig !== '' ? orig : text;
        if (tip) el.setAttribute('title', tip); else el.removeAttribute('title');
      } else if (el.hasAttribute('title') || orig != null) {
        el.removeAttribute('title');
      }
    });
  }, true);

  /* ---------- 우클릭 메뉴 (복사 / 붙여넣기 / 삭제 / 마킹 / 마킹해제) ---------- */
  var ROW_CLIP = null; // { scope, rows:[fields] }  — 행 복사본(같은 화면에서만 붙여넣기)
  function cfg(scope) {
    try {
      if (scope === 'order') return { rows: ROWS, fields: EDITABLE_FIELDS, save: 'saveOrderStartRow', del: 'deleteOrderStartRow', prefix: 'orderStartData_', reload: function () { loadData(false); } };
      if (scope === 'cancel') return { rows: CANCEL_ROWS, fields: CANCEL_EDITABLE_FIELDS, save: 'saveCancelRow', del: 'deleteCancelRow', prefix: 'cancelData_', reload: function () { loadCancelData(false); } };
      if (scope === 'price') return { rows: PRICE_ROWS, fields: PRICE_EDITABLE_FIELDS, save: 'savePriceRow', del: 'deletePriceRow', prefix: 'priceData_', reload: function () { loadPriceData(false); } };
      if (scope === 'restart') return { rows: RESTART_ROWS, fields: RESTART_EDITABLE_FIELDS, save: 'saveRestartRow', del: 'deleteRestartRow', prefix: 'restartData_', reload: function () { loadRestartData(false); } };
      if (scope === 'productdaily') return { rows: PRODUCT_DAILY_ROWS, fields: PRODUCT_DAILY_HEADERS, save: 'saveProductDailyRow', del: 'deleteProductDailyRow', prefix: 'productDailyData', reload: function () { loadProductDailyData(false); } };
    } catch (e) {}
    return null;
  }
  function canDelete(scope) {
    try {
      return { order: typeof deleteRow, cancel: typeof deleteCancelGridRow, price: typeof deletePriceGridRow, restart: typeof deleteRestartGridRow, productdaily: typeof deleteProductDailyRow }[scope] === 'function';
    } catch (e) { return false; }
  }
  function targetIds(scope, clickedId) {
    var c = cfg(scope), ids = [];
    try {
      if (c && c.rows && typeof FLAGGED_SET !== 'undefined') ids = c.rows.map(function (r) { return String(r.id); }).filter(function (id) { return FLAGGED_SET.has(id); });
    } catch (e) {}
    return ids.length ? { ids: ids, selected: true } : { ids: [String(clickedId)], selected: false };
  }
  function afterChange(scope) {
    var c = cfg(scope);
    try { clearScopeCacheKeys_(c.prefix); } catch (e) {}
    try { c.reload(); } catch (e) {}
    try { onDataChanged_(scope); } catch (e) {}
  }
  function closeMenu() { if (menuEl) menuEl.style.display = 'none'; ctx = null; }
  function ensureMenu() {
    if (menuEl) return menuEl;
    menuEl = document.createElement('div'); menuEl.id = 'mkMenu';
    menuEl.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    menuEl.addEventListener('contextmenu', function (e) { e.preventDefault(); e.stopPropagation(); });
    document.body.appendChild(menuEl);
    return menuEl;
  }
  function placeMenu(x, y) {
    var m = menuEl;
    m.style.display = 'block';
    m.style.left = Math.max(4, Math.min(x, window.innerWidth - m.offsetWidth - 6)) + 'px';
    m.style.top = Math.max(4, Math.min(y, window.innerHeight - m.offsetHeight - 8)) + 'px';
  }
  function openMenu(x, y, scope, clickedId) {
    var t = targetIds(scope, clickedId);
    var marks = MARKS[scope] || {};
    var anyMarked = t.ids.some(function (id) { return marks[id] && (marks[id].color || marks[id].note); });
    var n = t.ids.length, suffix = t.selected ? ' (선택 ' + n + '건)' : '';
    var canPaste = ROW_CLIP && ROW_CLIP.scope === scope && ROW_CLIP.rows.length;
    ctx = { scope: scope, ids: t.ids, x: x, y: y, color: '' };
    function item(id, label, enabled) { return '<div class="mk-item' + (enabled ? '' : ' dis') + '" data-act="' + id + '">' + label + '</div>'; }
    var m = ensureMenu();
    m.className = 'mk-list';
    m.innerHTML =
      '<div class="mk-hd">' + (t.selected ? '선택한 ' + n + '건에 적용' : '이 행에 적용') + '</div>' +
      item('copy', '복사' + suffix, true) +
      item('paste', '붙여넣기' + (canPaste ? ' (' + ROW_CLIP.rows.length + '건)' : ''), !!canPaste) +
      (canDelete(scope) ? item('delete', '삭제' + suffix, true) : '') +
      '<div class="mk-sep"></div>' +
      item('mark', '마킹' + suffix, true) +
      item('unmark', '마킹해제' + suffix, anyMarked);
    Array.prototype.forEach.call(m.querySelectorAll('.mk-item'), function (el) {
      el.onclick = function () { if (el.classList.contains('dis')) return; runAct(el.getAttribute('data-act')); };
    });
    placeMenu(x, y);
  }
  function runAct(act) {
    var c = ctx; if (!c) return;
    var scope = c.scope, ids = c.ids, conf = cfg(scope);
    if (act === 'mark') { openMarkPanel(); return; }
    if (act === 'unmark') { saveMark(scope, ids, '', ''); return; }
    closeMenu();
    if (!conf) return;
    var simOn = false; try { simOn = !!SIM_MODE; } catch (e) {}
    if (act === 'copy') {
      var rows = conf.rows.filter(function (r) { return ids.indexOf(String(r.id)) >= 0; });
      ROW_CLIP = { scope: scope, rows: rows.map(function (r) { var o = {}; conf.fields.forEach(function (f) { o[f] = r[f] !== undefined ? r[f] : ''; }); return o; }) };
      var tmp = [];
      ids.forEach(function (id) { if (!FLAGGED_SET.has(id)) { FLAGGED_SET.add(id); tmp.push(id); } });
      try { copyFlaggedRowsToClipboard(scope); } finally { tmp.forEach(function (id) { FLAGGED_SET.delete(id); }); }
      return;
    }
    if (simOn && (act === 'paste' || act === 'delete')) { alert('임시모드에서는 사용할 수 없습니다.'); return; }
    if (act === 'paste') {
      if (!ROW_CLIP || ROW_CLIP.scope !== scope) return;
      if (!confirm('복사해 둔 ' + ROW_CLIP.rows.length + '건을 새 행으로 붙여넣습니다(복사본이 새로 등록됩니다). 진행할까요?')) return;
      var newIds = [];
      seq(ROW_CLIP.rows, function (fields, done) {
        window.google.script.run.withSuccessHandler(function (r) { if (r && r.success && r.id != null) newIds.push(String(r.id)); done(r && r.success, r && r.error); }).withFailureHandler(function (er) { done(false, er); })[conf.save](SESSION.token, { id: null, fields: fields, allowDuplicate: true });
      }, function (ok, fail) {
        afterChange(scope);
        showPasted(newIds, fail.length ? '붙여넣기 ' + ok + '건 완료, 실패 ' + fail.length + '건: ' + fail.join(', ') : '');
      });
      return;
    }
    if (act === 'delete') {
      if (!confirm('선택한 ' + ids.length + '건을 삭제합니다. 삭제하면 복구할 수 없습니다. 진행할까요?')) return;
      seq(ids, function (id, done) {
        window.google.script.run.withSuccessHandler(function (r) { done(r && r.success, r && r.error); }).withFailureHandler(function (er) { done(false, er); })[conf.del](SESSION.token, id);
      }, function (ok, fail) { alert('삭제 ' + ok + '건 완료' + (fail.length ? '\n실패 ' + fail.length + '건: ' + fail.join(', ') : '')); afterChange(scope); });
    }
  }
  function showPasted(ids, failMsg) { // 붙여넣은 새 행이 화면에 나타나면 스크롤 이동 + 잠시 강조 표시
    var tries = 0, t = setInterval(function () {
      tries++;
      var trs = ids.map(function (id) { return document.querySelector('#content tbody tr[data-id="' + id + '"]'); }).filter(Boolean);
      if (ids.length && trs.length === ids.length || tries > 25) {
        clearInterval(t);
        trs.forEach(function (tr) { tr.classList.add('mk-pasted'); setTimeout(function () { tr.classList.remove('mk-pasted'); }, 6000); });
        if (trs.length) trs[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
        var msg = failMsg || '';
        if (ids.length && trs.length < ids.length) msg += (msg ? '\n' : '') + '붙여넣은 ' + ids.length + '건 중 ' + (ids.length - trs.length) + '건이 현재 년월/검색 조건 때문에 화면에 보이지 않을 수 있습니다.';
        if (msg) alert(msg);
      }
    }, 300);
  }
  function seq(list, fn, end) {
    var ok = 0, fail = [];
    (function next(i) {
      if (i >= list.length) { end(ok, fail); return; }
      fn(list[i], function (success, err) { if (success) ok++; else fail.push(String(err || '오류')); next(i + 1); });
    })(0);
  }

  function openMarkPanel() {
    var c = ctx; if (!c) return;
    var marks = MARKS[c.scope] || {};
    var cur = c.ids.length === 1 ? (marks[c.ids[0]] || { color: '', note: '' }) : { color: '', note: '' };
    c.color = cur.color || '';
    var m = ensureMenu();
    m.className = '';
    m.innerHTML =
      '<div class="mk-title"><span>📝 마킹' + (c.ids.length > 1 ? ' (' + c.ids.length + '건 일괄)' : '') + '</span></div>' +
      '<div class="mk-sw">' + COLORS.map(function (o) { return '<span data-c="' + o.c + '" title="' + o.n + '" style="background:' + o.c + '"' + (o.c === c.color ? ' class="sel"' : '') + '></span>'; }).join('') +
      '<span class="none' + (c.color ? '' : ' sel') + '" data-c="" title="색 없음"></span></div>' +
      '<textarea id="mkNote" maxlength="300" placeholder="간단한 설명 (계약처명 우측상단 점에 마우스를 올리면 표시)"></textarea>' +
      '<div class="mk-btns"><button class="mk-save" id="mkSave">적용</button><button id="mkCancel">취소</button></div>' +
      '<button class="mk-all" id="mkAll">이 화면 마킹 전체 해제</button>';
    m.querySelector('#mkNote').value = cur.note || '';
    Array.prototype.forEach.call(m.querySelectorAll('.mk-sw span'), function (sp) {
      sp.onclick = function () {
        c.color = sp.getAttribute('data-c') || '';
        Array.prototype.forEach.call(m.querySelectorAll('.mk-sw span'), function (o) { o.classList.remove('sel'); });
        sp.classList.add('sel');
      };
    });
    m.querySelector('#mkSave').onclick = function () { saveMark(c.scope, c.ids, c.color, m.querySelector('#mkNote').value.trim()); };
    m.querySelector('#mkCancel').onclick = closeMenu;
    m.querySelector('#mkAll').onclick = function () { clearAll(c.scope); };
    placeMenu(c.x, c.y);
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }

  function saveMark(scope, ids, color, note) {
    var c = sb(); if (!c) { alert('DB에 연결할 수 없습니다.'); return; }
    var p, mm = (MARKS[scope] = MARKS[scope] || {});
    if (!color && !note) {
      p = c.from('row_marks').delete().eq('scope', scope).in('row_id', ids);
      ids.forEach(function (id) { delete mm[id]; });
    } else {
      var now = new Date().toISOString();
      p = c.from('row_marks').upsert(ids.map(function (id) { return { scope: scope, row_id: id, color: color || null, note: note || null, updated_by: userName(), updated_at: now }; }), { onConflict: 'scope,row_id' });
      ids.forEach(function (id) { mm[id] = { color: color, note: note }; });
    }
    closeMenu(); applyMarks();
    p.then(function (r) { if (r && r.error) { alert('마킹 저장 실패: ' + r.error.message); refresh(true); } });
  }
  function clearAll(scope) {
    var n = Object.keys(MARKS[scope] || {}).length;
    if (!n) { alert('해제할 마킹이 없습니다.'); return; }
    if (!confirm('이 화면의 마킹(색상·설명) ' + n + '건을 모든 사용자에게서 전부 해제합니다. 진행할까요?')) return;
    var c = sb(); if (!c) return;
    MARKS[scope] = {}; closeMenu(); applyMarks();
    c.from('row_marks').delete().eq('scope', scope).then(function (r) { if (r && r.error) { alert('전체 해제 실패: ' + r.error.message); refresh(true); } });
  }

  document.addEventListener('contextmenu', function (e) {
    if (!window.ROW_MARKS_ADMIN) return; // 우클릭 메뉴는 관리자 화면에서만 동작(마킹 표시는 모든 화면 공통)
    var scope = curScope(); if (!scope) return;
    var tr = e.target && e.target.closest ? e.target.closest('#content tbody tr[data-id]') : null;
    if (!tr) return;
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && t.selectionStart != null && t.selectionStart !== t.selectionEnd) return; // 선택 텍스트 복사 메뉴는 유지
    e.preventDefault();
    var id = String(tr.getAttribute('data-id'));
    loadMarks(scope, false, function () { openMenu(e.clientX, e.clientY, scope, id); });
  });
  document.addEventListener('mousedown', function (e) { if (menuEl && menuEl.style.display === 'block' && !menuEl.contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
  window.addEventListener('scroll', function () { if (tipEl) tipEl.style.display = 'none'; }, true);

  /* ---------- 렌더링 감지 ---------- */
  function init() {
    var content = document.getElementById('content');
    if (!content) { setTimeout(init, 500); return; }
    var timer = null;
    obs = new MutationObserver(function () {
      if (applying) return;
      clearTimeout(timer); timer = setTimeout(function () { if (curScope()) refresh(false); }, 60);
    });
    obs.observe(content, { childList: true, subtree: true });
    if (curScope()) refresh(false);
    setInterval(function () { if (!document.hidden && curScope() && !menuEl_open()) refresh(true); }, 45000);
  }
  function menuEl_open() { return menuEl && menuEl.style.display === 'block'; }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
