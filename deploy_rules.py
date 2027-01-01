"""firestore.rules를 시험하고, 모두 통과하면 적용한다. 이어서 실시간 신호의 규칙(database.rules.json)을 적용하고 실제로 막히는지 확인한다. 실행: python deploy_rules.py (gcloud enfl7500 로그인 필요)
시험만: python deploy_rules.py --test"""
import json, pathlib, subprocess, sys, urllib.error, urllib.parse, urllib.request

PROJECT = "uri-ledger-1f13d9"
API = "https://firebaserules.googleapis.com/v1/projects/" + PROJECT
ME, YOU, OTHER = "icKXttirHJdlrKB44vOIH0m5VqB2", "QvGB3fBVSmgsE7t0fRaO0LSnC1J2", "stranger"
sys.stdout.reconfigure(encoding="utf-8")
src = pathlib.Path(__file__).with_name("firestore.rules").read_text(encoding="utf-8")
source = {"files": [{"name": "firestore.rules", "content": src}]}
token = subprocess.run("gcloud auth print-access-token --account=enfl7500@gmail.com", shell=True, capture_output=True, text=True, check=True).stdout.strip()


def call(method, url, body):
    req = urllib.request.Request(url, json.dumps(body).encode(), method=method, headers={
        "Authorization": "Bearer " + token, "x-goog-user-project": PROJECT, "Content-Type": "application/json"})
    try:
        return json.load(urllib.request.urlopen(req, timeout=60))
    except urllib.error.HTTPError as e:
        if e.code == 409: return None
        sys.exit(f"실패 {e.code}: {e.read().decode()[:800]}")


NOW = "2026-01-05T12:00:00Z"
def expense(by, **over):
    return {"date": "2026-01-05", "store": "가게", "memo": "", "paidBy": by, "by": by, "total": 1000, "items": [{"name": "빵", "amount": 1000}], "at": NOW, **over}

# (설명, 허용?, 누가, 동작, 경로, 쓸 내용)
CASES = [("두 사람 공동 지출 읽기", u != OTHER and u is not None, u, m, "expenses/a", None) for u in (ME, YOU, OTHER, None) for m in ("get", "list", "delete")]
CASES += [("공동 지출 쓰기", u in (ME, YOU), u, "create", "expenses/a", expense(u or ME)) for u in (ME, YOU, OTHER, None)]
CASES += [("본인 비공개 영역", u == ME, u, m, f"personal/{ME}/{p}", {"x": 1} if m == "create" else None)
          for u in (ME, YOU, OTHER, None) for m in ("get", "list", "create", "delete") for p in ("expenses/a", "settings/main", "products/8800000000017")]
