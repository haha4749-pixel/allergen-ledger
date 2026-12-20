# AllergenLedger — 글로벌 1호 MVP (제작·검증 완료본)

소규모 식품 제조사·수입사·푸드 컨설턴트용 **"공급 스펙 → 알레르겐 등록부" 로컬퍼스트 영문 웹앱**.
서버·DB·계정·네트워크 호출이 0건이며, 스펙 텍스트/PDF는 브라우저 안에서만 처리된다.

- 기획 원문: `../mvp-global-plan.md`
- 이 폴더: `work/allergen-ledger/` (GitHub Pages 서브패스 `/allergen-ledger/` 기준으로 상대 경로 사용)
- 상태: **MVP 제작·자동 테스트·헤드리스 브라우저 검증 완료. 배포·결제 연동은 미실행(승인 필요).**

## 폴더 구조

```
index.html               랜딩(가치 제안·기능·가격·FAQ·얼리액세스 모달)
app.html                 앱 셸(대시보드/소재/제품/매트릭스/설정)
guides/index.html        SEO 가이드 15편 목록(영문)
guides/*.html            가이드 15편(매트릭스, EU14/US9, 공급사 스펙 필드, May contain vs Contains, 재점검 주기, 스프레드시트 한계, 변경통보, 교차접촉, 참깨, 인쇄 전 라벨점검, 코패커 질문지, 감사추적, 공급사 설문지, 1페이지 선언서, 위험평가)
help.html                도움말 센터·온보딩 체크리스트·FAQ 10문·알려진 한계·플랜 안내
assets/downloads/allergen-matrix-template-v1.xlsx  무료 엑셀 매트릭스 템플릿 v1.2(7시트, EU14+US9 15열, 4단계 드롭다운, 롤업 수식, 빈 상태 칸→Unknown, Declaration Log)
privacy.html             개인정보 처리 안내 (로컬퍼스트 설명 + Gumroad 결제 고지)
terms.html               이용약관 (면책: decision support, not legal advice)
refund.html              환불·구독 취소 정책 (14일, Gumroad 경유, EU/UK 철회권)
methodology.html         추출·롤업·라벨 대조·90일 규칙의 실제 동작과 한계
sitemap.xml / robots.txt 검색엔진용 사이트맵(모든 공개 페이지)과 크롤 규칙
assets/css/site.css      랜딩·법적 페이지
assets/css/guides.css    가이드 페이지 문서 타이포그래피(사이트 토큰 재사용)
assets/css/app.css       앱 UI
assets/js/allergens.js   EU 14 / US 9 카탈로그 + 다국어 용어 사전
assets/js/extract.js     규칙 기반 추출 엔진(문장 분해·contains/may contain/free-from 판정)
assets/js/matrix.js      제품 롤업 · 라벨 대조 · 스펙 경과일 · CSV
assets/js/xlsx.js        의존성 없는 XLSX 작성기(store-only ZIP)
assets/js/store.js       IndexedDB (+ 메모리 폴백) · JSON 백업/복원
assets/js/sample-data.js 가상 샘플 워크스페이스(7 소재 · 3 제품)
assets/js/sample-packs.js 업종별 원클릭 샘플 팩(베이커리=기존 샘플·소스·초콜릿·간편식/수산, 스펙일은 불러온 날 기준)
assets/js/first-run.js   샘플 첫 화면 안내(감사가 찾은 라벨 누락·근거 소재·매트릭스 3단계, 이 크기 워크스페이스의 Free/Pro 한도 비교, 순수 함수)
assets/js/app.js         앱 UI/라우터
assets/js/landing.js     랜딩 인터랙션(가격 토글·얼리액세스 모달·휴대폰 하단 CTA 바)
assets/js/pricing.js     랜딩 가격 문구 계산(연간 절약액)·휴대폰 하단 바 표시 규칙(순수 함수, 테스트 대상)
assets/vendor/           PDF.js 3.11.174 (오프라인 로컬 번들, Apache-2.0)
tests.html + tests.js    브라우저에서 실행되는 자동 테스트 90건(랜딩 가격 문구·모바일 마크업 15건, 업종별 샘플 팩 6건 포함)
tools/run_tests.py       테스트 러너(로컬 서버 + 헤드리스 Chromium)
tools/verify.py          E2E 검증 90항목(렌더링·플로우·내보내기·인쇄 PDF·모바일)
qa/                      검증 산출물(스크린샷·CSV·XLSX·백업·감사 PDF·결과 JSON)
```

