/*
 * AllergenLedger — EN / ES / FR text for the shared boxes on the guide pages (guide.*):
 * the Pro button beside the one-click sample button, the call-to-action card under each
 * guide and the "other tools from the same maker" box. The one-click button and the line
 * under it reuse landing.* from i18n-firstrun.js, so a guide says exactly what the landing
 * page says. Same rules as i18n-dict.js: every language carries the same keys; the test
 * suite checks this. The article text itself is in the page, one block per language.
 */
(function (root) {
  'use strict';
  var NS = root.AL;
  if (!NS || !NS.I18n) return;
  NS.I18n.register({
    "en": {
      "guide.pro": "See Pro pricing",
      "guide.cta.h": "Run this checklist on a sample workspace",
      "guide.cta.p": "AllergenLedger keeps each material version with its evidence sentence, rolls statuses up to every product and audits the label against them. It runs in your browser: no account, nothing uploaded.",
      "guide.sib.h": "Other tools from the same maker",
      "guide.sib.coa": "CoaDesk: lot release decisions against each customer’s specification",
      "guide.sib.cert": "CertLedger: supplier certificate expiry tracking and audit packs"
    },
    "es": {
      "guide.pro": "Ver el precio de Pro",
      "guide.cta.h": "Aplique esta lista en un espacio de ejemplo",
      "guide.cta.p": "AllergenLedger guarda cada versión de materia prima con su frase de evidencia, traslada los estados a cada producto y audita la etiqueta frente a ellos. Funciona en su navegador: sin cuenta y sin subir nada.",
      "guide.sib.h": "Otras herramientas del mismo creador",
      "guide.sib.coa": "CoaDesk: decisiones de liberación de lotes según la especificación de cada cliente",
      "guide.sib.cert": "CertLedger: seguimiento de vencimientos de certificados de proveedores y paquetes de auditoría"
    },
    "fr": {
      "guide.pro": "Voir le tarif Pro",
      "guide.cta.h": "Appliquez cette liste à un espace d’exemple",
      "guide.cta.p": "AllergenLedger conserve chaque version de matière avec sa phrase justificative, reporte les statuts sur chaque produit et contrôle l’étiquette par rapport à eux. Tout se passe dans votre navigateur : pas de compte, rien n’est envoyé.",
      "guide.sib.h": "Autres outils du même éditeur",
      "guide.sib.coa": "CoaDesk : décisions de libération des lots selon la spécification de chaque client",
      "guide.sib.cert": "CertLedger : suivi des échéances des certificats fournisseurs et dossiers d’audit"
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
