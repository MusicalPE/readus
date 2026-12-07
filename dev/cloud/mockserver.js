// 리더스 2 시험용 가짜 파이어베이스 (Firestore + 로그인 흉내, 보안 규칙도 cloud/firestore-rules.txt 와 같게 흉내)
// node mockserver.js  → http://localhost:8892  (저장소 파일은 /readus/ 로 내줌)
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = +(process.env.PORT || 8892);
const ROOT = path.resolve(__dirname, '../..');
let store = new Map();   // 'a/b/c/d' → data
const denies = [];
const reads = [];   // 목록 읽기 기록 (읽기 수 줄이기 시험용)

let lastTick = 0; const tick = () => (lastTick = Math.max(Date.now(), lastTick + 1));   // 서버 시각: 쓸 때마다 반드시 커지게 (진짜 서버는 마이크로초까지 구분)
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => JSON.parse(JSON.stringify(v));
function resolve(nv, ov) {           // 표시(INC/DEL/NOW) 풀기
  if (isObj(nv)) {
    if ('__inc' in nv) return (typeof ov === 'number' ? ov : 0) + nv.__inc;
    if ('__now' in nv) return tick();
    const o = {}; for (const k in nv) { if (isObj(nv[k]) && '__del' in nv[k]) continue; o[k] = resolve(nv[k], isObj(ov) ? ov[k] : undefined); } return o;
  }
  return nv;
}
function mergeDeep(old, nv) {
  const o = isObj(old) ? clone(old) : {};
  for (const k in nv) {
    const v = nv[k];
    if (isObj(v) && '__del' in v) { delete o[k]; continue; }
    if (isObj(v) && !('__inc' in v) && !('__now' in v)) o[k] = mergeDeep(o[k], v);
    else o[k] = resolve(v, o[k]);
  }
  return o;
}
function applyUpdate(old, nv) {      // 'a.b.c' 점 경로
  const o = clone(old);
  for (const key in nv) {
    const segs = key.split('.'); let cur = o;
    for (let i = 0; i < segs.length - 1; i++) { if (!isObj(cur[segs[i]])) cur[segs[i]] = {}; cur = cur[segs[i]]; }
    const last = segs[segs.length - 1], v = nv[key];
    if (isObj(v) && '__del' in v) delete cur[last]; else cur[last] = isObj(v) && !('__inc' in v) && !('__now' in v) ? resolve(v, undefined) : resolve(v, cur[last]);
  }
  return o;
}

// ---- 규칙 흉내 (firestore-rules.txt 와 같은 뜻) ----
function rules(op, p, auth, raw, after, before, st) {
  const signed = !!auth, google = !!auth && !auth.anon, uid = auth && auth.uid;
  const seg = p.split('/');
  const g = (q) => st.get(q);
  const isMember = (s) => google && !!g('spaces/' + s + '/members/' + uid);
  const isOwner = (s) => google && !!g('spaces/' + s) && g('spaces/' + s).owner === uid;
  const keysOnly = (o, ks) => Object.keys(o || {}).every((k) => ks.includes(k));
  const isAdmin = () => google && !!g('admins/' + uid);
  const changed = (a, b, ks) => ks.some((k) => JSON.stringify((a || {})[k]) !== JSON.stringify((b || {})[k]));
  if (seg[0] === 'admins' && seg.length === 2) return op === 'get' && google && uid === seg[1];
  if (seg[0] === 'gate' && seg.length === 2) {
    if (op === 'get') return isAdmin() || (google && seg[1] === 'schools');
    if (op === 'list') return false;
    return isAdmin();
  }
  if (seg[0] === 'users' && seg.length === 2) return google && uid === seg[1];
  if (seg[0] === 'invites' && seg.length === 2) {
    if (op === 'get') return google;
    if (op === 'list') return false;
    if (op === 'create') return isMember(after.sid) && keysOnly(after, ['sid', 'by', 'exp']);
    if (op === 'delete') return google && before && isMember(before.sid);
    return false;
  }
  if (seg[0] !== 'spaces') return false;
  const s = seg[1];
  if (seg.length === 2) {
    if (op === 'create') {
      if (!(google && after.owner === uid)) return false;
      if (isAdmin()) return true;
      const m = g('gate/main'), sc = g('gate/schools');
      return typeof after.gate === 'string' && !!m && after.gate === m.hash && !!sc && (sc.names || []).includes(after.name) && !(sc.off || []).includes(after.name);
    }
    if (op === 'get') return isMember(s);
    if (op === 'list') return isAdmin();
    if (op === 'update') {
      if (!isMember(s) || after.owner !== before.owner) return false;
      if (!isOwner(s) && (changed(after, before, ['owner', 'crypto']))) return false;
      return isAdmin() || !changed(after, before, ['name', 'school', 'gate']);
    }
    if (op === 'delete') return isOwner(s);
    return false;
  }
  const col = seg[2];
  if (col === 'members') {
    if (op === 'get' || op === 'list') return isMember(s) || isAdmin();
    if (op === 'create') {
      if (!google || uid !== seg[3]) return false;
      const sp = g('spaces/' + s);
      if (sp && sp.owner === uid && after.role === 'owner') return true;
      if (after.role === 'teacher' && typeof after.code === 'string') { const inv = g('invites/' + after.code); return !!inv && inv.sid === s && inv.exp > Date.now(); }
      return false;
    }
    if (op === 'update') return isOwner(s);
    if (op === 'delete') return google && (uid === seg[3] || isOwner(s));
  }
  if (col === 'meta') {
    if (op === 'get') return signed; if (op === 'list') return false;
    if (!isMember(s)) return false;
    if (op === 'delete' || seg[3] !== 'pub' || isAdmin()) return true;
    return after.name === (g('spaces/' + s) || {}).name;
  }
  if (col === 'book') { if (op === 'get' || op === 'list') return signed; return isMember(s); }
  if (col === 'priv') return isMember(s);
  if (col === 'keys') { if (op === 'get' || op === 'list') return false; return isMember(s); }
  if (col === 'inbox') {
    if (op === 'get' || op === 'list') return signed;
    if (op === 'delete') return isMember(s);
    if (op === 'update') return false;
    if (op === 'create') {
      const d = raw;
      return signed && keysOnly(d, ['box', 'w', 't']) && isObj(d.box) && typeof d.box.ct === 'string' && d.box.ct.length <= 16000
        && isObj(d.t) && d.t.__now === 1 && typeof d.w === 'string' && d.w.length <= 40 && !!g('spaces/' + s + '/keys/' + d.w);
    }
  }
  return false;
}