## 실행

정적 파일이므로 아무 정적 서버로 열면 된다. 서브패스 배포를 그대로 재현하려면:

```bash
cd work && python3 -m http.server 8000
# http://localhost:8000/allergen-ledger/index.html
```

첫 화면의 **"Try the sample workspace"** 또는 `app.html?sample=1` 한 번으로 샘플이 열리고, 대시보드 맨 위 안내 카드가 감사가 찾은 라벨 누락(베이커리 샘플은 쿠키의 대두)과 근거 소재, 매트릭스로 바로 데려간다. 같은 카드 오른쪽에 이 샘플 크기가 Free 한도(소재 10·제품 1)를 얼마나 넘는지와 Pro(소재 300·제품 30, $19/월·$149/년) 비교가 나온다. Hide를 누르면 그 워크스페이스에서는 다시 뜨지 않는다. 구매한 라이선스는 샘플을 불러오거나 전체 삭제해도 유지된다.

안내 카드는 앱 상단 언어 선택(English·Español·Français)을 따른다(문구는 `assets/js/i18n-firstrun.js`, 영어는 기존 문구 그대로). 랜딩의 1클릭 버튼 2개·그 아래 안내 한 줄·요금 FAQ 2개는 앱에서 고른 언어, 또는 `index.html?lang=es` / `?lang=fr` 링크로 스페인어·프랑스어가 된다(링크는 저장된 선택을 바꾸지 않음, 나머지 랜딩은 아직 영어). guides/·compare/ 19쪽의 샘플 버튼도 랜딩과 같은 "Try the sample in one click"과 클릭하면 무엇이 열리는지 한 줄로 통일했다.

## 런칭 당일 점검 (0017, 2026-12-21 Product Hunt)

- `assets/js/launch-links.js`: 공유 링크에 다른 사이트가 붙이는 파라미터(`?ref=producthunt` 를 `&` 나 두 번째 `?` 로 붙인 경우)가 있어도 `?qc=line` 예시 결과·`?lang=es|fr`·`#quick-check` 가 그대로 동작하고, `?qc=` 만 있으면 Quick check 상자를 화면 위로 올린다. FAQ 11개 모두 id(`#faq-pro` 등)가 있고, 그 앵커로 들어오거나 해시가 바뀌거나 페이지 안 링크를 누르면 해당 질문이 열린 채 헤더 아래에 놓인다.
- 앱 Settings → Plan 의 라이선스 칸은 Enter 로도 활성화되고, 도움말의 "Settings → Plan" 은 `app.html#/settings` 로 바로 연결된다.
- `node tools/launch_smoke.js` (이 폴더, 네트워크 없음) / `node tools/launch_smoke.js --live` (라이브 GET 만): 유입 링크·ES/FR·FAQ 앵커·Get Pro→#pricing→Gumroad 단일 링크·키 활성화·추적 코드 0 을 PASS/FAIL 로 보여 준다. 당일 시간표는 `tools/launch-day-checklist.md`.
- 0019 (D-1 최종 점검): 스페인어·프랑스어로 들어온 방문자가 Free 한도에 닿을 때 뜨는 창("Free plan limit reached")과 Settings → Plan 칸(키 입력·Activate·Gumroad·플랜 보기), 키 관련 안내 문구가 언어 선택을 따른다(문구는 `assets/js/i18n-firstrun.js` 의 `plan.*`). 영어 문구는 그대로이고 한도 1개일 때만 "1 product" 로 고쳤다. 창 안 가격·Pro 한도는 `pricing.js`·`LIMITS.pro` 에서 읽고, "Compare plans"/"See plans" 는 같은 언어의 `index.html?lang=..#pricing` 을 연다. 또 `help.html#plans`·`#limits` 처럼 id 가 있는 제목(h2/h3)으로 들어오면 390px 에서 상단 고정 메뉴(65px)에 제목이 가리던 것을 `scroll-margin-top: 76px` 로 고쳤다(Q&A 에서 가격 질문 답에 쓰는 링크).
## 검증 결과 (2026-12-17)

