/* AllergenLedger — landing page interactions (no dependencies, no network) */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var P = (window.AL && window.AL.Pricing) || null;

  /* mobile nav */
  function setNav(open) {
    var links = $('#nav-links');
    var toggle = $('[data-act="toggleNav"]');
    if (!links) return;
    links.classList.toggle('open', open);
    if (toggle) {
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.textContent = open ? 'Close' : 'Menu';
    }
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act="toggleNav"]');
    if (t) {
      setNav(!$('#nav-links').classList.contains('open'));
      return;
    }
    var b = e.target.closest('[data-act="waitlist"]');
    if (b) {
      e.preventDefault();
      openWaitlist(b.getAttribute('data-plan') || 'Pro');
      return;
    }
    if (e.target.closest('[data-act="closeSticky"]')) {
      try { sessionStorage.setItem(P ? P.STICKY_DISMISS_KEY : 'al-sticky-cta-closed', '1'); } catch (err) { /* storage blocked */ }
      sticky.dismissed = true;
      updateSticky();
      return;
    }
    if (e.target.closest('#nav-links a')) setNav(false);
    else if ($('#nav-links') && $('#nav-links').classList.contains('open') && !e.target.closest('.nav')) setNav(false);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if ($('#modal-root') && $('#modal-root').firstElementChild) { closeModal(); return; }
    if ($('#nav-links') && $('#nav-links').classList.contains('open')) {
      setNav(false);
      var tg = $('[data-act="toggleNav"]');
      if (tg) tg.focus();
    }
  });

  /* billing toggle — copy comes from AL.Pricing so the saving is computed, not typed */
  var billing = 'monthly';
  $$('[data-billing]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      billing = btn.getAttribute('data-billing');
      $$('[data-billing]').forEach(function (b) {
        b.classList.toggle('on', b === btn);
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      var price = $('[data-price="pro"]');
      var sub = $('[data-sub="pro"]');
      if (P) {
        var copy = P.billingCopy(billing);
        price.innerHTML = copy.priceHtml;
        sub.textContent = copy.sub;
      } else if (billing === 'annual') {
        price.innerHTML = '$149<small>/year</small>';
        sub.textContent = 'about $12.42/month, billed yearly. You save $79 a year.';
      } else {
        price.innerHTML = '$19<small>/month</small>';
        sub.textContent = 'or $149/year';
      }
    });
  });

  /* phone bottom bar: appears after the hero buttons scroll away */
  var sticky = { dismissed: false, heroVisible: true, pricingVisible: false, footerVisible: false };
  try { sticky.dismissed = sessionStorage.getItem(P ? P.STICKY_DISMISS_KEY : 'al-sticky-cta-closed') === '1'; } catch (err) { /* storage blocked */ }
  var mq = window.matchMedia ? window.matchMedia('(max-width: 620px)') : null;

  function updateSticky() {
    var bar = $('#sticky-cta');
    if (!bar || !P) return;
    var show = P.shouldShowStickyCta({
      dismissed: sticky.dismissed,
      narrow: !!(mq && mq.matches),
      heroVisible: sticky.heroVisible,
      pricingVisible: sticky.pricingVisible,
      footerVisible: sticky.footerVisible,
      modalOpen: !!($('#modal-root') && $('#modal-root').firstElementChild)
    });
    bar.hidden = !show;
    document.body.classList.toggle('has-sticky-cta', show);
  }

  if ('IntersectionObserver' in window && $('#sticky-cta')) {
    var watch = [['heroVisible', '.hero'], ['pricingVisible', '#pricing'], ['footerVisible', 'footer.site']];
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        watch.forEach(function (w) { if (en.target === $(w[1])) sticky[w[0]] = en.isIntersecting; });
      });
      updateSticky();
    }, { threshold: 0 });
    watch.forEach(function (w) { if ($(w[1])) io.observe($(w[1])); });
    if (mq) {
      if (mq.addEventListener) mq.addEventListener('change', updateSticky);
      else if (mq.addListener) mq.addListener(updateSticky);
    }
  }

  var lastFocus = null;
  function closeModal() {
    $('#modal-root').innerHTML = '';
    updateSticky();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  /* early access dialog — everything stays on this device */
  function openWaitlist(plan) {
    var root = $('#modal-root');
    lastFocus = document.activeElement;
    root.innerHTML =
      '<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="wl-title">' +
      '<div class="modal-head"><h2 id="wl-title">Join the early access list</h2><button class="close-x" aria-label="Close">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="small">Consultant and Lite are not on sale yet — Pro is on sale now through Gumroad. Tell us who you are so the first seats go to real food businesses. This page has <b>no server</b>: the button opens an email to us in your own mail app, and nothing is sent until you press send there.</p>' +
      '<div class="notice" style="margin-bottom:14px">Nothing is charged here and no card is collected.</div>' +
      '<label class="small" style="font-weight:600">Name<input id="wl-name" type="text" placeholder="Your name" autocomplete="name" enterkeyhint="next"></label>' +
      '<label class="small" style="font-weight:600">Work email<input id="wl-email" type="email" inputmode="email" placeholder="you@company.com" autocomplete="email" autocapitalize="off" spellcheck="false" required enterkeyhint="next"></label>' +
      '<label class="small" style="font-weight:600">What do you make or handle?<input id="wl-what" type="text" placeholder="e.g. bakery, sauces, imported snacks" enterkeyhint="send"></label>' +
      '<label class="small" style="font-weight:600">Plan you are interested in<select id="wl-plan">' +
      ['Consultant', 'Lite', 'Not sure yet'].map(function (p) {
        return '<option' + (p === plan ? ' selected' : '') + '>' + esc(p) + '</option>';
      }).join('') + '</select></label>' +
      '<div id="wl-done" class="hidden"></div>' +
      '</div>' +
      '<div class="modal-foot"><span class="small muted" id="wl-hint">Opens your mail app. Or write to haha4749@gmail.com.</span><span class="spacer"></span>' +
      '<button class="btn" data-close="1">Cancel</button>' +
      '<button class="btn btn-primary" id="wl-submit">Email my interest</button></div>' +
      '</div></div>';

    var backdrop = root.firstElementChild;
    var close = closeModal;
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) close(); });
    $('.close-x', backdrop).addEventListener('click', close);
    $('[data-close]', backdrop).addEventListener('click', close);
    updateSticky();
    /* phones: don't pop the keyboard over the explanation; desktop: start typing at once */
    if (!(mq && mq.matches)) { try { $('#wl-name').focus(); } catch (err) { /* ignore */ } }

    $$('input', backdrop).forEach(function (inp) {
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); $('#wl-submit').click(); }
      });
    });

    $('#wl-submit').addEventListener('click', function () {
      var email = ($('#wl-email').value || '').trim();
      if (!email || email.indexOf('@') === -1) {
        $('#wl-hint').textContent = 'An email address is needed so we can reply.';
        $('#wl-email').setAttribute('aria-invalid', 'true');
        try { $('#wl-email').focus(); } catch (err) { /* ignore */ }
        return;
      }
      $('#wl-email').removeAttribute('aria-invalid');
      var entry = {
        name: ($('#wl-name').value || '').trim(),
        email: email,
        what: ($('#wl-what').value || '').trim(),
        plan: $('#wl-plan').value,
        at: new Date().toISOString()
      };
      try {
        var list = JSON.parse(localStorage.getItem('al-waitlist') || '[]');
        list.push(entry);
        localStorage.setItem('al-waitlist', JSON.stringify(list));
      } catch (e) { /* storage blocked: still confirm below */ }
      $('#wl-done').className = 'notice';
      $('#wl-done').style.background = '#e8f3ed';
      $('#wl-done').style.borderColor = '#cfe5da';
      $('#wl-done').style.color = '#0a523c';
      var body = 'Plan: ' + entry.plan + '\nName: ' + entry.name + '\nWork email: ' + entry.email + '\nWhat we make or handle: ' + entry.what + '\n';
      var href = 'mailto:haha4749@gmail.com?subject=' + encodeURIComponent('AllergenLedger early access: ' + entry.plan) + '&body=' + encodeURIComponent(body);
      try { window.location.href = href; } catch (e) { /* no mail handler: the link below still works */ }
      $('#wl-done').textContent = 'Your mail app should open with the details filled in — press send there and we will reply to ' + entry.email + '. If nothing opened, email haha4749@gmail.com. Pro is on sale now if you need more than the Free limits today.';
      var again = document.createElement('a'); again.href = href; again.textContent = ' Open the email again'; $('#wl-done').appendChild(again);
      $('#wl-hint').textContent = 'Not sent until you press send in your mail app.';
    });
  }

  /* keep the demo link honest: it opens the app with the sample workspace */
  $$('a[href="app.html?sample=1"]').forEach(function (a) {
    a.addEventListener('click', function () { /* native navigation */ });
  });

  /*
   * 7th pass: the one-click button, the line under it and the two plan FAQ entries
   * follow a language the visitor picked in the app (same device), or ?lang=es / ?lang=fr
   * for a link shared with Spanish or French readers. The link does not change the saved
   * choice. English stays in the HTML; the rest of the landing page is English for now,
   * so each translated element gets its own lang attribute. No network, nothing sent.
   * The FAQ entries are found by their English question (the same text as the
   * dictionary's English entry), so the markup does not change.
   */
  function landingLang(I) {
    var q = null, saved = null;
    /* 0017: the same tolerant reader as the app and the Quick check ("?lang=es?ref=producthunt") */
    try { q = I.queryLang ? I.queryLang(window.location.search) : new URLSearchParams(window.location.search).get('lang'); } catch (e) { q = null; }
    try { saved = window.localStorage.getItem(I.STORE_KEY); } catch (e) { saved = null; }
    var pick = function (l) { l = String(l || '').toLowerCase(); return I.LANGS.indexOf(l) !== -1 ? l : null; };
    return pick(q) || pick(saved) || I.DEFAULT;
  }

  function applyLandingLang() {
    var I = window.AL && window.AL.I18n;
    if (!I) return null;
    var l = landingLang(I);
    if (l === I.DEFAULT) return l;
    var vars = { monthly: P ? P.PRO_MONTHLY : 19, annual: P ? P.PRO_ANNUAL : 149 };
    var put = function (n, key) {
      if (!n || !I.has(key, l)) return;
      n.textContent = I.t(key, vars, l);
      n.setAttribute('lang', l);
    };
    /* the one-click buttons are found by their English label, like the FAQ entries */
    $$('a.btn-primary[href="app.html?sample=1"]').forEach(function (a) {
      var label = a.textContent.trim();
      if (label === I.t('landing.try', null, 'en')) put(a, 'landing.try');
      else if (label === I.t('landing.tryEnd', null, 'en')) put(a, 'landing.tryEnd');
    });
    put($('.hero p.hero-try'), 'landing.tryNote');
    /* 0016: the three Product Hunt questions (Quick check, Spanish and French, shared lines) too */
    ['faq.pro', 'faq.try', 'faq.quick', 'faq.langs', 'faq.line'].forEach(function (k) {
      var q = I.t(k + '.q', null, 'en');
      $$('#faq details.faq').forEach(function (d) {
        var s = $('summary', d);
        if (!s || s.textContent.trim() !== q) return;
        put(s, k + '.q');
        put($('p', d), k + '.a');
      });
    });
    /* 0010: the same-maker box in the visitor's language, and the one-click buttons and the
       sibling tool links carry ?lang= so the app and the other two tools open in it too */
    var sib = $('[data-sibling-tools]');
    if (sib) {
      var sibKeys = Object.keys(I.dicts[I.DEFAULT]).filter(function (k) { return /^landing\.sib\./.test(k); });
      $$('h2, span', sib).forEach(function (n) {
        var en = n.textContent.trim();
        sibKeys.forEach(function (k) { if (I.t(k, null, 'en') === en) put(n, k); });
      });
    }
    if (I.withLang) {
      $$('a[href^="app.html"]').concat(sib ? $$('a', sib) : []).forEach(function (a) {
        var h = a.getAttribute('href'), next = I.withLang(h, l);
        if (next !== h) a.setAttribute('href', next);
      });
    }
    return l;
  }
  applyLandingLang();
})();
