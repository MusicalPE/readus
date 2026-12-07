// 리더스 2 — 지금 리더스 화면(index.html)을 그대로 쓰고, 저장하는 곳만 파이어베이스로 바꿈 (점퍼스 3 과 같은 방식)
// · 학교 껍데기(Shell.gs)를 미리보기(demo.js)처럼 이 브라우저 안에서 돌림. 구글 시트 대신 "가짜 표"를 쓰고,
//   그 표를 공간 키로 잠가서 Firestore 에 저장함 → 운영자도 학생 이름·감상을 볼 수 없음
// · 선생님: 구글 로그인 + 공간 비밀번호(이 기기에서 한 번). 표 전체를 읽고 씀
// · 학생: QR 하나(열쇠는 주소 # 뒤). 표를 읽기만 하고, 쓴 책·고친 감상·지운 기록은 보관함(inbox)에 한 건씩 넣음
//   → 선생님 화면이 열릴 때 '그 학생의 비밀번호가 맞는지 · 자기 기록인지 · 승인 전인지'를 다시 확인한 뒤 표에 합침
import * as fb from './fb.js';
import * as C from './crypto.js';
import { sha256Bytes, Sheet } from './gasfake.js';
import { SCHOOL_SEARCH_URL } from '../firebase-config.js';

const CLOUD_VERSION = '2.0.0';   // 리더스 2 — 시트로 쓰는 판은 1.x 그대로
const APPV = window.APP;
const SID = new URLSearchParams(location.search).get('s') || '';
const BASE = location.origin + location.pathname;
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
const never = () => new Promise(() => {});

