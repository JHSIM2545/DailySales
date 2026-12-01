/* 1) 계약처명·계약번호 검색: 년월·담당·체크박스 조건과 무관하게 DB 전체에서 검색
   2) 중복 등록 시: 기존 중복 내역(목록에서 숨겨진 건 포함)을 보여주고 등록 여부 선택 */
var GRID_SEARCH_ = {
  order:   { box: 'searchBox',        load: 'loadData',        render: 'render',        cache: 'orderStartData_' },
  cancel:  { box: 'cancelSearchBox',  load: 'loadCancelData',  render: 'renderCancel',  cache: 'cancelData_' },
  price:   { box: 'priceSearchBox',   load: 'loadPriceData',   render: 'renderPrice',   cache: 'priceData_' },
  restart: { box: 'restartSearchBox', load: 'loadRestartData', render: 'renderRestart', cache: 'restartData_' }
};
var GRID_SEARCH_ALL_ = {};
var GRID_QUERY_ = {};  // 돋보기(또는 Enter)로 확정한 검색어. 입력 중인 글자는 반영하지 않는다.

function gridNorm_(v){ return String(v === null || v === undefined ? '' : v).toLowerCase().replace(/\s+/g, ''); }
function gridQuery_(scope){ return GRID_QUERY_[scope] || ''; }
/* 서버에서 불러올 범위: 검색 중이면 전체, 아니면 선택한 년월 */
function gridLoadYm_(scope){
  const all = !!gridNorm_(gridQuery_(scope));
  GRID_SEARCH_ALL_[scope] = all;
  return all ? 'ALL' : getYmFilterVal_(scope);
}
function gridMatch_(query, name, contractNo){
  const q = gridNorm_(query);
  return gridNorm_(name).indexOf(q) !== -1 || gridNorm_(contractNo).indexOf(q) !== -1;
}
/* 돋보기 버튼: 검색어가 있으면 DB 전체를 새로 조회하고, 비어 있으면 원래 목록으로 돌아간다 */
function runGridSearch_(scope){
  const isProduct = scope === 'productdaily';
  const el = document.getElementById(isProduct ? 'productDailySearchBox' : GRID_SEARCH_[scope].box);
  const query = String((el && el.value) || '').trim();
  const wasSearching = !!gridNorm_(gridQuery_(scope));
  GRID_QUERY_[scope] = query;
  if (query) COL_FILTERS_[scope] = {}; // 검색 시 걸려 있던 열 필터(해약월·기준 등) 해제
  if (!query && !wasSearching) return;
  if (isProduct) {
    clearScopeCacheKeys_('productDailyData');
    loadProductDailyData(false);
    return;
  }
  clearScopeCacheKeys_(GRID_SEARCH_[scope].cache);
  window[GRID_SEARCH_[scope].load](false);
}
(function(){
  const st = document.createElement('style');
  st.textContent = '.toolbar button.grid-search-btn{ flex:0 0 auto !important; width:auto !important; min-width:38px; padding:5px 9px !important; font-size:15px; line-height:1.2; cursor:pointer; }';
  (document.head || document.documentElement).appendChild(st);
})();

