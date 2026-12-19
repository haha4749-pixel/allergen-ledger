/*
 * AllergenLedger — first-run guide for the sample workspace.
 * Pure functions (no DOM, no storage): the app hands in the audit results it
 * already computed and gets back what to point the visitor at, so the guide
 * can only name a gap the audit really found and plan numbers that match the
 * real limits. Tested in tests.js.
 *
 * 7th pass: steps() and planLines() take an optional translator tx(key, vars)
 * (the app passes AL.I18n.t). Without it, or when tx has no entry for a key,
 * the English template written here is used, so the English text is exactly
 * what it was before; i18n-firstrun.js carries the same English strings plus
 * Spanish and French.
 */
(function (root) {
  'use strict';

  function fill(str, vars) {
    if (!vars) return str;
    return String(str).replace(/\{(\w+)\}/g, function (m, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) && vars[name] != null ? String(vars[name]) : m;
    });
  }

  /* translated text when tx knows the key, otherwise the English template */
  function say(tx, key, en, vars) {
    var s = typeof tx === 'function' ? tx(key, vars) : undefined;
    if (typeof s !== 'string' || s === key) s = fill(en, vars);
    return s;
  }

  /*
   * reports: [{ id, name, findings: [{ severity, allergen, drivers: [{ materialId, name }] }] }]
   * Returns the first product with a missing declaration (severity critical),
   * or null when the workspace has none.
   */
  function headline(reports) {
    var list = reports || [];
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      var crit = (r.findings || []).filter(function (f) { return f.severity === 'critical'; });
      if (!crit.length) continue;
      var first = crit[0];
      /* a material whose own record says contains beats one that only says may contain */
      var drivers = first.drivers || [];
      var driver = drivers.filter(function (d) { return d.status === 'C'; })[0] || drivers[0] || null;
      var names = [], ids = [];
      crit.forEach(function (f) {
        if (names.indexOf(f.allergen) === -1) { names.push(f.allergen); ids.push(f.allergenId || null); }
      });
      return {
        productId: r.id,
        productName: r.name,
        allergens: names,
        allergenIds: ids,
        count: crit.length,
        materialId: driver ? driver.materialId : null,
        materialName: driver ? driver.name : null
      };
    }
    return null;
  }

  function joinNames(names, tx) {
    if (names.length <= 1) return names.join('');
    return names.slice(0, -1).join(', ') + ' ' + say(tx, 'fr.and', 'and') + ' ' + names[names.length - 1];
  }

  /*
   * Three places to look, in the order an auditor would.
   * names: optional allergen names to show (the app passes them in the chosen
   * language); defaults to h.allergens.
   */
  function steps(h, tx, names) {
    var out = [];
    if (h) {
      out.push({
        key: 'gap',
        title: say(tx, 'fr.step.gap.title', 'Open {product}', { product: h.productName }),
        text: say(tx, 'fr.step.gap.text', 'The label audit lists {allergens} as missing from the label, and names the materials it comes from.',
          { allergens: joinNames(names || h.allergens, tx) }),
        href: '#/products/' + h.productId
      });
      if (h.materialId) {
        out.push({
          key: 'evidence',
          title: say(tx, 'fr.step.evidence.title', 'Open {material}', { material: h.materialName }),
          text: say(tx, 'fr.step.evidence.text', 'The supplier sentence behind the record, quoted as it appears in the spec.'),
          href: '#/materials/' + h.materialId
        });
      }
    } else {
      out.push({
        key: 'products',
        title: say(tx, 'fr.step.products.title', 'Open a product'),
        text: say(tx, 'fr.step.products.text', 'Each product shows the rolled-up allergens and the label check.'),
        href: '#/products'
      });
    }
    out.push({
      key: 'matrix',
      title: say(tx, 'fr.step.matrix.title', 'Open the matrix'),
      text: say(tx, 'fr.step.matrix.text', 'Every product against every allergen. Export it as XLSX or CSV, or print the audit report.'),
      href: '#/matrix'
    });
    return out;
  }

  /*
   * How the workspace on screen compares with the Free and Pro limits.
   * counts: { materials, products }; free / pro: { materials, products }
   */
  function planFit(counts, free, pro) {
    var m = (counts && counts.materials) || 0;
    var p = (counts && counts.products) || 0;
    return {
      materials: m,
      products: p,
      free: { materials: free.materials, products: free.products },
      pro: { materials: pro.materials, products: pro.products },
      fitsFree: m <= free.materials && p <= free.products,
      fitsPro: m <= pro.materials && p <= pro.products,
      overFree: { materials: Math.max(0, m - free.materials), products: Math.max(0, p - free.products) }
    };
  }

  /* "1 material" / "7 materials"; word is 'material' or 'product' */
  function plural(n, word, tx) {
    var one = n === 1;
    return say(tx, 'fr.' + word + (one ? '.one' : '.other'), '{n} ' + word + (one ? '' : 's'), { n: n });
  }

  /* Plain lines for the Pro card. prices: { monthly, annual } in dollars. */
  function planLines(fit, prices, tx) {
    var lines = [];
    lines.push(say(tx, 'fr.plan.sample', 'This sample: {materials}, {products}.',
      { materials: plural(fit.materials, 'material', tx), products: plural(fit.products, 'product', tx) }));
    lines.push(say(tx, 'fr.plan.free', 'Free keeps {materials} and {products}, with every feature you see here: label audit, XLSX and CSV export, the print report and JSON backup.',
      { materials: plural(fit.free.materials, 'material', tx), products: plural(fit.free.products, 'product', tx) }));
    lines.push(say(tx, 'fr.plan.pro', 'Pro keeps {materials} and {products} for ${monthly}/month or ${annual}/year. Same features; only the limits change.',
      { materials: plural(fit.pro.materials, 'material', tx), products: plural(fit.pro.products, 'product', tx), monthly: prices.monthly, annual: prices.annual }));
    if (fit.fitsFree) {
      lines.push(say(tx, 'fr.plan.fits', 'A workspace this size fits on Free.'));
    } else {
      var over = [];
      if (fit.overFree.products) over.push(plural(fit.overFree.products, 'product', tx));
      if (fit.overFree.materials) over.push(plural(fit.overFree.materials, 'material', tx));
      lines.push(say(tx, 'fr.plan.over', 'A workspace like this one is {over} over the Free limit, so it needs Pro.',
        { over: over.join(' ' + say(tx, 'fr.and', 'and') + ' ') }));
    }
    return lines;
  }

  /* Shown on the dashboard of a sample workspace until the visitor hides it. */
  function shouldShow(settings) {
    return !!(settings && settings.demo && !settings.firstRunHidden);
  }

  root.AL = root.AL || {};
  root.AL.FirstRun = {
    headline: headline,
    steps: steps,
    planFit: planFit,
    planLines: planLines,
    shouldShow: shouldShow,
    say: say
  };
})(typeof window !== 'undefined' ? window : this);