// 학생 QR 로 들어왔으면 열쇠를 이 기기에 기억하고 주소창에서는 지움 (&to=student 이면 책 기록하기로)
function takeHash() {
  if (!SID || !location.hash) return false;
  const h = new URLSearchParams(location.hash.slice(1));
  if (!(h.get('k') && h.get('w'))) return false;
  ls.set('readus:stu:' + SID, { k: h.get('k'), w: h.get('w') });
  const q = new URLSearchParams(location.search), to = q.get('to'); q.delete('to');
  history.replaceState(null, '', location.pathname + '?' + q.toString() + (to === 'student' ? '#student' : ''));
  return true;
}
takeHash();
window.addEventListener('hashchange', () => { if (/[#&]k=/.test(location.hash) && takeHash()) location.reload(); });

const style = document.createElement('style');
style.textContent = '.jc-msg{padding:10px 12px;border-radius:12px;margin:10px 0 0;font-weight:700;font-size:14px}.jc-ok{background:#E4F1DF;color:#2F5A23}.jc-err{background:#F8DCD3;color:#7A2E1A}.jc-warn{background:var(--butter);color:#5A4210}' +
  '.jc-wrap{max-width:560px;margin:0 auto}.jc-wrap h1{font-size:24px;margin:0 0 4px}.jc-wrap .lead{margin:0 0 14px;color:var(--sub)}' +
  '.jc-code{font-family:ui-monospace,Menlo,monospace;font-size:22px;letter-spacing:.08em;background:var(--paper);padding:10px 14px;border-radius:10px;display:inline-block;font-weight:800}' +
  '.jc-recovery{font-family:ui-monospace,Menlo,monospace;font-size:20px;font-weight:800;letter-spacing:.05em;background:var(--butter);padding:14px;border-radius:12px;text-align:center;word-break:break-all}' +
  '.jc-spaces{display:flex;flex-direction:column;gap:8px}.jc-spaces a{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border:1px solid var(--line);border-radius:14px;text-decoration:none;color:var(--ink);font-weight:800;background:var(--card);transition:background .15s,border-color .15s}.jc-spaces a:hover{border-color:var(--mustard);background:var(--butter)}' +
  '.jc-pick{display:flex;flex-direction:column;gap:6px;margin:8px 0}.jc-pick button{justify-content:flex-start;text-align:left}.jc-qr{background:#fff;padding:12px;border:1px solid var(--line);border-radius:14px;width:220px}.jc-qr svg{width:100%;height:auto;display:block}' +
  '.jc-tbl{width:100%;border-collapse:collapse;font-size:14px}.jc-tbl td,.jc-tbl th{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left}.jc-foot{text-align:center;color:var(--sub);font-size:13px;margin:18px 0 0}' +
  'a.btn,label.btn{text-decoration:none;display:inline-flex;align-items:center;justify-content:center}.jc-wrap .row .btn{flex:0 0 auto}' +
  '.btn.danger{background:var(--card);color:#B23A1E;border:1.5px solid #E9B9A9}.btn.danger:hover{background:#F8DCD3}';
document.head.appendChild(style);

function view(html) { const el = $('#app'); if (!el) return; el.innerHTML = html; window.scrollTo(0, 0); }
function page(title, lead, body) { return '<div class="jc-wrap"><div class="card stack"><div><h1>' + esc(title) + '</h1>' + (lead ? '<p class="lead">' + esc(lead) + '</p>' : '') + '</div>' + body + '</div><p class="jc-foot">리더스 ' + CLOUD_VERSION + ' · 학생 이름과 감상은 모두 암호화해서 저장합니다</p></div>'; }
function msg(sel, text, kind) { const el = typeof sel === 'string' ? $(sel) : sel; if (el) el.innerHTML = text ? '<div class="jc-msg jc-' + (kind || 'ok') + '">' + esc(text) + '</div>' : ''; }
function busy(b, on) { if (!b) return; b.disabled = on; if (on) { b.dataset.t = b.textContent; b.textContent = '잠시만요…'; } else if (b.dataset.t) b.textContent = b.dataset.t; }
function bare() { const n = $('#nav'); if (n) n.innerHTML = ''; const c = $('#cls'); if (c) c.textContent = '우리 반 독서기록장'; }

// ================= 상태 =================
const S = { user: null, mode: '', key: null, wtok: '', space: null, pub: null };
fb.init();
let firstUser; const userReady = new Promise((ok) => { firstUser = ok; });
let lastSig = null;
fb.onUser((u) => {
  S.user = u; const sig = u ? u.uid + (u.anon ? 'a' : 'g') : '-';
  if (lastSig === null) { lastSig = sig; firstUser(); return; }
  if (sig !== lastSig) { lastSig = sig; location.reload(); }   // 로그인·로그아웃하면 처음부터 다시
});
const isTeacher = () => S.mode === 'teacher';

// ================= 들어가기 (공간 열기) =================
let opening = null;
function open() { if (!opening) opening = doOpen(); return opening; }
async function doOpen() {
  await userReady;
  const u = S.user, stuCred = ls.get('readus:stu:' + SID);
  if (u && !u.anon) {
    let space = null; try { space = await fb.get('spaces/' + SID); } catch (e) { space = null; }
    if (space) {
      S.space = space; S.mode = 'teacher'; S.wtok = space.wtok;
      S.key = await C.recallKey(SID);
      if (S.key) { try { await C.open(S.key, space.crypto.check, SID + '/check'); } catch (e) { S.key = null; await C.forgetKey(SID); } }
      if (!S.key) { viewUnlock(); return never(); }
      return afterOpen();
    }
    if (!stuCred) { viewNotMember(); return never(); }
  }
  if (stuCred) {
    if (!u) { try { await fb.signInAnon(); } catch (e) { viewFail(e); } return never(); }   // 로그인되면 onUser 가 새로 고침
    S.mode = 'student'; S.wtok = stuCred.w;
    try { S.key = await C.importKeyUrl(stuCred.k); } catch (e) { ls.del('readus:stu:' + SID); viewNeedQR('QR 정보가 올바르지 않아요. 선생님 QR을 다시 찍어 주세요.'); return never(); }
    APPV.stuLink = stuLinkOf(stuCred.k, stuCred.w);
    return afterOpen();
  }
  viewNeedQR(); return never();
}
const stuLinkOf = (k, w) => BASE + '?s=' + SID + '&to=student#k=' + k + '&w=' + w;
async function afterOpen() {
  S.pub = await fb.get('spaces/' + SID + '/meta/pub');
  if (!S.pub) throw new Error('이 공간을 찾을 수 없어요. 주소나 QR을 확인해 주세요.');
  if (isTeacher()) { const q = await C.open(S.key, S.space.qbox, SID + '/qbox'); APPV.stuLink = stuLinkOf(q.k, S.space.wtok); }
  await bootShell();
  await loadBook(true);
  return true;
}

// ================= 껍데기(Shell.gs)를 이 브라우저에서 돌리기 =================
let SH = null;
const book = { sheets: {}, getName() { return (S.pub && S.pub.name) || '우리 반 독서기록장'; }, getId() { return SID; }, getUrl() { return ''; },
  getSheetByName(n) { return this.sheets[n] || null; }, insertSheet(n) { const s = new Sheet(n); this.sheets[n] = s; return s; },
  getSheets() { return Object.keys(this.sheets).map((k) => this.sheets[k]); } };
let props = {};                      // 껍데기 '스크립트 속성'
const cache = {};
const LOCAL_PROP = /^AT_/;           // 이 기기에만 두는 것 (선생님 통행증)
const SECRET_PROPS = ['ADMIN_HASH', 'PRIVATE'];   // 선생님만 읽는 문서에 둠
const Props = {
  getProperty(k) { return Object.prototype.hasOwnProperty.call(props, k) ? props[k] : null; },
  setProperty(k, v) { props[k] = String(v); return Props; },
  setProperties(o) { Object.keys(o || {}).forEach((k) => { props[k] = String(o[k]); }); return Props; },
  deleteProperty(k) { delete props[k]; return Props; },
  getProperties() { return Object.assign({}, props); }, getKeys() { return Object.keys(props); }
};
const alive = (k) => { const x = cache[k]; if (!x) return null; if (x.e < Date.now()) { delete cache[k]; return null; } return x.v; };
const Cache = { get: alive, put(k, v, ttl) { cache[k] = { v: String(v), e: Date.now() + (ttl || 600) * 1000 }; }, remove(k) { delete cache[k]; },
  removeAll(ks) { (ks || []).forEach((k) => { delete cache[k]; }); } };
const lock = { waitLock() {}, tryLock() { return true; }, releaseLock() {}, hasLock() { return true; } };
const pad = (n) => (n < 10 ? '0' : '') + n;
function formatDate(d, tz, fmt) {    // 늘 한국 시각으로
  if (!(d instanceof Date)) d = new Date(d);
  const k = new Date(d.getTime() + 9 * 3600000);
  const y = k.getUTCFullYear(), M = k.getUTCMonth() + 1, D = k.getUTCDate(), h = k.getUTCHours(), mi = k.getUTCMinutes(), s = k.getUTCSeconds();
  return fmt.replace(/yyyy|MM|dd|HH|mm|ss/g, (t) => ({ yyyy: y, MM: pad(M), dd: pad(D), HH: pad(h), mm: pad(mi), ss: pad(s) }[t]));
}
const G = {
  Date,
  SpreadsheetApp: { getActiveSpreadsheet() { return book; } },
  PropertiesService: { getScriptProperties() { return Props; } },
  CacheService: { getScriptCache() { return Cache; } },
  LockService: { getScriptLock() { return lock; } },
  Utilities: { getUuid() { try { return crypto.randomUUID(); } catch (e) { return 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2); } },
    formatDate, computeDigest(alg, str) { return sha256Bytes(String(str)); }, DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' }, sleep() {} },
  Session: { getScriptTimeZone() { return 'Asia/Seoul'; } },
  UrlFetchApp: { fetch() { throw new Error('리더스 2에서는 바깥으로 보내지 않아요.'); } },
  ScriptApp: { getService() { return { getUrl() { return 'cloud:' + SID; } }; } },
  ContentService: { createTextOutput(t) { return { setMimeType() { return t; } }; }, MimeType: { JSON: 'json' } },
  HtmlService: { createHtmlOutput() { return { setTitle() { return this; }, setXFrameOptionsMode() { return this; }, addMetaTag() { return this; } }; }, XFrameOptionsMode: {} },
  Logger: { log() {} }
};
async function bootShell() {
  if (SH) return;
  const r = await fetch(new URL('../../Shell.gs', import.meta.url), { cache: 'no-cache' });
  if (!r.ok) throw new Error('프로그램 파일을 받지 못했어요. 새로 고쳐 주세요.');
  const src = await r.text();
  const names = []; const re = /^function\s+([A-Za-z_$][\w$]*)\s*\(/gm; let m;
  while ((m = re.exec(src))) names.push(m[1]);
  const keys = Object.keys(G);
  const f = new Function(keys.join(','), src + '\n;return {' + names.map((n) => JSON.stringify(n) + ':' + n).join(',') +
    ', RPC_ALLOW_: RPC_ALLOW_, SHELL_VERSION: SHELL_VERSION, STUDENTS_HEADER_: STUDENTS_HEADER_, BOOKS_HEADER_: BOOKS_HEADER_, CLASSBOOKS_HEADER_: CLASSBOOKS_HEADER_};');
  SH = f.apply(null, keys.map((k) => G[k]));
}

// ================= 표 ↔ Firestore =================
//   spaces/{sid}/book/Students · ClassBooks · props · Books_YYYY-MM_NN (기록을 달마다, 150줄씩)  — 모두 암호문
//   spaces/{sid}/priv/secret   선생님만 읽음 (PRIVATE · ADMIN_HASH)
//   spaces/{sid}/inbox/{id}    학생이 넣은 것: { box(바뀐 기록 한 묶음), w(쓰기표), t }
const BOOK = 'spaces/' + SID + '/book', INBOX = 'spaces/' + SID + '/inbox', PRIV = 'spaces/' + SID + '/priv/secret';
const PART = 150;
const STU_WRITE = ['addBook', 'rewriteBook', 'deleteMyBook'];   // 학생 기기가 고칠 수 있는 것 (보관함으로 감)
let synced = {};                     // 문서 이름 → 마지막으로 맞춘 내용(JSON)
let syncedPriv = '';
let inboxIds = [];                   // 이번에 읽은 보관함 문서 (선생님 화면이 표에 합친 뒤 지움)
let loadedAt = 0;
const seal = (name, text) => C.seal(S.key, { t: text }, SID + '/book/' + name);
const unseal = async (name, box) => (await C.open(S.key, box, SID + '/book/' + name)).t;
let CB = null;                       // 받아 온 문서(암호문)를 기억해 두고, 다음부터는 바뀐 것만 물어봄
const plainMemo = {};
const sameBox = (a, b) => !!a && !!b && ((a.gone && b.gone) || (!!a.box && !!b.box && a.box.iv === b.box.iv));
async function fetchBook() {
  if (!CB) CB = { docs: {}, inbox: {}, curAt: '', curT: '' };
  const r = await fb.listSince(BOOK, 'at', CB.curAt);
  let changed = !CB.curAt;
  r.docs.forEach((d) => { if (!sameBox(CB.docs[d.id], d.data)) { CB.docs[d.id] = d.data; changed = true; } });
  CB.curAt = r.cursor;
  if (isTeacher() || changed || !CB.curT) {   // 선생님은 늘 전부(합치고 지워야 해서), 학생은 표가 바뀌었을 때만 전부
    const all = await fb.listSince(INBOX, 't', ''); CB.inbox = {}; all.docs.forEach((x) => { CB.inbox[x.id] = x.data; }); CB.curT = all.cursor;
  } else {
    const q = await fb.listSince(INBOX, 't', CB.curT);
    q.docs.forEach((x) => { CB.inbox[x.id] = x.data; }); CB.curT = q.cursor;
  }
  return { docs: Object.keys(CB.docs).filter((n) => CB.docs[n].box).map((n) => ({ id: n, data: CB.docs[n] })), inbox: Object.keys(CB.inbox).map((id) => ({ id, data: CB.inbox[id] })) };
}
let privDoc = null, privAt = 0;
async function loadBook(first) {
  const needPriv = isTeacher() && (first || Date.now() - privAt > 300e3);
  const [fetched, pv] = await Promise.all([fetchBook(), needPriv ? fb.get(PRIV).catch(() => null) : null]);
  if (needPriv) { privDoc = pv; privAt = Date.now(); }
  const got = {};
  await Promise.all(fetched.docs.map(async (d) => {
    const m = plainMemo[d.id]; if (m && m.iv === d.data.box.iv) { got[d.id] = m.t; return; }
    try { got[d.id] = await unseal(d.id, d.data.box); plainMemo[d.id] = { iv: d.data.box.iv, t: got[d.id] }; } catch (e) { console.warn('열 수 없는 문서', d.id); }
  }));
  const sheets = {}, parts = [];
  Object.keys(got).sort().forEach((id) => {
    if (id === 'props') return;
    if (id.indexOf('Books_') === 0) { parts.push(id); return; }
    sheets[id] = new Sheet(id, JSON.parse(got[id]));
  });
  if (parts.length) {
    const rows = [], seen = {};
    parts.forEach((id) => JSON.parse(got[id]).forEach((r) => { if (!seen[r[0]]) { seen[r[0]] = 1; rows.push(r); } }));
    rows.sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    sheets.Books = new Sheet('Books', [SH.BOOKS_HEADER_.slice()].concat(rows));
  }
  book.sheets = sheets;
  const local = ls.get('readus:local:' + SID) || {};
  props = Object.assign({}, got.props ? JSON.parse(got.props) : {});
  let privText = '';
  if (isTeacher() && privDoc && privDoc.box) { try { privText = (await C.open(S.key, privDoc.box, SID + '/priv')).t; Object.assign(props, JSON.parse(privText)); } catch (e) {} }
  Object.assign(props, local);
  // 학생이 넣은 것을 차례대로 얹음 (선생님 화면은 합친 뒤 저장하고 보관함을 비움)
  const ops = [];
  await Promise.all(fetched.inbox.map(async (x) => { if (!x.data.box) return; try { const o = await C.open(S.key, x.data.box, SID + '/inbox'); ops.push({ id: x.id, t: x.data.t || 0, op: JSON.parse(o.t) }); } catch (e) { ops.push({ id: x.id, t: 0, op: null }); } }));
  ops.sort((a, b) => a.t - b.t).forEach((x) => { if (x.op) applyOp(x.op); });
  synced = got; syncedPriv = privText; inboxIds = ops.map((x) => x.id);
  loadedAt = Date.now();
  if (isTeacher() && inboxIds.length) await persist();
}
// 학생이 넣은 한 묶음을 표에 얹기 — 비밀번호(해시)가 맞고, 자기 기록이고, 승인 전인 것만
function applyOp(op) {
  if (!op || typeof op !== 'object') return false;
  const s = SH.students_().filter((x) => x.id === String(op.sid))[0];
  if (!s || (s.hash && s.hash !== String(op.h || ''))) return false;
  const sh = SH.sheet_('Books', SH.BOOKS_HEADER_), rows = sh.rows, W = SH.BOOKS_HEADER_.length;
  const at = (rid) => { for (let i = 1; i < rows.length; i++) if (String(rows[i][0]) === String(rid)) return i; return -1; };
  const cut = (v, n) => String(v == null ? '' : v).slice(0, n);
  (op.add || []).forEach((r) => {
    if (!Array.isArray(r) || String(r[2]) !== s.id || at(r[0]) >= 0 || !r[0]) return;
    const row = []; for (let j = 0; j < W; j++) row.push(cut(r[j], j === 7 ? 2000 : 400));
    row[8] = 'pending'; rows.push(row);
  });
  (op.set || []).forEach((r) => {
    const i = Array.isArray(r) ? at(r[0]) : -1; if (i < 0) return;
    const cur = rows[i]; if (String(cur[2]) !== s.id || String(cur[8]) === 'approved') return;
    const nr = cur.slice(); nr[7] = cut(r[7], 2000); nr[8] = 'pending'; rows[i] = nr;
  });
  (op.del || []).forEach((rid) => {
    const i = at(rid); if (i < 0) return;
    if (String(rows[i][2]) !== s.id || String(rows[i][8]) === 'approved') return;
    rows.splice(i, 1);
  });
  return true;
}
function publicProps() { const o = {}; Object.keys(props).forEach((k) => { if (LOCAL_PROP.test(k) || SECRET_PROPS.indexOf(k) >= 0) return; o[k] = props[k]; }); return o; }
function secretProps() { const o = {}; SECRET_PROPS.forEach((k) => { if (props[k] != null) o[k] = props[k]; }); return o; }
function saveLocalProps() { const o = {}; Object.keys(props).forEach((k) => { if (LOCAL_PROP.test(k) && +props[k] > Date.now()) o[k] = props[k]; }); ls.set('readus:local:' + SID, o); }
const monthOf = (r) => (/^\d{4}-\d{2}/.test(String(r[1] || '')) ? String(r[1]).slice(0, 7) : '0000-00');

// 선생님 화면: 바뀐 표만 다시 잠가서 올림
async function persist() {
  saveLocalProps();
  if (!isTeacher()) return;
  const want = {};
  Object.keys(book.sheets).forEach((n) => { if (n !== 'Books') want[n] = JSON.stringify(book.sheets[n].rows); });
  if (book.sheets.Books) {
    const by = {}; book.sheets.Books.rows.slice(1).forEach((r) => { const m = monthOf(r); (by[m] = by[m] || []).push(r); });
    Object.keys(by).forEach((m) => { for (let i = 0; i < by[m].length; i += PART) want['Books_' + m + '_' + String(i / PART).padStart(2, '0')] = JSON.stringify(by[m].slice(i, i + PART)); });
  }
  want.props = JSON.stringify(publicProps());
  const ops = [];
  for (const n of Object.keys(want)) if (want[n] !== synced[n]) ops.push(['set', BOOK + '/' + n, { box: await seal(n, want[n]), at: fb.NOW }]);
  Object.keys(synced).forEach((n) => { if (!(n in want)) ops.push(['set', BOOK + '/' + n, { gone: true, at: fb.NOW }]); });   // 지우지 않고 '없어짐' 표시 — 바뀐 것만 묻는 다른 기기도 알 수 있게
  const pv = JSON.stringify(secretProps());
  if (pv !== syncedPriv && (pv !== '{}' || syncedPriv)) ops.push(['set', PRIV, { box: await C.seal(S.key, { t: pv }, SID + '/priv'), at: fb.NOW }]);
  inboxIds.forEach((id) => ops.push(['del', INBOX + '/' + id]));
  if (!ops.length) return;
  await fb.batch(ops);
  if (pv !== syncedPriv) privAt = 0;
  synced = want; syncedPriv = pv; inboxIds = [];
}
// 학생 화면: 이번 요청으로 바뀐 내 기록만 한 묶음으로 보관함에 (다른 표는 못 고침 — 규칙이 막음)
const booksSnap = () => { const o = {}; const sh = book.sheets.Books; if (sh) sh.rows.slice(1).forEach((r) => { o[r[0]] = JSON.stringify(r); }); return o; };
async function persistStudent(fn, args, before) {
  const after = booksSnap(), op = { sid: String(args[0] || ''), h: SH.hashPw_(String(args[1] || '').trim()), add: [], set: [], del: [] };
  Object.keys(after).forEach((rid) => { if (!(rid in before)) op.add.push(JSON.parse(after[rid])); else if (before[rid] !== after[rid]) op.set.push(JSON.parse(after[rid])); });
  Object.keys(before).forEach((rid) => { if (!(rid in after)) op.del.push(rid); });
  if (!op.add.length && !op.set.length && !op.del.length) return;
  await fb.add(INBOX, { box: await C.seal(S.key, { t: JSON.stringify(op) }, SID + '/inbox'), w: S.wtok, t: fb.NOW });
}

// ================= 화면이 부르는 곳 =================
const FRESH_MS = { teacher: 8000, student: 20000 };
let chain = Promise.resolve();
function call(fn, args) {
  const run = chain.then(() => callNow(fn, args || []));
  chain = run.catch(() => {});
  return run;
}
async function callNow(fn, args) {
  await open();
  if (SH.RPC_ALLOW_.indexOf(fn) < 0) throw new Error('알 수 없는 요청: ' + fn);
  if (fn === 'changeAdminPassword') throw new Error('리더스 2는 구글 로그인이 선생님 비밀번호를 대신해요. 공간 비밀번호는 [공간 관리]에서 바꿔요.');
  if (fn === 'verifyAdminPassword') { if (!isTeacher()) return { ok: false, message: '선생님은 구글 로그인으로 들어와 주세요.' }; args = ['1234']; }
  if (fn === 'natReport') return { ok: false, off: true };
  if (!isTeacher() && fn !== 'ping' && fn !== 'getSettings' && fn !== 'getBoard' && fn !== 'getStudentsPublic' && fn !== 'getMyBooks' && STU_WRITE.indexOf(fn) < 0) throw new Error('선생님만 쓸 수 있어요.');
  if (Date.now() - loadedAt > FRESH_MS[S.mode]) await loadBook();
  const before = !isTeacher() && STU_WRITE.indexOf(fn) >= 0 ? booksSnap() : null;
  let out;
  try { out = SH[fn].apply(null, args); }
  catch (e) { if (!isTeacher()) await loadBook().catch(() => {}); throw e; }
  try { if (before) await persistStudent(fn, args, before); else await persist(); }
  catch (e) {
    await loadBook().catch(() => {});
    if (!isTeacher() && String(e && e.code).includes('permission-denied')) throw new Error('QR이 바뀌었어요. 선생님이 새로 띄운 QR을 다시 찍어 주세요.');
    throw new Error(fb.errText(e));
  }
  out = out === undefined ? null : JSON.parse(JSON.stringify(out));
  if (fn === 'ping') { out.cloud = CLOUD_VERSION; out.title = SH.title_(); }
  if (fn === 'getAllDataAdmin') { out.sheetUrl = ''; out.cloud = CLOUD_VERSION; }
  return out;
}
function withBook(fn) { const run = chain.then(async () => { await open(); await loadBook(); const out = await fn(); await persist(); return out; }); chain = run.catch(() => {}); return run; }

// 선생님 메뉴 들어가기: 이 공간의 선생님(구글 로그인)이면 비밀번호 없이
async function adminLogin() {
  bareAdmin('확인하는 중이에요…');
  try {
    await open();
    if (isTeacher()) {
      const r = await call('verifyAdminPassword', ['']);
      APPV.token = r.token; APPV.pwDefault = false; try { sessionStorage.setItem('ru_token|' + APPV.s, r.token); } catch (e) {}
      window.render();
    } else {
      bareAdmin('', '<p style="margin:0">선생님 메뉴는 이 공간의 선생님만 쓸 수 있어요. 선생님이라면 구글로 로그인해 주세요.</p><button class="btn wide" type="button" id="jcG">선생님 구글 로그인</button><div id="jcM"></div>');
      $('#jcG').onclick = () => fb.signInGoogle().catch((e) => msg('#jcM', fb.errText(e), 'err'));
    }
  } catch (e) { bareAdmin('', '<div class="jc-msg jc-err">' + esc(fb.errText(e)) + '</div>'); }
}
function bareAdmin(wait, body) { $('#app').innerHTML = '<div class="card stack" style="max-width:420px;margin:0 auto"><h1 style="font-size:22px">선생님 메뉴</h1>' + (wait ? '<p class="muted" style="margin:0">' + esc(wait) + '</p>' : '') + (body || '') + '</div>'; }

function viewFail(e) { console.error(e); bare(); view(page('문제가 생겼어요', '', '<div class="jc-msg jc-err">' + esc(fb.errText(e)) + '</div><button class="btn" type="button" onclick="location.reload()">다시 불러오기</button>')); }
function fail(e) { viewFail(e); }

// ================= 입구: 로그인 · 내 공간 · 새로 만들기 =================
async function entry() {
  bare(); view('<p class="muted">불러오는 중이에요…</p>');
  await userReady;
  if (S.user && !S.user.anon) return viewSpaces();
  view(page('Read Us! 리더스 · 우리 반 독서기록장', '설치 없이, 구글 로그인만으로 시작해요',
    '<p style="margin:0">선생님은 구글로 로그인해 우리 반 공간을 만들어요. 학생은 로그인하지 않고, 선생님이 띄운 QR을 찍으면 바로 들어와요.</p><button class="btn wide" type="button" id="jcG">구글로 로그인</button><div id="jcM"></div>'));
  $('#jcG').onclick = () => fb.signInGoogle().catch((e) => msg('#jcM', fb.errText(e), 'err'));
}
async function viewSpaces() {
  bare();
  let my = null; try { my = await fb.get('users/' + S.user.uid); } catch (e) { my = null; }
  const sp = (my && my.spaces) || {}, ids = Object.keys(sp);
  view(page('내 공간', S.user.email || S.user.name,
    (ids.length ? '<div class="jc-spaces">' + ids.map((id) => '<a href="' + esc(BASE + '?s=' + id) + '"><span>' + esc(sp[id]) + '</span><span class="muted">열기 →</span></a>').join('') + '</div>' : '<p class="muted" style="margin:0">아직 공간이 없어요. 새로 만들거나, 함께 쓰는 선생님께 받은 초대 코드를 넣어 주세요.</p>') +
    '<div class="row" style="gap:8px"><button class="btn" type="button" id="jcNew">새 공간 만들기</button></div>' +
    '<div class="item"><label class="f" for="jcInv" style="margin-top:0">초대 코드로 함께하기</label><input class="in" id="jcInv" maxlength="12" autocomplete="off" placeholder="초대 코드 8자"><div class="row" style="gap:8px;margin-top:8px"><button class="btn line small" type="button" id="jcJoin">함께하기</button></div></div>' +
    '<div class="row" style="gap:8px"><button class="btn line small" type="button" id="jcOut">로그아웃</button></div><div id="jcM"></div>'));
  $('#jcOut').onclick = () => fb.signOut();
  $('#jcNew').onclick = () => viewCreate().catch(viewFail);
  if (await isAdmin()) { $('#jcNew').insertAdjacentHTML('afterend', '<button class="btn line" type="button" id="jcCodes">가입 관리 (운영자)</button>'); $('#jcCodes').onclick = () => viewCodes().catch(viewFail); }
  $('#jcJoin').onclick = async () => {
    const code = $('#jcInv').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 6) return msg('#jcM', '초대 코드를 확인해 주세요.', 'err');
    const b = $('#jcJoin'); busy(b, true);
    try {
      const inv = await fb.get('invites/' + code);
      if (!inv || inv.exp < Date.now()) throw new Error('초대 코드가 없거나 기한이 지났어요. 새 코드를 받아 주세요.');
      await fb.set('spaces/' + inv.sid + '/members/' + S.user.uid, { role: 'teacher', code, name: S.user.name || '', joined: fb.NOW });
      const pub = await fb.get('spaces/' + inv.sid + '/meta/pub');
      await fb.set('users/' + S.user.uid, { spaces: { [inv.sid]: (pub && pub.name) || '우리 반 공간' } }, true);
      location.href = BASE + '?s=' + inv.sid;
    } catch (e) { busy(b, false); msg('#jcM', fb.errText(e), 'err'); }
  };
}
// 운영자: 파이어베이스 콘솔에서 admins/{내 계정 UID} 문서를 만든 계정 (앱에서는 못 만듦)
let adminP = null;
function isAdmin() { if (!adminP) adminP = fb.get('admins/' + S.user.uid).then((d) => !!d).catch(() => false); return adminP; }
// 가입 문: 운영자가 올려 둔 학교 목록(gate/schools)에서 학교를 고르고, 공통 가입 코드(gate/main 의 hash — 운영자만 읽음)를 맞혀야 새 공간을 만듦
async function gateHash(pass) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('readus-gate|' + String(pass).trim().normalize('NFC')))); return [...h].map((b) => (b < 16 ? '0' : '') + b.toString(16)).join(''); }
// 학교 이름 규칙은 점퍼스와 함께 씀 (같은 musicalpe.github.io)
function schoolRule() { return window.JRSchool ? Promise.resolve(window.JRSchool) : new Promise((ok, no) => { const t = document.createElement('script'); t.src = location.origin + '/jumprope/schoolname.js'; t.onload = () => ok(window.JRSchool); t.onerror = () => no(new Error('학교 이름 규칙을 불러오지 못했어요.')); document.head.appendChild(t); }); }
const loadSchools = async () => { let d = null; try { d = await fb.get('gate/schools'); } catch (e) { d = null; } return { names: (d && d.names) || [], off: (d && d.off) || [], codes: (d && d.codes) || {} }; };
const findKey = (v) => String(v).replace(/\s+/g, '').replace(/초등학교/g, '초').replace(/여자중학교/g, '여중').replace(/여자고등학교/g, '여고').replace(/중학교/g, '중').replace(/고등학교/g, '고').replace(/분교장/g, '분교');
async function viewCreate() {
  const admin = await isAdmin(), sc = await loadSchools(), openList = sc.names.filter((n) => sc.off.indexOf(n) < 0).sort((a, b) => a.localeCompare(b, 'ko'));
  view(page('새 공간 만들기', '우리 반마다 하나씩 만들어요',
    '<div><label class="f" for="jcFind" style="margin-top:0">학교 찾기</label><input class="in" id="jcFind" autocomplete="off" placeholder="학교 이름을 몇 글자 적어 보세요"></div><div id="jcList" class="jc-pick"></div>' +
    '<div id="jcSel" style="display:none"><div class="row" style="gap:8px"><strong id="jcNmT" style="font-size:18px"></strong><button class="btn line small" type="button" id="jcRe">다시 고르기</button></div></div>' +
    '<p class="muted" id="jcNo" style="margin:0">' + (openList.length ? '목록에 우리 학교가 없으면 운영자에게 알려 주세요.' : '아직 학교 목록이 없어요. 운영자에게 물어봐 주세요.') + (admin ? ' (운영자는 목록에 없는 이름을 그대로 적어 만들 수 있어요)' : '') + '</p>' +
    (admin ? '' : '<div><label class="f" for="jcGp">가입 코드</label><input class="in" id="jcGp" autocomplete="off" placeholder="운영자에게 받은 가입 코드"><p class="muted" style="margin:6px 0 0">모든 선생님이 같은 코드를 써요.</p></div>') +
    '<div><label class="f" for="jcCl">학급</label><input class="in" id="jcCl" maxlength="20" placeholder="예: 5학년 1반"></div>' +
    '<div class="item"><strong>여기부터는 선생님이 새로 정하는 비밀번호예요</strong><label class="f" for="jcPw">공간 비밀번호 (8자 이상)</label><input class="in" id="jcPw" type="password" autocomplete="new-password">' +
    '<label class="f" for="jcPw2">한 번 더</label><input class="in" id="jcPw2" type="password" autocomplete="new-password">' +
    '<p class="muted" style="margin:8px 0 0">학생 이름과 감상은 이 비밀번호로 잠가서 저장해요. 운영자도 풀 수 없어요. 함께 쓰는 선생님께도 이 비밀번호를 알려 주세요.</p></div>' +
    '<div class="row" style="gap:8px"><button class="btn" type="button" id="jcMk">만들기</button><a class="btn line" href="' + esc(BASE) + '">← 내 공간</a></div><div id="jcM"></div>'));
  let picked = '';
  const pick = (n) => { picked = n; $('#jcNmT').textContent = n; $('#jcSel').style.display = n ? '' : 'none'; $('#jcFind').parentNode.style.display = n ? 'none' : ''; $('#jcList').innerHTML = ''; $('#jcNo').style.display = n ? 'none' : ''; if (!n) { $('#jcFind').value = ''; $('#jcFind').focus(); } };
  $('#jcRe').onclick = () => pick('');
  $('#jcFind').oninput = () => {
    const raw = $('#jcFind').value.replace(/\s+/g, ''), q = findKey(raw), hit = raw ? openList.filter((n) => n.replace(/\s+/g, '').indexOf(raw) >= 0 || findKey(n).indexOf(q) >= 0) : [];
    $('#jcList').innerHTML = hit.slice(0, 30).map((n) => '<button class="btn line small" type="button" data-n="' + esc(n) + '">' + esc(n) + '</button>').join('') + (hit.length > 30 ? '<p class="muted">더 있어요. 이름을 조금 더 적어 주세요.</p>' : '') + (raw && !hit.length ? '<p class="muted">찾는 학교가 없어요.</p>' : '');
    $$('#jcList [data-n]').forEach((b) => { b.onclick = () => pick(b.dataset.n); });
  };
  $('#jcMk').onclick = async () => {
    const pw = $('#jcPw').value, pw2 = $('#jcPw2').value, cls = $('#jcCl').value.trim();
    const name = picked || (admin ? $('#jcFind').value.trim().replace(/\s+/g, ' ') : '');
    if (!name) return msg('#jcM', '학교를 찾아서 골라 주세요.', 'err');
    const gp = admin ? '' : $('#jcGp').value.trim();
    if (!admin && !gp) return msg('#jcM', '가입 코드를 넣어 주세요.', 'err');
    if (pw.length < 8) return msg('#jcM', '비밀번호는 8자 이상으로 해 주세요.', 'err');
    if (pw !== pw2) return msg('#jcM', '두 비밀번호가 달라요.', 'err');
    const b = $('#jcMk'); busy(b, true);
    try {
      const sid = C.randId(24), wtok = C.randId(24), rc = C.newRecoveryCode();
      const key = await C.newTeamKey();
      const cr = { wrap: await C.wrapKey(key, pw), recovery: await C.wrapKey(key, C.normRecovery(rc)), check: await C.seal(key, { ok: 1 }, sid + '/check') };
      const qbox = await C.seal(key, { k: await C.exportKeyUrl(key) }, sid + '/qbox');
      const uid = S.user.uid, sp = { owner: uid, name, created: fb.NOW, crypto: cr, qbox, wtok, v: 1 };
      if (!admin) sp.gate = await gateHash(gp);
      if (sc.codes[name]) sp.school = String(sc.codes[name]);
      await fb.set('spaces/' + sid, sp);
      await fb.set('spaces/' + sid + '/members/' + uid, { role: 'owner', name: S.user.name || '', joined: fb.NOW });
      // 화면에 보일 학급 이름 (껍데기 설정) — 처음 한 번만 여기서 잠가 둠
      const settings = { className: (name + (cls ? ' ' + cls : '')).slice(0, 30) };
      await fb.batch([
        ['set', 'spaces/' + sid + '/meta/pub', { name }],
        ['set', 'spaces/' + sid + '/keys/' + wtok, { t: fb.NOW }],
        ['set', 'spaces/' + sid + '/book/props', { box: await C.seal(key, { t: JSON.stringify({ SETTINGS: JSON.stringify(settings) }) }, sid + '/book/props'), at: fb.NOW }],
        ['set', 'users/' + uid, { spaces: { [sid]: cls ? name + ' · ' + cls : name } }, true]
      ]);
      await C.rememberKey(sid, key);
      viewRecovery(sid, rc, name);
    } catch (e) { busy(b, false); msg('#jcM', String(e && e.code).includes('permission-denied') ? '공간을 만들 수 없어요. 가입 코드가 맞는지 확인해 주세요.' : fb.errText(e), 'err'); }
  };
}
// 운영자: 가입 코드 하나 + 학교 목록 (선생님은 목록에서 학교를 골라야 하고, 학교 이름은 목록에 적힌 그대로 들어감)
async function viewCodes() {
  if (!(await isAdmin())) return viewSpaces();
  const [sc, main, spaces] = await Promise.all([loadSchools(), fb.get('gate/main').catch(() => null), fb.list('spaces').catch(() => [])]);
  const cnt = {}; spaces.forEach((x) => { cnt[x.data.name] = (cnt[x.data.name] || 0) + 1; });
  const names = sc.names.slice().sort((a, b) => a.localeCompare(b, 'ko'));
  const save = (n, off, codes) => { const c = {}, src = codes || sc.codes; n.forEach((x) => { if (src[x]) c[x] = src[x]; }); return fb.set('gate/schools', { names: n, off: off.filter((x) => n.indexOf(x) >= 0), codes: c, at: fb.NOW }); };
  view(page('가입 관리', '가입 코드와 학교 목록 (운영자만)',
    '<div><label class="f" for="jcGp" style="margin-top:0">가입 코드 (선생님들께 알려 주는 코드 하나)</label><input class="in" id="jcGp" maxlength="40" autocomplete="off" value="' + esc((main && main.pass) || '') + '" placeholder="아직 없어요 — 정해서 저장해 주세요"></div>' +
    '<div class="row" style="gap:8px"><button class="btn" type="button" id="jcGpS">코드 저장</button><a class="btn line" href="' + esc(BASE) + '">← 내 공간</a></div><p class="muted" style="margin:0">코드를 바꾸면 그때부터 새 코드로만 새 공간을 만들 수 있어요. 이미 만든 공간은 그대로예요.</p><div id="jcM"></div>' +
    '<h2 style="font-size:19px;margin:8px 0 0">학교 목록 <span class="muted" style="font-size:14px">' + names.length + '곳 · 만들어진 공간 ' + spaces.length + '개</span></h2>' +
    '<div class="item"><strong>나이스에서 불러오기</strong><p class="muted" style="margin:4px 0 8px">시·도를 고르면 그 지역의 초·중·고를 모두 가져와 점퍼스와 같은 학교 이름 규칙으로 넣어요.</p>' +
    '<div class="row" style="gap:8px;flex-wrap:nowrap"><select class="in" id="jcSido" style="flex:1"><option value="">시·도 고르기</option>' + ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'].map((x) => '<option>' + x + '</option>').join('') + '</select><button class="btn small" type="button" id="jcNeis">불러오기</button></div><div id="jcNm2"></div>' +
    '<strong style="display:block;margin-top:14px">학교 하나 찾아서 넣기</strong><div class="row" style="gap:8px;flex-wrap:nowrap;margin-top:8px"><input class="in" id="jcOne" autocomplete="off" placeholder="예: 햇살초" style="flex:1"><button class="btn small" type="button" id="jcOneGo">찾기</button></div><div id="jcOneR" class="jc-pick"></div><div id="jcOneM"></div></div>' +
    (names.length ? '<div><label class="f" for="jcFind2">목록에서 찾기</label><input class="in" id="jcFind2" placeholder="학교 이름"></div><table class="jc-tbl" id="jcCt"><tr><th>학교</th><th style="white-space:nowrap">공간</th><th></th></tr>' + names.map((n) => { const off = sc.off.indexOf(n) >= 0; return '<tr data-sc="' + esc(n) + '"><td>' + esc(n) + (off ? ' <span class="muted">(중지)</span>' : '') + '</td><td>' + (cnt[n] || 0) + '</td>' +
      '<td style="text-align:right;white-space:nowrap"><button class="btn line small" type="button" data-off="' + esc(n) + '" data-v="' + (off ? '0' : '1') + '">' + (off ? '다시 열기' : '중지') + '</button> <button class="btn danger small" type="button" data-del="' + esc(n) + '">빼기</button></td></tr>'; }).join('') + '</table>' +
      '<p class="muted" style="margin:0">중지하거나 빼면 그 학교 이름으로 새 공간을 만들 수 없어요. 이미 만든 공간은 그대로 쓸 수 있어요.</p><div id="jcBm"></div>' : '')));
  $('#jcGpS').onclick = async (e) => {
    const pass = $('#jcGp').value.trim(); if (pass.length < 4) return msg('#jcM', '가입 코드는 4자 이상으로 해 주세요.', 'err');
    busy(e.target, true);
    try { await fb.set('gate/main', { pass, hash: await gateHash(pass), at: fb.NOW }); busy(e.target, false); msg('#jcM', '가입 코드를 저장했어요.', 'ok'); }
    catch (err) { busy(e.target, false); msg('#jcM', fb.errText(err), 'err'); }
  };
  $('#jcNeis').onclick = async (e) => {
    const sido = $('#jcSido').value; if (!sido) return msg('#jcNm2', '시·도를 골라 주세요.', 'err');
    busy(e.target, true); msg('#jcNm2', sido + '의 학교를 불러오는 중이에요…', 'warn');
    try {
      const R = await schoolRule(), r = await fetch(SCHOOL_SEARCH_URL + '?sido=' + encodeURIComponent(sido), { redirect: 'follow' }), j = await r.json();
      if (!j.ok) throw new Error(j.error || '학교 찾기가 거절했어요');
      const have = new Set(sc.names), add = [], codes = Object.assign({}, sc.codes);
      j.list.forEach((x) => { const n = R.make({ name: x.name, addr: x.addr, sido: '', region: '' }).slice(0, 40); if (!n) return; if (have.has(n)) { if (!codes[n]) codes[n] = x.code; return; } have.add(n); add.push(n); codes[n] = x.code; });
      busy(e.target, false);
      if (!j.list.length) return msg('#jcNm2', '불러온 학교가 없어요.', 'err');
      if (!add.length) { await save(sc.names, sc.off, codes); return msg('#jcNm2', sido + ' 학교 ' + j.list.length + '곳은 이미 목록에 있어요.', 'ok'); }
      if (sc.names.length + add.length > 5000) return msg('#jcNm2', '학교 목록은 5,000곳까지 넣을 수 있어요.', 'err');
      if (!window.confirm(sido + '에서 새 학교 ' + add.length + '곳을 목록에 더할까요?')) return msg('#jcNm2', '');
      busy(e.target, true); await save(sc.names.concat(add), sc.off, codes); viewCodes();
    } catch (err) { busy(e.target, false); msg('#jcNm2', '불러오지 못했어요: ' + ((err && err.message) || err), 'err'); }
  };
  const findOne = async () => {
    const q = $('#jcOne').value.replace(/\s+/g, ''), b = $('#jcOneGo'); $('#jcOneR').innerHTML = '';
    if (q.length < 2) return msg('#jcOneM', '학교 이름을 두 글자 넘게 적어 주세요.', 'err');
    busy(b, true); msg('#jcOneM', '');
    try {
      const ask = q.replace(/초$/, '초등학교').replace(/여중$/, '여자중학교').replace(/여고$/, '여자고등학교').replace(/([^여])중$/, '$1중학교').replace(/([^여])고$/, '$1고등학교');
      const R = await schoolRule(), r = await fetch(SCHOOL_SEARCH_URL + '?q=' + encodeURIComponent(ask), { redirect: 'follow' }), j = await r.json();
      busy(b, false);
      if (!j.ok) throw new Error(j.error || '학교 찾기가 거절했어요');
      if (!j.list.length) return msg('#jcOneM', '"' + ask + '"(으)로 찾은 학교가 없어요.', 'warn');
      const have = new Set(sc.names);
      $('#jcOneR').innerHTML = j.list.slice(0, 40).map((x, i) => { const n = R.make({ name: x.name, addr: x.addr }).slice(0, 40), on = have.has(n); return '<button class="btn line small" type="button" data-i="' + i + '"' + (on ? ' disabled' : '') + '>' + esc(n) + ' · ' + esc(x.addr.split(/\s+/).slice(0, 3).join(' ')) + (on ? ' · 이미 있음' : '') + '</button>'; }).join('');
      $$('#jcOneR [data-i]').forEach((el) => { el.onclick = async () => {
        const x = j.list[+el.dataset.i], n = R.make({ name: x.name, addr: x.addr }).slice(0, 40); busy(el, true);
        try { await save(sc.names.concat(n), sc.off, Object.assign({}, sc.codes, { [n]: x.code })); viewCodes(); } catch (err) { busy(el, false); msg('#jcOneM', fb.errText(err), 'err'); }
      }; });
    } catch (err) { busy(b, false); msg('#jcOneM', '찾지 못했어요: ' + ((err && err.message) || err), 'err'); }
  };
  $('#jcOneGo').onclick = findOne; $('#jcOne').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); findOne(); } };
  if (!names.length) return;
  $('#jcFind2').oninput = () => { const raw = $('#jcFind2').value.replace(/\s+/g, ''), q = findKey(raw); $$('#jcCt tr[data-sc]').forEach((tr) => { tr.style.display = !raw || tr.dataset.sc.indexOf(raw) >= 0 || findKey(tr.dataset.sc).indexOf(q) >= 0 ? '' : 'none'; }); };
  $$('[data-off]').forEach((b) => { b.onclick = async () => { busy(b, true); try { await save(sc.names, b.dataset.v === '1' ? sc.off.concat(b.dataset.off) : sc.off.filter((x) => x !== b.dataset.off)); viewCodes(); } catch (e) { busy(b, false); msg('#jcBm', fb.errText(e), 'err'); } }; });
  $$('[data-del]').forEach((b) => { b.onclick = async () => { if (!window.confirm('"' + b.dataset.del + '" 을(를) 목록에서 뺄까요?')) return; busy(b, true); try { await save(sc.names.filter((x) => x !== b.dataset.del), sc.off); viewCodes(); } catch (e) { busy(b, false); msg('#jcBm', fb.errText(e), 'err'); } }; });
}
function viewRecovery(sid, rc, name, back) {
  bare();
  view(page('복구 코드를 적어 두세요', '공간 비밀번호를 잊었을 때 쓰는 하나뿐인 열쇠',
    '<p style="margin:0">공간 비밀번호를 잊으면 이 코드로만 학생 이름과 감상을 다시 열 수 있어요. 운영자도 대신 찾아 줄 수 없어요.</p>' +
    '<div class="jc-recovery" id="jcRc">' + esc(rc) + '</div>' +
    '<div class="row" style="gap:8px"><a class="btn line small" id="jcMail" target="_blank" rel="noopener" style="text-decoration:none">내 메일로 보내 두기</a><button class="btn line small" type="button" id="jcCp">복사</button><button class="btn line small" type="button" onclick="window.print()">인쇄</button></div>' +
    '<p class="muted" style="margin:0">[내 메일로 보내 두기]를 누르면 로그인한 구글 메일(' + esc((S.user && S.user.email) || '') + ')로 보내는 편지가 열려요. [보내기]를 눌러야 보내져요. 저희 쪽 서버는 이 코드를 보지 않아요.</p>' +
    '<label class="row" style="gap:8px;flex-wrap:nowrap;font-weight:700"><input type="checkbox" id="jcOk" style="width:20px;height:20px"> 안전한 곳에 적어 두었어요</label><button class="btn wide" type="button" id="jcGo" disabled>계속</button>'));
  const em = (S.user && S.user.email) || '';
  const body = '리더스 복구 코드입니다. 이 편지를 지우지 말고 보관해 주세요.\n\n공간: ' + name + '\n복구 코드: ' + rc + '\n여는 주소: ' + BASE + '?s=' + sid + '\n\n공간 비밀번호를 잊었을 때, 비밀번호 칸에 이 복구 코드를 넣으면 열려요.';
  const su = '[리더스] 복구 코드 — ' + name;
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))) { const a = $('#jcMail'); a.href = 'mailto:' + encodeURIComponent(em) + '?subject=' + encodeURIComponent(su) + '&body=' + encodeURIComponent(body); a.removeAttribute('target'); }
  else $('#jcMail').href = 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(em) + '&su=' + encodeURIComponent(su) + '&body=' + encodeURIComponent(body);
  $('#jcCp').onclick = () => navigator.clipboard && navigator.clipboard.writeText(rc);
  $('#jcOk').onchange = (e) => { $('#jcGo').disabled = !e.target.checked; };
  $('#jcGo').onclick = () => { location.href = back || (BASE + '?s=' + sid + '#admin'); };
}
function viewNotMember() {
  bare();
  view(page('이 공간의 선생님이 아니에요', S.user.email || '', '<p style="margin:0">함께 쓰려면 이 공간의 선생님께 초대 코드를 받아 [내 공간]에서 넣어 주세요. 학생이라면 선생님 QR을 찍어 주세요.</p><div class="row" style="gap:8px"><a class="btn line" href="' + esc(BASE) + '">내 공간</a><button class="btn line" type="button" id="jcOut">다른 계정으로 로그인</button></div>'));
  $('#jcOut').onclick = () => fb.signOut();
}
function viewNeedQR(text) {
  bare();
  view(page('QR로 들어와 주세요', '', (text ? '<div class="jc-msg jc-warn">' + esc(text) + '</div>' : '') + '<p style="margin:0">학생은 선생님이 띄운 QR을 찍으면 들어와요. 선생님이라면 구글로 로그인해 주세요.</p><button class="btn wide" type="button" id="jcG">선생님 구글 로그인</button><div id="jcM"></div>'));
  $('#jcG').onclick = () => fb.signInGoogle().catch((e) => msg('#jcM', fb.errText(e), 'err'));
}
async function unwrapAny(v) {
  const cr = S.space.crypto;
  const key = C.looksLikeRecovery(v) ? await C.unwrapKey(cr.recovery, C.normRecovery(v), true) : await C.unwrapKey(cr.wrap, v, true);
  await C.open(key, cr.check, SID + '/check');
  return key;
}
function viewUnlock() {
  bare();
  view(page(S.space.name + ' 열기', '이 기기에서 처음 열 때 한 번만',
    '<div><label class="f" for="jcPw" style="margin-top:0">공간 비밀번호 또는 복구 코드</label><input class="in" id="jcPw" type="password" autocomplete="current-password"></div><div class="row" style="gap:8px"><button class="btn" type="button" id="jcGo">열기</button><a class="btn line" href="' + esc(BASE) + '">← 내 공간</a></div><div id="jcM"></div>'));
  const go = async () => {
    const v = $('#jcPw').value; if (!v) return;
    const b = $('#jcGo'); busy(b, true);
    try { const key = await unwrapAny(v); await C.rememberKey(SID, key); location.reload(); }
    catch (e) { busy(b, false); msg('#jcM', '비밀번호(또는 복구 코드)가 맞지 않아요.', 'err'); }
  };
  $('#jcGo').onclick = go; $('#jcPw').onkeydown = (e) => { if (e.key === 'Enter') go(); };
}