/* ===== 중복 내역 보기 ===== */
const DUP_TYPES_ = {
  order:  { label: '수주개시', auto: 'computeAutoFields', fn: 'getOrderStartData', date: '기산일', ym: 'ymFilterOrder' },
  cancel: { label: '해약중지', auto: 'computeAutoCancel', fn: 'getCancelData',     date: '확정일', ym: 'ymFilterCancel', check: 'onlyPendingCancel' },
  price:  { label: '인상인하', auto: 'computeAutoPrice', fn: 'getPriceData',      date: '기산일', ym: 'ymFilterPrice',  check: 'onlyPendingPrice' },
  restart:{ label: '재개시',   auto: 'computeAutoRestart', fn: 'getRestartData',    date: '재개시일', ym: 'ymFilterRestart' }
};
function dupVisibility_(t, row){
  const d = String(row[t.date] || '');
  const ymEl = document.getElementById(t.ym);
  const ym = (ymEl && ymEl.value) || todayStr().slice(0, 7);
  if (/^\d{4}-\d{2}/.test(d) && d.slice(0, 7) < ym) return '숨김 (지난 달)';
  if (t.check && chkVal(t.check, true) && !isPendingDate(d)) return '숨김 (체크 조건)';
  if (t === DUP_TYPES_.order && chkVal('onlyUnstartedOrder', true) && computeAutoFields(row).구분 !== '미개시') return '숨김 (체크 조건)';
  return '표시';
}
function askDuplicateView_(type, contractNo, message, onRegister){
  const t = DUP_TYPES_[type] || DUP_TYPES_.order;
  if (!confirm('⚠️ ' + (message || ('이미 등록된 데이터가 있습니다.\n- 계약번호: ' + contractNo)) +
      '\n\n중복 내역을 보여드릴까요?\n[확인] 내역 보기   [취소] 등록하지 않음')) return;
  google.script.run
    .withSuccessHandler(function(data){
      if (!data || data.error || !data.rows) { alert('중복 내역 조회 실패: ' + ((data && data.error) || '알 수 없는 오류')); return; }
      const key = String(contractNo || '').trim().toUpperCase();
      const rows = data.rows.map(function(r){
        const o = {}; data.headers.forEach(function(h, i){ o[h] = r[i]; }); return Object.assign(o, window[t.auto](o));
      }).filter(function(o){ return String(o['계약번호'] || '').trim().toUpperCase() === key; });
      showDuplicateModal_(t, contractNo, data.headers, rows, onRegister);
    })
    .withFailureHandler(function(err){ alert('중복 내역 조회 실패: ' + err); })
    [t.fn](SESSION.token, 'ALL');
}
function showDuplicateModal_(t, contractNo, headers, rows, onRegister){
  const old = document.getElementById('dupViewOverlay'); if (old) old.remove();
  const cell = 'padding:6px 9px; border:1px solid #e2e8f0; white-space:nowrap; font-size:12.5px; color:#1e293b;';
  const head = ['목록 표시'].concat(headers);
  let body = rows.map(function(o){
    const vis = dupVisibility_(t, o);
    return '<tr><td style="' + cell + 'font-weight:700; color:' + (vis === '표시' ? '#15803d' : '#dc2626') + ';">' + vis + '</td>' +
      headers.map(function(h){
        let v = o[h] === null || o[h] === undefined ? '' : o[h];
        if (typeof v === 'number') v = v.toLocaleString('ko-KR');
        return '<td style="' + cell + '">' + escHtml(String(v)) + '</td>';
      }).join('') + '</tr>';
  }).join('');
  if (!body) body = '<tr><td style="' + cell + '" colspan="' + head.length + '">일치하는 내역이 없습니다.</td></tr>';
  const ov = document.createElement('div');
  ov.id = 'dupViewOverlay';
  ov.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.55); z-index:100000; display:flex; align-items:center; justify-content:center; padding:12px;';
  ov.innerHTML = '<div style="background:#fff; border-radius:10px; max-width:1200px; width:100%; max-height:90vh; display:flex; flex-direction:column; padding:18px;">' +
    '<div style="font-weight:800; font-size:16px; color:#1e293b; margin-bottom:4px;">' + t.label + ' 중복 내역 — ' + escHtml(String(contractNo)) + ' (' + rows.length + '건)</div>' +
    '<div style="font-size:12.5px; color:#64748b; margin-bottom:10px;">기존 건을 수정·삭제하려면 닫은 뒤 검색창에 계약번호를 넣고 돋보기를 누르세요. 검색은 전체 데이터를 대상으로 합니다.</div>' +
    '<div style="overflow:auto; flex:1;"><table style="border-collapse:collapse; width:100%;"><thead><tr>' +
      head.map(function(h){ return '<th style="' + cell + 'background:#f1f5f9; position:sticky; top:0;">' + escHtml(h) + '</th>'; }).join('') +
    '</tr></thead><tbody>' + body + '</tbody></table></div>' +
    '<div style="display:flex; justify-content:flex-end; gap:8px; margin-top:12px; flex-wrap:wrap;">' +
      '<button type="button" data-act="close" style="padding:9px 18px; border:1px solid #cbd5e1; background:#fff; color:#334155; border-radius:6px; cursor:pointer; font-weight:700;">닫기 (등록 안 함)</button>' +
      '<button type="button" data-act="register" style="padding:9px 18px; border:1px solid #b91c1c; background:#b91c1c; color:#fff; border-radius:6px; cursor:pointer; font-weight:700;">그래도 중복 등록</button>' +
    '</div></div>';
  ov.addEventListener('click', function(e){
    const act = e.target && e.target.getAttribute && e.target.getAttribute('data-act');
    if (!act) return;
    ov.remove();
    if (act === 'register') onRegister();
  });
  document.body.appendChild(ov);
}
