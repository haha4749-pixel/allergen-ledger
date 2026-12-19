/*
 * AllergenLedger — landing pricing copy and mobile CTA rules.
 * Pure functions (no DOM, no network) so the numbers on the page are tested,
 * not typed by hand: the annual line used to say "two months free", which is
 * not what $149 vs 12 x $19 works out to.
 */
(function (root) {
  'use strict';

  var PRO_MONTHLY = 19;
  var PRO_ANNUAL = 149;
  var GUMROAD_PRO = 'https://gigglewave54.gumroad.com/l/allergenledger-pro';

  function round2(n) { return Math.round(n * 100) / 100; }

  /* What the annual plan really saves against paying monthly for 12 months. */
  function annualSaving(monthly, annual) {
    monthly = monthly == null ? PRO_MONTHLY : monthly;
    annual = annual == null ? PRO_ANNUAL : annual;
    var yearAtMonthly = monthly * 12;
    var saved = yearAtMonthly - annual;
    return {
      yearAtMonthly: yearAtMonthly,
      perMonth: round2(annual / 12),
      savedDollars: saved,
      savedPercent: Math.round((saved / yearAtMonthly) * 100),
      monthsFree: Math.floor(saved / monthly)
    };
  }

  function money(n) {
    return '$' + (Math.round(n) === n ? String(n) : n.toFixed(2));
  }

  /* Text for the Pro card for one billing period. */
  function billingCopy(period) {
    var s = annualSaving();
    if (period === 'annual') {
      return {
        priceHtml: money(PRO_ANNUAL) + '<small>/year</small>',
        sub: 'about ' + money(s.perMonth) + '/month, billed yearly. You save ' + money(s.savedDollars) + ' a year.',
        toggleLabel: 'Annual: save ' + s.savedPercent + '%'
      };
    }
    return {
      priceHtml: money(PRO_MONTHLY) + '<small>/month</small>',
      sub: 'or ' + money(PRO_ANNUAL) + '/year (save ' + s.savedPercent + '%)',
      toggleLabel: 'Monthly'
    };
  }

  /*
   * The bottom CTA bar on phones. It appears once the hero buttons have
   * scrolled away, and stays out of the way while the visitor is already
   * looking at the pricing cards or the footer, or after they closed it.
   */
  function shouldShowStickyCta(state) {
    state = state || {};
    if (state.dismissed) return false;
    if (!state.narrow) return false;
    if (state.heroVisible || state.pricingVisible || state.footerVisible) return false;
    if (state.modalOpen) return false;
    return true;
  }

  root.AL = root.AL || {};
  root.AL.Pricing = {
    PRO_MONTHLY: PRO_MONTHLY,
    PRO_ANNUAL: PRO_ANNUAL,
    GUMROAD_PRO: GUMROAD_PRO,
    annualSaving: annualSaving,
    billingCopy: billingCopy,
    shouldShowStickyCta: shouldShowStickyCta,
    STICKY_DISMISS_KEY: 'al-sticky-cta-closed'
  };
})(typeof window !== 'undefined' ? window : this);