```
python3 tools/run_tests.py     →  90/90 통과 (추출·롤업·라벨 대조·경과일·CSV·XLSX·IndexedDB·랜딩 가격/모바일·샘플 팩)
python3 tools/verify.py        →  116/116 통과 (가이드 15페이지·법적 페이지 4장·전체 내부 링크·sitemap·JS 오류 0건·og 카드 포함)
```

`tools/verify.py`가 실제로 확인하는 것:

| 항목 | 내용 |
| --- | --- |
| 자동 테스트 | tests.html을 실제 브라우저에서 실행해 69건 전부 통과 |
| 랜딩 | 렌더링, 4개 가격 카드, 개인정보/약관/방법론 링크, 얼리액세스 모달(로컬 저장·전송 없음 안내), 연간 가격 토글 |
| 앱 | `/allergen-ledger/` 서브패스에서 샘플 로드, 대시보드 통계, 소재 7건, 검색 필터 |
| 증거 | 소재 상세에서 원문 인용문·페이지 표시, may contain 문장 분리 |
| 상태 저장 | C/M/N/? 변경 → 새로고침 후에도 IndexedDB에 유지 |
| 제품 | 쿠키 제품에서 **대두 표기 누락(CRITICAL)** 자동 발견, 버터 스펙 124일 경과(MEDIUM) |
| PDF | 2페이지 스펙 PDF를 업로드 → PDF.js로 기기 내 추출 → 후보 4종 표시 → 소재 생성 |
| 내보내기 | 매트릭스 CSV(BOM·헤더), XLSX(openpyxl로 열어 시트·헤더·행 확인), findings CSV, JSON 백업 |
| 인쇄 | 감사 리포트가 A4 가로 PDF 1장으로 렌더링 |
| 법적 페이지 | privacy/terms/refund/methodology 렌더링, 세 장의 상호 링크, terms의 문의처가 로컬 전용 폼이 아님 |
| 가이드 | guides/index.html 카드 15개, 15편 렌더링·본문·canonical·목록 역링크, 전체 공개 페이지 내부 링크/자산 200, sitemap.xml 26개 URL과 파일 일치 |
| 도움말·템플릿 | help.html FAQ 10문 렌더링·플랜 한도 문구, guides에서 템플릿 다운로드 링크, 내려받은 XLSX를 openpyxl로 열어 7시트·15개 알레르겐 열·4단계 드롭다운·Declaration Log 헤더/드롭다운/수식 확인 |
| 모바일 | 390px에서 가로 오버플로 없음(랜딩·앱·가이드), 스크린샷 14장 |

검증 산출물: `qa/verify-report.json`, `qa/01~21-*.png`, `qa/audit-report.pdf`, `qa/allergen-matrix.xlsx`, `qa/allergen-matrix.csv`, `qa/allergen-findings.csv`, `qa/backup.json`.

## 법적 페이지 (2026-12-17 통합)

뮤즈 약관·개인정보·환불 영문 초안 v2를 실제 동작과 대조해 사이트에 통합했다. `terms.html`(9항: 서비스·콘텐츠·정확성·플랜/Gumroad·무료 자료 라이선스·금지 행위·변경·책임·문의), `privacy.html`(저장 위치·Gumroad 결제·쿠키/애널리틱스 없음·보유·권리), `refund.html`(신규: 14일·구독 취소·EU/UK 철회권·분쟁·처리) 3장이며 서로 링크된다.

