/**
 * 거래처 공유 (스케줄러 ↔ 업무관리)
 * - 거래처 원본은 업무관리 DB('월드네트웍스 업무관리 DB')의 '업무_거래처' 탭 하나입니다.
 * - 스케줄러에서 🏢 사업자 정보를 저장하면 '업무_거래처_수신' 탭에 한 줄 남깁니다.
 *   업무관리 서버가 프로그램을 열거나 저장할 때 이 줄을 거래처에 합칩니다.
 *   (사업자번호가 같은 거래처가 있으면 빈 칸만 채우고, 없으면 새로 등록)
 * - 스케줄러의 '📂 등록된 사업자 불러오기' 목록은 업무관리 거래처 + 아직 합쳐지지 않은 수신 줄을 보여 줍니다.
 */
const SC_DB_ID = '14YpNYFa0d-ZicddZtxfWDO5E-IGGD4rfN1k_3xoHwrI';
const SC_TAB = '업무_거래처', SC_INBOX = '업무_거래처_수신';
// 스케줄러 칸 → 업무관리 거래처 칸
const SC_MAP = { bizNo: 'bizno', bizName: 'name', bizCeo: 'ceo', bizAddr: 'addr', bizType: 'btype', bizItem: 'bizItem',
  bizEmail: 'email', bizManager: 'manager', bizGoods: 'item', bizCertUrl: 'fileUrl' };
const SC_INBOX_HEAD = ['받은 시각', '보낸 사람', 'bizno', 'name', 'ceo', 'addr', 'btype', 'bizItem', 'email', 'manager', 'item', 'fileUrl'];

function sc_d_(v) { return String(v || '').replace(/\D/g, ''); }
function sc_t_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function sc_ss_() { return SpreadsheetApp.openById(SC_DB_ID); }

function sc_read_(sh) {
  if (!sh) return [];
  const last = sh.getLastRow(), cols = sh.getLastColumn();
  if (last < 2 || cols < 1) return [];
  const vals = sh.getRange(1, 1, last, cols).getDisplayValues(), head = vals[0], out = [];
  for (let r = 1; r < vals.length; r++) {
    const o = {}; let any = false;
    head.forEach(function (h, c) { const v = sc_t_(vals[r][c]); if (h && v) { o[h] = v; any = true; } });
    if (any) out.push(o);
  }
  return out;
}

/** 스케줄러 화면용 공유 거래처 목록 (사업자번호 있는 곳만) */
function sc_list_() {
  const ss = sc_ss_(), seen = {}, out = [];
  const add = function (c, pending) {
    const k = sc_d_(c.bizno); if (k.length !== 10) return;
    const o = seen[k] || { key: k, pending: pending, kind: c.kind || '', tel: c.tel || '' };
    Object.keys(SC_MAP).forEach(function (f) { if (!o[f] && c[SC_MAP[f]]) o[f] = c[SC_MAP[f]]; });
    if (!seen[k]) { seen[k] = o; out.push(o); }
  };
  sc_read_(ss.getSheetByName(SC_TAB)).forEach(function (c) { add(c, false); });
  sc_read_(ss.getSheetByName(SC_INBOX)).forEach(function (c) { add(c, true); });
  return out;
}

/** 일정들의 사업자 정보 → 사업자번호별로 가장 많이 채워진 것 */
function sc_dir_(list) {
  const m = {};
  (list || []).forEach(function (s) {
    if (!s) return;
    const k = sc_d_(s.bizNo); if (k.length !== 10 || !sc_t_(s.bizName)) return;
    const n = Object.keys(SC_MAP).filter(function (f) { return sc_t_(s[f]); }).length;
    if (!m[k] || n > m[k].n) m[k] = { s: s, n: n };
  });
  return Object.keys(m).map(function (k) { const o = {}; Object.keys(SC_MAP).forEach(function (f) { o[SC_MAP[f]] = sc_t_(m[k].s[f]); }); return o; });
}

/** 업무관리 거래처에 없는 곳·빈 칸이 있는 곳만 수신 탭에 보냄 */
function sc_push_(dir, who) {
  const props = PropertiesService.getScriptProperties();
  let sent = {}; try { sent = JSON.parse(props.getProperty('SC_SENT') || '{}'); } catch (e) {}
  const todo = dir.filter(function (c) { return sent[sc_d_(c.bizno)] !== JSON.stringify(c); });
  if (!todo.length) return 0;
  const ss = sc_ss_(), main = {};
  sc_read_(ss.getSheetByName(SC_TAB)).forEach(function (c) { const k = sc_d_(c.bizno); if (k.length === 10) main[k] = c; });
  let inbox = ss.getSheetByName(SC_INBOX);
  if (!inbox) {
    inbox = ss.insertSheet(SC_INBOX);
    inbox.getRange(1, 1, 1, SC_INBOX_HEAD.length).setValues([SC_INBOX_HEAD]).setFontWeight('bold').setBackground('#fff3bf');
    inbox.setFrozenRows(1);
  }
  const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'), rows = [];
  todo.forEach(function (c) {
    const k = sc_d_(c.bizno), have = main[k];
    const need = !have || SC_INBOX_HEAD.slice(3).some(function (f) { return c[f] && !sc_t_(have[f]); });
    if (need) rows.push([now, who || '스케줄러'].concat(SC_INBOX_HEAD.slice(2).map(function (f) { return c[f] || ''; })));
    sent[k] = JSON.stringify(c);
  });
  if (rows.length) {
    const rg = inbox.getRange(inbox.getLastRow() + 1, 1, rows.length, SC_INBOX_HEAD.length);
    rg.setNumberFormat('@'); rg.setValues(rows);
  }
  props.setProperty('SC_SENT', JSON.stringify(sent));
  return rows.length;
}

/** 저장할 때마다: 지금 일정 전체의 사업자 정보를 업무관리로 */
function sc_syncFromSchedules_(who) { return sc_push_(sc_dir_(readSchedules_()), who); }

/** 편집기에서 한 번 실행: 지금까지 일정에 적힌 사업자 정보를 모두 업무관리로 보내기 (권한 허용도 이때) */
function 거래처공유_지금보내기() {
  PropertiesService.getScriptProperties().deleteProperty('SC_SENT');
  Logger.log('업무관리로 보낸 거래처: ' + sc_syncFromSchedules_('스케줄러(처음 옮기기)') + '곳 / 공유 목록: ' + sc_list_().length + '곳');
}
