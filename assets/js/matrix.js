/*
 * AllergenLedger — roll-up, label audit, spec-age logic, CSV exports (pure)
 *
 * Roll-up rule: any Contains -> Contains; otherwise any May contain -> May contain;
 * otherwise any unconfirmed material -> Check; otherwise None.
 * A cell is never "None" unless every material in the recipe says so explicitly.
 */
(function (root) {
  'use strict';

  var DEFAULT_REVIEW_DAYS = 90;

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function todayISO(now) {
    var d = now ? new Date(now) : new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function parseDate(s) {
    if (!s) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function daysSince(dateStr, todayStr) {
    var a = parseDate(dateStr);
    var b = parseDate(todayStr);
    if (a == null || b == null) return null;
    return Math.round((b - a) / 86400000);
  }

  function addDays(dateStr, days) {
    var t = parseDate(dateStr);
    if (t == null) return null;
    var d = new Date(t + days * 86400000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function specAge(material, todayStr, defaultReviewDays) {
    var reviewDays = material && material.reviewDays ? material.reviewDays : (defaultReviewDays || DEFAULT_REVIEW_DAYS);
    var date = material && (material.specDate || material.specDateISO);
    var days = daysSince(date, todayStr);
    return {
      date: date || null,
      days: days,
      reviewDays: reviewDays,
      nextReview: date ? addDays(date, reviewDays) : null,
      stale: days != null && days > reviewDays,
      missing: days == null
    };
  }

  /* Status of one allergen inside one material. Missing = unconfirmed (CHECK). */
  function materialStatus(material, allergenId) {
    if (!material) return 'CHECK';
    var states = material.allergenStates || {};
    var st = states[allergenId];
    if (!st) return 'CHECK';
    if (typeof st === 'string') return st;
    return st.status || 'CHECK';
  }

  /*
   * rollup(product, materialsById, allergenIds)
   * product: { materials: [{ materialId, qty, unit }] }
   */
  function rollup(product, materialsById, allergenIds) {
    var out = {};
    var items = (product && product.materials) || [];
    (allergenIds || []).forEach(function (id) {
      var status = 'N';
      var drivers = [];
      var unresolved = [];
      items.forEach(function (item) {
        var mat = materialsById[item.materialId];
        if (!mat) {
          status = 'CHECK';
          unresolved.push({ materialId: item.materialId, name: '(missing material)', status: 'CHECK' });
          return;
        }
        var st = materialStatus(mat, id);
        if (st === 'C') {
          status = 'C';
          drivers.push({ materialId: mat.id, name: mat.name, status: 'C' });
        } else if (st === 'M') {
          if (status !== 'C') status = 'M';
          drivers.push({ materialId: mat.id, name: mat.name, status: 'M' });
        } else if (st === 'CHECK') {
          if (status === 'N') status = 'CHECK';
          unresolved.push({ materialId: mat.id, name: mat.name, status: 'CHECK' });
        }
      });
      out[id] = { status: status, drivers: drivers, unresolved: unresolved };
    });
    return out;
  }

  /* Which materials are still unconfirmed for a given allergen list. */
  function unconfirmedMaterials(materials, allergenIds) {
    return (materials || []).filter(function (m) {
      return (allergenIds || []).some(function (id) {
        return materialStatus(m, id) === 'CHECK';
      });
    });
  }

  var SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3, ok: 4 };

  /*
   * audit({ product, computed, labelStates, materialsById, allergenIds, today, reviewDays })
   * labelStates: { allergenId: 'C' | 'M' | null }
   */
  function audit(opts) {
    var product = opts.product;
    var computed = opts.computed;
    var labelStates = opts.labelStates || {};
    var allergenIds = opts.allergenIds || [];
    var today = opts.today || todayISO();
    var reviewDays = opts.reviewDays || DEFAULT_REVIEW_DAYS;
    var findings = [];

    allergenIds.forEach(function (id) {
      var c = (computed[id] || {}).status || 'CHECK';
      var l = labelStates[id] || null;
      var name = root.AL.Allergens.displayName(id, opts.preset);

      if (c === 'CHECK') {
        findings.push({
          kind: 'UNRESOLVED', severity: 'medium', allergenId: id, allergen: name,
          message: 'Unconfirmed material in the recipe — this allergen cannot be audited yet.',
          drivers: (computed[id] || {}).unresolved || []
        });
        return;
      }
      if (c === 'C') {
        if (l === null) {
          findings.push({
            kind: 'MISSING_CONTAINS', severity: 'critical', allergenId: id, allergen: name,
            message: 'The record says CONTAINS ' + name + ' but the label does not declare it.',
            drivers: (computed[id] || {}).drivers || []
          });
        } else if (l === 'M') {
          findings.push({
            kind: 'UNDER_STATED', severity: 'high', allergenId: id, allergen: name,
            message: 'Label says "may contain" but the record says "contains" — the label understates the risk.',
            drivers: (computed[id] || {}).drivers || []
          });
        }
        return;
      }
      if (c === 'M') {
        if (l === null) {
          findings.push({
            kind: 'MISSING_MAY_CONTAIN', severity: 'high', allergenId: id, allergen: name,
            message: 'The record says MAY CONTAIN ' + name + ' but the label does not show an advisory.',
            drivers: (computed[id] || {}).drivers || []
          });
        } else if (l === 'C') {
          findings.push({
            kind: 'OVER_DECLARED', severity: 'low', allergenId: id, allergen: name,
            message: 'Label declares ' + name + ' as CONTAINS but the record says MAY CONTAIN. Confirm which is right.',
            drivers: (computed[id] || {}).drivers || []
          });
        }
        return;
      }
      // c === 'N'
      if (l === 'C' || l === 'M') {
        findings.push({
          kind: 'OVER_DECLARED', severity: 'low', allergenId: id, allergen: name,
          message: 'Label declares ' + name + ' (' + (l === 'C' ? 'contains' : 'may contain') +
            ') but no material in the recipe carries it. Unnecessary warning or stale label.',
          drivers: []
        });
      }
    });

    // spec review age
    var stale = [];
    var unknown = [];
    ((product && product.materials) || []).forEach(function (item) {
      var mat = (opts.materialsById || {})[item.materialId];
      if (!mat) return;
      var age = specAge(mat, today, reviewDays);
      if (age.missing) {
        unknown.push({ materialId: mat.id, name: mat.name });
      } else if (age.stale) {
        stale.push({ materialId: mat.id, name: mat.name, date: age.date, days: age.days, nextReview: age.nextReview, reviewDays: age.reviewDays });
      }
    });

    stale.forEach(function (s) {
      findings.push({
        kind: 'STALE_SPEC', severity: 'medium', allergenId: null, allergen: null,
        message: 'Spec for "' + s.name + '" is ' + s.days + ' days old (review cycle ' + s.reviewDays +
          ' days, due ' + s.nextReview + '). Ask the supplier for a current spec.',
        material: s
      });
    });
    unknown.forEach(function (s) {
      findings.push({
        kind: 'NO_SPEC_DATE', severity: 'medium', allergenId: null, allergen: null,
        message: 'Spec for "' + s.name + '" has no spec date — the review cycle cannot be calculated.',
        material: s
      });
    });

    findings.sort(function (a, b) {
      var d = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
      if (d !== 0) return d;
      return (a.allergen || '').localeCompare(b.allergen || '');
    });

    var counts = { critical: 0, high: 0, medium: 0, low: 0, ok: 0 };
    findings.forEach(function (f) { counts[f.severity] = (counts[f.severity] || 0) + 1; });
    counts.ok = allergenIds.filter(function (id) {
      return !findings.some(function (f) { return f.allergenId === id; });
    }).length;

    var verdict = counts.critical ? 'critical'
      : counts.high ? 'high'
        : counts.medium ? 'review'
          : counts.low ? 'minor' : 'clear';

    return { findings: findings, counts: counts, verdict: verdict, stale: stale, unknown: unknown };
  }

  /* ---------- exports ---------- */

  function csvCell(v) {
    var s = v == null ? '' : String(v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCsv(rows) {
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  }

  function matrixCsv(opts) {
    var products = opts.products;
    var allergenIds = opts.allergenIds;
    var materialsById = opts.materialsById;
    var preset = opts.preset;
    var today = opts.today || todayISO();
    var reviewDays = opts.reviewDays || DEFAULT_REVIEW_DAYS;

    var head = ['Product', 'SKU'];
    allergenIds.forEach(function (id) { head.push(root.AL.Allergens.displayName(id, preset)); });
    head.push('Spec status');
    var rows = [head];

    products.forEach(function (p) {
      var computed = rollup(p, materialsById, allergenIds);
      var row = [p.name, p.sku || ''];
      allergenIds.forEach(function (id) {
        row.push(computed[id].status);
      });
      var ages = (p.materials || []).map(function (i) {
        return specAge(materialsById[i.materialId], today, reviewDays);
      });
      var staleCount = ages.filter(function (a) { return a.stale; }).length;
      var missingCount = ages.filter(function (a) { return a.missing; }).length;
      row.push(staleCount ? staleCount + ' stale spec(s)' : (missingCount ? missingCount + ' spec(s) without date' : 'OK'));
      rows.push(row);
    });

    rows.push([]);
    rows.push(['Legend', 'C = contains (declared)', 'M = may contain / shared facility', 'N = none (confirmed)', 'CHECK = unconfirmed']);
    rows.push(['Generated', today, 'AllergenLedger', 'Decision-support tool, not legal advice']);
    return toCsv(rows);
  }

  function findingsCsv(opts) {
    var rows = [['Product', 'Severity', 'Finding', 'Allergen', 'Detail']];
    (opts.reports || []).forEach(function (rep) {
      rep.audit.findings.forEach(function (f) {
        rows.push([rep.product.name, f.severity, f.kind, f.allergen || '', f.message]);
      });
      if (!rep.audit.findings.length) rows.push([rep.product.name, 'ok', 'CLEAR', '', 'No findings']);
    });
    return toCsv(rows);
  }

  function materialCsv(opts) {
    var rows = [['Material', 'Supplier', 'Spec date', 'Days old', 'Review due', 'Allergen', 'Status', 'Evidence']];
    (opts.materials || []).forEach(function (m) {
      var age = specAge(m, opts.today || todayISO(), opts.reviewDays || DEFAULT_REVIEW_DAYS);
      var any = false;
      (opts.allergenIds || []).forEach(function (id) {
        var st = materialStatus(m, id);
        if (st === 'N') return;
        any = true;
        var ev = ((m.evidence || {})[id] || [])[0];
        rows.push([
          m.name, m.supplier || '', m.specDate || '', age.days == null ? '' : age.days,
          age.nextReview || '', root.AL.Allergens.displayName(id, opts.preset), st, ev ? ev.text : ''
        ]);
      });
      if (!any) {
        rows.push([m.name, m.supplier || '', m.specDate || '', age.days == null ? '' : age.days,
          age.nextReview || '', '', 'N', '']);
      }
    });
    return toCsv(rows);
  }

  root.AL.Matrix = {
    DEFAULT_REVIEW_DAYS: DEFAULT_REVIEW_DAYS,
    todayISO: todayISO,
    daysSince: daysSince,
    addDays: addDays,
    specAge: specAge,
    materialStatus: materialStatus,
    rollup: rollup,
    unconfirmedMaterials: unconfirmedMaterials,
    audit: audit,
    toCsv: toCsv,
    matrixCsv: matrixCsv,
    findingsCsv: findingsCsv,
    materialCsv: materialCsv,
    SEVERITY_ORDER: SEVERITY_ORDER
  };
})(typeof window !== 'undefined' ? window : this);
