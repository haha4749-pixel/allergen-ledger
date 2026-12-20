# AllergenLedger — Product Hunt 런칭 당일 체크리스트 (2026-12-21, 0017)

런칭 시각: **12/21(월) 17:01 KST = 00:01 PT**. 이 표는 사이트 쪽 점검만 다룬다(게시·댓글 문안은 비공개 운영 킷에 있음).
모든 확인은 읽기(GET)만 한다. 결제·로그인·게시는 이 표에 없다.

## 1. 한 줄 명령

```bash
node tools/launch_smoke.js            # 이 폴더(네트워크 없음)
node tools/launch_smoke.js --live     # https://allergenledger.com/ GET 만, Gumroad 상품 페이지 응답 포함
```

결과 마지막 줄이 `PASS n/n` 이어야 한다. FAIL 줄은 무엇이 끊겼는지 괄호 안에 적힌다.

## 2. 시간표 (KST)

| 시각 | 할 일 | 통과 기준 |
| --- | --- | --- |
| 12/21 15:30 | `--live` 스모크 1회 | PASS 전부 (0017 이 배포된 뒤) |
| 15:40 | 휴대폰(390px 폭)으로 PH 링크 열기: `https://allergenledger.com/?qc=line#quick-check` | Quick check 상자가 맨 위, 예시 'line' 결과(포함 5·May contain 땅콩·겨자)가 이미 보임 |
| 15:45 | 같은 링크 뒤에 `&ref=producthunt`, `?ref=producthunt` 붙여 열기 | 위와 같은 화면 |
| 15:50 | `?lang=es&qc=line#quick-check`, `?lang=fr&qc=line#quick-check` | 상자·결과·FAQ 5개가 스페인어/프랑스어, 나머지는 영어 그대로 |
| 15:55 | `#faq-shared-line`, `#faq-languages`, `#faq-pro`, `#faq-try` 직접 열기 | 해당 질문이 열린 채로 화면 위쪽(헤더에 안 가림) |
| 16:00 | 랜딩 Get Pro → 가격 표 → "Get Pro on Gumroad" | 새 탭에 Gumroad 상품 페이지(결제는 누르지 않음) |
| 16:05 | `app.html#/settings` → Plan 칸 | 키 입력칸·Activate 버튼, Gumroad Library 링크 보임(실제 키 입력은 하지 않음) |
| 16:08 | `help.html#plans` 휴대폰으로 열기 (0019) | "Free and Pro pricing" 제목이 상단 메뉴 바로 아래에 보임(가리지 않음) |
| 16:10 | `app.html?lang=es#/settings`, `app.html?lang=fr#/settings` → Plan 칸 (0019) | 칸 제목·키 안내·Activar/Activer·Obtener Pro en Gumroad/Obtenir Pro sur Gumroad 가 그 언어, Gumroad 링크는 같은 상품 |
| 16:12 | `app.html#/settings?ref=producthunt`, `app.html?lang=es#/settings?ref=producthunt` 열기 (0021) | PH 등이 # 뒤에 붙인 ?ref= 가 있어도 Settings(Plan 칸)가 열림, 두 번째는 스페인어(언어는 # 앞 ?lang= 만 읽음) |
| 17:01 | PH 게시 직후 PH 페이지의 웹사이트 버튼으로 한 번 들어가 보기 | 15:40 결과와 같음(PH 가 붙인 ref 파라미터 포함) |
| 18:00 / 21:00 / 24:00 | `--live` 스모크 재실행 | PASS 유지 |

## 3. Q&A 에 붙일 앵커 링크

| 질문 유형 | 링크 |
| --- | --- |
| 10초 안에 뭘 볼 수 있나 | `https://allergenledger.com/#faq-quick-check` |
| 공유 라인(made on a shared line) 처리 | `https://allergenledger.com/#faq-shared-line` |
| 스페인어·프랑스어 라벨 | `https://allergenledger.com/#faq-languages` |
| Pro 로 뭐가 달라지나 | `https://allergenledger.com/#faq-pro` |
| 결제 전에 써 볼 수 있나 | `https://allergenledger.com/#faq-try` |
| 업로드되나(개인정보) | `https://allergenledger.com/#faq-uploads` |
| 스캔 PDF | `https://allergenledger.com/#faq-scanned-pdf` |
| 브라우저 저장소가 지워지면 | `https://allergenledger.com/#faq-storage` |
| 법률 자문인가 / 정확도 / 목록 | `#faq-legal` · `#faq-accuracy` · `#faq-lists` |
| 산 뒤 키 넣는 곳 | `https://allergenledger.com/app.html#/settings` |
| 산 뒤 키 넣는 곳(스페인어·프랑스어, 0019) | `https://allergenledger.com/app.html?lang=es#/settings` · `https://allergenledger.com/app.html?lang=fr#/settings` |

## 4. 끊겼을 때

- `?qc=` 결과가 안 보임: 주소의 `qc=` 뒤 값이 cookie/sauce/snack/line 중 하나인지 확인. 0017 부터 `?ref=…` 가 `?` 나 `&` 로 붙어도 읽는다.
- FAQ 가 닫혀 있음: `assets/js/launch-links.js` 가 index.html 맨 아래 스크립트에 있는지 확인.
- Gumroad 링크: 랜딩·앱·도움말 모두 `pricing.js` 의 GUMROAD_PRO 하나와 같아야 한다(스모크가 대조).
- 사이트 수정이 필요하면 배포·push 는 검토 대기로 넘긴다(당일 즉석 배포 금지).
