/*
 * AllergenLedger — three label review cases and a before / after comparison on the landing (0014).
 *
 * Each case is a supplier spec and the label statement that was printed from it. The "After" panel is not
 * typed by hand: review() runs the spec through the app's own engine (AL.Extract), confirms each allergen
 * it finds as written and every other allergen as none (in the app the user confirms each one), rolls the
 * record up with AL.Matrix.rollup and audits the label statement with AL.Matrix.audit, for the FDA Big 9,
 * the EU 14, or both. The tests pin the result, so the page and the engine cannot drift apart.
 *
 * "Run this spec in the quick check" fills the Quick Check box with the case text (in the page language)
 * and runs it. Nothing is stored and nothing leaves the browser.
 *
 * Text comes from i18n-cases.js (EN / ES / FR). The language follows the Quick Check switch.
 */
(function (root) {
  'use strict';
  var NS = root.AL || (root.AL = {});

  /* supplier spec + the label statement printed from it, per language; markets = which list(s) the label must pass */
  var CASES = [
    {
      id: 'us-sesame', markets: ['us'],
      spec: {
        en: 'Seeded crackers. Ingredients: whole wheat flour, seed mix (sunflower seeds, sesame seeds, flaxseed), butter (milk), soy lecithin, salt.',
        es: 'Crackers de semillas. Ingredientes: harina de trigo integral, mezcla de semillas (pipas de girasol, semillas de sésamo, linaza), mantequilla, lecitina de soja, sal.',
        fr: 'Crackers aux graines. Ingrédients : farine de blé complet, mélange de graines (graines de tournesol, graines de sésame, lin), beurre, lécithine de soja, sel.'
      },
      label: { en: 'Contains: wheat, milk, soy.', es: 'Contiene: trigo, leche, soja.', fr: 'Contient : blé, lait, soja.' }
    },
    {
      id: 'eu-annex2', markets: ['eu'],
      spec: {
        en: 'Teriyaki glaze. Ingredients: soy sauce (water, soybeans, wheat, salt), sugar, rice wine, wine vinegar (contains sulphites), mustard flour, celery powder, garlic.',
        es: 'Glaseado teriyaki. Ingredientes: salsa de soja (agua, soja, trigo, sal), azúcar, vino de arroz, vinagre de vino (contiene sulfitos), harina de mostaza, apio en polvo, ajo.',
        fr: 'Glaçage teriyaki. Ingrédients : sauce soja (eau, soja, blé, sel), sucre, vin de riz, vinaigre de vin (contient des sulfites), farine de moutarde, céleri en poudre, ail.'
      },
      label: { en: 'Contains: soy, wheat.', es: 'Contiene: soja, trigo.', fr: 'Contient : soja, blé.' }
    },
    {
      id: 'export-two-markets', markets: ['us', 'eu'],
      spec: {
        en: 'Seafood snack. Ingredients: tapioca starch, shrimp 18%, squid 6%, palm oil, sugar, salt. Made in a facility that also processes peanuts and almonds.',
        es: 'Snack de marisco. Ingredientes: almidón de tapioca, gamba 18 %, calamar 6 %, aceite de palma, azúcar, sal. Elaborado en una planta que también procesa cacahuetes y almendras.',
        fr: 'Snack de la mer. Ingrédients : amidon de tapioca, crevette 18 %, calmar 6 %, huile de palme, sucre, sel. Fabriqué dans un atelier qui utilise arachides et amandes.'
      },
      label: { en: 'Contains: shrimp.', es: 'Contiene: gamba.', fr: 'Contient : crevette.' }
    }
  ];

  function I() { return NS.I18n || null; }
  function Q() { return NS.QuickCheck || null; }

  function langOf(l) {
    var i = I();
    l = String(l || '').toLowerCase();
    var langs = i ? i.LANGS : ['en', 'es', 'fr'];
    return langs.indexOf(l) !== -1 ? l : 'en';
  }

  function t(key, vars, l) {
    var i = I();
    return i ? i.t(key, vars, langOf(l)) : key;
  }

  function byId(id) {
    for (var k = 0; k < CASES.length; k++) if (CASES[k].id === id) return CASES[k];
    return null;
  }

  function textOf(c, part, l) {
    var set = c[part] || {};
    return set[langOf(l)] || set.en || '';
  }

  function allergenName(id, market, l) {
    var q = Q();
    if (q && q.allergenName) return q.allergenName(id, market, l);
    return NS.Allergens ? NS.Allergens.displayName(id, market) : id;
  }

  /*
   * review(caseId, lang, today) → {
   *   id, spec, label, hits: { allergenId: 'C'|'M' }, declared: { allergenId: 'C'|'M' },
   *   markets: { us?: { findings: [{ kind, severity, allergenId }], counts, verdict }, eu?: {...} }
   * }
   */
  function review(caseId, lang, today) {
    var c = byId(caseId);
    var A = NS.Allergens, X = NS.Extract, M = NS.Matrix;
    if (!c) return null;
    if (!A || !X || !M) throw new Error('The cases need allergens.js, extract.js and matrix.js');
    today = today || M.todayISO();
    var spec = textOf(c, 'spec', lang), label = textOf(c, 'label', lang);
    var res = X.extract(spec);
    var hits = {};
    Object.keys(res.hits).forEach(function (id) { hits[id] = res.hits[id].status; });
    var declared = X.parseLabel(label).declared;
    var states = {};
    A.allIds.forEach(function (id) { states[id] = hits[id] || 'N'; }); /* confirmed record: found as written, the rest none */
    /* spec dated today: the case is about the label, so no stale-spec finding */
    var material = { id: 'case_' + c.id, name: c.id, allergenStates: states, specDate: today };
    var product = { id: 'prd_' + c.id, name: c.id, materials: [{ materialId: material.id }], labelStates: declared };
    var materialsById = {};
    materialsById[material.id] = material;
    var out = { id: c.id, spec: spec, label: label, hits: hits, declared: declared, markets: {} };
    c.markets.forEach(function (mk) {
      var ids = A.idsForPreset(mk);
      var rep = M.audit({
        product: product, computed: M.rollup(product, materialsById, ids), labelStates: declared,
        materialsById: materialsById, allergenIds: ids, preset: mk, today: today
      });
      out.markets[mk] = {
        findings: rep.findings.filter(function (f) { return !!f.allergenId; }).map(function (f) {
          return { kind: f.kind, severity: f.severity, allergenId: f.allergenId };
        }),
        counts: rep.counts, verdict: rep.verdict
      };
    });
    return out;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  var SEV_CHIP = { critical: 'c-c', high: 'c-m', medium: 'c-q', low: 'c-n' };

  /* the "After" panel of one case: one list per market, each finding in the page language */
  function afterHtml(r, l) {
    if (!r) return '';
    var keys = Object.keys(r.markets);
    return keys.map(function (mk) {
      var m = r.markets[mk];
      var head = keys.length > 1 ? '<h5>' + esc(t('cs.after.' + mk, null, l)) + '</h5>' : '';
      var items = m.findings.length ? m.findings.map(function (f) {
        return '<li data-kind="' + esc(f.kind) + '" data-allergen="' + esc(f.allergenId) + '" data-severity="' + esc(f.severity) + '">' +
          '<span class="chip ' + (SEV_CHIP[f.severity] || 'c-q') + '">' + esc(t('cs.sev.' + f.severity, null, l)) + '</span> ' +
          esc(t('cs.f.' + f.kind, { name: allergenName(f.allergenId, mk, l) }, l)) + '</li>';
      }).join('') : '<li data-kind="clear"><span class="chip c-n">OK</span> ' + esc(t('cs.f.clear', null, l)) + '</li>';
      return '<div class="cs-market" data-market="' + mk + '" data-verdict="' + esc(m.verdict) + '">' + head +
        '<ul class="cs-findings">' + items + '</ul></div>';
    }).join('');
  }

  /* ---------------- landing page section ---------------- */
  function mount(sec) {
    var doc = root.document;
    if (!sec || !doc) return null;
    var q = Q();
    var state = { lang: q && q.pageLang ? q.pageLang() : 'en' };

    function paint() {
      var l = state.lang;
      var vars = { monthly: NS.Pricing ? NS.Pricing.PRO_MONTHLY : 19, annual: NS.Pricing ? NS.Pricing.PRO_ANNUAL : 149 };
      Array.prototype.forEach.call(sec.querySelectorAll('[data-cs-t]'), function (n) {
        n.textContent = t(n.getAttribute('data-cs-t'), vars, l);
      });
      Array.prototype.forEach.call(sec.querySelectorAll('[data-cs-case]'), function (card) {
        var c = byId(card.getAttribute('data-cs-case'));
        if (!c) return;
        var sp = card.querySelector('[data-cs-spec]'), lb = card.querySelector('[data-cs-label]'), af = card.querySelector('[data-cs-after]');
        if (sp) sp.textContent = textOf(c, 'spec', l);
        if (lb) lb.textContent = textOf(c, 'label', l);
        if (af) af.innerHTML = afterHtml(review(c.id, l), l);
      });
      var lg = sec.querySelector('[data-cs-langs]');
      if (lg) lg.setAttribute('aria-label', t('cs.langLabel', null, l));
      Array.prototype.forEach.call(sec.querySelectorAll('[data-cs-lang]'), function (b) {
        var on = b.getAttribute('data-cs-lang') === l;
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.classList.toggle('on', on);
      });
      sec.setAttribute('lang', l);
    }

    function setLang(l) {
      state.lang = langOf(l);
      paint();
    }

    function qcBox() { return doc.querySelector('[data-quick-check]'); }

    /* the Quick Check switch drives the cases too, and the cases' own switch drives the Quick Check */
    doc.addEventListener('click', function (e) {
      var qb = e.target.closest && e.target.closest('[data-qc-lang]');
      if (qb) setLang(qb.getAttribute('data-qc-lang'));
    });

    sec.addEventListener('click', function (e) {
      var lb = e.target.closest('[data-cs-lang]');
      if (lb) {
        e.preventDefault();
        var l = langOf(lb.getAttribute('data-cs-lang'));
        var box = qcBox(), qbtn = box && box.querySelector('[data-qc-lang="' + l + '"]');
        if (qbtn) qbtn.click(); else setLang(l);
        return;
      }
      var run = e.target.closest('[data-cs-run]');
      if (run) {
        e.preventDefault();
        var c = byId(run.getAttribute('data-cs-run'));
        var box2 = qcBox(), input = box2 && box2.querySelector('[data-qc-input]');
        var panel = Q() && Q().panel;
        if (!c || !input || !panel) return;
        input.value = textOf(c, 'spec', state.lang);
        panel.state.example = null;
        panel.run();
        if (box2.scrollIntoView) box2.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    paint();
    return { state: state, paint: paint, setLang: setLang };
  }

  NS.Cases = { CASES: CASES, review: review, afterHtml: afterHtml, textOf: textOf, mount: mount };

  if (root.document && root.document.querySelector) {
    var start = function () { var s = root.document.querySelector('[data-cases]'); if (s) NS.Cases.section = mount(s); };
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start);
    else start();
  }
})(typeof window !== 'undefined' ? window : globalThis);