function doWrite(o, auth, st, next) {   // o = [kind, path, data, merge]
  const [kind, p, data, merge] = o;
  const before = st.get(p) || null;
  if (kind === 'del') { if (!rules('delete', p, auth, null, null, before, st)) throw deny('delete', p); next.delete(p); return; }
  let after;
  if (kind === 'set') after = merge ? mergeDeep(before, data) : mergeDeep(null, data);
  else if (kind === 'update') { if (!before) throw Object.assign(new Error('없는 문서: ' + p), { code: 'not-found' }); after = applyUpdate(before, data); }
  const op = before ? 'update' : 'create';
  if (!rules(op, p, auth, data, after, before, st)) throw deny(op, p);
  next.set(p, after);
}
function deny(op, p) { denies.push(op + ' ' + p); return Object.assign(new Error('Missing or insufficient permissions. (' + op + ' ' + p + ')'), { code: 'permission-denied' }); }
let seq = 0;
function handle(b) {
  const auth = b.auth || null;
  if (b.op === 'get') { if (!rules('get', b.path, auth, null, null, store.get(b.path), store)) throw deny('get', b.path); return store.has(b.path) ? clone(store.get(b.path)) : null; }
  if (b.op === 'list') {
    const pre = b.path + '/'; const depth = b.path.split('/').length + 1;
    if (!rules('list', b.path + '/x', auth, null, null, null, store)) throw deny('list', b.path);
    reads.push(b.path + (b.field && b.since != null ? ' since' : ''));
    return [...store.keys()].filter((k) => k.startsWith(pre) && k.split('/').length === depth && (!b.field || b.since == null || store.get(k)[b.field] > b.since)).map((k) => ({ id: k.split('/').pop(), data: clone(store.get(k)) }));
  }
  if (b.op === 'add') { const id = 'a' + (++seq).toString(36) + Math.random().toString(36).slice(2, 8); const next = new Map(store); doWrite(['set', b.path + '/' + id, b.data], auth, store, next); store = next; return id; }
  if (b.op === 'write') { const next = new Map(store); b.ops.forEach((o) => doWrite(o, auth, store, next)); store = next; return true; }   // 묶음: 규칙은 묶기 전 상태로 판단
  if (b.op === 'reset') { store = new Map(); denies.length = 0; reads.length = 0; return true; }
  if (b.op === 'console_set') { store.set(b.path, b.data); return true; }   // 운영자가 파이어베이스 콘솔에서 직접 넣는 것 흉내 (규칙을 거치지 않음)
  if (b.op === 'dump') return { docs: Object.fromEntries(store), denies, reads };
  throw new Error('모르는 op ' + b.op);
}
const TYPES = { '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/__fb') {
    let body = ''; req.on('data', (c) => body += c); req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      try { res.end(JSON.stringify({ ok: true, result: handle(JSON.parse(body)) })); }
      catch (e) { res.end(JSON.stringify({ ok: false, code: e.code || 'error', message: e.message })); }
    }); return;
  }
  let u = decodeURIComponent(req.url.split('?')[0]);
  let f;
  if (u === '/readus/cloud/js/fb.js') { res.setHeader('Content-Type', TYPES['.js']); return res.end(fs.readFileSync(path.join(__dirname, 'fb-mock.js'))); }
  if (u.startsWith('/readus/')) f = path.join(ROOT, u.slice('/readus'.length));
  else if (u.startsWith('/jumprope/') && process.env.JUMPROPE) f = path.join(process.env.JUMPROPE, u.slice('/jumprope'.length));   // 학교 이름 규칙(schoolname.js)
  else { res.statusCode = 404; return res.end('404'); }
  if (f.endsWith('/')) f += 'index.html';
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('404'); }
  res.setHeader('Content-Type', TYPES[path.extname(f)] || (f.endsWith('.gs') ? 'text/plain; charset=utf-8' : 'application/octet-stream')); res.end(fs.readFileSync(f));
}).listen(PORT, () => console.log('mock on ' + PORT));
