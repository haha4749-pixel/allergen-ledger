/*
 * AllergenLedger — spec text extraction engine (pure, rule based)
 *
 * Input : supplier spec text (pasted) or pages extracted from a PDF
 * Output: per-allergen candidate status (C = contains, M = may contain),
 *         the evidence sentence for each hit, and "free-from" claims that a
 *         human must confirm before they become "None".
 *
 * Rules of the house:
 *   - nothing is auto-confirmed; the engine returns candidates only
 *   - an allergen that is not mentioned is NOT "none" (blank != free-from)
 *   - every status keeps the sentence that produced it
 */
(function (root) {
  'use strict';

  var A = root.AL.Allergens;

  var MAY_PATTERNS = [
    /may\s+(?:also\s+)?contain/i,
    /might\s+contain/i,
    /can\s+contain/i,
    /could\s+contain/i,
    /may\s+be\s+present/i,
    /may\s+include/i,
    /traces?\s+of/i,
    /produced\s+(?:in|on|using|at)\s+(?:a\s+|the\s+)?(?:facility|factory|plant|equipment|line|premises)/i,
    /manufactured\s+(?:in|on|using|at)\s+(?:a\s+|the\s+)?(?:facility|factory|plant|equipment|line|shared)/i,
    /packed\s+(?:in|on)\s+(?:a\s+|the\s+)?(?:facility|equipment|line|shared)/i,
    /shared\s+(?:equipment|facility|line|production|premises)/i,
    /same\s+(?:equipment|line|facility|production|premises)/i,
    /(?:facility|plant|factory|kitchen|bakery|line)\s+that\s+(?:also\s+)?(?:handles|processes|uses|produces)/i,
    // 0013: "Made on equipment that also processes sesame", "Processed in a facility that also handles milk",
    // "Made in a facility with peanuts", "equipment shared with tree nuts" are precautionary (M), not Contains.
    // Only a facility / equipment / line noun counts: "Made with butter" or "baked in our kitchen with eggs" stay C.
    /(?:made|processed|prepared|produced|manufactured|packed|packaged|handled|baked|bottled|roasted|blended|filled)\s+(?:in|on|using|at|with)\s+(?:(?:a|an|the)\s+)?(?:(?:shared|common|same)\s+)?(?:facility|facilities|factory|plant|equipment|machinery|line|lines|premises|site)\b/i,
    /(?:equipment|machinery|machines?|lines?|facility|facilities|plant|factory|premises|site)\s+(?:(?:that|which|where)\s+(?:also\s+)?|also\s+)(?:handles?|process(?:es)?|is\s+used\s+for|uses?|produces?|packs?|packages?|manufactures?|makes?)\b/i,
    /(?:equipment|machinery|lines?|facility|facilities|premises)\s+(?:is\s+|are\s+)?shared\s+with/i,
    /(?:elaborado|fabricado|producido|envasado|procesado)s?\s+en\s+(?:(?:una?|las?|los?)\s+)?(?:planta|f[áa]brica|instalaci[óo]n(?:es)?|l[íi]nea|equipos?)/i,
    /(?:planta|f[áa]brica|instalaci[óo]n(?:es)?|l[íi]nea|equipos?)\s+que\s+(?:tambi[ée]n\s+)?(?:procesan?|utilizan?|manipulan?|elaboran?)/i,
    /(?:fabriqu[ée]|produit|conditionn[ée]|[ée]labor[ée])e?s?\s+(?:dans|sur)\s+(?:(?:un|une|le|la|les|l')\s*)?(?:atelier|usine|site|ligne|[ée]quipement)/i,
    /(?:atelier|usine|site|ligne)\s+(?:qui\s+(?:utilise|transforme|manipule|fabrique)|utilisant)/i,
    /cross[-\s]?contaminat/i,
    /not\s+suitable\s+for/i,
    /risk\s+of\s+(?:cross|traces|contamination)/i,
    /(?:allergen|allergens)\s+(?:warning|advisory)/i,
    // Spanish / French / German
    /puede\s+contener/i,
    /puede\s+incluir/i,
    /trazas\s+de/i,
    /peut\s+contenir/i,
    /traces\s+de/i,
    /kann\s+(?:spuren\s+von\s+)?enthalten/i,
    /spuren\s+von/i,
    // Chinese / Japanese
    /可能\s*含有/,
    /可能\s*含/,
    /含有\s*可能/,
    /\u540c\u3058\u8a2d\u5099/,
    // Korean (phrase precedes the noun)
    /교차\s*오염/,
    /동일\s*(?:설비|라인|시설|공장)/,
    /같은\s*(?:설비|라인|시설)/,
    /(?:공장|시설|라인)\s*(?:에서|을)\s*(?:함께|공용)/
  ];

  // Phrases that come *after* the allergen noun (Korean/Japanese grammar):
  //   참깨가 함유될 수 있습니다 / ゴマを含む可能性があります
  var MAY_POSTFIX = [
    /함유(?:되어|될)\s*수\s*있/,
    /혼입\s*(?:가능|위험|우려)/,
    /함유\s*가능성/,
    /(?:들어|함유)\s*있을\s*수\s*있/,
    /알레르기\s*유발\s*(?:물질)?\s*(?:이|가)?\s*(?:들어|함유)\s*있을\s*수/,
    /含む可能性/,
    /含有する可能性/
  ];

  var NEG_PATTERNS = [
    /\bfree\s+from\b/i,
    /\bfree\s+of\b/i,
    /\bdoes\s+not\s+contain\b/i,
    /\bdo\s+not\s+contain\b/i,
    /\bcontains?\s+no\b/i,
    /\bnot\s+detected\b/i,
    /\bno\s+detectable\b/i,
    /\ballergen[-\s]?free\b/i,
    /\b(?:gluten|dairy|milk|nut|peanut|soy|soya|egg|sesame|wheat)[-\s]free\b/i,
    /\bwithout\s+(?:added\s+)?(?:gluten|dairy|milk|nuts?|peanuts?|soy|eggs?|sesame)/i,
    /\bno\s+(?:added\s+)?(?:gluten|dairy|milk|nuts?|peanuts?|soy|eggs?|sesame|wheat|fish|shellfish|mustard|celery|lupin|sulphites?|sulfites?)\b/i,
    /\bnot\s+made\s+with\b/i,
    /no\s+contiene/i,
    /ne\s+contient\s+pas/i,
    /enth\u00e4lt\s+keine/i,
    /不含/,
    /含まない/,
    /무첨가/,
    /불검출/,
    /함유하지\s*않/,
    /미함유/,
    /무\s*(?:글루텐|우유|계란|알레르겐|첨가)/
  ];

  var CONTAINS_HEADER = /\b(?:contains?|containing|allergen(?:s)?|allergen\s+information|ingredients?)\b\s*[:\-]/i;

  function normalise(text) {
    return String(text == null ? '' : text)
      .replace(/\u00a0/g, ' ')
      .replace(/[\u2010-\u2015]/g, '-')
      .replace(/\ufb01/g, 'fi').replace(/\ufb02/g, 'fl')
      .replace(/\r\n?/g, '\n');
  }

  function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function isAscii(s) {
    return /^[\x00-\x7F]+$/.test(s);
  }

  var TERM_INDEX = null;
  function termIndex() {
    if (TERM_INDEX) return TERM_INDEX;
    TERM_INDEX = A.ALLERGENS.map(function (alg) {
      var terms = [];
      var seen = {};
      (alg.terms || []).forEach(function (term) {
        var t = String(term).toLowerCase().trim();
        if (!t || seen[t]) return;
        seen[t] = true;
        var src;
        if (isAscii(t)) {
          src = '\\b' + escapeRe(t).replace(/\\?\s+/g, '[\\s-]+') + '\\b';
          terms.push({ term: t, re: new RegExp(src, 'gi') });
        } else {
          terms.push({ term: t, re: new RegExp(escapeRe(t), 'gi') });
        }
      });
      var excludes = (alg.exclude || []).map(function (p) {
        return new RegExp(p, 'gi');
      });
      return { id: alg.id, terms: terms, excludes: excludes };
    });
    return TERM_INDEX;
  }

  /* Split text into sentence-ish segments, keeping offsets. */
  function splitSegments(text) {
    var out = [];
    var re = /[^.;!?\n\r\u2022\u00b7\u3002\uff01\uff1f\uff1b]+[.;!?\u3002\uff01\uff1f\uff1b]?/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      var raw = m[0];
      if (!raw.trim()) {
        if (re.lastIndex === m.index) re.lastIndex++;
        continue;
      }
      out.push({ text: raw.trim(), start: m.index, end: m.index + raw.length });
      if (re.lastIndex === m.index) re.lastIndex++;
    }
    return out;
  }

  function spansOf(patterns, text) {
    var spans = [];
    patterns.forEach(function (re) {
      var flags = re.flags.indexOf('g') === -1 ? re.flags + 'g' : re.flags;
      var r = new RegExp(re.source, flags);
      var m;
      while ((m = r.exec(text)) !== null) {
        spans.push({ start: m.index, end: m.index + m[0].length });
        if (m.index === r.lastIndex) r.lastIndex++;
      }
    });
    spans.sort(function (a, b) { return a.start - b.start; });
    return spans;
  }

  function overlaps(a, b) {
    return a.start < b.end && b.start < a.end;
  }

  function clip(text, hitStart, hitEnd, max) {
    max = max || 240;
    var t = text.trim();
    if (t.length <= max) return t;
    var centre = Math.floor((hitStart + hitEnd) / 2);
    var half = Math.floor(max / 2);
    var from = Math.max(0, Math.min(centre - half, t.length - max));
    var slice = t.slice(from, from + max);
    return (from > 0 ? '… ' : '') + slice + (from + max < t.length ? ' …' : '');
  }

  /*
   * extract(spec, options)
   *   spec: string  (pasted text)  or  [{ page: 1, text: '…' }, …]
   * returns {
   *   hits:   { allergenId: { status:'C'|'M', evidence:[…] } },
   *   freeFrom: [ { allergenId, evidence } ],
   *   segments: n, chars: n
   * }
   */
  function extract(spec, options) {
    options = options || {};
    var pages = Array.isArray(spec)
      ? spec.map(function (p, i) { return { page: p.page == null ? i + 1 : p.page, text: normalise(p.text) }; })
      : [{ page: null, text: normalise(spec) }];

    var hits = {};
    var freeFrom = [];
    var totalChars = 0;
    var totalSegments = 0;

    pages.forEach(function (page) {
      var text = page.text;
      totalChars += text.length;
      if (!text.trim()) return;

      var segments = splitSegments(text);
      totalSegments += segments.length;
      var maySpans = spansOf(MAY_PATTERNS, text);
      var postSpans = spansOf(MAY_POSTFIX, text);
      var negSpans = spansOf(NEG_PATTERNS, text);

      segments.forEach(function (seg) {
        var segText = seg.text;
        var segMaySpans = maySpans
          .filter(function (s) { return s.start >= seg.start - 1 && s.end <= seg.end + 1; })
          .map(function (s) { return { start: s.start - seg.start, end: s.end - seg.start }; });
        var segPostSpans = postSpans
          .filter(function (s) { return s.start >= seg.start - 1 && s.end <= seg.end + 1; })
          .map(function (s) { return { start: s.start - seg.start, end: s.end - seg.start }; });
        var segNegSpans = negSpans
          .filter(function (s) { return s.start >= seg.start - 1 && s.end <= seg.end + 1; })
          .map(function (s) { return { start: s.start - seg.start, end: s.end - seg.start }; });

        termIndex().forEach(function (entry) {
          var matches = [];
          entry.terms.forEach(function (t) {
            var r = t.re;
            r.lastIndex = 0;
            var m;
            while ((m = r.exec(segText)) !== null) {
              matches.push({ start: m.index, end: m.index + m[0].length, term: t.term, text: m[0] });
              if (m.index === r.lastIndex) r.lastIndex++;
            }
          });
          if (!matches.length) return;

          matches.forEach(function (hit) {
            // explicit exclusions such as "coconut milk" / "cocoa butter"
            var excluded = entry.excludes.some(function (re) {
              var r = new RegExp(re.source, re.flags.indexOf('g') === -1 ? re.flags + 'g' : re.flags);
              var m;
              while ((m = r.exec(segText)) !== null) {
                var span = { start: m.index, end: m.index + m[0].length };
                if (overlaps(span, hit)) return true;
                if (m.index === r.lastIndex) r.lastIndex++;
              }
              return false;
            });
            if (excluded) return;

            // negation: "free from", "does not contain", "gluten-free"
            var negated = segNegSpans.some(function (s) {
              if (s.start <= hit.start && hit.start - s.end <= 60) return true;
              return overlaps(s, hit);
            });

            if (negated) {
              if (!freeFrom.some(function (f) { return f.allergenId === entry.id; })) {
                freeFrom.push({
                  allergenId: entry.id,
                  evidence: {
                    text: clip(segText, hit.start, hit.end),
                    page: page.page,
                    matched: hit.text,
                    kind: 'negative'
                  }
                });
              }
              return;
            }

            // contains vs may-contain: the closest preceding "may contain" phrase,
            // unless a "Contains:" header sits between it and the hit.
            var status = 'C';
            var best = null;
            segMaySpans.forEach(function (s) {
              if (s.end <= hit.start + 8) {
                if (!best || s.start > best.start) best = s;
              }
            });
            if (best) {
              var gap = hit.start - best.end;
              var between = segText.slice(best.end, hit.start);
              if (gap <= 90 && !CONTAINS_HEADER.test(between)) status = 'M';
            } else {
              // postfix grammar: "sesame may be present" (Korean / Japanese)
              var post = segPostSpans.some(function (s) {
                return s.start >= hit.end - 2 && s.start - hit.end <= 25;
              });
              if (post) status = 'M';
            }

            var bucket = hits[entry.id] || (hits[entry.id] = { status: 'C', evidence: [] });
            if (status === 'M' && bucket.status === 'C' && bucket.evidence.some(function (e) { return e.kind === 'contains'; })) {
              bucket.status = 'C';
            } else if (status === 'C') {
              bucket.status = 'C';
            } else if (!bucket.evidence.length) {
              bucket.status = 'M';
            }

            bucket.evidence.push({
              text: clip(segText, hit.start, hit.end),
              page: page.page,
              matched: hit.text,
              kind: status === 'M' ? 'may' : 'contains'
            });
          });
        });
      });
    });

    // de-duplicate evidence inside each allergen
    Object.keys(hits).forEach(function (id) {
      var seen = {};
      hits[id].evidence = hits[id].evidence.filter(function (e) {
        var k = (e.text || '').slice(0, 120) + '|' + e.kind;
        if (seen[k]) return false;
        seen[k] = true;
        return true;
      }).slice(0, 6);
      var hasContains = hits[id].evidence.some(function (e) { return e.kind === 'contains'; });
      hits[id].status = hasContains ? 'C' : 'M';
    });

    return {
      hits: hits,
      freeFrom: freeFrom,
      stats: { chars: totalChars, segments: totalSegments, pages: pages.length }
    };
  }

  /*
   * Read an allergen statement printed on a label, e.g.
   *   "Allergens: wheat, milk, egg. May contain sesame and nuts."
   * Returns { declared: { allergenId: 'C'|'M' }, unmatched: [tokens] }
   */
  function parseLabel(text) {
    var result = extract(text);
    var declared = {};
    Object.keys(result.hits).forEach(function (id) { declared[id] = result.hits[id].status; });
    return { declared: declared, freeFrom: result.freeFrom.map(function (f) { return f.allergenId; }), hits: result.hits };
  }

  root.AL.Extract = {
    extract: extract,
    parseLabel: parseLabel,
    splitSegments: splitSegments,
    normalise: normalise,
    _mayPatterns: MAY_PATTERNS,
    _negPatterns: NEG_PATTERNS
  };
})(typeof window !== 'undefined' ? window : this);
