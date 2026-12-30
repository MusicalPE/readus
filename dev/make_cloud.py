#!/usr/bin/env python3
"""리더스 2(클라우드판) 화면 만들기 — 시트판 index.html 에서 cloud/index.html 을 새로 만들어 냄.

리더스 2는 화면이 시트판과 같고, 저장하는 곳만 파이어베이스(cloud/js/cloud.js)임. (점퍼스 3 의 make_cloud.py 와 같은 방식)
index.html 을 고친 뒤 이 스크립트를 다시 돌리면 리더스 2도 같은 화면으로 맞춰짐. 바꿀 글자가 안 맞으면 멈춤.
  - <base href="../"> : 그림·글꼴·Shell.gs·relay.json 등은 저장소 맨 위 것을 그대로 씀
  - 요청(rpc)을 학교 시트 대신 window.RUCLOUD 로 보냄
쓰는 법:  python3 dev/make_cloud.py   (저장소 맨 위에서)
"""
import os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLOUD_VERSION = '2.1.1'
def must(s, a, b, n=1):
    c = s.count(a)
    if c != n: sys.exit(f'바꿀 글자 수가 달라요 ({c}≠{n}): {a[:80]}')
    return s.replace(a, b)

s = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
m = re.search(r"version: '([\d.]+)'", s); SHEET_V = m.group(1)

# ---- 머리 ----
s = must(s, '<head>', '<head>\n<script>if (/\\/cloud$/.test(location.pathname)) location.replace(location.pathname + \'/\' + location.search + location.hash);   // …/cloud 로 열면 …/cloud/ 로 (아래 base 가 맞게)</script>\n<base href="../">')
s = must(s, '<link rel="manifest" href="manifest.webmanifest" id="mf">', '<link rel="manifest" href="cloud/manifest.webmanifest" id="mf">')
s = must(s, '</head>', '<script type="module" src="cloud/js/cloud.js"></script>\n</head>')
s = must(s, "var APP = { version: '" + SHEET_V + "',", "var APP = { version: '" + CLOUD_VERSION + "', cloud: true,")

# ---- 껍데기와 주고받기: 학교 시트 대신 파이어베이스 ----
s = must(s, "  if (DEMO) return READUS_DEMO.call(fn, args);\n  var res = await fetch(APP.s,", "  if (DEMO) return READUS_DEMO.call(fn, args);\n  return window.RUCLOUD.call(fn, args);   // 리더스 2: 학교 시트 대신 파이어베이스\n  var res = await fetch(APP.s,")
s = must(s, "  try { if (!s) s = localStorage.getItem('ru_shell') || ''; } catch (e) {}\n  if (!s) { connectScreen(); return; }",
         "  if (!s) { window.RUCLOUD.entry(); return; }   // 리더스 2: 주소에 공간이 없으면 [내 공간]")
s = must(s, "  } catch (e) { connectScreen('학교 시트와 연결하지 못했어요. 주소를 다시 확인해 주세요. (' + (e.message || e) + ')'); return; }",
         "  } catch (e) { window.RUCLOUD.fail(e); return; }")
s = must(s, "localStorage.setItem('ru_shell', s); ", "")   # 시트판(저장소 맨 위)의 '지난 학교 시트'를 건드리지 않게
s = must(s, "\nstart();\n</script>", "\nwindow.addEventListener('DOMContentLoaded', start);   // 리더스 2: cloud.js(모듈)가 먼저 준비되게\n</script>")

# ---- 학생 QR: 공간 열쇠가 든 주소 ----
s = must(s, "function studentLink() { return location.origin + location.pathname + (DEMO ? '?demo' : '?s=' + encodeURIComponent(APP.s)) + '#student'; }",
         "function studentLink() { return APP.stuLink || ''; }")
s = must(s, "    var link = location.origin + location.pathname + (DEMO ? '?demo' : '?s=' + encodeURIComponent(APP.s));\n", "    var link = APP.stuLink || '';\n")
s = re.sub(r"      '<div class=\"item\"><strong>우리 반 시트</strong>.*?시트 열기</a></div></div>';",
           lambda _: "      '<div class=\"item\"><strong>공간 관리</strong><p class=\"muted\" style=\"margin:4px 0 8px\">학생 QR 새로 만들기, 함께 쓰는 선생님, 공간 비밀번호, 기록 내려받기·옮겨 오기는 공간 관리에서 해요.</p><button class=\"btn line small\" type=\"button\" data-go=\"space\">공간 관리</button></div></div>';", s, count=1)
if '공간 관리에서 해요' not in s: sys.exit('우리 반 시트 칸을 찾지 못했어요')

# ---- 선생님 메뉴: 구글 로그인으로 통과 · 공간 관리 ----
s = must(s, "  if (!APP.token) {\n    app.innerHTML = '<form class=\"card\" id=\"lg\"", "  if (!APP.token) {\n    if (!DEMO) return window.RUCLOUD.adminLogin();   // 리더스 2: 이 공간의 선생님(구글 로그인)이면 비밀번호 없이\n    app.innerHTML = '<form class=\"card\" id=\"lg\"")
s = must(s, "['pw', '비밀번호 · 초기화'], ['log', '업데이트 내역']];", "['space', '공간 관리'], ['pw', '새 학년 · 초기화'], ['log', '업데이트 내역']];")
s = must(s, "      if (ADMIN.tab === b.dataset.tab) return;\n", "      if (ADMIN.tab === b.dataset.tab) return;\n      if (b.dataset.tab === 'space') { go('space'); return; }   // 리더스 2: 공간 관리는 따로 된 화면\n")
s = must(s, "  pw: function (el) {\n    el.innerHTML = '<form id=\"pf\"",
         "  pw: function (el) {\n    el.innerHTML = '<div class=\"item\" style=\"max-width:520px\"><strong>선생님 확인</strong><p class=\"muted\" style=\"margin:4px 0 10px\">리더스 2는 구글 로그인으로 선생님을 확인해서 선생님 비밀번호가 없어요. 공간 비밀번호·복구 코드·함께 쓰는 선생님은 공간 관리에서 바꿔요.</p><button class=\"btn line small\" type=\"button\" data-go=\"space\">공간 관리</button></div><form id=\"pf\" hidden")
