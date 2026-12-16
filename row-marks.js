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
  document.addEventListener('mouseover', function (e) {
    var d = e.target && e.target.classList && e.target.classList.contains('mk-dot') ? e.target : null;
    if (!d) return;
    var t = ensureTip(); t.textContent = d.getAttribute('data-mknote') || ''; t.style.display = 'block';
    var r = d.getBoundingClientRect();
    var x = Math.min(r.right + 6, window.innerWidth - t.offsetWidth - 8), y = r.bottom + 6;
    if (y + t.offsetHeight > window.innerHeight - 8) y = r.top - t.offsetHeight - 6;
    t.style.left = Math.max(4, x) + 'px'; t.style.top = Math.max(4, y) + 'px';
  });
  document.addEventListener('mouseout', function (e) {
    if (e.target && e.target.classList && e.target.classList.contains('mk-dot') && tipEl) tipEl.style.display = 'none';
  });

  /* ---------- 우클릭 메뉴 ---------- */
  function closeMenu() { if (menuEl) menuEl.style.display = 'none'; ctx = null; }
  function ensureMenu() {
    if (menuEl) return menuEl;
    menuEl = document.createElement('div'); menuEl.id = 'mkMenu';
    menuEl.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    menuEl.addEventListener('contextmenu', function (e) { e.stopPropagation(); });
    document.body.appendChild(menuEl);
    return menuEl;
  }
  function openMenu(x, y, scope, rowId, label) {
    var cur = (MARKS[scope] || {})[rowId] || { color: '', note: '' };
    ctx = { scope: scope, rowId: rowId, color: cur.color || '' };
    var m = ensureMenu();
    m.innerHTML =
      '<div class="mk-title"><span>📝 설명마킹</span><span style="font-weight:400;font-size:11px;color:#64748b;max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(label) + '</span></div>' +
      '<div class="mk-sw">' + COLORS.map(function (o) { return '<span data-c="' + o.c + '" title="' + o.n + '" style="background:' + o.c + '"' + (o.c === ctx.color ? ' class="sel"' : '') + '></span>'; }).join('') +
      '<span class="none' + (ctx.color ? '' : ' sel') + '" data-c="" title="색 없음"></span></div>' +
      '<textarea id="mkNote" maxlength="300" placeholder="간단한 설명 (계약처명 우측상단 점에 마우스를 올리면 표시)"></textarea>' +
      '<div class="mk-btns"><button class="mk-save" id="mkSave">저장</button><button id="mkClear">이 행 마킹 해제</button></div>' +
      '<button class="mk-all" id="mkAll">이 화면 마킹 전체 해제</button>';
    m.querySelector('#mkNote').value = cur.note || '';
    m.style.display = 'block';
    m.style.left = Math.max(4, Math.min(x, window.innerWidth - 260)) + 'px';
    m.style.top = Math.max(4, Math.min(y, window.innerHeight - m.offsetHeight - 8)) + 'px';
    Array.prototype.forEach.call(m.querySelectorAll('.mk-sw span'), function (sp) {
      sp.onclick = function () {
        ctx.color = sp.getAttribute('data-c') || '';
        Array.prototype.forEach.call(m.querySelectorAll('.mk-sw span'), function (o) { o.classList.remove('sel'); });
        sp.classList.add('sel');
      };
    });
    m.querySelector('#mkSave').onclick = function () { saveMark(ctx.scope, ctx.rowId, ctx.color, m.querySelector('#mkNote').value.trim()); };
    m.querySelector('#mkClear').onclick = function () { saveMark(ctx.scope, ctx.rowId, '', ''); };
    m.querySelector('#mkAll').onclick = function () { clearAll(ctx.scope); };
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function saveMark(scope, rowId, color, note) {
    var c = sb(); if (!c) { alert('DB에 연결할 수 없습니다.'); return; }
    var p;
    if (!color && !note) {
      p = c.from('row_marks').delete().eq('scope', scope).eq('row_id', rowId);
      if (MARKS[scope]) delete MARKS[scope][rowId];
    } else {
      p = c.from('row_marks').upsert({ scope: scope, row_id: rowId, color: color || null, note: note || null, updated_by: userName(), updated_at: new Date().toISOString() }, { onConflict: 'scope,row_id' });
      (MARKS[scope] = MARKS[scope] || {})[rowId] = { color: color, note: note };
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
    var scope = curScope(); if (!scope) return;
    var tr = e.target && e.target.closest ? e.target.closest('#content tbody tr[data-id]') : null;
    if (!tr) return;
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && t.selectionStart != null && t.selectionStart !== t.selectionEnd) return; // 선택 텍스트 복사 메뉴는 유지
    e.preventDefault();
    var id = String(tr.getAttribute('data-id'));
    var nm = '';
    var tds = tr.children;
    var tbl = tr.closest('table'), ths = tbl ? tbl.querySelectorAll('thead tr:first-child th') : [];
    Array.prototype.forEach.call(ths, function (th, i) {
      var tx = (th.childNodes[0] && th.childNodes[0].nodeType === 3 ? th.childNodes[0].nodeValue : th.textContent || '').trim();
      if (!nm && (tx.indexOf('계약처명') === 0 || tx.indexOf('서비스제공처') === 0) && tds[i]) {
        var inp = tds[i].querySelector('input,textarea,select'); nm = inp ? inp.value : tds[i].textContent;
      }
    });
    loadMarks(scope, false, function () { openMenu(e.clientX, e.clientY, scope, id, (nm || '').trim()); });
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