문구 기준(코드 확인): 서버 없음, 기록은 IndexedDB `allergenledger`, 얼리액세스 폼은 localStorage 저장 + 사용자 메일 앱으로 mailto 초안(페이지 자체 전송 없음), 외부 스크립트/쿠키/픽셀 0, 메일 발송·영수증·환불 주체는 Gumroad(merchant of record). Pro 라이선스 키는 오프라인 검증(`ALPRO-XXXX-XXXX-CCCC`, `app.js`의 `isValidLicense`)이며 Gumroad 멤버 전용 글 "Welcome to AllergenLedger Pro — how to activate your license"(구매자 Gumroad Library)에만 있다. 영수증 본문에는 키가 없다. Settings → Plan의 Activate로 기기에서 Pro(300소재·30제품)를 켠다.

게시 상태(2026-12-18): 지원 이메일 `haha4749@gmail.com`, 운영 주체 `Lee Jiyoung`(독립 개발자, 집 주소 비노출) 표기, Gumroad 상품의 상품별 환불 정책 14일 + 같은 문구 입력, 프로필 표시 이름 `Lee Jiyoung`, 랜딩 Pro 버튼은 Gumroad 상품(`https://gigglewave54.gumroad.com/l/allergenledger-pro`)으로 연결. Consultant·Lite는 아직 미판매(얼리액세스).

> 헤드리스 Chromium은 `LD_LIBRARY_PATH=/workspace/.sysroot/usr/lib/x86_64-linux-gnu:/workspace/.sysroot/lib/x86_64-linux-gnu`와 `FONTCONFIG_FILE=/workspace/tmp/fonts.conf`를 설정해야 실행된다.

## 가이드 콘텐츠 사실관계 메모

- 가이드는 EU 14(Reg. 1169/2011 Annex II: 곡류 함유 글루텐, 갑각류, 달걀, 생선, 땅콩, 대두, 우유, 견과류, 샐러리, 겨자, 참깨, 아황산류 10mg/kg·L 초과, 루핀, 연체동물)와 US 9(FALCPA+FASTER Act sesame, 2023.1.1 발효)를 사용한다.
- 무료 엑셀 템플릿은 `assets/downloads/allergen-matrix-template-v1.xlsx`로 실제 배포되며, 가이드 CTA·가이드 01·도움말·가이드 목록에서 내려받을 수 있다(시트 7개, 15개 알레르겐 열, 4단계 드롭다운, 자동 롤업, Declaration Log, 템플릿 v1.2).
- 템플릿 v1.2(2026-12-18): Ingredient Register의 상태 칸이 비어 있으면 Product Mapping이 이를 **Unknown**으로 끌어오고, Product Roll-up은 매핑된 재료가 전부 `Not present`일 때만 `Not present`를 표시한다(그 외 값·오타는 `CHECK — Unknown`, Print Matrix는 `?`). 빈 칸이 `Not present`로 읽히던 결함의 수정이다. 검증은 독립 수식 엔진(pycel) 재계산 18/18 통과.
- Declaration Log 시트는 받은 선언서를 기록한다: 접수일·공급사·대상 원료(Register와 동일 표기)·문서/스펙 버전·스펙 발행일·검토주기(기본 90일)·다음 검토일(수식)·남은 일수(수식, 음수=경과)·선언 상태(Complete/Incomplete — follow up/Awaiting/Superseded)·담당·메모·Register 스펙일 대조·동기화 점검. Register의 기존 6시트·드롭다운·수식·인쇄설정은 그대로 보존한다.
- 앱이 실제로 제공하지 않는 기능(변경 이력/버전 diff 뷰, Consultant 다중 워크스페이스, OCR)은 가이드 CTA·본문에서 주장하지 않는다. 앱이 실제로 하는 것(소재별 4상태, 인용 문장·페이지, PDF.js 텍스트 추출, EU14/US9 프리셋, 90일 검토 시계, CSV/XLSX/JSON 내보내기)만 서술한다.
- 요금: Free 10소재·1제품, Pro $19/월·$149/년(Gumroad 판매 중), Consultant $49/월·Lite $79 1회는 아직 미판매임을 명시한다.

## 제품 규칙(설계 의도)