AST = {"name": "시험", "type": "적금", "value": -5, "buy": 0, "date": "", "place": "", "note": ""}
DAY = {"name": "시험", "date": "2020-02-29", "repeat": "year", "lunar": True}
CAT = {"out": ["반려동물"], "in": [], "save": [], "hide": ["월세"]}
PUSH, PID = {"endpoint": "https://web.push.apple.com/abc", "p256dh": "x", "auth": "y", "kinds": ["bill", "budget", "pay", "7", "1"]}, "push/" + "a1" * 32
FIX = {"name": "월세", "amount": 0, "day": 31, "cat": "월세", "paidBy": ME}
CASES += [
    ("남의 이름으로 저장", False, ME, "create", "expenses/a", expense(YOU)),
    ("배우자가 낸 지출을 내가 기록", True, ME, "create", "expenses/a", expense(ME, paidBy=YOU)),
    ("모르는 사람이 낸 지출", False, ME, "create", "expenses/a", expense(ME, paidBy=OTHER)),
    ("정해지지 않은 항목", False, ME, "create", "expenses/a", expense(ME, hidden=True)),
    ("금액이 글자", False, ME, "create", "expenses/a", expense(ME, total="1000")),
    ("잘못된 날짜", False, ME, "create", "expenses/a", expense(ME, date="2026-1-5")),
    ("내 합계 쓰기", True, ME, "create", f"sums/{ME}_2026-01", {"month": "2026-01", "total": 5}),
    ("배우자 합계 읽기", True, YOU, "get", f"sums/{ME}_2026-01", None),
    ("배우자 합계 고치기", False, YOU, "create", f"sums/{ME}_2026-01", {"month": "2026-01", "total": 5}),
    ("외부인 합계 읽기", False, OTHER, "get", f"sums/{ME}_2026-01", None),
    ("상품 이름 기억", True, YOU, "create", "products/8800000000017", {"name": "빵", "cat": "식료품"}),
    ("상품 이름 외부인", False, OTHER, "get", "products/8800000000017", None),
    ("계좌에 연결한 저축", True, ME, "create", "expenses/a", expense(ME, asset="a")),
    ("계좌 이름이 글자가 아님", False, ME, "create", "expenses/a", expense(ME, asset=1)),
    ("취소된 것 같은 결제", True, YOU, "create", "expenses/a", expense(YOU, cancel=True)),
    ("경조사 내역", True, ME, "create", "expenses/a", expense(ME, side="구슬", event="결혼")),
    ("경조사 해당 없음", True, YOU, "create", "expenses/a", expense(YOU, side="없음", event="")),
    ("경조사 모르는 쪽", False, ME, "create", "expenses/a", expense(ME, side="x", event="결혼")),
    ("경조사 행사가 너무 김", False, ME, "create", "expenses/a", expense(ME, side="구슬", event="가" * 31)),
    ("취소로 남긴 내역", True, ME, "create", "expenses/a", expense(ME, total=0, was=[5, 5])),
    ("취소로 남겼는데 금액이 있음", False, ME, "create", "expenses/a", expense(ME, was=[5, 5])),
    ("원래 금액이 글자", False, ME, "create", "expenses/a", expense(ME, total=0, was="5")),
    ("취소 표시가 글자", False, ME, "create", "expenses/a", expense(ME, cancel="1")),
    ("자산 저장", True, YOU, "create", "assets/a", AST),
    ("자산 읽기", True, ME, "list", "assets/a", None),
    ("자산 외부인 읽기", False, OTHER, "list", "assets/a", None),
    ("자산 로그인 없이 읽기", False, None, "get", "assets/a", None),
    ("자산 외부인", False, OTHER, "create", "assets/a", AST),
    ("자산 정해지지 않은 종류", False, ME, "create", "assets/a", {**AST, "type": "차"}),
    ("자산 정해지지 않은 항목", False, ME, "create", "assets/a", {**AST, "x": 1}),
    ("자산 만기·이자율·매달 넣는 돈", True, ME, "create", "assets/a", {**AST, "end": "2027-01-05", "rate": 3.5, "monthly": 100000}),
    ("자산 아이콘·색", True, ME, "create", "assets/a", {**AST, "icon": "별", "color": "#ffc93c"}),
    ("자산 잘못된 색", False, ME, "create", "assets/a", {**AST, "color": "red;x"}),
    ("자산 달마다 남긴 값", True, ME, "create", "assets/a", {**AST, "hist": {"2026-12": 5}}),
    ("자산 달마다 남긴 값이 글자", False, ME, "create", "assets/a", {**AST, "hist": "x"}),
    ("자산 만기일 비움·이자율 정수", True, ME, "create", "assets/a", {**AST, "end": "", "rate": 3, "monthly": 0}),
    ("자산 잘못된 만기일", False, ME, "create", "assets/a", {**AST, "end": "내일"}),
    ("자산 이자율이 글자", False, ME, "create", "assets/a", {**AST, "rate": "3"}),
    ("자산 이자율 음수", False, ME, "create", "assets/a", {**AST, "rate": -1}),
    ("자산 매달 넣는 돈 음수", False, ME, "create", "assets/a", {**AST, "monthly": -1}),
    ("분류 저장", True, YOU, "create", "shared/cats", CAT),
    ("분류 읽기", True, ME, "get", "shared/cats", None),
    ("분류 외부인 읽기", False, OTHER, "get", "shared/cats", None),
    ("분류 외부인", False, OTHER, "create", "shared/cats", CAT),
    ("분류 이름 고침", True, ME, "create", "shared/cats", {**CAT, "names": {"식료품": "장보기"}}),
    ("분류 이름이 묶음이 아님", False, ME, "create", "shared/cats", {**CAT, "names": "x"}),
    ("분류 아이콘·색", True, ME, "create", "shared/cats", {**CAT, "look": {"반려동물": {"icon": "발바닥", "color": "#ffc93c"}}}),
    ("경조사 분류가 누구 손님인지", True, ME, "create", "shared/cats", {**CAT, "side": {"회사 경조사": "구슬"}}),
    ("경조사 분류의 모르는 손님", False, ME, "create", "shared/cats", {**CAT, "side": {"회사 경조사": "x"}}),
    ("경조사 분류 손님이 묶음이 아님", False, ME, "create", "shared/cats", {**CAT, "side": "x"}),
    ("분류 아이콘·색이 묶음이 아님", False, ME, "create", "shared/cats", {**CAT, "look": "x"}),
    ("기념일 아이콘이 너무 김", False, ME, "create", "days/a", {**DAY, "icon": "가" * 21}),
    ("분류가 목록이 아님", False, ME, "create", "shared/cats", {**CAT, "in": "x"}),
    ("분류 정해지지 않은 항목", False, ME, "create", "shared/cats", {**CAT, "x": []}),
    ("봇이 쓰는 문서 읽기", False, ME, "get", "tg/1", None),
    ("기념일 저장", True, YOU, "create", "days/a", DAY),
    ("기념일 지우기", True, ME, "delete", "days/a", None),
    ("기념일 외부인", False, OTHER, "create", "days/a", DAY),
    ("기념일 로그인 없이 읽기", False, None, "list", "days/a", None),
    ("기념일 정해지지 않은 항목", False, ME, "create", "days/a", {**DAY, "x": 1}),
    ("기념일 색", True, ME, "create", "days/a", {**DAY, "color": "#ffc93c", "icon": "별"}),
    ("기념일 잘못된 색", False, ME, "create", "days/a", {**DAY, "color": "red;x"}),
    ("기념일 잘못된 반복", False, ME, "create", "days/a", {**DAY, "repeat": "week"}),
    ("기념일 잘못된 날짜", False, ME, "create", "days/a", {**DAY, "date": "내일"}),
    ("고정지출 저장", True, YOU, "create", "fixed/a", FIX),
    ("고정지출 외부인", False, OTHER, "create", "fixed/a", FIX),
    ("고정지출 로그인 없이 읽기", False, None, "list", "fixed/a", None),
    ("고정지출 없는 날짜", False, ME, "create", "fixed/a", {**FIX, "day": 32}),
    ("고정지출 정해지지 않은 항목", False, ME, "create", "fixed/a", {**FIX, "x": 1}),
    ("예산 저장", True, ME, "create", "shared/budget", {"total": 5}),
    ("예산에 안 넣는 분류", True, ME, "create", "shared/budget", {"total": 5, "skip": ["공과금"]}),
    ("예산에 안 넣는 분류가 목록이 아님", False, ME, "create", "shared/budget", {"total": 5, "skip": "공과금"}),
    ("예산 배우자 읽기", True, YOU, "get", "shared/budget", None),
    ("예산 외부인 읽기", False, OTHER, "get", "shared/budget", None),
    ("예산 음수", False, ME, "create", "shared/budget", {"total": -5}),
    ("예산 말고 다른 공용 문서", False, ME, "create", "shared/x", {"total": 5}),
    ("알림 켜기 아이폰", True, YOU, "create", PID, PUSH),
    ("알림 켜기 안드로이드", True, ME, "create", PID, {**PUSH, "endpoint": "https://fcm.googleapis.com/fcm/send/a:b-c"}),
    ("알림 켜기 윈도우", True, ME, "create", PID, {**PUSH, "endpoint": "https://wns2-par02p.notify.windows.com/w/?token=a"}),
    ("알림 예산 퍼센트", True, ME, "create", PID, {**PUSH, "levels": [50, 100]}),
    ("알림 없는 예산 퍼센트", False, ME, "create", PID, {**PUSH, "levels": [55]}),
    ("알림 예산 퍼센트가 글자", False, ME, "create", PID, {**PUSH, "levels": "80"}),
    ("알림 하나도 안 받기", True, ME, "create", PID, {**PUSH, "kinds": []}),
    ("알림 모르는 종류", False, ME, "create", PID, {**PUSH, "kinds": ["x"]}),
    ("알림 종류가 목록이 아님", False, ME, "create", PID, {**PUSH, "kinds": "7"}),
    ("알림 끄기", True, ME, "delete", PID, None),
    ("알림 외부인", False, OTHER, "create", PID, PUSH),
    ("알림 로그인 없이", False, None, "create", PID, PUSH),
    ("알림 외부인 끄기", False, OTHER, "delete", PID, None),
    ("알림 주소 읽기", False, ME, "get", PID, None),
    ("알림 서버가 아닌 주소", False, ME, "create", PID, {**PUSH, "endpoint": "https://example.com/web.push.apple.com/"}),
    ("알림 정해지지 않은 항목", False, ME, "create", PID, {**PUSH, "x": 1}),
    ("알림 잘못된 문서 이름", False, ME, "create", "push/a", PUSH),
    ("공용 다이어리 한 달", True, YOU, "create", "diary/2026-12", {"days": {"2026-12-31": {"comment": "x", "tasks": [{"t": "장보기", "c": 5, "m": 0}]}}, "pics": {"2026-12-31": 5}}),
    ("공용 다이어리 설정", True, ME, "create", "diary/set", {"pens": ["개인"], "ddays": [{"name": "이사", "date": "2027-01-05"}], "skip": "2026-12-31"}),
    ("공용 다이어리 휴무", True, ME, "create", "diary/shift", {"months": {"2027-01": [0, 1, 0.5]}}),
    ("공용 다이어리 배우자 읽기", True, YOU, "list", "diary/2026-12", None),
    ("공용 다이어리 외부인 읽기", False, OTHER, "get", "diary/2026-12", None),
    ("공용 다이어리 로그인 없이 읽기", False, None, "list", "diary/2026-12", None),
    ("공용 다이어리 외부인 쓰기", False, OTHER, "create", "diary/2026-12", {"days": {}}),
    ("공용 다이어리 문서 지우기", False, ME, "delete", "diary/2026-12", None),
    ("공용 다이어리 모르는 문서", False, ME, "create", "diary/x", {"days": {}}),
    ("공용 다이어리 정해지지 않은 항목", False, ME, "create", "diary/2026-12", {"days": {}, "x": 1}),
    ("공용 다이어리 날짜가 묶음이 아님", False, ME, "create", "diary/2026-12", {"days": "x"}),
    ("공용 다이어리 펜이 목록이 아님", False, ME, "create", "diary/set", {"pens": "x"}),
    ("다이어리 사진", True, YOU, "create", "diaryPhotos/2026-12-31", {"src": "data:image/jpeg;base64,/9j/"}),
    ("다이어리 사진 지우기", True, ME, "delete", "diaryPhotos/2026-12-31", None),
    ("다이어리 사진 외부인", False, OTHER, "get", "diaryPhotos/2026-12-31", None),
    ("다이어리 사진이 바깥 주소", False, ME, "create", "diaryPhotos/2026-12-31", {"src": "https://example.com/a.jpg"}),
    ("다이어리 사진이 SVG", False, ME, "create", "diaryPhotos/2026-12-31", {"src": "data:image/svg+xml;base64,PHN2Zz4="}),
    ("내 다이어리", True, ME, "create", f"personal/{ME}/diary/2026-12", {"days": {}}),
    ("배우자의 내 다이어리 읽기", False, YOU, "list", f"personal/{ME}/diary/2026-12", None),
    ("배우자의 프로필 사진 읽기", False, YOU, "get", f"personal/{ME}/shared/face", None),
    ("정해지지 않은 저장 위치", False, ME, "create", "etc/a", {"x": 1}),
]