// ================= 공간 관리 (QR · 선생님 · 비밀번호 · 내려받기 · 옮겨 오기) =================
const isOwner = () => S.space && S.user && S.space.owner === S.user.uid;
async function spacePage() {
  bareAdmin('불러오는 중이에요…');
  try { await open(); } catch (e) { return viewFail(e); }
  if (!isTeacher()) return adminLogin();
  await withBook(async () => {});
  let members = []; try { members = await fb.list('spaces/' + SID + '/members'); } catch (e) {}
  const empty = !SH.students_().length && !SH.books_().length;
  $('#app').innerHTML = '<div class="row" style="justify-content:space-between"><button class="textlink" type="button" data-go="admin">← 선생님 메뉴</button><a class="textlink" href="' + esc(BASE) + '">내 공간 목록</a></div>' +
    '<h1 style="font-size:26px;margin:6px 0 16px">공간 관리 <span class="muted" style="font-size:15px">' + esc(S.space.name) + '</span></h1><div class="stack" style="max-width:640px">' +
    '<div class="card stack"><strong style="font-size:17px">학생 QR</strong><p class="muted" style="margin:0">학생은 이 QR을 찍으면 로그인 없이 들어와요. QR 안에 학생 이름을 여는 열쇠가 들어 있어요.</p>' +
    '<div class="jc-qr">' + window.qrSvg(APPV.stuLink) + '</div><div class="row" style="gap:8px"><button class="btn line small" type="button" id="jcCpL">주소 복사</button><button class="btn line small" type="button" id="jcRot">새 QR 만들기</button></div>' +
    '<p class="muted" style="margin:0">QR이 학급 밖으로 퍼졌다면 [새 QR 만들기]를 누르세요. 예전 QR로는 더 이상 책을 기록할 수 없어요.</p><div id="jcQm"></div></div>' +
    '<div class="card stack"><strong style="font-size:17px">함께 쓰는 선생님</strong><table class="jc-tbl">' + members.map((m) => '<tr><td>' + esc(m.data.name || '이름 없음') + (m.data.role === 'owner' ? ' <span class="pill ok">주인</span>' : '') + (m.id === S.user.uid ? ' <span class="muted">(나)</span>' : '') + '</td><td style="text-align:right">' + (isOwner() && m.id !== S.user.uid ? '<button class="btn danger small" type="button" data-rm="' + esc(m.id) + '">빼기</button>' : '') + '</td></tr>').join('') + '</table>' +
    '<div class="row" style="gap:8px"><button class="btn small" type="button" id="jcInv">초대 코드 만들기</button></div><div id="jcIc"></div>' +
    '<p class="muted" style="margin:0">초대 코드는 7일 동안 쓸 수 있어요. 함께 쓰는 선생님은 처음 열 때 공간 비밀번호를 한 번 넣어야 해요.</p></div>' +
    '<div class="card stack"><strong style="font-size:17px">공간 비밀번호 · 복구 코드</strong>' + (isOwner()
      ? '<div><label class="f" for="jcNp" style="margin-top:0">새 공간 비밀번호 (8자 이상)</label><input class="in" id="jcNp" type="password" autocomplete="new-password"><label class="f" for="jcNp2">한 번 더</label><input class="in" id="jcNp2" type="password" autocomplete="new-password"></div><div class="row" style="gap:8px"><button class="btn small" type="button" id="jcPwS">비밀번호 바꾸기</button><button class="btn line small" type="button" id="jcRc2">복구 코드 새로 만들기</button></div><div id="jcPm"></div>'
      : '<p class="muted" style="margin:0">공간 비밀번호와 복구 코드는 공간을 만든 선생님(주인)만 바꿀 수 있어요.</p>') + '</div>' +
    '<div class="card stack"><strong style="font-size:17px">기록 내려받기</strong><p class="muted" style="margin:0">운영이 멈추더라도 우리 반 기록을 가져갈 수 있게, 가끔 내려받아 두세요.</p><div class="row" style="gap:8px"><button class="btn small" type="button" id="jcX">엑셀 파일로 받기</button><button class="btn line small" type="button" id="jcB">백업 파일로 받기</button></div><div id="jcXm"></div></div>' +
    '<div class="card stack"><strong style="font-size:17px">기록 옮겨 오기</strong>' + (empty
      ? '<p class="muted" style="margin:0">시트로 쓰던 리더스(1.x)의 학생·책 기록·학급 도서·설정을 그대로 옮겨 와요. 시트는 지워지지 않아요.</p>' +
        '<div><label class="f" for="jcSu" style="margin-top:0">시트판 껍데기 주소 (…/exec)</label><input class="in" id="jcSu" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec"><label class="f" for="jcSp">시트판 선생님 비밀번호</label><input class="in" id="jcSp" type="password" autocomplete="off"></div>' +
        '<div class="row" style="gap:8px"><button class="btn small" type="button" id="jcMig">시트판에서 옮겨 오기</button><label class="btn line small" style="cursor:pointer">백업 파일에서 되살리기<input type="file" id="jcBf" accept=".json,application/json" hidden></label></div><div id="jcMm"></div>'
      : '<p class="muted" style="margin:0">옮겨 오기는 학생과 기록이 하나도 없는 새 공간에서만 할 수 있어요. (지금 기록과 섞이지 않게)</p>') + '</div>' +
    (isOwner() ? '<div class="card stack"><strong style="font-size:17px">공간 지우기</strong><p class="muted" style="margin:0">학생 명단과 모든 기록이 지워지고 되돌릴 수 없어요. 먼저 내려받아 두세요.</p><div><button class="btn danger small" type="button" id="jcDel">이 공간 지우기</button></div><div id="jcDm"></div></div>' : '') +
    '</div>';
  $('#jcCpL').onclick = () => (navigator.clipboard ? navigator.clipboard.writeText(APPV.stuLink) : Promise.reject()).then(() => msg('#jcQm', '주소를 복사했어요.'), () => msg('#jcQm', '복사하지 못했어요.', 'err'));
  $('#jcRot').onclick = async (e) => {
    if (!window.confirm('새 QR을 만들까요? 예전 QR로 들어온 기기는 다시 찍어야 책을 기록할 수 있어요.')) return;
    busy(e.target, true);
    try {
      const w = C.randId(24), old = S.space.wtok;
      await fb.batch([['set', 'spaces/' + SID + '/keys/' + w, { t: fb.NOW }], ['update', 'spaces/' + SID, { wtok: w }], ['del', 'spaces/' + SID + '/keys/' + old]]);
      location.reload();
    } catch (err) { busy(e.target, false); msg('#jcQm', fb.errText(err), 'err'); }
  };
  $$('[data-rm]').forEach((b) => { b.onclick = async () => { if (!window.confirm('이 선생님을 공간에서 뺄까요?')) return; busy(b, true); try { await fb.del('spaces/' + SID + '/members/' + b.dataset.rm); spacePage(); } catch (err) { busy(b, false); toast(fb.errText(err)); } }; });
  $('#jcInv').onclick = async (e) => {
    busy(e.target, true);
    try { const code = C.randId(8).toUpperCase(); await fb.set('invites/' + code, { sid: SID, by: S.user.uid, exp: Date.now() + 7 * 864e5 }); busy(e.target, false); $('#jcIc').innerHTML = '<span class="jc-code">' + esc(code) + '</span>'; }
    catch (err) { busy(e.target, false); msg('#jcIc', fb.errText(err), 'err'); }
  };
  if ($('#jcPwS')) $('#jcPwS').onclick = async (e) => {
    const p1 = $('#jcNp').value, p2 = $('#jcNp2').value;
    if (p1.length < 8) return msg('#jcPm', '비밀번호는 8자 이상으로 해 주세요.', 'err');
    if (p1 !== p2) return msg('#jcPm', '두 비밀번호가 달라요.', 'err');
    busy(e.target, true);
    try { const key = await exportable(); await fb.update('spaces/' + SID, { 'crypto.wrap': await C.wrapKey(key, p1) }); busy(e.target, false); $('#jcNp').value = $('#jcNp2').value = ''; msg('#jcPm', '공간 비밀번호를 바꿨어요. 함께 쓰는 선생님께도 알려 주세요.'); }
    catch (err) { busy(e.target, false); msg('#jcPm', fb.errText(err), 'err'); }
  };
  if ($('#jcRc2')) $('#jcRc2').onclick = async (e) => {
    if (!window.confirm('복구 코드를 새로 만들까요? 예전 복구 코드는 더 이상 쓸 수 없어요.')) return;
    busy(e.target, true);
    try { const key = await exportable(), rc = C.newRecoveryCode(); await fb.update('spaces/' + SID, { 'crypto.recovery': await C.wrapKey(key, C.normRecovery(rc)) }); viewRecovery(SID, rc, S.space.name, BASE + '?s=' + SID + '#space'); }
    catch (err) { busy(e.target, false); msg('#jcPm', fb.errText(err), 'err'); }
  };
  $('#jcX').onclick = (e) => exportXlsx(e.target).catch((err) => { busy(e.target, false); msg('#jcXm', '만들지 못했어요: ' + (err.message || err), 'err'); });
  $('#jcB').onclick = () => { const d = backupData(); download(fileName('백업', 'json'), new Blob([JSON.stringify(d)], { type: 'application/json' })); };
  if ($('#jcMig')) $('#jcMig').onclick = (e) => migrateFromSheet(e.target).catch((err) => { busy(e.target, false); msg('#jcMm', (err && err.message) || String(err), 'err'); });
  if ($('#jcBf')) $('#jcBf').onchange = (e) => { const f = e.target.files[0]; if (f) restoreBackup(f).catch((err) => msg('#jcMm', (err && err.message) || String(err), 'err')); };
  if ($('#jcDel')) $('#jcDel').onclick = (e) => deleteSpace(e.target).catch((err) => { busy(e.target, false); msg('#jcDm', fb.errText(err), 'err'); });
}
const toast = (t) => (window.toast ? window.toast(t) : alert(t));
// 공간 키를 꺼낼 수 있는 모양으로 (비밀번호·복구 코드를 다시 잠글 때) — 이 기기에 기억한 키는 꺼낼 수 없으므로 QR 열쇠에서 만듦
async function exportable() { const q = await C.open(S.key, S.space.qbox, SID + '/qbox'); return crypto.subtle.importKey('raw', C.ub64url(q.k), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']); }
function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
function fileName(what, ext) { return '리더스_' + String(SH.title_() || '우리반').replace(/[\\/:*?"<>|]/g, '').trim() + '_' + what + '_' + formatDate(new Date(), '', 'yyyy-MM-dd') + '.' + ext; }
function backupData() { const t = {}; ['Students', 'Books', 'ClassBooks'].forEach((n) => { t[n] = book.sheets[n] ? book.sheets[n].rows : []; }); return { app: 'readus-backup', v: 1, name: S.space.name, at: Date.now(), tables: t, settings: props.SETTINGS || '' }; }
function loadScript(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('도구를 불러오지 못했어요.')); document.head.appendChild(s); }); }
async function exportXlsx(btn) {
  busy(btn, true);
  if (!window.XLSX) await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
  const st = SH.students_(), bk = SH.books_(), byId = {}; st.forEach((s) => { byId[s.id] = s; });
  const ST = { approved: '승인됨', pending: '승인 대기', returned: '다시 써 오기' };
  const sum = st.map((s) => { const mine = bk.filter((b) => b.sid === s.id); return { 학년: s.grade, 반: s.cls, 번호: s.number, 이름: s.name, '승인된 책': mine.filter((b) => b.status === 'approved').length, '승인 대기': mine.filter((b) => b.status === 'pending').length }; });
  const rec = bk.map((b) => { const s = byId[b.sid] || {}; return { 날짜: b.date, 학년: s.grade || '', 반: s.cls || '', 번호: s.number || '', 이름: s.name || '(지운 학생)', 제목: b.title, 지은이: b.author, 출판사: b.publisher, 감상: b.note, 상태: ST[b.status] || b.status, '선생님 말': b.memo }; });
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(sum), '학생별 권수');
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(rec), '독서 기록');
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(SH.classBooks_().map((c) => ({ 제목: c.title, 지은이: c.author, 출판사: c.publisher, 기한: c.due }))), '학급 도서');
  download(fileName('기록', 'xlsx'), new Blob([window.XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  busy(btn, false);
}
function putTables(t) {   // 비어 있는 공간에 표를 통째로 넣음
  const put = (n, header, rows) => { const sh = new Sheet(n, [header.slice()].concat((rows || []).map((r) => header.map((h, j) => String(r[j] == null ? '' : r[j]))))); book.sheets[n] = sh; };
  put('Students', SH.STUDENTS_HEADER_, t.Students); put('Books', SH.BOOKS_HEADER_, t.Books); put('ClassBooks', SH.CLASSBOOKS_HEADER_, t.ClassBooks);
}
async function migrateFromSheet(btn) {
  const url = $('#jcSu').value.trim(), pw = $('#jcSp').value;
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) return msg('#jcMm', '…/exec 로 끝나는 시트판 껍데기 주소를 넣어 주세요.', 'err');
  if (!pw) return msg('#jcMm', '시트판 선생님 비밀번호를 넣어 주세요.', 'err');
  busy(btn, true); msg('#jcMm', '시트판에서 가져오는 중이에요…', 'warn');
  const post = async (fn, args) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn, args }) }); const j = await r.json(); if (!j.ok) throw new Error(j.error || '시트판이 거절했어요.'); return j.result; };
  let v; try { v = await post('verifyAdminPassword', [pw]); } catch (e) { throw new Error('시트판과 연결하지 못했어요. 주소를 확인해 주세요.'); }
  if (!v || !v.ok) throw new Error('시트판 선생님 비밀번호가 맞지 않아요.');
  const d = await post('getAllDataAdmin', [v.token]);
  const locked = d.students.filter((s) => s.lock).length;
  await withBook(async () => {
    if (SH.students_().length || SH.books_().length) throw new Error('이 공간에 이미 학생이나 기록이 있어요.');
    const h1234 = SH.hashPw_('1234');
    putTables({
      Students: d.students.map((s, i) => [s.id, s.grade, s.cls, s.number, s.name, s.lock ? h1234 : '', String(i + 1)]),
      Books: d.books.map((b) => [b.rid, b.ts, b.sid, b.date, b.title, b.author, b.publisher, b.note, b.status, b.classBookId, b.cover, b.memo, b.pages ? String(b.pages) : '', b.extra]),
      ClassBooks: d.classBooks.map((c) => [c.id, c.title, c.author, c.publisher, c.due, c.cover, ''])
    });
    const s = d.settings || {}; props.SETTINGS = JSON.stringify({ rule: s.rule, showNames: s.showNames, className: s.className || SH.title_(), extra: s.extra || {} });
  });
  busy(btn, false);
  msg('#jcMm', '학생 ' + d.students.length + '명 · 책 기록 ' + d.books.length + '개 · 학급 도서 ' + d.classBooks.length + '권을 옮겨 왔어요.' + (locked ? ' 비밀번호를 정해 두었던 학생 ' + locked + '명은 비밀번호가 1234로 바뀌었어요. (비밀번호는 옮겨 올 수 없어요)' : ''));
  setTimeout(() => { location.hash = '#admin'; }, 2500);
}
async function restoreBackup(file) {
  const d = JSON.parse(await file.text());
  if (!d || d.app !== 'readus-backup' || !d.tables) throw new Error('리더스 백업 파일이 아니에요.');
  await withBook(async () => {
    if (SH.students_().length || SH.books_().length) throw new Error('이 공간에 이미 학생이나 기록이 있어요.');
    const cut = (rows) => (rows || []).slice(1);
    putTables({ Students: cut(d.tables.Students), Books: cut(d.tables.Books), ClassBooks: cut(d.tables.ClassBooks) });
    if (d.settings) props.SETTINGS = String(d.settings);
  });
  msg('#jcMm', '백업 파일에서 되살렸어요.');
  setTimeout(() => { location.hash = '#admin'; }, 1500);
}
async function deleteSpace(btn) {
  const w = window.prompt('정말 지우려면 "지우기" 라고 적어 주세요. 되돌릴 수 없어요.');
  if (String(w || '').trim() !== '지우기') return;
  busy(btn, true);
  const base = 'spaces/' + SID, ops = [];
  const [bk, ib, ms] = await Promise.all([fb.list(base + '/book'), fb.list(base + '/inbox'), fb.list(base + '/members')]);
  bk.forEach((x) => ops.push(['del', base + '/book/' + x.id])); ib.forEach((x) => ops.push(['del', base + '/inbox/' + x.id]));
  ops.push(['del', base + '/priv/secret'], ['del', base + '/meta/pub'], ['del', base + '/keys/' + S.space.wtok]);
  ms.filter((m) => m.id !== S.user.uid).forEach((m) => ops.push(['del', base + '/members/' + m.id]));
  await fb.batch(ops);
  await fb.del(base);
  await fb.set('users/' + S.user.uid, { spaces: { [SID]: fb.DEL } }, true);
  await fb.del(base + '/members/' + S.user.uid).catch(() => {});
  await C.forgetKey(SID);
  location.href = BASE;
}

window.RUCLOUD = { call, entry, adminLogin, spacePage, fail, version: CLOUD_VERSION, isTeacher: () => isTeacher() };
