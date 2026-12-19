/*
 * AllergenLedger — Quick Check (0011): a ten-second, no-sign-up allergen check on the landing page.
 *
 * Paste an ingredient list or allergen statement (or press an example) and see, for the FDA Big 9
 * and the EU 14, what the text says: contains, may contain, or not mentioned. It uses the same
 * rule-based extraction engine as the app (AL.Extract), runs in this browser, and sends nothing.
 *
 * Rules of the house, same as the app:
 *   - "not mentioned" is never "free from"; a free-from claim is shown as a claim to confirm
 *   - every hit keeps the sentence it came from
 *   - nothing leaves the browser: "Save this check in the app" hands the pasted text to app.html in
 *     sessionStorage (this tab only, removed as soon as the app reads it); never in the address
 *
 * Text comes from i18n-quick.js (EN / ES / FR). English is the fallback.
 *
 * 0016 (Product Hunt first visit, ten seconds to value):
 *   - a fourth one-click example, "line": one real label printed in English, Spanish and French, with
 *     several allergens in the ingredients and a shared production line ("made on a line that also
 *     processes …"), the case visitors ask about most
 *   - the evidence block quotes each sentence once and names what it supports, so a long or
 *     multilingual label still shows the May contain line instead of three copies of the ingredients
 *   - a may-contain note explains that a shared line or precautionary statement is cross-contact,
 *     never an ingredient, and is never turned into Contains
 *   - a link can open the check already run on an example (?qc=cookie|sauce|snack|line): only the
 *     example id is ever in the address, never the visitor's text
 *   - after a click the result is scrolled into view when it starts below the screen (phones)
 *
 * 0017 (launch day): ?qc= survives parameters other sites glue on ("?qc=line?ref=producthunt",
 *   "?qc=LINE&ref=producthunt"); still only a known example id is ever used
 */
