#!/usr/bin/env node
/*
 * AllergenLedger — the 24 hours after the Product Hunt launch (0025).
 *
 *   node tools/launch_log.js --blank [--out <file>]   the empty 24-hour metric table (tools/launch-24h-log.md 2)
 *   node tools/launch_log.js --check <file>           numbers-only check of a filled table, one summary line for the board
 *   node tools/launch_log.js --triage <file.tsv>      first use of the 72-hour pack: classify feedback, number the
 *                                                     regression candidates (RC-01 on), the Pro facts read from the code,
 *                                                     the list for the next day
 *   add --json for machine-readable output
 *
 * Filled tables and feedback files stay outside this folder: the script refuses a path inside the repository,
 * so no launch number or report text can be committed by mistake. It reads the site scripts in a sandbox
 * (node:vm), never opens the network, never logs in, never posts. Exit 0 = OK, 2 = problems found / refused.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const TIMES = ['12/21 17:01', '12/21 18:00', '12/21 19:00', '12/21 21:00', '12/21 23:00', '12/21 24:00', '12/22 09:00', '12/22 17:00'];
const COLS = ['시각 KST', 'PH 투표', 'PH 댓글', '사이트 방문', '가입(Pro 구매)', 'Pro 전환 시도', '오판 제보', '스모크', '메모'];
const METRICS = COLS.slice(1, 7);
const CLASSES = { '오판-놓침': '수정', '오판-과잉': '수정', '질문': '감사', '한도': '한도 안내', '버그': '수정', '요청': '감사' };
const EXPECT = { C: 'C', M: 'M', '—': '' };
const PERSONAL = [
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i, '이메일'],
  [/\+?\d{2,3}[- ]\d{3,4}[- ]\d{4}/, '전화번호'],
  [/(^|\s)@[A-Za-z0-9_]{2,}/, '계정 이름(@)'],
  [/\b[A-F0-9]{8}-[A-F0-9]{8}-[A-F0-9]{8}-[A-F0-9]{8}\b/i, '라이선스 키'],
  [/\d{6,}/, '주문·키 번호로 보이는 긴 숫자'],
  [/https?:\/\//i, '링크'],
];

function blank() {
  const out = ['| ' + COLS.join(' | ') + ' |', '| ' + COLS.map(() => '---').join(' | ') + ' |'];
  for (const t of TIMES) out.push('| ' + t + ' |' + ' |'.repeat(COLS.length - 1));
  return out.join('\n') + '\n';
}

function insideRepo(file) {
  const rel = path.relative(path.resolve(ROOT), path.resolve(file));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

const minutes = (t) => { const m = /^12\/(2[12]) (\d\d):(\d\d)$/.exec(t); return m ? (+m[1]) * 1440 + (+m[2]) * 60 + (+m[3]) : NaN; };
const personal = (s) => PERSONAL.filter(([re]) => re.test(s)).map(([, n]) => n);

function parseTable(text) {
  const lines = text.split(/\r?\n/).filter((l) => /^\|/.test(l.trim()));
  const rows = lines.map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
  return { head: rows[0] || [], body: rows.slice(1).filter((r) => !r.every((c) => /^-+$/.test(c))) };
}

function check(text) {
  const { head, body } = parseTable(text);
  const problems = [];
  const notes = [];
  if (head.join('|') !== COLS.join('|')) problems.push('머리줄이 기록표와 다름: ' + head.join(' | '));
  let prev = -Infinity;
  const last = {}; const seen = {}; let guessed = 0; let filled = 0;
  for (const r of body) {
    const t = r[0] || '';
    const k = minutes(t);
    if (Number.isNaN(k)) { problems.push('시각 형식: ' + t); continue; }
    if (k <= prev) problems.push('시각 순서: ' + t);
    prev = k;
    if (r.length !== COLS.length) { problems.push(t + ': 칸 수 ' + r.length + ' (기대 ' + COLS.length + ')'); continue; }
    let any = false;
    METRICS.forEach((c, i) => {
      const v = r[i + 1];
      if (v === '' || v === '—') return;
      const m = /^(\d+)( ?\(추정\))?$/.exec(v);
      if (!m) { problems.push(t + ' ' + c + ': 숫자만(쉼표·단위·글 없이), 못 보면 —, 짐작이면 숫자 뒤 (추정): "' + v + '"'); return; }
      any = true;
      if (m[2]) { guessed++; return; }
      const n = +m[1];
      if (seen[c] !== undefined && n < seen[c]) problems.push(t + ' ' + c + ': 누적 숫자가 줄었음 ' + seen[c] + ' → ' + n);
      seen[c] = n; last[c] = n;
    });
    const buy = last['가입(Pro 구매)'], tries = last['Pro 전환 시도'];
    if (buy !== undefined && tries !== undefined && buy > tries) problems.push(t + ': Pro 구매 ' + buy + '건이 전환 시도 ' + tries + '건보다 많음');
    const s = r[7];
    if (s && s !== '—') {
      const m = /^(PASS|FAIL) (\d+)\/(\d+)$/.exec(s);
      if (!m) problems.push(t + ' 스모크: `node tools/launch_smoke.js --live` 마지막 줄 그대로(PASS 15/15 등): "' + s + '"');
      else { any = true; if (m[1] === 'FAIL') notes.push(t + ' 스모크 ' + s + ' → 당일 체크리스트 4번, 검토 대기'); }
    }
    const p = personal(r[8] || '');
    if (p.length) problems.push(t + ' 메모: 적지 않는 것(' + p.join(', ') + ')');
    if (any) filled++;
  }
  const missing = TIMES.filter((t) => !body.some((r) => r[0] === t));
  if (missing.length) problems.push('빠진 시각: ' + missing.join(', '));
  const lastRow = body.slice().reverse().find((r) => r.slice(1, 8).some((c) => c && c !== '—'));
  const board = lastRow
    ? '24시간 지표(' + lastRow[0] + ' 기준, 숫자만): ' + METRICS.map((c, i) => c + ' ' + (lastRow[i + 1] || '—')).join(' · ') + ' · 스모크 ' + (lastRow[7] || '—')
    : '24시간 지표: 아직 채운 줄 없음';
  return { ok: problems.length === 0, problems, notes, filledRows: filled, guessed, board };
}

function loadSite() {
  const ctx = { console, URLSearchParams };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['allergens.js', 'extract.js', 'pricing.js', 'i18n.js', 'i18n-terms.js', 'i18n-quick.js', 'quick-check.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/js', f), 'utf8'), ctx, { filename: f });
  }
  return ctx.AL;
}

function proFacts(AL) {
  const app = fs.readFileSync(path.join(ROOT, 'assets/js/app.js'), 'utf8');
  const lim = (plan) => { const m = app.match(new RegExp("'" + plan + "':\\s*\\{\\s*materials:\\s*(\\d+),\\s*products:\\s*(\\d+)")); return { materials: +m[1], products: +m[2] }; };
  const refund = Number(fs.readFileSync(path.join(ROOT, 'refund.html'), 'utf8').match(/(\d+)\s+days to ask for a refund/)[1]);
  const P = AL.Pricing;
  return { free: lim('free'), pro: lim('pro'), monthly: P.PRO_MONTHLY, annual: P.PRO_ANNUAL, refundDays: refund, gumroadLink: Boolean(P.GUMROAD_PRO) };
}

function lastRc() {
  const d = fs.readFileSync(path.join(ROOT, 'tools/post-launch-72h.md'), 'utf8');
  const s = d.slice(d.indexOf('## 6.'), d.indexOf('## 7.'));
  return Math.max(0, ...Array.from(s.matchAll(/^\| RC-(\d\d)[a-z]? \|/gm), (m) => +m[1]));
}

function triage(text) {
  const AL = loadSite();
  const eu = new Set(AL.QuickCheck.check('milk').eu.map((x) => x.id));
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const head = (lines.shift() || '').split('\t').map((c) => c.trim());
  const WANT = ['받은 시각', '출처', '분류', '문장', '알레르겐 id', '기대'];
  const problems = [];
  if (head.join('|') !== WANT.join('|')) problems.push('머리줄(탭 구분): ' + WANT.join(' / '));
  const counts = {}; for (const c of Object.keys(CLASSES)) counts[c] = 0;
  const rc = []; const notRepro = []; const dup = {}; const seenKey = new Map();
  let n = lastRc();
  lines.forEach((l, i) => {
    const r = l.split('\t').map((c) => c.trim());
    const at = '줄 ' + (i + 2);
    const [time, src, cls, sentence, id, exp] = r;
    if (!(cls in CLASSES)) { problems.push(at + ': 분류 "' + cls + '" 는 6분류(' + Object.keys(CLASSES).join('·') + ')가 아님'); return; }
    const p = personal(sentence || '').concat(personal(src || ''));
    if (p.length) { problems.push(at + ': 이름·연락처를 지우고 다시(' + p.join(', ') + ')'); return; }
    counts[cls]++;
    if (!cls.startsWith('오판')) return;
    if (!sentence || sentence.includes('|')) { problems.push(at + ': 문장이 비었거나 표를 깨는 | 가 있음'); return; }
    if (!eu.has(id)) { problems.push(at + ': 알레르겐 id "' + id + '" 는 assets/js/allergens.js 에 없음'); return; }
    if (!(exp in EXPECT)) { problems.push(at + ': 기대는 C·M·— 중 하나'); return; }
    const key = sentence + '\u0000' + id;
    if (seenKey.has(key)) { dup[seenKey.get(key)] = (dup[seenKey.get(key)] || 1) + 1; return; }
    const got = AL.QuickCheck.check(sentence).eu.find((x) => x.id === id).status;
    if (got === EXPECT[exp]) { seenKey.set(key, '재현 안 됨 ' + at); notRepro.push({ at, cls, id, exp }); return; }
    n++;
    const rid = 'RC-' + String(n).padStart(2, '0');
    seenKey.set(key, rid);
    rc.push({ id: rid, time: time || '—', src: src || '—', sentence, allergen: id, expect: exp, got: got || '—', status: '고침 대기' });
  });
  const pro = proFacts(AL);
  const next = ['12/22 09:00 `node tools/launch_smoke.js --live` 1회(PASS 15/15)'];
  if (rc.length) next.push(rc[0].id + (rc.length > 1 ? '~' + rc[rc.length - 1].id : '') + ' 을 tools/post-launch-72h.md 6번 표에 옮기고, 고치는 사이트 패치를 다음 번호로 검토 대기');
  if (notRepro.length) next.push('재현 안 됨 ' + notRepro.length + '건은 보드에만(6번 표에 올리지 않음)');
  if (counts['한도']) next.push('한도 ' + counts['한도'] + '건: 5번 정합표 값으로만 답(아래 Pro 값)');
  if (counts['버그']) next.push('버그 ' + counts['버그'] + '건: 당일 체크리스트 4번, 고칠 게 있으면 검토 대기');
  if (counts['요청']) next.push('요청 ' + counts['요청'] + '건: 약속·날짜 없이 다음 패치 후보로 보드에');
  if (counts['질문']) next.push('질문 ' + counts['질문'] + '건: 기존 FAQ 앵커로 답(당일 체크리스트 3번)');
  return { ok: problems.length === 0, problems, counts, branches: CLASSES, rc, duplicates: dup, notReproduced: notRepro.length, pro, next };
}

const read = (f) => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');

function rcRows(rc) {
  return rc.map((r) => '| ' + [r.id, r.time, r.src, r.sentence, r.allergen, r.expect, r.status].join(' | ') + ' |').join('\n');
}

function main(argv) {
  const json = argv.includes('--json');
  const arg = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : undefined; };
  const refuse = (f) => { console.error('거부: ' + f + ' 는 저장소 안이다. 기록 파일은 저장소 밖 임시 폴더에 둔다(tools/launch-24h-log.md 4번).'); return 2; };
  if (argv.includes('--blank')) {
    const out = arg('--out');
    if (out) { if (insideRepo(out)) return refuse(out); fs.writeFileSync(out, blank(), 'utf8'); console.log('wrote ' + out); }
    else process.stdout.write(blank());
    return 0;
  }
  const c = arg('--check');
  if (c) {
    if (insideRepo(c)) return refuse(c);
    const r = check(read(c));
    if (json) console.log(JSON.stringify(r, null, 1));
    else {
      for (const p of r.problems) console.log('PROBLEM ' + p);
      for (const x of r.notes) console.log('NOTE ' + x);
      console.log(r.board);
      console.log((r.ok ? 'OK' : 'FAIL') + ' rows filled ' + r.filledRows + '/' + TIMES.length + ', guessed ' + r.guessed);
    }
    return r.ok ? 0 : 2;
  }
  const t = arg('--triage');
  if (t) {
    if (insideRepo(t)) return refuse(t);
    const r = triage(read(t));
    if (json) console.log(JSON.stringify(r, null, 1));
    else {
      for (const p of r.problems) console.log('PROBLEM ' + p);
      console.log('1) 분류: ' + Object.keys(r.counts).map((k) => k + ' ' + r.counts[k] + '(' + r.branches[k] + ')').join(', '));
      console.log('2) 회귀 후보(6번 표에 붙일 줄, ' + r.rc.length + '개):');
      if (r.rc.length) console.log(rcRows(r.rc));
      for (const k of Object.keys(r.duplicates)) console.log('   같은 문장 다시 옴: ' + k + ' x' + r.duplicates[k] + ' (새 줄 없이 건수만)');
      console.log('   재현 안 됨 ' + r.notReproduced + '건');
      const p = r.pro;
      console.log('3) Pro 안내(코드 값): Free ' + p.free.products + ' product·' + p.free.materials + ' materials, Pro ' + p.pro.products + ' products·' + p.pro.materials + ' materials, $' + p.monthly + '/month·$' + p.annual + '/year, ' + p.refundDays + '-day refund, Gumroad 링크 ' + (p.gumroadLink ? '하나' : '없음'));
      console.log('4) 다음 날 할 일:');
      r.next.forEach((x, i) => console.log('   ' + (i + 1) + '. ' + x));
      console.log(r.ok ? 'OK' : 'FAIL');
    }
    return r.ok ? 0 : 2;
  }
  console.error('usage: node tools/launch_log.js --blank [--out <file>] | --check <file> | --triage <file.tsv> [--json]');
  return 2;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { blank, check, triage, insideRepo, TIMES, COLS, CLASSES, main };
