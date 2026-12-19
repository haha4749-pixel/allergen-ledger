/*
 * AllergenLedger — launch links (0017): the links people share on launch day land where they point.
 *
 * Product Hunt, newsletters and chat apps add their own parameters to a link (?ref=producthunt),
 * and some glue them on with a second "?" or behind the #anchor. This file makes the landing page
 * tolerant of that, without changing what a clean link does:
 *
 *   - ?qc=line, ?qc=line?ref=producthunt, ?qc=LINE&ref=producthunt all open the Quick check with the
 *     "line" example already run (the example id is the only thing ever read; never visitor text)
 *   - #quick-check?ref=producthunt and #faq-shared-line&utm=x still reach the section; ?qc= with no
 *     anchor brings the Quick check up too, so the result is not below the fold
 *   - #faq-<topic> opens that FAQ entry (a closed <details> would hide the answer), on arrival, when the
 *     hash changes and when an in-page link to it is clicked
 *   - on arrival the target is placed under the sticky header at once (no smooth scroll from the top)
 *
 * Pure helpers are exported for the tests (AL.LaunchLinks). No network, no storage, nothing sent.
 */
(function (root) {
  'use strict';
  var NS = root.AL || (root.AL = {});

  /* the part of a parameter value before glued-on URL junk ("line?ref=producthunt" -> "line") */
  function clean(v) {
    return String(v == null ? '' : v).split(/[?#&/]/)[0].trim().toLowerCase();
  }

  /* one query parameter, tolerant of a second "?" glued on by another site */
  function param(search, name) {
    var s = String(search == null ? '' : search).replace(/^\?/, '').replace(/\?/g, '&');
    var v = null;
    try { v = new URLSearchParams(s).get(name); } catch (e) { v = null; }
    return v == null ? null : clean(v);
  }

  /* the element id an address points at: "#quick-check?ref=producthunt" -> "quick-check" */
  function anchorOf(hash) {
    var m = /^#?([A-Za-z][\w-]*)/.exec(String(hash == null ? '' : hash));
    return m ? m[1] : null;
  }

  /* what the page should do with an address: which id to reveal, and whether to open it as a FAQ entry */
  function plan(search, hash, has) {
    var id = anchorOf(hash), clean_ = !!id && String(hash) === '#' + id;
    var exists = function (x) { return !!x && (!has || has(x)); };
    if (id && exists(id)) {
      return { id: id, faq: /^faq-/.test(id), scroll: !clean_ || /^faq-/.test(id) };
    }
    if (!id && param(search, 'qc') && exists('quick-check')) return { id: 'quick-check', faq: false, scroll: true };
    return null;
  }

  /* instant: arriving on a page jumps (the site's CSS scroll-behavior: smooth would otherwise animate
     from the top, and a background tab can pause that animation half-way) */
  function reveal(doc, win, p, instant) {
    if (!p) return false;
    var el = doc.getElementById(p.id);
    if (!el) return false;
    if (p.faq && el.tagName === 'DETAILS') el.open = true;
    if ((p.scroll || instant) && el.scrollIntoView) {
      var calm = !!instant;
      try { calm = calm || !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { /* keep */ }
      try { el.scrollIntoView({ block: 'start', behavior: calm ? 'instant' : 'smooth' }); } catch (e) { el.scrollIntoView(true); }
    }
    return true;
  }

  function wire(doc, win) {
    if (!doc || !win || !win.location) return null;
    var has = function (x) { return !!doc.getElementById(x); };
    var first = plan(win.location.search, win.location.hash, has);
    if (first) {
      /* on arrival the target is put under the header at once, and once more when images and fonts have
         loaded and moved it, unless the visitor has scrolled in the meantime */
      reveal(doc, win, first, true);
      var leftAt = win.pageYOffset;
      win.addEventListener('load', function () {
        if (Math.abs((win.pageYOffset || 0) - (leftAt || 0)) < 2) reveal(doc, win, first, true);
      });
    }
    win.addEventListener('hashchange', function () { reveal(doc, win, plan('', win.location.hash, has)); });
    doc.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href^="#faq-"]') : null;
      if (!a) return;
      var d = doc.getElementById(anchorOf(a.getAttribute('href')));
      if (d && d.tagName === 'DETAILS') d.open = true;
    });
    return first;
  }

  NS.LaunchLinks = { clean: clean, param: param, anchorOf: anchorOf, plan: plan, reveal: reveal, wire: wire };

  if (root.document && root.location && root.addEventListener) NS.LaunchLinks.arrival = wire(root.document, root);
})(typeof window !== 'undefined' ? window : this);