def case(c):
    _, ok, uid, method, path, data = c
    r = {"path": "/databases/(default)/documents/" + path, "method": method, "time": NOW}
    if uid: r["auth"] = {"uid": uid, "token": {}}
    if data is not None: r["resource"] = {"data": data}
    return {"expectation": "ALLOW" if ok else "DENY", "request": r}


res = call("POST", API + ":test", {"source": source, "testSuite": {"testCases": [case(c) for c in CASES]}})
for i in res.get("issues", []): print("문제:", i.get("severity"), i.get("description"), i.get("sourcePosition"))
results = res.get("testResults", [])
bad = [c for c, r in zip(CASES, results) if r["state"] != "SUCCESS"]
for c in bad: print("실패:", c[:5])
print(f"규칙 시험 {len(results) - len(bad)}/{len(CASES)} 통과")
if bad or len(results) != len(CASES) or any(i.get("severity") == "ERROR" for i in res.get("issues", [])): sys.exit("적용하지 않음")
if "--test" in sys.argv: sys.exit()
name = f"projects/{PROJECT}/releases/cloud.firestore"
body = {"name": name, "rulesetName": call("POST", API + "/rulesets", {"source": source})["name"]}
if call("POST", API + "/releases", body) is None: call("PATCH", "https://firebaserules.googleapis.com/v1/" + name, {"release": body})
print("적용됨")

