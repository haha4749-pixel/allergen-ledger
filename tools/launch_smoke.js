#!/usr/bin/env node
/*
 * AllergenLedger — launch-day smoke check (0017; 0022 adds the app links: Settings with ?ref glued on, the
 * Gumroad "Welcome to AllergenLedger Pro" link app.html#/settings, and the ES/FR Settings links).
 *
 * Walks the paths a Product Hunt visitor takes on launch day and says PASS / FAIL for each:
 *   arrival link (?qc=line#quick-check, with or without ?ref=producthunt glued on) -> Quick check result,
 *   ?lang=es / ?lang=fr -> the same result in Spanish / French, FAQ anchors -> the entry exists and opens,
 *   "Get Pro" -> #pricing -> the one Gumroad product link, license key -> Settings -> Plan -> Pro,
 *   app.html#/settings (also with ?ref=producthunt behind the route, ?lang=es|fr before the #) -> Settings -> Plan.
 *
 *   node tools/launch_smoke.js                  this folder (no network at all)
 *   node tools/launch_smoke.js --live           https://allergenledger.com/ (GET only; also checks the
 *                                               Gumroad product page answers)
 *   node tools/launch_smoke.js --live <url>     another deployment, e.g. a preview
 *   add --json for machine-readable output
 *
 * Reads pages and scripts only; the scripts run in a sandbox (node:vm) with no browser, no storage and
 * no network. Nothing is posted, nothing is bought, no account is used.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const LIVE_DEFAULT = 'https://allergenledger.com/';
const TRACK = /googletagmanager|gtag\(|plausible\.io|umami\.is|clarity\.ms|fbq\(|sendBeacon|google-analytics|<script src="https?:/i;
const ARRIVALS = ['?qc=line', '?qc=line&ref=producthunt', '?qc=line?ref=producthunt', '?ref=producthunt&qc=LINE', '?lang=es&qc=line', '?lang=fr&qc=line'];
const FAQ_IDS = ['faq-uploads', 'faq-quick-check', 'faq-shared-line', 'faq-languages', 'faq-legal', 'faq-accuracy', 'faq-pro', 'faq-try', 'faq-scanned-pdf', 'faq-storage', 'faq-lists'];
// 0022: the links that must land on Settings -> Plan: the Gumroad Welcome post and help link (app.html#/settings),
// the same with Product Hunt / newsletter parameters glued on behind the route, and the trailing-slash form.
const APP_LINKS = ['#/settings', '#/settings?ref=producthunt', '#/settings&utm_source=gumroad', '#/settings?ref=producthunt&utm_medium=launch', '#/settings/', '#settings'];
const CORE = ['allergens.js', 'extract.js', 'pricing.js', 'i18n.js', 'i18n-firstrun.js', 'i18n-terms.js', 'i18n-quick.js', 'quick-check.js', 'launch-links.js'];

function parseArgs(argv) {
  const o = { live: null, json: false, external: true };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--live') { o.live = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : LIVE_DEFAULT; }
    else if (argv[i] === '--json') o.json = true;
    else if (argv[i] === '--no-external') o.external = false;
  }
  if (o.live && !o.live.endsWith('/')) o.live += '/';
  return o;
}

function source(live) {
  if (!live) return async (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  return async (f) => {
    const r = await fetch(live + f, { method: 'GET', redirect: 'follow', headers: { 'cache-control': 'no-cache' } });
    if (!r.ok) throw new Error(f + ': HTTP ' + r.status);
    return r.text();
  };
}

const attr = (tag, name) => { const m = new RegExp('\\s' + name + '="([^"]*)"').exec(tag); return m ? m[1] : null; };
const tags = (html, re) => [...html.matchAll(re)].map((m) => m[0]);

async function run(opts) {
  const get = source(opts.live);
  const results = [];
  const check = async (name, fn) => {
    try { const note = await fn(); results.push({ name, ok: true, note: note || '' }); }
    catch (e) { results.push({ name, ok: false, note: e && e.message ? e.message : String(e) }); }
  };
  const must = (cond, msg) => { if (!cond) throw new Error(msg); };

  const page = {};
  for (const f of ['index.html', 'app.html', 'help.html']) page[f] = await get(f).catch((e) => { page.error = e; return ''; });
  const js = {};
  for (const f of CORE.concat(['landing.js', 'app.js'])) js[f] = await get('assets/js/' + f).catch(() => '');

  const ctx = { console, URLSearchParams };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  await check('scripts load in a sandbox (' + CORE.length + ' files)', () => {
    for (const f of CORE) { must(js[f], f + ' missing'); vm.runInContext(js[f], ctx, { filename: f }); }
    must(ctx.AL && ctx.AL.QuickCheck && ctx.AL.I18n && ctx.AL.LaunchLinks, 'AL.QuickCheck / I18n / LaunchLinks');
  });
  const AL = ctx.AL || {}, Q = AL.QuickCheck, I = AL.I18n, L = AL.LaunchLinks, P = AL.Pricing;
  const index = page['index.html'];

  await check('landing: Quick check box, input, result and script order', () => {
    must(/<section id="quick-check"/.test(index), '#quick-check section');
    must(/data-qc-input/.test(index) && /data-qc-result/.test(index), 'input and result');
    const s = [...index.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
    const a = s.indexOf('assets/js/quick-check.js'), b = s.indexOf('assets/js/launch-links.js');
    must(a !== -1 && b > a, 'launch-links.js after quick-check.js: ' + s.join(','));
  });

  await check('arrival links open the "line" example (' + ARRIVALS.length + ' variants)', () => {
    for (const a of ARRIVALS) must(Q.linkedExample(a) === 'line', a + ' -> ' + Q.linkedExample(a));
    must(Q.linkedExample('?qc=wheat%20flour') === null && Q.linkedExample('?qc=%3Cscript%3E') === null, 'free text never used');
    const p = L.plan('?qc=line&ref=producthunt', '#quick-check', () => true);
    must(p && p.id === 'quick-check' && !p.scroll, 'clean anchor left to the browser');
    const p2 = L.plan('?qc=line', '#quick-check?ref=producthunt', () => true);
    must(p2 && p2.id === 'quick-check' && p2.scroll, 'glued anchor still reaches the box');
    const p3 = L.plan('?qc=line', '', () => true);
    must(p3 && p3.id === 'quick-check' && p3.scroll, '?qc= alone brings the box up');
  });

  await check('the "line" check reads the same in EN / ES / FR (Contains x5, May contain peanuts + mustard)', () => {
    for (const l of ['en', 'es', 'fr']) {
      const r = Q.check(Q.example('line', l));
      const s = Object.fromEntries(r.eu.map((x) => [x.id, x.status]));
      must(r.verdict === 'contains', l + ' verdict ' + r.verdict);
      for (const k of ['gluten', 'milk', 'tree_nuts', 'soybeans', 'sesame']) must(s[k] === 'C', l + ' ' + k + ' ' + s[k]);
      for (const k of ['peanuts', 'mustard']) must(s[k] === 'M', l + ' ' + k + ' ' + s[k]);
      must(Q.renderHtml(r, l, { app: 'app.html?quick=1', pro: '#pricing' }).indexOf('href="#pricing"') !== -1, l + ' result links to #pricing');
    }
  });

  await check('?lang=es / ?lang=fr (also with ?ref=producthunt glued on)', () => {
    for (const l of ['es', 'fr']) {
      for (const s of ['?lang=' + l, '?lang=' + l + '&ref=producthunt', '?lang=' + l + '?ref=producthunt', '?qc=line?lang=' + l])
        must(I.queryLang(s) === l, s + ' -> ' + I.queryLang(s));
      must(I.t('qc.h', null, l) !== I.t('qc.h', null, 'en'), l + ' Quick check heading translated');
      must(I.t('faq.line.q', null, l) !== I.t('faq.line.q', null, 'en'), l + ' shared-line FAQ translated');
    }
    must(I.queryLang('?lang=xx') === null && I.queryLang('?lang=es-ES') === null, 'unknown languages ignored');
    must(/I\.queryLang/.test(js['landing.js']), 'landing uses the same reader');
  });

  await check('FAQ anchors: ' + FAQ_IDS.length + ' entries, each a <details> with its own id', () => {
    for (const id of FAQ_IDS) {
      const t = tags(index, new RegExp('<details class="faq" id="' + id + '"[^>]*>', 'g'));
      must(t.length === 1, id + ' x' + t.length);
    }
    must(L.anchorOf('#faq-shared-line&utm=x') === 'faq-shared-line', 'glued anchor');
    const p = L.plan('', '#faq-pro', () => true);
    must(p && p.faq, '#faq-pro opens');
  });

  await check('Get Pro: every button goes to #pricing, and #pricing has the one Gumroad link', () => {
    const url = P && P.GUMROAD_PRO;
    must(/^https:\/\/[a-z0-9]+\.gumroad\.com\/l\/allergenledger-pro$/.test(url || ''), 'pricing.js GUMROAD_PRO ' + url);
    const pr = index.slice(index.indexOf('<section id="pricing"'), index.indexOf('</section>', index.indexOf('<section id="pricing"')));
    must(pr.length > 100, '#pricing section');
    const g = tags(index, /<a [^>]*href="https:\/\/[^"]*gumroad\.com\/l\/[^"]*"[^>]*>/g);
    must(g.length >= 1 && g.every((a) => attr(a, 'href') === url), 'landing Gumroad links all ' + url);
    must(g.every((a) => attr(a, 'target') === '_blank' && /noopener/.test(attr(a, 'rel') || '')), 'new tab, noopener');
    must(pr.indexOf(url) !== -1, 'Gumroad link inside #pricing');
    must(tags(index, /<a [^>]*>Get Pro<\/a>|<a [^>]*>See Pro<\/a>/g).every((a) => attr(a, 'href') === '#pricing'), 'Get Pro / See Pro -> #pricing');
    const appLinks = [...js['app.js'].matchAll(/https:\/\/[a-z0-9]+\.gumroad\.com\/l\/[\w-]+/g)].map((m) => m[0]);
    must(appLinks.length >= 1 && appLinks.every((u) => u === url), 'app Gumroad links ' + [...new Set(appLinks)].join(','));
    return url;
  });

  await check('license key: Settings -> Plan accepts a key typed or pasted any way, Enter works', () => {
    const src = js['app.js'];
    const start = src.indexOf('var LIC_ALPHABET'), end = src.indexOf('function maskLicense');
    must(start !== -1 && end > start, 'license functions in app.js');
    const lic = {};
    vm.runInNewContext(src.slice(start, end) + ';out.n=normalizeLicense;out.c=licenseChecksum;out.v=isValidLicense;', { out: lic });
    const body = 'ABCD2345', key = 'ALPRO' + body + lic.c(body);
    const pretty = key.slice(0, 5) + '-' + key.slice(5, 9) + '-' + key.slice(9, 13) + '-' + key.slice(13);
    for (const k of [key, pretty, pretty.toLowerCase(), ' ' + pretty + '\n', pretty.replace(/-/g, ' ')]) must(lic.v(k), 'accepted: ' + JSON.stringify(k.replace(/[A-Z0-9]{4}$/i, '••••')));
    must(!lic.v(pretty.slice(0, -1) + (pretty.slice(-1) === 'A' ? 'B' : 'A')) && !lic.v('') && !lic.v('ALPRO-XXXX-XXXX-XXXX'), 'wrong keys rejected');
    must(/id="license-key"/.test(src) && /data-act="activateLicense"/.test(src), 'field and button');
    must(/e\.target\.id === 'license-key'/.test(src), 'Enter activates');
    must(/r\.name === 'settings'/.test(src), '#/settings route');
    must(/href="app\.html#\/settings"/.test(page['help.html']), 'help links straight to Settings -> Plan');
    must(/Welcome to AllergenLedger Pro/.test(src) && /Welcome to AllergenLedger Pro/.test(page['help.html']), 'same Gumroad post title in app and help');
  });

  await check('app links: Settings -> Plan opens from app.html#/settings with ?ref glued on (' + APP_LINKS.length + ' variants) and ?lang=es|fr before the #', () => {
    const src = js['app.js'];
    const a = src.indexOf('function routeOf('), b = src.indexOf('function parseRoute', a);
    must(a !== -1 && b > a, 'routeOf in app.js (0021)');
    const out = {};
    vm.runInNewContext(src.slice(a, b) + ';out.r = routeOf;', { out });
    for (const h of APP_LINKS) { const r = out.r(h); must(r && r.name === 'settings', h + ' -> ' + JSON.stringify(r)); }
    must(out.r('#/products/prd_1&utm_source=x').id === 'prd_1' && out.r('').name === 'dashboard', 'detail id kept, empty -> dashboard');
    const rend = src.slice(src.indexOf('function render()'), src.indexOf('function updateNav()'));
    must(/r\.name === 'settings'\)\s*\{\s*html = viewSettings\(\)/.test(rend), 'settings route renders the Settings screen');
    must(/parseRoute\(\)\s*\{\s*return routeOf\(location\.hash\)/.test(src), 'the app reads the route through routeOf');
    for (const l of ['es', 'fr']) {
      must(I.queryLang('?lang=' + l) === l && I.queryLang('?lang=' + l + '&ref=producthunt') === l, 'app.html?lang=' + l + ' read');
      must(I.t('plan.card.activate', null, l) !== I.t('plan.card.activate', null, 'en'), l + ' Activate button translated');
      must(/\{post\}/.test(I.t('plan.card.keyHint', null, l)), l + ' key hint names the Gumroad post by its own title');
    }
    must(/\{post\}/.test(I.t('plan.card.keyHint', null, 'en')) && /post: '<b>Welcome to AllergenLedger Pro<\/b>'/.test(src), 'Plan card shows the post title "Welcome to AllergenLedger Pro"');
    must(/href="https:\/\/gumroad\.com\/library"/.test(src), 'Plan card links the Gumroad Library');
  });

  await check('no tracking, no third-party script on landing, app and help', () => {
    for (const f of Object.keys(page)) if (typeof page[f] === 'string') must(!TRACK.test(page[f]), f);
    for (const f of Object.keys(js)) must(!/googletagmanager|gtag\(|sendBeacon|google-analytics|fbq\(/.test(js[f]), f);
  });

  if (opts.live) {
    for (const f of ['robots.txt', 'sitemap.xml', 'tests.html', 'assets/img/og-card.png']) {
      await check('live GET ' + f, async () => { await get(f); });
    }
    if (opts.external && P && P.GUMROAD_PRO) {
      await check('live GET Gumroad product page', async () => {
        const r = await fetch(P.GUMROAD_PRO, { method: 'GET', redirect: 'follow' });
        must(r.ok, 'HTTP ' + r.status);
        return 'HTTP ' + r.status;
      });
    }
  }
  return results;
}

if (require.main === module) {
  const opts = parseArgs(process.argv.slice(2));
  run(opts).then((results) => {
    const failed = results.filter((r) => !r.ok);
    if (opts.json) {
      console.log(JSON.stringify({ target: opts.live || 'local', total: results.length, passed: results.length - failed.length, failed: failed.length, results }, null, 1));
    } else {
      console.log('AllergenLedger launch smoke — ' + (opts.live || 'local folder'));
      for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.note ? '  (' + r.note + ')' : ''));
      console.log((failed.length ? 'FAIL ' : 'PASS ') + (results.length - failed.length) + '/' + results.length);
    }
    process.exitCode = failed.length ? 1 : 0;
  }).catch((e) => { console.error(e); process.exitCode = 2; });
}

module.exports = { run, parseArgs, ARRIVALS, FAQ_IDS, APP_LINKS };
