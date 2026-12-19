/*
 * AllergenLedger — industry sample packs
 * Everything below is FICTIONAL: invented companies, invented specs.
 *
 * One click opens a workspace that looks like the user's own kitchen: the
 * bakery pack is the original sample; sauces, chocolate and ready meals are
 * new. Each material's allergen states and quoted evidence are produced by the
 * same extractor the app uses (AL.Extract) from the spec text below, so what
 * the sample shows is exactly what the app would find in that document.
 * Spec dates are set relative to the load date, so one spec is always past
 * its 90-day review and the rest are current.
 */
(function (root) {
  'use strict';
  var AL = root.AL || (root.AL = {});

  function addDays(iso, n) {
    var p = String(iso).split('-').map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2]) + n * 86400000).toISOString().slice(0, 10);
  }
  function localToday() {
    var d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  /* Allergen states from the spec text: what the extractor finds is Contains / May contain with its quote;
     everything else is None (confirmed) unless the pack marks the material as not yet confirmed. */
  function material(today, o) {
    var ids = AL.Allergens.allIds;
    var r = AL.Extract.extract(o.rawText);
    var title = o.rawText.split('\n')[0].replace(/\u2014/g, '-');
    var states = {}, evidence = {};
    ids.forEach(function (id) {
      var hit = r.hits[id];
      if (hit) {
        states[id] = { status: hit.status, confirmed: true, note: '' };
        /* the document title ("... SOY SAUCE ...") is not an allergen statement: quote the body lines when there are any */
        var body = hit.evidence.filter(function (e) { return e.text !== title; });
        evidence[id] = (body.length ? body : hit.evidence).map(function (e) { return { text: e.text, kind: e.kind, matched: e.matched, page: 1 }; });
      } else {
        states[id] = o.unconfirmed ? { status: 'CHECK', confirmed: false, note: '' } : { status: 'N', confirmed: true, note: '' };
      }
    });
    var specDate = addDays(today, -o.specAgeDays);
    return {
      id: o.id, name: o.name, supplier: o.supplier, specRef: o.specRef, specDate: specDate,
      reviewDays: 90, source: 'text', rawText: o.rawText,
      allergenStates: states, evidence: evidence,
      createdAt: specDate + 'T09:00:00Z', updatedAt: specDate + 'T09:00:00Z'
    };
  }
  function product(today, o) {
    return {
      id: o.id, name: o.name, sku: o.sku, materials: o.materials,
      labelText: o.labelText, labelStates: o.labelStates, notes: o.notes || '',
      createdAt: today + 'T09:30:00Z', updatedAt: today + 'T09:30:00Z'
    };
  }

  var PACKS = {
    sauces: {
      label: 'Sauces and dressings', workspace: 'Harbourline Sauce Co. (sample)',
      blurb: 'Soy, mustard, egg and sesame across 5 specs; one label is missing mustard.',
      build: function (t) {
        var m = [
          material(t, { id: 'sc_soy', name: 'Naturally brewed soy sauce', supplier: 'Eastbrook Ferments', specRef: 'EB-SOY-12 rev 3', specAgeDays: 30,
            rawText: 'PRODUCT SPECIFICATION — NATURALLY BREWED SOY SAUCE (EB-SOY-12 rev 3)\nIngredients: water, soybeans, wheat, salt.\nAllergens: contains soy and wheat.' }),
          material(t, { id: 'sc_mustard', name: 'Dijon mustard paste', supplier: 'Maison Graine', specRef: 'MG-DJ-04', specAgeDays: 52,
            rawText: 'SPECIFICATION — DIJON MUSTARD PASTE (MG-DJ-04)\nIngredients: water, mustard seeds, vinegar, salt, citric acid, potassium metabisulphite.\nAllergens: mustard, sulphites.' }),
          material(t, { id: 'sc_yolk', name: 'Pasteurised egg yolk', supplier: 'Hillcrest Egg Products', specRef: 'HC-EY-20', specAgeDays: 128,
            rawText: 'TECHNICAL DATA SHEET — PASTEURISED EGG YOLK (HC-EY-20)\nIngredients: egg yolk, salt (8%).\nAllergen declaration: contains egg.' }),
          material(t, { id: 'sc_sesame', name: 'Toasted sesame oil', supplier: 'Golden Press Oils', specRef: 'GP-SO-7', specAgeDays: 15,
            rawText: 'SPECIFICATION — TOASTED SESAME OIL (GP-SO-7)\nIngredients: sesame oil (100%).\nAllergens: contains sesame. Produced in a facility that also handles peanuts.' }),
          material(t, { id: 'sc_vinegar', name: 'Spirit vinegar 10%', supplier: 'ClearAcid Ltd', specRef: 'CA-SV-10', specAgeDays: 70,
            rawText: 'SPECIFICATION — SPIRIT VINEGAR 10% (CA-SV-10)\nIngredients: spirit vinegar.\nThe supplier questionnaire for this material has not been returned yet.', unconfirmed: true })
        ];
        var p = [
          product(t, { id: 'sc_p1', name: 'Sesame soy dressing', sku: 'HL-SSD-250',
            materials: [{ materialId: 'sc_soy', qty: 120, unit: 'g' }, { materialId: 'sc_sesame', qty: 40, unit: 'g' }, { materialId: 'sc_vinegar', qty: 60, unit: 'g' }],
            labelText: 'Allergens: soybeans, wheat, sesame. May contain peanuts.',
            labelStates: { soybeans: 'C', gluten: 'C', sesame: 'C', peanuts: 'M' },
            notes: 'Vinegar questionnaire outstanding — the record shows CHECK until it is confirmed.' }),
          product(t, { id: 'sc_p2', name: 'Classic mayonnaise', sku: 'HL-MAY-500',
            materials: [{ materialId: 'sc_yolk', qty: 80, unit: 'g' }, { materialId: 'sc_mustard', qty: 15, unit: 'g' }, { materialId: 'sc_vinegar', qty: 25, unit: 'g' }],
            labelText: 'Allergens: egg.',
            labelStates: { eggs: 'C' },
            notes: 'Old label artwork. Mustard and sulphites came in with the new Dijon paste.' })
        ];
        return { materials: m, products: p };
      }
    },
    chocolate: {
      label: 'Chocolate and confectionery', workspace: 'Northcote Chocolate Works (sample)',
      blurb: 'Milk, hazelnut, soy lecithin and a peanut may-contain; one bar label is complete, one is not.',
      build: function (t) {
        var m = [
          material(t, { id: 'ch_couv', name: 'Dark couverture 70%', supplier: 'Cacao Fino BV', specRef: 'CF-DC70 rev 2', specAgeDays: 40,
            rawText: 'PRODUCT SPECIFICATION — DARK COUVERTURE 70% (CF-DC70 rev 2)\nIngredients: cocoa mass, sugar, cocoa butter, emulsifier: soy lecithin, natural vanilla.\nAllergens: soy. May contain milk.' }),
          material(t, { id: 'ch_milk', name: 'Whole milk powder 26%', supplier: 'Greenvale Dairy', specRef: 'GV-WMP-26', specAgeDays: 22,
            rawText: 'SPECIFICATION — WHOLE MILK POWDER 26% FAT (GV-WMP-26)\nIngredients: whole milk.\nAllergens: contains milk.' }),
          material(t, { id: 'ch_hazel', name: 'Roasted hazelnut paste', supplier: 'Piedmont Nut Mills', specRef: 'PN-HZ-9', specAgeDays: 135,
            rawText: 'SPECIFICATION — ROASTED HAZELNUT PASTE (PN-HZ-9)\nIngredients: roasted hazelnuts (100%).\nAllergens: contains hazelnuts (tree nuts). May contain peanuts and almonds.' }),
          material(t, { id: 'ch_sugar', name: 'Caster sugar', supplier: 'Riverside Sugar', specRef: 'RS-CS-1', specAgeDays: 60,
            rawText: 'SPECIFICATION — CASTER SUGAR (RS-CS-1)\nIngredients: sugar (sucrose).\nThis product does not contain milk, egg, soy, gluten, nuts or peanuts.' })
        ];
        var p = [
          product(t, { id: 'ch_p1', name: 'Hazelnut milk chocolate bar', sku: 'NC-HMB-100',
            materials: [{ materialId: 'ch_couv', qty: 450, unit: 'g' }, { materialId: 'ch_milk', qty: 200, unit: 'g' }, { materialId: 'ch_hazel', qty: 150, unit: 'g' }, { materialId: 'ch_sugar', qty: 200, unit: 'g' }],
            labelText: 'Allergens: milk, hazelnuts, soy. May contain peanuts.',
            labelStates: { milk: 'C', tree_nuts: 'C', soybeans: 'C', peanuts: 'M' } }),
          product(t, { id: 'ch_p2', name: 'Dark chocolate thins', sku: 'NC-DCT-150',
            materials: [{ materialId: 'ch_couv', qty: 900, unit: 'g' }, { materialId: 'ch_sugar', qty: 100, unit: 'g' }],
            labelText: 'Allergens: none.',
            labelStates: {},
            notes: 'Label says no allergens; the couverture spec names soy lecithin and a milk may-contain.' })
        ];
        return { materials: m, products: p };
      }
    },
    meals: {
      label: 'Ready meals and seafood', workspace: 'Coastline Kitchens (sample)',
      blurb: 'Fish, crustaceans, molluscs and celery: the allergens most often missed in stocks and sauces.',
      build: function (t) {
        var m = [
          material(t, { id: 'rm_stock', name: 'Fish stock concentrate', supplier: 'Bluewater Bases', specRef: 'BW-FS-3', specAgeDays: 35,
            rawText: 'SPECIFICATION — FISH STOCK CONCENTRATE (BW-FS-3)\nIngredients: water, white fish extract (cod), salt, celery extract, onion.\nAllergens: fish, celery.' }),
          material(t, { id: 'rm_prawn', name: 'Cooked peeled prawns', supplier: 'North Sea Shellfish', specRef: 'NS-PR-40', specAgeDays: 18,
            rawText: 'SPECIFICATION — COOKED PEELED PRAWNS (NS-PR-40)\nIngredients: prawns (crustaceans), salt.\nAllergens: contains crustaceans. Packed on shared equipment with molluscs.' }),
          material(t, { id: 'rm_oyster', name: 'Oyster sauce', supplier: 'Eastbrook Ferments', specRef: 'EB-OY-5', specAgeDays: 120,
            rawText: 'SPECIFICATION — OYSTER SAUCE (EB-OY-5)\nIngredients: water, sugar, oyster extract (molluscs), salt, modified starch, soy sauce (water, soybeans, wheat, salt).\nAllergens: molluscs, soy, wheat.' }),
          material(t, { id: 'rm_rice', name: 'Long grain rice, parboiled', supplier: 'Delta Grains', specRef: 'DG-LR-2', specAgeDays: 75,
            rawText: 'SPECIFICATION — LONG GRAIN RICE, PARBOILED (DG-LR-2)\nIngredients: rice.\nAllergen statement: this product does not contain any of the 14 major allergens.' })
        ];
        var p = [
          product(t, { id: 'rm_p1', name: 'Prawn fried rice', sku: 'CK-PFR-400',
            materials: [{ materialId: 'rm_prawn', qty: 90, unit: 'g' }, { materialId: 'rm_oyster', qty: 25, unit: 'g' }, { materialId: 'rm_rice', qty: 250, unit: 'g' }],
            labelText: 'Allergens: crustaceans, molluscs, soy, wheat.',
            labelStates: { crustaceans: 'C', molluscs: 'C', soybeans: 'C', gluten: 'C' } }),
          product(t, { id: 'rm_p2', name: 'Fish pie filling', sku: 'CK-FPF-350',
            materials: [{ materialId: 'rm_stock', qty: 60, unit: 'g' }, { materialId: 'rm_prawn', qty: 50, unit: 'g' }],
            labelText: 'Allergens: fish, crustaceans.',
            labelStates: { fish: 'C', crustaceans: 'C' },
            notes: 'Celery from the stock is not on the label yet.' })
        ];
        return { materials: m, products: p };
      }
    }
  };

  var ORDER = ['bakery', 'sauces', 'chocolate', 'meals'];

  AL.SamplePacks = {
    list: function () {
      return ORDER.map(function (id) {
        if (id === 'bakery') return { id: 'bakery', label: 'Bakery', blurb: '7 materials, 3 products: undeclared soy lecithin in the cookies, a flavouring still to confirm.' };
        return { id: id, label: PACKS[id].label, blurb: PACKS[id].blurb };
      });
    },
    has: function (id) { return ORDER.indexOf(id) >= 0; },
    addDays: addDays,
    /* Returns { settings, materials, products } like AL.SAMPLE. today: 'YYYY-MM-DD' (defaults to the local date). */
    build: function (id, today) {
      if (!this.has(id) || id === 'bakery') {
        var base = JSON.parse(JSON.stringify(AL.SAMPLE));
        base.settings.samplePack = 'bakery';
        return base;
      }
      today = today || localToday();
      var pack = PACKS[id];
      var d = pack.build(today);
      return {
        settings: { workspace: pack.workspace, plan: 'pro-trial', preset: 'eu', preset2: 'us', reviewDays: 90, demo: true, samplePack: id, createdAt: today + 'T09:00:00Z' },
        materials: d.materials,
        products: d.products
      };
    }
  };
})(typeof window !== 'undefined' ? window : this);