- **빈칸은 "없음"이 아니다.** 스펙에 언급되지 않은 알레르겐은 자동으로 `N`이 되지 않고 `?`(CHECK)로 남는다.
- **추측 금지.** 추출 결과는 후보이며, 확정은 사람이 누른다. 모든 후보에는 근거 문장·페이지가 붙는다.
- **롤업 규칙.** 제품의 알레르겐 = 재료 중 하나라도 C면 C, 아니면 M이 있으면 M, 아니면 미확인 재료가 있으면 `?`, 전부 N일 때만 N.
- **라벨 대조.** 누락(치명) / 과소표기(높음) / may contain 고지 누락(높음) / 미확인 재료(중간) / 스펙 90일 경과(중간) / 과다표기(낮음).
- **법률 자문 아님.** 모든 화면과 인쇄물에 "decision-support tool, not legal advice" 고지를 넣었다.

## 알려진 한계 (의도적으로 남긴 것)

- 스캔 이미지 PDF는 읽지 않는다(OCR 미포함). 텍스트 PDF만 지원.
- 영양 라벨 계산, 다중 워크스페이스(Consultant), 스펙 버전 diff 뷰는 2단계.
- 추출은 규칙 기반이라 사전에 없는 표현은 놓친다 → 그래서 `?`로 남고, 사람이 확인하게 설계했다.
- Pro 결제는 Gumroad가 처리하고, 구매 후 멤버 전용 글(Gumroad Library)의 라이선스 키를 Settings → Plan에서 입력하면 그 기기에서 Pro가 켜진다. 키 검증은 클라이언트 오프라인 방식(서버 없음)이라 강한 DRM은 아니다. Consultant·Lite의 "Join early access" 모달은 입력값으로 mailto 메일 초안(haha4749@gmail.com)을 열어 실제 리드가 들어오게 한다(서버 없음, 카드 정보 없음).

## 배포 시 필요한 것 (승인 후)

1. GitHub `@haha4749-pixel` 계정에 저장소 생성 → 이 폴더 내용 push (Pages 소스: main / root)
2. 라이브 주소: `https://allergenledger.com/` (GitHub Pages + 커스텀 도메인, 상대 경로라 서브패스 그대로 동작)
3. 도메인: `allergenledger.com` 연결 완료 (Cloudflare Registrar, 만료 2027-12-18, DNS only·Enforce HTTPS)
4. 결제: Gumroad 상품 `AllergenLedger Pro`(`hjgcyc`) 판매 중, 오프라인 라이선스 키로 Pro 활성화

## 데이터·저작권

샘플 데이터의 회사·스펙·라벨은 전부 가상이다. 일미푸드 및 거래처의 실제 데이터는 사용하지 않았다.
`assets/vendor/pdf.min.js`, `pdf.worker.min.js`는 Mozilla PDF.js 3.11.174(Apache-2.0) 원본이다.

## 2차 UX·모바일·전환율 (2026-12-19)

- 휴대폰(620px 이하): 가격표에서 Pro 카드를 맨 위로, 연/월 토글 전체 폭, 히어로 버튼이 화면에서 사라지면 하단 고정 바(데모·Pro 보기·닫기). 가격표·푸터·모달이 보이면 숨기고, 닫으면 그 탭에서는 다시 안 뜬다(sessionStorage).
- Pro 구매 버튼 바로 아래 안심 문구 3줄(14일 환불·Gumroad에서 언제든 해지·데이터는 브라우저에 남음).
- 연간 문구 수정: 기존 'two months free'는 실제와 달랐다(12×19=228달러 대비 149달러 → 79달러·35% 절약, 약 4개월분). 이제 `AL.Pricing`이 계산해 표시한다.
- 터치 대상 44px, 입력칸 16px(iOS 자동 확대 방지, 랜딩 모달·앱), 메뉴 버튼 aria-expanded·Esc 닫기, 얼리액세스 폼은 이메일 키보드·Enter 제출·휴대폰 하단 시트, 매트릭스 미리보기 첫 열 고정·스와이프 안내, 앵커 이동 시 고정 헤더가 제목을 가리지 않게 scroll-margin.
- 앱(app.html) 휴대폰: 390px에서 대시보드 카드·데모 배너 버튼이 화면 밖으로 51px 넘치던 문제 해소(.grid-2 minmax(0,1fr), 배너 줄바꿈).
