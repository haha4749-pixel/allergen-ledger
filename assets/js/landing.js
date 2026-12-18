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

  /* mobile nav */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act="toggleNav"]');
    if (t) {
      $('#nav-links').classList.toggle('open');
      return;
    }
    var b = e.target.closest('[data-act="waitlist"]');
    if (b) {
      e.preventDefault();
      openWaitlist(b.getAttribute('data-plan') || 'Pro');
      return;
    }
    if (e.target.closest('#nav-links a')) $('#nav-links').classList.remove('open');
  });

  /* billing toggle */
  var billing = 'monthly';
  $$('[data-billing]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      billing = btn.getAttribute('data-billing');
      $$('[data-billing]').forEach(function (b) { b.classList.toggle('on', b === btn); });
      var price = $('[data-price="pro"]');
      var sub = $('[data-sub="pro"]');
      if (billing === 'annual') {
        price.innerHTML = '$149<small>/year</small>';
        sub.textContent = 'about $12.42/month — two months free';
      } else {
        price.innerHTML = '$19<small>/month</small>';
        sub.textContent = 'or $149/year';
      }
    });
  });

  /* early access dialog — everything stays on this device */
  function openWaitlist(plan) {
    var root = $('#modal-root');
    root.innerHTML =
      '<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="wl-title">' +
      '<div class="modal-head"><h2 id="wl-title">Join the early access list</h2><button class="close-x" aria-label="Close">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="small">Consultant and Lite are not on sale yet — Pro is on sale now through Gumroad. Tell us who you are so the first seats go to real food businesses. This page has <b>no server</b>: the button opens an email to us in your own mail app, and nothing is sent until you press send there.</p>' +
      '<div class="notice" style="margin-bottom:14px">Nothing is charged here and no card is collected.</div>' +
      '<label class="small" style="font-weight:600">Name<input id="wl-name" type="text" placeholder="Your name" autocomplete="name"></label>' +
      '<label class="small" style="font-weight:600">Work email<input id="wl-email" type="email" placeholder="you@company.com" autocomplete="email"></label>' +
      '<label class="small" style="font-weight:600">What do you make or handle?<input id="wl-what" type="text" placeholder="e.g. bakery, sauces, imported snacks"></label>' +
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
    function close() { root.innerHTML = ''; }
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) close(); });
    $('.close-x', backdrop).addEventListener('click', close);
    $('[data-close]', backdrop).addEventListener('click', close);

    $('#wl-submit').addEventListener('click', function () {
      var email = ($('#wl-email').value || '').trim();
      if (!email || email.indexOf('@') === -1) {
        $('#wl-hint').textContent = 'An email address is needed so we can reply.';
        return;
      }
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
})();