s = must(s, '먼저 시트의 "파일 → 버전 기록"을 확인해 주세요.', '먼저 공간 관리에서 기록을 내려받아 두세요.')
s = must(s, "화면 ' + APP.version + ' · 껍데기 ' + d.shell + '판", "리더스 ' + APP.version + ' · 설치 없이 쓰는 판")
s = must(s, "fetch('changelog.json', { cache: 'no-cache' })", "fetch('cloud/changelog.json', { cache: 'no-cache' })")
s = must(s, "\n/* ---------- 시작 ---------- */", "\nVIEWS.space = function () { return window.RUCLOUD.spacePage(); };   // 리더스 2: 공간 관리\n\n/* ---------- 시작 ---------- */")

# ---- 사용 안내: 리더스 2 에 맞게 ----
i = s.index('var HELP = [\n'); j = s.index('];\n', i) + 3
HELP = r"""var HELP = [
  ['학생 들어오게 하기 (선생님)', ['위쪽 "접속 QR"을 크게 띄우고 학생 휴대폰으로 찍게 해요. 학생은 로그인하지 않아요.', 'QR 안에 학생 이름을 여는 열쇠가 들어 있어요. 학급 밖으로 퍼졌다면 선생님 메뉴 → 공간 관리에서 "새 QR 만들기"를 눌러요.']],
  ['학생 등록 · 비밀번호', ['학생 등록에 "학년 반 번호 이름"을 한 줄에 한 명씩 붙여 넣습니다. 다섯째 칸에 비밀번호를 같이 넣을 수 있어요.', '학생 관리에서 학생마다 비밀번호를 정하거나, 없는 학생을 한꺼번에 1234로 정합니다.', '비밀번호를 잊은 학생은 학생 관리에서 새로 정해 주면 됩니다.']],
  ['책 기록하기 (학생)', ['"책 기록하기" → 내 이름 → (비밀번호) 순서로 들어갑니다.', '책 찾기에 제목을 넣으면 지은이·출판사·표지가 채워집니다. 없으면 직접 적어도 돼요.', '감상을 적고 "선생님께 보내기". 선생님이 정한 기준보다 짧으면 한 번 더 생각해 볼 질문이 나오지만, 그대로 보낼 수도 있습니다.']],
  ['승인 · 다시 써 오기 (선생님)', ['기록 승인에서 감상을 읽고 승인하면 책탑에 한 권(2cm)이 쌓입니다.', '"다시 써 오기"로 돌려보내며 한마디를 남길 수 있어요. 학생이 감상을 고쳐 다시 보냅니다.', '"모두 승인"으로 대기 중인 기록을 한꺼번에 승인할 수도 있습니다.']],
  ['우리 반 책탑 현황판', ['승인된 책만 쌓입니다. 의자 → 책상 → 내 키(학년 평균) → 교실 문 → 교실 천장 → 학교 → 아파트 순으로 목표가 올라가요.', '"내 키"는 선생님 메뉴 → 현황판 · 주소에서 고른 학년의 평균 키입니다.']],
  ['내 독서기록장 (학생)', ['현황판 "친구들이 쌓은 책"에서 내 이름을 누르고 비밀번호를 넣으면 열립니다. 책 기록 화면의 "내 독서기록장" 단추로도 들어가요.', '그동안 쓴 책과 감상, 선생님이 남긴 말, 달마다 쌓은 책을 볼 수 있습니다.']],
  ['학급 도서 · 감상 기준', ['학급 도서에 함께 읽을 책과 기한을 정하면 현황판과 학생 화면에 몇 명이 읽었는지 나옵니다.', '감상 기준에서 문장 수·글자 수와 생각 질문을 정합니다. 기준은 안내일 뿐, 보내기를 막지 않아요.']],
  ['함께 쓰는 선생님 · 다른 기기 (선생님)', ['선생님은 구글 로그인으로 들어와요. 공간 관리에서 "초대 코드 만들기"로 다른 선생님을 초대해요.', '새 기기에서 처음 열 때는 공간 비밀번호를 한 번 넣어요. 공간 비밀번호를 잊었으면 그 칸에 복구 코드를 넣어요.']],
  ['인쇄 · 내려받기 · 새 학년', ['독서 기록에서 학생마다 한 쪽씩 독서기록장을 인쇄하거나 PDF로 저장합니다.', '공간 관리에서 "엑셀 파일로 받기"·"백업 파일로 받기"로 기록을 내려받아 두세요.', '새 학년이 되면 새 학년 · 초기화에서 책 기록을 모두 지울 수 있습니다. 학생 명단과 학급 도서는 남아요.']]
];
"""
s = s[:i] + HELP + s[j:]
s = must(s, '<title>Read Us! 리더스</title>', '<title>Read Us! 리더스 2</title>')

open(os.path.join(ROOT, 'cloud', 'index.html'), 'w', encoding='utf-8').write(s)
print('cloud/index.html 을 만들었어요 (시트판 ' + SHEET_V + ' → 리더스 ' + CLOUD_VERSION + ')')
