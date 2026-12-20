#!/usr/bin/env node
/*
 * AllergenLedger — after the first misread report (0026): the step after `launch_log.js --triage`.
 *
 *   node tools/rc_cases.js --draft <feedback.tsv> --out <dir>   RC rows for the 72-hour table section 6, one RC card per
 *                                                              candidate and the fixed regression cases (rc-cases.json),
 *                                                              all written to <dir> outside this folder
 *   node tools/rc_cases.js --verify-cases <rc-cases.json>      run the fixed cases through today's Quick check:
 *                                                              고침 대기 must still differ, 고침 확인 must match
 *   node tools/rc_cases.js --check [--doc <file>]              the regression candidate table (tools/post-launch-72h.md 6)
 *                                                              in shape and against today's Quick check
 *   node tools/rc_cases.js --card <D+1|D+2|D+3>                one day card from tools/first-report-drill.md 6 with the
 *                                                              current RC table count, for the board
 *   add --json for machine-readable output
 *
 * Report sentences stay outside this folder: the script refuses an output or case file inside the repository, so no
 * report text can be committed by mistake. It reads the site scripts in a sandbox (node:vm), never opens the
 * network, never logs in, never posts, never changes the site files. Exit 0 = OK, 2 = problems found / refused.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { triage, insideRepo } = require('./launch_log.js');

const ROOT = path.join(__dirname, '..');
const DOC72 = path.join(ROOT, 'tools/post-launch-72h.md');
const DRILL = path.join(ROOT, 'tools/first-report-drill.md');
const HEAD6 = ['ID', '받은 날(KST)', '출처', '입력 문장(이름 지움)', '알레르겐 id', '기대', '상태'];
const STATES = ['고침 대기', '고침 확인'];
const SYM = { C: 'C', M: 'M', '—': '' };
const DAYS = { 'D+1': '### D+1', 'D+2': '### D+2', 'D+3': '### D+3' };
const PERSONAL = [
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i, '이메일'],
  [/\+?\d{2,3}[- ]\d{3,4}[- ]\d{4}/, '전화번호'],
  [/(^|\s)@[A-Za-z0-9_]{2,}/, '계정 이름(@)'],
  [/\d{6,}/, '주문·키 번호로 보이는 긴 숫자'],
  [/https?:\/\//i, '링크'],
];
const personal = (s) => PERSONAL.filter(([re]) => re.test(s)).map(([, n]) => n);

function loadSite() {
  const ctx = { console, URLSearchParams };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['allergens.js', 'extract.js', 'pricing.js', 'i18n.js', 'i18n-terms.js', 'i18n-quick.js', 'quick-check.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/js', f), 'utf8'), ctx, { filename: f });
  }
  return ctx.AL;
}

const read = (f) => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const section = (d, from, to) => { const i = d.indexOf(from); if (i < 0) return ''; const j = to ? d.indexOf(to, i + from.length) : -1; return d.slice(i, j < 0 ? d.length : j); };
const rowsOf = (s) => s.split(/\r?\n/).filter((l) => l.startsWith('| ') && !/^\| -/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));

/* What kind of fix a candidate probably needs. A first guess for the RC card only; the person fixing it decides. */
function cause(c) {
  const s = c.sentence.toLowerCase();
  const neg = /\b(no|not|free from|does not|doesn't|without)\b|-free\b/.test(s);
  const may = /\b(may contain|traces?|same (line|equipment)|facility|factory|processes|handles)\b/.test(s);
  if (c.expect === '—') return neg ? '부정 문구(없음·free·does not)를 있음으로 읽음' : '사전 단어 겹침(이름에 알레르겐 낱말이 들어간 다른 재료)';
  if (c.expect === 'M') return may ? '교차 접촉 문구를 못 읽음' : 'May contain 으로 읽어야 할 문장';
  return may ? '교차 접촉 문구를 Contains 로 올려야 함' : '사전 누락(재료 이름을 알레르겐으로 못 읽음)';
}

function draft(text) {
  const t = triage(text);
  const cases = t.rc.map((r) => ({
    id: r.id, time: r.time, src: r.src, sentence: r.sentence, allergen: r.allergen, expect: r.expect,
    got: r.got === '—' ? '—' : r.got, status: '고침 대기', cause: cause(r),
    fix: '다음 사이트 패치(검토 대기), assets/js/quick-check.js·extract.js·allergens.js 중 한 곳',
    test: r.id + ' ' + r.allergen + ' ' + r.expect,
  }));
  const rows = t.rc.map((r) => '| ' + [r.id, r.time, r.src, r.sentence, r.allergen, r.expect, r.status].join(' | ') + ' |');
  const cards = cases.map((c) => [
    '[' + c.id + '] ' + c.allergen + ' 기대 ' + c.expect + ' / 지금 ' + c.got + ' / ' + c.status,
    '  원인 짐작: ' + c.cause,
    '  고칠 곳: ' + c.fix,
    '  회귀 테스트: rc-cases.json "' + c.test + '" (고침 대기 동안은 틀려야 통과, 고친 뒤 고침 확인)',
  ].join('\n'));
  return { ok: t.ok, problems: t.problems, counts: t.counts, cases, rows, cards, duplicates: t.duplicates, notReproduced: t.notReproduced, next: t.next };
}

function verifyCases(list, AL) {
  const ids = new Set(AL.QuickCheck.check('milk').eu.map((x) => x.id));
  const problems = []; const flips = []; const seen = new Set();
  let waiting = 0; let fixed = 0;
  if (!Array.isArray(list) || !list.length) return { ok: false, problems: ['케이스가 없음(배열이 아님)'], waiting, fixed, flips };
  for (const c of list) {
    const at = (c && c.id) || '(id 없음)';
    if (!c || !/^RC-\d\d[a-z]?$/.test(c.id)) { problems.push(at + ': id 는 RC-01 형식'); continue; }
    if (seen.has(c.id)) { problems.push(at + ': id 중복'); continue; }
    seen.add(c.id);
    if (typeof c.sentence !== 'string' || !c.sentence.trim() || c.sentence.includes('|')) { problems.push(at + ': 문장이 비었거나 | 가 있음'); continue; }
    const p = personal(c.sentence + ' ' + (c.src || ''));
    if (p.length) { problems.push(at + ': 이름·연락처를 지우고 다시(' + p.join(', ') + ')'); continue; }
    if (!ids.has(c.allergen)) { problems.push(at + ': 알레르겐 id "' + c.allergen + '" 는 assets/js/allergens.js 에 없음'); continue; }
    if (!(c.expect in SYM)) { problems.push(at + ': 기대는 C·M·— 중 하나'); continue; }
    if (!STATES.includes(c.status)) { problems.push(at + ': 상태는 ' + STATES.join('·') + ' 중 하나'); continue; }
    const got = AL.QuickCheck.check(c.sentence).eu.find((x) => x.id === c.allergen).status;
    const same = got === SYM[c.expect];
    if (c.status === '고침 대기') { waiting++; if (same) { flips.push(c.id); problems.push(at + ': 지금 기대와 같음 → 고친 패치가 들어갔으면 상태를 고침 확인으로'); } }
    else { fixed++; if (!same) problems.push(at + ': 고침 확인인데 지금 결과 ' + (got || '—') + ' (기대 ' + c.expect + ') → 회귀'); }
  }
  return { ok: problems.length === 0, problems, waiting, fixed, flips };
}

function checkTable(docText, AL) {
  const s = section(docText, '## 6.', '## 7.');
  const problems = [];
  if (!s) return { ok: false, problems: ['6번 회귀 후보 표를 못 찾음'], rows: 0, waiting: 0, fixed: 0, examples: 0, lastRc: 0 };
  const rows = rowsOf(s);
  if ((rows[0] || []).join('|') !== HEAD6.join('|')) problems.push('머리줄이 6번 표와 다름: ' + (rows[0] || []).join(' | '));
  const body = rows.slice(1);
  const cases = []; let examples = 0; let expectN = 1;
  for (const r of body) {
    if (r.length !== HEAD6.length) { problems.push((r[0] || '?') + ': 칸 수 ' + r.length); continue; }
    if (/^RC-00[a-z]$/.test(r[0])) { examples++; } else if (/^RC-\d\d$/.test(r[0])) {
      const n = +r[0].slice(3);
      if (n !== expectN) problems.push(r[0] + ': 번호가 RC-' + String(expectN).padStart(2, '0') + ' 이어야 함(빠짐·순서)');
      expectN = n + 1;
      if (!/^12\/2[1-4] \d\d:\d\d$/.test(r[1])) problems.push(r[0] + ': 받은 날은 12/21~12/24 의 "12/22 09:10" 형식');
    } else { problems.push(r[0] + ': ID 는 RC-01 형식(예시는 RC-00a)'); continue; }
    cases.push({ id: r[0], src: r[2], sentence: r[3], allergen: r[4], expect: r[5], status: r[6] });
  }
  const v = verifyCases(cases, AL);
  return { ok: problems.length === 0 && v.ok, problems: problems.concat(v.problems), rows: body.length, waiting: v.waiting, fixed: v.fixed, examples, lastRc: expectN - 1, flips: v.flips };
}

const summary = (r) => 'RC 표: ' + r.rows + '줄(예시 ' + r.examples + ' · 실제 RC-01~ ' + r.lastRc + '개) · 고침 대기 ' + r.waiting + ' · 고침 확인 ' + r.fixed + ' · 문제 ' + r.problems.length;

function card(day, AL) {
  const text = section(section(read(DRILL), '## 6.', '## 7.'), DAYS[day], '\n### ');
  const t = checkTable(read(DOC72), AL);
  return { ok: Boolean(text), day, text: text.trim(), table: summary(t) };
}

function main(argv) {
  const json = argv.includes('--json');
  const arg = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : undefined; };
  const refuse = (f) => { console.error('거부: ' + f + ' 는 저장소 안이다. 제보 문장·케이스 파일은 저장소 밖 임시 폴더에 둔다(tools/first-report-drill.md 4번).'); return 2; };
  const out = (r, lines) => { if (json) console.log(JSON.stringify(r, null, 1)); else lines.forEach((l) => console.log(l)); };

  const d = arg('--draft');
  if (d) {
    const o = arg('--out');
    if (insideRepo(d)) return refuse(d);
    if (!o) { console.error('--draft 는 --out <저장소 밖 폴더> 가 필요하다'); return 2; }
    if (insideRepo(o)) return refuse(o);
    const r = draft(read(d));
    fs.mkdirSync(o, { recursive: true });
    fs.writeFileSync(path.join(o, 'rc-rows.md'), r.rows.join('\n') + (r.rows.length ? '\n' : ''), 'utf8');
    fs.writeFileSync(path.join(o, 'rc-cases.json'), JSON.stringify(r.cases, null, 1) + '\n', 'utf8');
    fs.writeFileSync(path.join(o, 'rc-cards.txt'), r.cards.join('\n\n') + (r.cards.length ? '\n' : ''), 'utf8');
    out(r, [
      ...r.problems.map((p) => 'PROBLEM ' + p),
      '회귀 후보 ' + r.cases.length + '개' + (r.cases.length ? '(' + r.cases[0].id + (r.cases.length > 1 ? '~' + r.cases[r.cases.length - 1].id : '') + ')' : '') + ' · 재현 안 됨 ' + r.notReproduced + '건 · 같은 문장 다시 옴 ' + Object.keys(r.duplicates).length + '건',
      ...r.cards,
      'wrote ' + ['rc-rows.md', 'rc-cases.json', 'rc-cards.txt'].map((f) => path.join(o, f)).join(', '),
      r.ok ? 'OK' : 'FAIL',
    ]);
    return r.ok ? 0 : 2;
  }

  const vc = arg('--verify-cases');
  if (vc) {
    if (insideRepo(vc)) return refuse(vc);
    let list;
    try { list = JSON.parse(read(vc)); } catch (e) { console.error('JSON 이 아님: ' + vc); return 2; }
    const r = verifyCases(list, loadSite());
    out(r, [...r.problems.map((p) => 'PROBLEM ' + p), '고정 케이스: 고침 대기 ' + r.waiting + ' · 고침 확인 ' + r.fixed + ' · 문제 ' + r.problems.length, r.ok ? 'OK' : 'FAIL']);
    return r.ok ? 0 : 2;
  }

  if (argv.includes('--check')) {
    const f = arg('--doc') || DOC72;
    const r = checkTable(read(f), loadSite());
    out(r, [...r.problems.map((p) => 'PROBLEM ' + p), summary(r), r.ok ? 'OK' : 'FAIL']);
    return r.ok ? 0 : 2;
  }

  const c = arg('--card');
  if (c) {
    if (!(c in DAYS)) { console.error('--card 는 D+1·D+2·D+3 중 하나'); return 2; }
    const r = card(c, loadSite());
    out(r, [r.text, '', '현재 ' + r.table]);
    return r.ok ? 0 : 2;
  }
  console.error('usage: node tools/rc_cases.js --draft <feedback.tsv> --out <dir> | --verify-cases <rc-cases.json> | --check [--doc <file>] | --card <D+1|D+2|D+3> [--json]');
  return 2;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { draft, verifyCases, checkTable, cause, card, HEAD6, STATES, main };