(function (root) {
  'use strict';
  var NS = root.AL || (root.AL = {});

  var MAX_CHARS = 20000;
  var HANDOFF_KEY = 'allergenledger.quickcheck';
  var EU_ONLY = ['lupin', 'molluscs', 'mustard', 'sulphites', 'celery'];

  /* 0016: one granola bar label as it is printed for export, in three languages; the visitor's
     language comes first. Several allergens in the ingredients, peanuts and mustard from a shared line. */
  var LINE = {
    en: 'EN — Granola bar. Ingredients: rolled oats, wheat flakes, honey, almonds, milk chocolate (sugar, cocoa butter, whole milk powder, soy lecithin), sesame seeds. Made on a line that also processes peanuts and mustard.',
    es: 'ES — Barrita de granola. Ingredientes: copos de avena, copos de trigo, miel, almendras, chocolate con leche (azúcar, manteca de cacao, leche entera en polvo, lecitina de soja), semillas de sésamo. Elaborado en una línea que también procesa cacahuetes y mostaza.',
    fr: 'FR — Barre granola. Ingrédients : flocons d\'avoine, flocons de blé, miel, amandes, chocolat au lait (sucre, beurre de cacao, lait entier en poudre, lécithine de soja), graines de sésame. Fabriqué sur une ligne qui utilise aussi des arachides et de la moutarde.'
  };
  var EXAMPLE_IDS = ['cookie', 'sauce', 'snack', 'line'];
  var MAX_QUOTES = 4;

  /* one-click examples, written in each language so the parser is shown on real wording */
  var EXAMPLES = {
    en: {
      cookie: 'Ingredients: wheat flour, butter (milk), sugar, chocolate chips (sugar, cocoa mass, soy lecithin), free-range egg, salt. Allergens: contains wheat, milk, egg and soy. May contain peanuts and tree nuts.',
      sauce: 'Teriyaki sauce. Ingredients: water, soy sauce (soybeans, wheat, salt), sugar, rice vinegar, garlic, sesame oil. Produced in a facility that also handles mustard and celery.',
      snack: 'Seafood crackers. Ingredients: tapioca starch, shrimp (crustaceans) 18%, palm oil, sugar, salt. Free from gluten.',
      line: LINE.en + '\n' + LINE.es + '\n' + LINE.fr
    },
    es: {
      cookie: 'Ingredientes: harina de trigo, mantequilla, azúcar, chocolate (azúcar, cacao, lecitina de soja), huevo, sal. Puede contener cacahuete y avellana.',
      sauce: 'Salsa teriyaki. Ingredientes: agua, salsa de soja (soja, trigo, sal), azúcar, vinagre de arroz, ajo, aceite de sésamo. Puede contener trazas de mostaza.',
      snack: 'Galletas de marisco. Ingredientes: almidón de tapioca, gamba 18 %, aceite de palma, azúcar, sal. No contiene gluten.',
      line: LINE.es + '\n' + LINE.en + '\n' + LINE.fr
    },
    fr: {
      cookie: 'Ingrédients : farine de blé, beurre, sucre, chocolat (sucre, cacao, lécithine de soja), œuf, sel. Peut contenir arachide et noisette.',
      sauce: 'Sauce teriyaki. Ingrédients : eau, sauce soja (soja, blé, sel), sucre, vinaigre de riz, ail, huile de sésame. Peut contenir des traces de moutarde.',
      snack: 'Crackers de la mer. Ingrédients : amidon de tapioca, crevette 18 %, huile de palme, sucre, sel. Ne contient pas de gluten.',
      line: LINE.fr + '\n' + LINE.en + '\n' + LINE.es
    }
  };

  function I() { return NS.I18n || null; }
  function A() { return NS.Allergens || null; }
  function X() { return NS.Extract || null; }

  function langOf(l) {
    var i = I();
    l = String(l || '').toLowerCase();
    if (i) return i.LANGS.indexOf(l) !== -1 ? l : i.DEFAULT;
    return ['en', 'es', 'fr'].indexOf(l) !== -1 ? l : 'en';
  }

  function t(key, vars, l) {
    var i = I();
    if (!i) return key;
    return i.t(key, vars, langOf(l));
  }

  function example(id, l) {
    var set = EXAMPLES[langOf(l)] || EXAMPLES.en;
    return set[id] || EXAMPLES.en[id] || '';
  }

  /* name of an allergen in a list: the US name on the Big 9, the Annex II name on the EU 14 */
  function allergenName(id, list, l) {
    var key = (list === 'us' ? 'allergen.us.' : 'allergen.') + id;
    var i = I();
    if (i && i.has(key, langOf(l))) return i.t(key, null, langOf(l));
    if (i && list === 'us' && i.has('allergen.' + id, langOf(l))) return i.t('allergen.' + id, null, langOf(l));
    var a = A();
    return a ? a.displayName(id, list === 'us' ? 'us' : 'eu') : id;
  }

  /*
   * check(text) → {
   *   empty, truncated, chars,
   *   us: [{ id, status: 'C'|'M'|'', evidence: [{ text, kind }] }]   FDA Big 9, in the order of the US list
   *   eu: [...]                                                       EU 14, in the order of Annex II
   *   counts: { us: { C, M, found }, eu: { C, M, found } },
   *   euOnly: [ids found that are on the EU 14 but not the US 9],
   *   freeFrom: [ids the text claims to be free from — a claim to confirm, never "none"],
   *   verdict: 'contains' | 'may' | 'none' | 'empty'
   * }
   */
  function check(text) {
    var a = A(), x = X();
    var raw = String(text == null ? '' : text);
    var truncated = raw.length > MAX_CHARS;
    if (truncated) raw = raw.slice(0, MAX_CHARS);
    var out = {
      empty: !raw.trim(), truncated: truncated, chars: raw.length,
      us: [], eu: [], counts: { us: { C: 0, M: 0, found: 0 }, eu: { C: 0, M: 0, found: 0 } },
      euOnly: [], freeFrom: [], verdict: 'empty'
    };
    if (!a || !x) throw new Error('Quick Check needs allergens.js and extract.js');
    var res = out.empty ? { hits: {}, freeFrom: [] } : x.extract(raw);
    var row = function (id) {
      var h = res.hits[id];
      return { id: id, status: h ? h.status : '', evidence: h ? h.evidence.slice(0, 3).map(function (e) { return { text: e.text, kind: e.kind }; }) : [] };
    };
    out.us = a.PRESETS.us.ids.map(row);
    out.eu = a.PRESETS.eu.ids.map(row);
    ['us', 'eu'].forEach(function (k) {
      out[k].forEach(function (r) { if (r.status) { out.counts[k][r.status]++; out.counts[k].found++; } });
    });
    out.euOnly = out.eu.filter(function (r) { return r.status && EU_ONLY.indexOf(r.id) !== -1; }).map(function (r) { return r.id; });
    var seen = {};
    out.freeFrom = (res.freeFrom || []).map(function (f) { return f.allergenId; }).filter(function (id) {
      if (!id || seen[id] || res.hits[id]) return false;
      seen[id] = true;
      return true;
    });
    if (!out.empty) {
      var anyC = out.eu.some(function (r) { return r.status === 'C'; });
      var anyM = out.eu.some(function (r) { return r.status === 'M'; });
      out.verdict = anyC ? 'contains' : (anyM ? 'may' : 'none');
    }
    return out;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function names(rows, status, list, l) {
    return rows.filter(function (r) { return r.status === status; }).map(function (r) { return allergenName(r.id, list, l); });
  }

  function joinList(arr, l) {
    if (arr.length <= 1) return arr.join('');
    return arr.slice(0, -1).join(', ') + ' ' + t('qc.and', null, l) + ' ' + arr[arr.length - 1];
  }

  /* the one-sentence answer above the two lists */
  function verdictText(r, l) {
    if (r.verdict === 'empty') return t('qc.v.empty', null, l);
    if (r.verdict === 'none') return t('qc.v.none', null, l);
    var vars = { us: r.counts.us.found, eu: r.counts.eu.found };
    var parts = [t('qc.v.found', vars, l)];
    var c = names(r.eu, 'C', 'eu', l), m = names(r.eu, 'M', 'eu', l);
    if (c.length) parts.push(t('qc.v.contains', { list: joinList(c, l) }, l));
    if (m.length) parts.push(t('qc.v.may', { list: joinList(m, l) }, l));
    return parts.join(' ');
  }

  function listHtml(rows, list, l) {
    return '<ul class="qc-list">' + rows.map(function (r) {
      var cls = r.status === 'C' ? 'c-c' : (r.status === 'M' ? 'c-m' : 'c-q');
      var word = r.status ? t('qc.s.' + r.status, null, l) : t('qc.s.none', null, l);
      return '<li class="qc-item' + (r.status ? ' hit' : '') + '" data-allergen="' + esc(r.id) + '" data-status="' + (r.status || '-') + '">' +
        '<span class="qc-name">' + esc(allergenName(r.id, list, l)) + '</span> <span class="chip ' + cls + '">' + esc(word) + '</span></li>';
    }).join('') + '</ul>';
  }

  /*
   * quotes(r) → [{ text, kind: 'contains'|'may', ids: [EU 14 ids it supports] }]
   * Each sentence once (a multilingual label repeats the same facts), in the order first met on the
   * EU 14 list; at most MAX_QUOTES, and May contain sentences keep up to two places so the shared-line
   * statement is always quoted next to the ingredients.
   */
  function quotes(r) {
    var by = {}, order = [];
    r.eu.forEach(function (row) {
      if (!row.status) return;
      row.evidence.forEach(function (e) {
        var kind = e.kind === 'may' ? 'may' : 'contains';
        var key = kind + '|' + e.text;
        if (!by[key]) { by[key] = { text: e.text, kind: kind, ids: [] }; order.push(key); }
        if (by[key].ids.indexOf(row.id) === -1) by[key].ids.push(row.id);
      });
    });
    var all = order.map(function (k) { return by[k]; });
    var may = all.filter(function (q) { return q.kind === 'may'; });
    var con = all.filter(function (q) { return q.kind !== 'may'; });
    var keepMay = Math.min(may.length, 2, MAX_QUOTES);
    var keepCon = Math.min(con.length, MAX_QUOTES - keepMay);
    keepMay = Math.min(may.length, MAX_QUOTES - keepCon);
    return con.slice(0, keepCon).concat(may.slice(0, keepMay));
  }

  /* result panel: verdict, FDA Big 9, EU 14, evidence, notes, and the next step (app / Pro) */
  function renderHtml(r, l, links) {
    links = links || {};
    if (r.verdict === 'empty') return '<p class="qc-verdict" data-verdict="empty">' + esc(verdictText(r, l)) + '</p>';
    var ev = quotes(r).map(function (q) {
      var s = q.kind === 'may' ? 'M' : 'C';
      return '<li data-kind="' + q.kind + '">“' + esc(q.text) + '” <span class="qc-ev-for"><b>' + esc(t('qc.s.' + s, null, l)) + ':</b> ' +
        esc(joinList(q.ids.map(function (id) { return allergenName(id, 'eu', l); }), l)) + '</span></li>';
    });
    var notes = [];
    if (r.counts.eu.M) notes.push(t('qc.n.may', null, l));
    if (r.euOnly.length) notes.push(t('qc.n.euOnly', { list: joinList(r.euOnly.map(function (id) { return allergenName(id, 'eu', l); }), l) }, l));
    if (r.freeFrom.length) notes.push(t('qc.n.freeFrom', { list: joinList(r.freeFrom.map(function (id) { return allergenName(id, 'eu', l); }), l) }, l));
    if (r.truncated) notes.push(t('qc.n.truncated', { n: MAX_CHARS }, l));
    notes.push(t('qc.n.blank', null, l));
    var vars = { monthly: NS.Pricing ? NS.Pricing.PRO_MONTHLY : 19 };
    return '<p class="qc-verdict" data-verdict="' + r.verdict + '" role="status">' + esc(verdictText(r, l)) + '</p>' +
      '<div class="qc-lists">' +
      '<div class="qc-col" data-list="us"><h3>' + esc(t('qc.us', { n: r.counts.us.found }, l)) + '</h3>' + listHtml(r.us, 'us', l) + '</div>' +
      '<div class="qc-col" data-list="eu"><h3>' + esc(t('qc.eu', { n: r.counts.eu.found }, l)) + '</h3>' + listHtml(r.eu, 'eu', l) + '</div>' +
      '</div>' +
      (ev.length ? '<div class="qc-evidence"><h4>' + esc(t('qc.evidence', null, l)) + '</h4><ul>' + ev.join('') + '</ul></div>' : '') +
      '<ul class="qc-notes">' + notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' +
      '<div class="qc-next" data-qc-next>' +
      '<p><b>' + esc(t('qc.next.h', null, l)) + '</b> ' + esc(t('qc.next.p', vars, l)) + '</p>' +
      '<div class="qc-next-cta">' +
      '<a class="btn btn-primary" data-qc-save href="' + esc(links.app || 'app.html?quick=1') + '">' + esc(t('qc.next.save', null, l)) + '</a>' +
      '<a class="btn" data-qc-pro href="' + esc(links.pro || '#pricing') + '">' + esc(t('qc.next.pro', vars, l)) + '</a>' +
      '</div>' +
      '<p class="small muted qc-next-fine">' + esc(t('qc.next.fine', vars, l)) + '</p>' +
      '</div>';
  }

  /* hand the pasted text to app.html (same tab, sessionStorage only) and read it back once */
  function handoff(storage, text) {
    var s = String(text == null ? '' : text).slice(0, MAX_CHARS);
    if (!storage || !s.trim()) return false;
    try { storage.setItem(HANDOFF_KEY, s); return true; } catch (e) { return false; }
  }

  function take(storage) {
    if (!storage) return null;
    var s = null;
    try { s = storage.getItem(HANDOFF_KEY); storage.removeItem(HANDOFF_KEY); } catch (e) { return null; }
    return s && s.trim() ? String(s).slice(0, MAX_CHARS) : null;
  }

  /* ---------------- landing page panel ---------------- */
  function pageLang() {
    var i = I();
    if (!i) return 'en';
    var q = i.queryLang ? i.queryLang(root.location ? root.location.search : '') : null;
    var saved = null;
    try { saved = root.localStorage && root.localStorage.getItem(i.STORE_KEY); } catch (e) { saved = null; }
    return q || (i.LANGS.indexOf(saved) !== -1 ? saved : i.DEFAULT);
  }

  /* ?qc=<example id> on the landing: open the check already run on that example (never free text) */
  function linkedExample(search) {
    var v = null;
    var s = String(search || '').replace(/^\?/, '').replace(/\?/g, '&'); /* 0017: "?qc=line?ref=producthunt" */
    try { v = new URLSearchParams(s).get('qc'); } catch (e) { v = null; }
    v = String(v || '').split(/[?#&/]/)[0].trim().toLowerCase();
    return EXAMPLE_IDS.indexOf(v) !== -1 ? v : null;
  }

  function mount(box) {
    var doc = root.document;
    if (!box || !doc) return null;
    var state = { lang: pageLang(), last: null, example: null };
    var $ = function (s) { return box.querySelector(s); };
    var input = $('[data-qc-input]'), out = $('[data-qc-result]');
    if (!input || !out) return null;

    var withLang = function (href) { var i = I(); return i && i.withLang ? i.withLang(href, state.lang) : href; };

    function paintStatic() {
      /* the box, and the hero link to it (outside the box: it gets its own lang attribute) */
      Array.prototype.forEach.call(doc.querySelectorAll('[data-qc-t]'), function (n) {
        n.textContent = t(n.getAttribute('data-qc-t'), null, state.lang);
        if (!box.contains(n)) n.setAttribute('lang', state.lang);
      });
      input.setAttribute('placeholder', t('qc.placeholder', null, state.lang));
      input.setAttribute('aria-label', t('qc.inputLabel', null, state.lang));
      var lg = box.querySelector('[data-qc-langs]');
      if (lg) lg.setAttribute('aria-label', t('qc.langLabel', null, state.lang));
      box.setAttribute('lang', state.lang);
      Array.prototype.forEach.call(box.querySelectorAll('[data-qc-lang]'), function (b) {
        var on = b.getAttribute('data-qc-lang') === state.lang;
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.classList.toggle('on', on);
      });
    }

    function run() {
      state.last = check(input.value);
      out.innerHTML = renderHtml(state.last, state.lang, { app: withLang('app.html?quick=1'), pro: '#pricing' });
      out.hidden = false;
    }

    /* on a phone the result starts below the fold: bring its first line up after a click */
    function reveal() {
      if (!out.getBoundingClientRect || !out.scrollIntoView) return false;
      var h = root.innerHeight || 0, top = out.getBoundingClientRect().top;
      if (!h || top < h - 80) return false;
      var calm = false;
      try { calm = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { calm = false; }
      out.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
      return true;
    }

    function tryExample(id) {
      state.example = id;
      input.value = example(id, state.lang);
      run();
    }

    box.addEventListener('click', function (e) {
      var ex = e.target.closest('[data-qc-example]');
      if (ex) { e.preventDefault(); tryExample(ex.getAttribute('data-qc-example')); reveal(); return; }
      if (e.target.closest('[data-qc-run]')) { e.preventDefault(); run(); reveal(); return; }
      var lb = e.target.closest('[data-qc-lang]');
      if (lb) {
        e.preventDefault();
        var prev = state.lang;
        state.lang = langOf(lb.getAttribute('data-qc-lang'));
        /* an untouched example follows the language; the visitor's own text is never changed */
        if (state.example && input.value === example(state.example, prev)) input.value = example(state.example, state.lang);
        paintStatic();
        if (state.last) run();
        return;
      }
      var save = e.target.closest('[data-qc-save]');
      if (save) {
        var ss = null;
        try { ss = root.sessionStorage; } catch (err) { ss = null; }
        handoff(ss, input.value); /* the link then opens the app in this tab; nothing is sent anywhere */
      }
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); }
    });
    paintStatic();
    var linked = linkedExample(root.location ? root.location.search : '');
    if (linked) tryExample(linked);
    return { state: state, run: run, linked: linked };
  }

  NS.QuickCheck = {
    MAX_CHARS: MAX_CHARS, HANDOFF_KEY: HANDOFF_KEY, EU_ONLY: EU_ONLY, EXAMPLES: EXAMPLES, EXAMPLE_IDS: EXAMPLE_IDS,
    check: check, verdictText: verdictText, renderHtml: renderHtml, allergenName: allergenName, quotes: quotes, linkedExample: linkedExample,
    example: example, handoff: handoff, take: take, mount: mount, pageLang: pageLang
  };

  if (root.document && root.document.querySelector) {
    var start = function () { var b = root.document.querySelector('[data-quick-check]'); if (b) NS.QuickCheck.panel = mount(b); };
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start);
    else start();
  }
})(typeof window !== 'undefined' ? window : globalThis);