# 실시간 신호: 규칙만 따로 시험하는 기능이 없어, 적용한 뒤 계정을 흉내 내어(auth_variable_override) 확인한다. 담긴 것은 시각뿐이라 써도 괜찮다
LIVE = "https://uri-ledger-1f13d9-default-rtdb.asia-southeast1.firebasedatabase.app/"
def live(method, path, body=None, uid=ME, admin=False):
    who = "" if admin else "?auth_variable_override=" + urllib.parse.quote(json.dumps(uid and {"uid": uid}))
    req = urllib.request.Request(LIVE + path + ".json" + who, body, method=method, headers={"Authorization": "Bearer " + token})
    try: return urllib.request.urlopen(req, timeout=30).status == 200
    except urllib.error.HTTPError as e:
        if e.code in (400, 401, 403): return False
        raise
if not live("PUT", ".settings/rules", pathlib.Path(__file__).with_name("database.rules.json").read_bytes(), admin=True): sys.exit("실시간 신호 규칙을 적용하지 못함")
STAMP = b'{".sv":"timestamp"}'
CHECKS = [(u in (ME, YOU), m, k, b, u) for k in ("us", "diary") for u in (ME, YOU, OTHER, None) for m, b in (("GET", None), ("PUT", STAMP))]
CHECKS += [(u == ME, m, "me/" + ME, b, u) for u in (ME, YOU, OTHER, None) for m, b in (("GET", None), ("PUT", STAMP))]
CHECKS += [(False, "PUT", "us", b'"x"', ME), (False, "PUT", "us", b"1", ME), (False, "DELETE", "us", None, ME), (False, "GET", "", None, ME), (False, "PUT", "etc", STAMP, ME), (False, "PUT", "me/" + OTHER, STAMP, OTHER)]
bad = [c for c in CHECKS if live(*c[1:]) != c[0]]
for c in bad: print("실패:", c)
print(f"실시간 신호 규칙 {len(CHECKS) - len(bad)}/{len(CHECKS)} 통과")
if bad: sys.exit(1)
