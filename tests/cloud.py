# 리더스 2(클라우드판) 전체 시험 — 가짜 파이어베이스(규칙 흉내 포함)로 진짜 화면을 선생님·학생·두 번째 선생님으로 끝까지 밟음
#   python3 dev/make_cloud.py  (index.html 을 고쳤으면 먼저)
#   python3 tests/cloud.py
# 밟는 흐름: 공간 만들기·복구 코드 → 학생 등록 → 학생 QR → 학생 기록(보관함) → 남의 기록 흉내는 막힘 → 승인·다시 써 오기 →
#            내 독서기록장 → 두 번째 선생님(초대·공간 비밀번호) → 새 QR → 내려받기 → 시트판에서 옮겨 오기 → 복구 코드로 열기 → 공간 지우기
import os, re, subprocess, sys, time, json, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JUMP = os.environ.get('JUMPROPE', '/home/claude/musicalpe/jumprope')
MP, SP = 8892, 8894
APP = f'http://localhost:{MP}/readus/cloud/'
steps, errors = [], []
def ok(name, cond, extra=''):
    steps.append((name, bool(cond))); print(('  통과: ' if cond else '  걸림: ') + name + (' — ' + str(extra) if extra and not cond else ''))
def fb(body):
    r = urllib.request.urlopen(urllib.request.Request(f'http://localhost:{MP}/__fb', data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'}))
    return json.loads(r.read())
def dump(): return fb({'op': 'dump'})['result']

mock = subprocess.Popen(['node', 'mockserver.js'], cwd=os.path.join(ROOT, 'dev', 'cloud'), env=dict(os.environ, PORT=str(MP), JUMPROPE=JUMP), stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
sheet = subprocess.Popen(['node', 'devserver.js'], cwd=os.path.join(ROOT, 'dev'), env=dict(os.environ, PORT=str(SP), SEED='1'), stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
try:
    for _ in range(50):
        try: urllib.request.urlopen(f'http://localhost:{MP}/readus/cloud/', timeout=1); urllib.request.urlopen(f'http://localhost:{SP}/__state', timeout=1); break
        except Exception: time.sleep(0.2)
    fb({'op': 'reset'})
    fb({'op': 'console_set', 'path': 'admins/teacher1', 'data': {'ok': True}})   # 시험용 선생님을 운영자로 (가입 코드 없이 공간을 만들 수 있게)
    VENDOR = os.path.join(JUMP, 'dev', 'vendor')
    SHEET_EXEC = 'https://script.google.com/macros/s/READUS-SHEET-TEST/exec'
    def route(r):
        u = r.request.url
        if 'xlsx' in u: return r.fulfill(path=os.path.join(VENDOR, 'xlsx.full.min.js'), content_type='application/javascript')
        if u.startswith(SHEET_EXEC):   # 시트판 껍데기 → 시험용 가짜 학교 시트로
            resp = r.fetch(url=f'http://localhost:{SP}/exec'); return r.fulfill(response=resp, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'})
        return r.fulfill(body='', content_type='text/css')
    PW = 'sunny-2026!'
    with sync_playwright() as p:
        b = p.chromium.launch()
        def ctx(google=None, phone=False):
            c = b.new_context(viewport={'width': 390, 'height': 840} if phone else {'width': 1200, 'height': 900}, accept_downloads=True)
            c.route(re.compile(r'https://(cdn\.jsdelivr\.net|fonts\.|script\.google|mail\.google).*'), route)
            c.grant_permissions(['clipboard-read', 'clipboard-write'], origin=f'http://localhost:{MP}')
            pg = c.new_page(); pg.set_default_timeout(15000)
            pg.on('pageerror', lambda e: errors.append('JS: ' + str(e)))
            pg.on('dialog', lambda d: d.accept('지우기') if d.type == 'prompt' else d.accept())
            if google: pg.goto(APP); pg.evaluate("g=>localStorage.setItem('mock-google', JSON.stringify(g))", google)
            return c, pg
        def toast(pg): return pg.locator('#toast').inner_text()
        def nav(pg, url): pg.goto(url); pg.reload()   # 주소에서 # 뒤만 바뀌면 새로 불러오지 않으므로
        def no_plain(words):
            s = json.dumps(dump()['docs'], ensure_ascii=False); return not [w for w in words if w in s]

        # ---------- 1. 선생님: 로그인 · 공간 만들기 · 복구 코드 ----------
        tc, t = ctx({'uid': 'teacher1', 'name': '김선생', 'email': 't1@example.com'})
        t.goto(APP); t.wait_for_selector('#jcG'); t.click('#jcG'); t.wait_for_selector('#jcNew')
        ok('선생님 구글 로그인 → 내 공간', '아직 공간이 없어요' in t.inner_text('#app'))
        t.click('#jcNew'); t.wait_for_selector('#jcMk'); t.fill('#jcFind', '햇살초등학교'); t.fill('#jcCl', '5학년 1반'); t.fill('#jcPw', 'short'); t.fill('#jcPw2', 'short'); t.click('#jcMk')
        ok('짧은 공간 비밀번호는 막음', '8자 이상' in t.inner_text('#jcM'))
        t.fill('#jcPw', PW); t.fill('#jcPw2', PW); t.click('#jcMk'); t.wait_for_selector('#jcRc', timeout=20000)
        rc = t.inner_text('#jcRc').strip()
        ok('복구 코드 20자', len(rc.replace('-', '')) == 20, rc)
        ok('복구 코드 메일 쓰기 창 주소', 'mail.google.com' in t.get_attribute('#jcMail', 'href') and 't1%40example.com' in t.get_attribute('#jcMail', 'href'))
        ok('적어 두었다고 체크해야 계속', t.is_disabled('#jcGo'))
        t.check('#jcOk'); t.click('#jcGo'); t.wait_for_selector('.menu', timeout=20000)
        sid = re.search(r'[?&]s=([a-z0-9]{24})', t.url).group(1)
        ok('구글 로그인이면 비밀번호 없이 선생님 메뉴 (10개)', t.locator('.mi').count() == 10)
        ok('학급 이름: 학교 + 학급', '햇살초등학교 5학년 1반' in t.inner_text('#cls'))
        spc = dump()['docs']['spaces/' + sid]
        ok('공간 문서: 주인·열쇠 잠금·쓰기표', spc['owner'] == 'teacher1' and 'wrap' in spc['crypto'] and 'recovery' in spc['crypto'] and len(spc['wtok']) == 24)

        # ---------- 2. 학생 등록 · 학급 도서 ----------
        t.click('[data-tab=register]'); t.fill('#bt', '5 1 1 김하늘 4321\n5 1 2 이도윤\n5 1 3 박서연'); t.click('#bulk button[type=submit]')
        t.wait_for_selector('table.t tbody tr')
        ok('학생 3명 등록 (한 명은 비밀번호와 함께)', t.locator('table.t tbody tr').count() == 3 and t.locator('table.t .pill.ok').count() == 1)
        t.click('[data-tab=class]'); t.wait_for_selector('#cbf'); t.fill('#ct', '알사탕'); t.fill('#ca', '백희나'); t.fill('#cp', '책읽는곰'); t.fill('#cd', '2099-12-31'); t.click('#cbf button[type=submit]'); t.wait_for_selector('#cbl .cb')
        ok('학급 도서 등록', '알사탕' in t.inner_text('#cbl'))
        ok('파이어베이스에는 이름·책 제목이 암호문으로만', no_plain(['김하늘', '이도윤', '알사탕', '백희나']))
        ok('표는 문서 하나씩 (Students · ClassBooks · props)', all(('spaces/%s/book/%s' % (sid, n)) in dump()['docs'] for n in ['Students', 'ClassBooks', 'props']))

        # ---------- 3. 학생 QR ----------
        t.click('[data-go=home]'); t.wait_for_selector('#qr'); t.click('#qr'); t.wait_for_selector('.qrimg')
        link = t.evaluate('studentLink()')
        ok('학생 QR 주소: 공간 + 열쇠(# 뒤)', ('?s=' + sid) in link and '&to=student#k=' in link and '&w=' + spc['wtok'] in link)
        t.click('#qrx')

        # ---------- 4. 학생 기기: 로그인 없이 QR 로 ----------
        sc, s = ctx(phone=True)
        s.goto(link); s.wait_for_selector('.name', timeout=20000)
        ok('QR 을 찍으면 로그인 없이 책 기록하기로', '#student' in s.url and '#k=' not in s.url and s.locator('.name').count() == 3)
        s.locator('.name', has_text='김하늘').click(); s.wait_for_selector('#pw'); s.fill('#pw', '0000'); s.click('#pwf button[type=submit]'); s.wait_for_timeout(500)
        ok('학생 비밀번호가 틀리면 막힘', '맞지 않습니다' in toast(s))
        s.fill('#pw', '4321'); s.click('#pwf button[type=submit]'); s.wait_for_selector('#rec')
        s.fill('#t', '마당을 나온 암탉'); s.fill('#a', '황선미'); s.fill('#n', '잎싹이 용감했다. 나도 포기하지 않겠다. 친구에게 권하고 싶다.'); s.click('#rec button[type=submit]')
        s.wait_for_selector('.pill.wait'); s.wait_for_timeout(300)
        d = dump()['docs']; ib = [k for k in d if k.startswith('spaces/%s/inbox/' % sid)]
        ok('학생이 쓴 책은 보관함에 한 건 (표는 그대로)', len(ib) == 1 and not any('/book/Books_' in k for k in d))
        ok('보관함도 암호문', no_plain(['마당을 나온', '잎싹이']))
        ok('학생 화면에는 방금 쓴 책이 바로 보임', '마당을 나온 암탉' in s.inner_text('#app'))
        s.click('#out'); s.wait_for_selector('.name'); s.locator('.name', has_text='이도윤').click(); s.wait_for_selector('[data-cb]')
        s.click('[data-cb]'); s.fill('#n', '달았다.'); s.click('#rec button[type=submit]'); s.wait_for_selector('#asis'); s.click('#asis'); s.wait_for_selector('.pill.wait'); s.wait_for_timeout(300)
        ok('비밀번호 없는 학생도 기록 (학급 도서와 이어짐)', '알사탕' in s.inner_text('#app'))
        # 학생 기기에서 막혀야 하는 것들
        tries = s.evaluate("""async () => {
          const fb = await import('/readus/cloud/js/fb.js'), C = await import('/readus/cloud/js/crypto.js');
          const sid = new URLSearchParams(location.search).get('s'), cred = JSON.parse(localStorage.getItem('readus:stu:' + sid));
          const out = {};
          const t1 = async (k, f) => { try { await f(); out[k] = 'ok'; } catch (e) { out[k] = e.code || e.message; } };
          await t1('book', () => fb.set('spaces/' + sid + '/book/Students', { box: { ct: 'x', iv: 'y' }, at: fb.NOW }));
          await t1('badw', () => fb.add('spaces/' + sid + '/inbox', { box: { ct: 'x', iv: 'y' }, w: 'wrong-ticket', t: fb.NOW }));
          await t1('extra', () => fb.add('spaces/' + sid + '/inbox', { box: { ct: 'x', iv: 'y' }, w: cred.w, t: fb.NOW, n: 1 }));
          // 남의 이름으로 책을 넣으려는 흉내 (비밀번호 해시가 틀림) — 규칙은 통과하지만 선생님 화면이 합치지 않아야 함
          const st = await window.RUCLOUD.call('getStudentsPublic', []), ha = st.filter((x) => x.name === '김하늘')[0];
          const key = await C.importKeyUrl(cred.k), row = ['forged00001', '2026-12-07 09:00', ha.id, '2026-12-07', '가짜 책', '', '', '가짜', 'approved', '', '', '', '', ''];
          const box = await C.seal(key, { t: JSON.stringify({ sid: ha.id, h: 'bad', add: [row] }) }, sid + '/inbox');
          await t1('forge', () => fb.add('spaces/' + sid + '/inbox', { box, w: cred.w, t: fb.NOW }));
          const box2 = await C.seal(key, { t: JSON.stringify({ sid: ha.id, h: '', del: ['nothing'], set: [[ 'x' ]] }) }, sid + '/inbox');
          await t1('forge2', () => fb.add('spaces/' + sid + '/inbox', { box: box2, w: cred.w, t: fb.NOW }));
          return out; }""")
        ok('학생 기기는 표를 못 고침', tries['book'] == 'permission-denied', tries)
        ok('쓰기표가 틀리면 보관함에도 못 넣음', tries['badw'] == 'permission-denied', tries)
        ok('보관함에 정해진 칸 말고는 못 넣음', tries['extra'] == 'permission-denied', tries)
        ok('흉내 낸 묶음은 보관함까지는 들어감 (규칙상)', tries['forge'] == 'ok' and tries['forge2'] == 'ok', tries)

        # ---------- 5. 선생님: 보관함을 합침 (흉내 낸 것은 빠짐) · 승인 ----------
        nav(t, APP + '?s=' + sid + '#admin'); t.wait_for_selector('.menu', timeout=20000)
        try: t.wait_for_selector('[data-rid]')
        except Exception: print(t.inner_text('#app')[:600]); print(errors); raise
        ok('승인 대기 2건 (흉내 낸 책은 합쳐지지 않음)', t.locator('[data-rid]').count() == 2 and '가짜 책' not in t.inner_text('#app'))
        d = dump()['docs']
        ok('합친 뒤 보관함은 비고, 기록 표가 생김', not [k for k in d if k.startswith('spaces/%s/inbox/' % sid)] and any(k.startswith('spaces/%s/book/Books_' % sid) for k in d))
        t.locator('[data-rid]', has_text='마당을 나온 암탉').locator('[data-ok]').click(); t.wait_for_function("document.querySelectorAll('[data-rid]').length === 1")
        t.locator('[data-rid]').first.locator('[data-back]').click(); t.fill('#memo', '어떤 점이 좋았는지 더 써 볼까요?'); t.click('#bk button[type=submit]')
        t.wait_for_function("document.querySelectorAll('[data-rid]').length === 0")
        t.click('[data-go=home]'); t.wait_for_selector('.tower svg')
        ok('현황판: 1권 · 2cm', '1권 · 2cm' in t.inner_text('h1.headline'))

        # ---------- 6. 학생: 다시 써 오기 · 내 독서기록장 ----------
        s.goto(link); s.wait_for_selector('.name', timeout=20000); s.locator('.name', has_text='이도윤').click(); s.wait_for_selector('[data-rw]')
        ok('돌려받은 기록에 선생님 말', '어떤 점이 좋았는지' in s.inner_text('#app'))
        s.click('[data-rw]'); s.fill('#rwn', '사탕을 먹으면 마음의 소리가 들렸다. 나도 듣고 싶다. 동동이가 친구를 사귀어서 좋았다.'); s.click('#rwf button[type=submit]')
        s.wait_for_function("!document.querySelector('[data-rw]')"); s.wait_for_timeout(300)
        ok('고쳐 쓴 감상도 보관함으로', len([k for k in dump()['docs'] if k.startswith('spaces/%s/inbox/' % sid)]) == 1)
        s.click('[data-go=mine]'); s.wait_for_selector('#logs .log')
        ok('내 독서기록장: 고쳐 쓴 감상이 바로 보임', '마음의 소리' in s.inner_text('#logs') and '이도윤의 독서기록장' in s.inner_text('#app'))
        nav(t, APP + '?s=' + sid + '#admin'); t.wait_for_selector('#all', timeout=20000); t.click('#all'); t.wait_for_function("document.querySelectorAll('[data-rid]').length === 0")
        t.click('[data-go=home]'); t.wait_for_selector('.tower svg')
        ok('고쳐 쓴 기록 승인 → 2권 · 4cm, 학급 도서 1명', '2권 · 4cm' in t.inner_text('h1.headline') and '3명 중 1명' in t.inner_text('.side'))
        # 학생이 승인 전 기록 지우기
        s.goto(link); s.wait_for_selector('.name', timeout=20000); s.locator('.name', has_text='박서연').click(); s.wait_for_selector('#rec')
        s.fill('#t', '잘못 올린 책'); s.fill('#n', '실수로 올렸다. 지울 거다. 다시 쓸 거다.'); s.click('#rec button[type=submit]'); s.wait_for_selector('[data-dm]')
        s.click('[data-dm]'); s.wait_for_timeout(600)
        ok('학생이 승인 전 기록을 지움', '잘못 올린 책' not in s.inner_text('#app'))
        t.reload(); t.wait_for_selector('.tower svg', timeout=20000); t.click('[data-go=admin]'); t.wait_for_selector('.menu'); t.wait_for_timeout(500)
        ok('선생님 화면에도 지운 기록은 없음', '잘못 올린 책' not in t.inner_text('#app') and t.locator('[data-rid]').count() == 0)

        # ---------- 7. 두 번째 선생님: 초대 코드 · 공간 비밀번호 ----------
        t.click('[data-tab=space]'); t.wait_for_selector('#jcInv', timeout=20000)
        ok('공간 관리 화면', '#space' in t.url and t.locator('.jc-qr svg').count() == 1)
        t.click('#jcInv'); t.wait_for_selector('.jc-code'); code = t.inner_text('.jc-code').strip()
        ok('초대 코드 8자', len(code) == 8, code)
        t2c, t2 = ctx({'uid': 'teacher2', 'name': '이선생', 'email': 't2@example.com'})
        t2.goto(APP + '?s=' + sid); t2.wait_for_selector('#jcG'); t2.click('#jcG'); t2.wait_for_selector('#app')
        t2.wait_for_timeout(800)
        ok('초대받기 전에는 이 공간의 선생님이 아님', '선생님이 아니에요' in t2.inner_text('#app'))
        t2.goto(APP); t2.wait_for_selector('#jcInv'); t2.fill('#jcInv', code); t2.click('#jcJoin'); t2.wait_for_selector('#jcPw', timeout=20000)
        ok('함께하기 → 이 기기에서 공간 비밀번호 묻기', '처음 열 때' in t2.inner_text('#app'))
        t2.fill('#jcPw', 'wrong-pass'); t2.click('#jcGo'); t2.wait_for_timeout(1500)
        ok('공간 비밀번호가 틀리면 못 엶', '맞지 않아요' in t2.inner_text('#jcM'))
        t2.fill('#jcPw', PW); t2.click('#jcGo'); t2.wait_for_selector('h1.headline', timeout=20000)
        ok('두 번째 선생님도 같은 학급을 봄', '2권' in t2.inner_text('h1.headline'))
        t2.click('[data-go=admin]'); t2.wait_for_selector('.menu', timeout=20000)
        ok('두 번째 선생님도 비밀번호 없이 선생님 메뉴', t2.locator('.mi').count() == 10)

        # ---------- 8. 새 QR: 예전 QR 기기는 기록 못 함 ----------
        nav(t, APP + '?s=' + sid + '#space'); t.wait_for_selector('#jcRot', timeout=20000); t.click('#jcRot'); t.wait_for_selector('#jcRot', timeout=20000)
        ok('새 QR → 쓰기표가 바뀜', dump()['docs']['spaces/' + sid]['wtok'] != spc['wtok'])
        nav(s, link.split('#')[0].replace('&to=student', '') + '#student'); s.wait_for_selector('.name', timeout=20000); s.locator('.name', has_text='박서연').click(); s.wait_for_selector('#rec')
        s.fill('#t', '예전 QR'); s.fill('#n', '예전 QR로 써 본다. 안 될 거다. 다시 찍자.'); s.click('#rec button[type=submit]'); s.wait_for_timeout(1200)
        ok('예전 QR 기기는 "QR이 바뀌었어요"', 'QR이 바뀌었어요' in toast(s))

        # ---------- 9. 내려받기 ----------
        with t.expect_download() as dl: t.click('#jcB')
        bk = json.load(open(dl.value.path(), encoding='utf-8'))
        ok('백업 파일 (학생 3명 · 기록 2개 · 학급 도서 1권)', bk['app'] == 'readus-backup' and len(bk['tables']['Students']) == 4 and len(bk['tables']['Books']) == 3 and len(bk['tables']['ClassBooks']) == 2)
        with t.expect_download() as dl: t.click('#jcX')
        ok('엑셀 파일', dl.value.suggested_filename.endswith('.xlsx') and os.path.getsize(dl.value.path()) > 3000)
        ok('옮겨 오기는 빈 공간에서만', t.locator('#jcMig').count() == 0)

        # ---------- 10. 새 공간: 시트판에서 옮겨 오기 · 백업에서 되살리기 ----------
        t.goto(APP); t.wait_for_selector('#jcNew'); t.click('#jcNew'); t.wait_for_selector('#jcMk')
        t.fill('#jcFind', '햇살초등학교'); t.fill('#jcCl', '6학년 1반'); t.fill('#jcPw', PW); t.fill('#jcPw2', PW); t.click('#jcMk'); t.wait_for_selector('#jcRc', timeout=20000)
        t.check('#jcOk'); t.click('#jcGo'); t.wait_for_selector('.menu', timeout=20000)
        sid2 = re.search(r'[?&]s=([a-z0-9]{24})', t.url).group(1)
        t.click('[data-tab=space]'); t.wait_for_selector('#jcMig', timeout=20000)
        t.fill('#jcSu', SHEET_EXEC); t.fill('#jcSp', '0000'); t.click('#jcMig'); t.wait_for_timeout(1500)
        ok('시트판 비밀번호가 틀리면 막힘', '맞지 않아요' in t.inner_text('#jcMm'))
        t.fill('#jcSp', '1234'); t.click('#jcMig'); t.wait_for_selector('#jcMm .jc-ok', timeout=20000)
        ok('시트판에서 옮겨 옴 (학생 5 · 기록 10 · 학급 도서 1)', '학생 5명 · 책 기록 10개 · 학급 도서 1권' in t.inner_text('#jcMm'), t.inner_text('#jcMm'))
        t.wait_for_selector('.menu', timeout=20000); t.click('[data-go=home]'); t.wait_for_selector('.tower svg')
        ok('옮겨 온 공간 현황판: 9권', '9권' in t.inner_text('h1.headline'))
        ok('옮긴 공간도 암호문', no_plain(['최지호', '정하린', '구름빵']))

        # ---------- 11. 다른 기기: 복구 코드로 열기 ----------
        t3c, t3 = ctx({'uid': 'teacher1', 'name': '김선생', 'email': 't1@example.com'})
        t3.goto(APP + '?s=' + sid); t3.wait_for_selector('#jcG'); t3.click('#jcG'); t3.wait_for_selector('#jcPw', timeout=20000)
        t3.fill('#jcPw', rc.lower().replace('-', ' ')); t3.click('#jcGo'); t3.wait_for_selector('h1.headline', timeout=20000)
        ok('새 기기에서 복구 코드로 열림', '2권' in t3.inner_text('h1.headline'))

        # ---------- 12. 공간 지우기 ----------
        nav(t, APP + '?s=' + sid2 + '#space'); t.wait_for_selector('#jcDel', timeout=20000); t.click('#jcDel'); t.wait_for_selector('#jcNew', timeout=20000)
        d = dump()['docs']
        ok('공간 지우기 → 문서가 모두 사라지고 내 공간 목록에서도 빠짐', not [k for k in d if k.startswith('spaces/' + sid2)] and sid2 not in json.dumps(d.get('users/teacher1', {})))
        ok('남은 공간은 하나', t.locator('.jc-spaces a').count() == 1)
        ok('규칙에 막힌 요청은 시험에서 일부러 한 것뿐 (초대 전 선생님 읽기 포함)', all(('/inbox' in x and 'create' in x) or ('/book/Students' in x) or x == 'get spaces/' + sid for x in dump()['denies']), dump()['denies'])
        b.close()
finally:
    mock.terminate(); sheet.terminate()
print()
print('JS 에러: ' + ('없음' if not errors else '; '.join(errors[:5])))
n = sum(1 for _, c in steps if c)
print(f'리더스 2 시험: {n}/{len(steps)} 통과' + ('' if n == len(steps) and not errors else ' — 걸린 것: ' + ', '.join(x for x, c in steps if not c)))
sys.exit(0 if n == len(steps) and not errors else 1)
