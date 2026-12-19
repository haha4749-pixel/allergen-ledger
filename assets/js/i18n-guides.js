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
      "guide.sib.cert": "CertLedger: supplier certificate expiry tracking and audit packs",
      "guide.foot.note": "AllergenLedger — decision-support tool, not legal advice.",
      "guide.foot.updated": "Guide updated 19 December 2026.",
      "guide.foot.all": "All guides",
      "guide.foot.help": "Help & FAQ",
      "guide.foot.home": "Home",
      "guide.foot.tag": "Local-first allergen records, matrices and label audits for small food businesses. Decision-support tool, not legal advice.",
      "guide.foot.bar": "EU 14 · US 9 · no upload · no account",
      "guide.foot.product": "Product",
      "guide.foot.guides": "Guides",
      "guide.foot.trust": "Trust",
      "guide.foot.demo": "Demo workspace",
      "guide.foot.features": "Features",
      "guide.foot.pricing": "Pricing",
      "guide.foot.matrix": "Allergen matrix template",
      "guide.foot.eu14us9": "EU 14 vs US 9",
      "guide.foot.maycontain": "May contain vs contains",
      "guide.foot.audit": "Audit trail",
      "guide.foot.method": "Methodology",
      "guide.foot.limits": "Known limits",
      "guide.foot.privacy": "Privacy",
      "guide.foot.terms": "Terms",
      "guide.foot.refunds": "Refunds"
    },
    "es": {
      "guide.pro": "Ver el precio de Pro",
      "guide.cta.h": "Aplique esta lista en un espacio de ejemplo",
      "guide.cta.p": "AllergenLedger guarda cada versión de materia prima con su frase de evidencia, traslada los estados a cada producto y audita la etiqueta frente a ellos. Funciona en su navegador: sin cuenta y sin subir nada.",
      "guide.sib.h": "Otras herramientas del mismo creador",
      "guide.sib.coa": "CoaDesk: decisiones de liberación de lotes según la especificación de cada cliente",
      "guide.sib.cert": "CertLedger: seguimiento de vencimientos de certificados de proveedores y paquetes de auditoría",
      "guide.foot.note": "AllergenLedger — herramienta de apoyo a la decisión, no asesoramiento legal.",
      "guide.foot.updated": "Guía actualizada el 19 de diciembre de 2026.",
      "guide.foot.all": "Todas las guías",
      "guide.foot.help": "Ayuda y preguntas frecuentes",
      "guide.foot.home": "Inicio",
      "guide.foot.tag": "Registros de alérgenos, matrices y auditorías de etiquetas que se quedan en su equipo, para pequeñas empresas alimentarias. Herramienta de apoyo a la decisión, no asesoramiento legal.",
      "guide.foot.bar": "UE 14 · EE. UU. 9 · sin subir nada · sin cuenta",
      "guide.foot.product": "Producto",
      "guide.foot.guides": "Guías",
      "guide.foot.trust": "Confianza",
      "guide.foot.demo": "Espacio de demostración",
      "guide.foot.features": "Funciones",
      "guide.foot.pricing": "Precios",
      "guide.foot.matrix": "Plantilla de matriz de alérgenos",
      "guide.foot.eu14us9": "UE 14 frente a EE. UU. 9",
      "guide.foot.maycontain": "«Puede contener» frente a «Contiene»",
      "guide.foot.audit": "Trazabilidad de auditoría",
      "guide.foot.method": "Metodología",
      "guide.foot.limits": "Límites conocidos",
      "guide.foot.privacy": "Privacidad",
      "guide.foot.terms": "Condiciones",
      "guide.foot.refunds": "Reembolsos"
    },
    "fr": {
      "guide.pro": "Voir le tarif Pro",
      "guide.cta.h": "Appliquez cette liste à un espace d’exemple",
      "guide.cta.p": "AllergenLedger conserve chaque version de matière avec sa phrase justificative, reporte les statuts sur chaque produit et contrôle l’étiquette par rapport à eux. Tout se passe dans votre navigateur : pas de compte, rien n’est envoyé.",
      "guide.sib.h": "Autres outils du même éditeur",
      "guide.sib.coa": "CoaDesk : décisions de libération des lots selon la spécification de chaque client",
      "guide.sib.cert": "CertLedger : suivi des échéances des certificats fournisseurs et dossiers d’audit",
      "guide.foot.note": "AllergenLedger — outil d’aide à la décision, pas un avis juridique.",
      "guide.foot.updated": "Guide mis à jour le 19 décembre 2026.",
      "guide.foot.all": "Tous les guides",
      "guide.foot.help": "Aide et FAQ",
      "guide.foot.home": "Accueil",
      "guide.foot.tag": "Registres d’allergènes, matrices et contrôles d’étiquettes qui restent sur votre poste, pour les petites entreprises alimentaires. Outil d’aide à la décision, pas un avis juridique.",
      "guide.foot.bar": "UE 14 · États-Unis 9 · aucun envoi · aucun compte",
      "guide.foot.product": "Produit",
      "guide.foot.guides": "Guides pratiques",
      "guide.foot.trust": "Confiance",
      "guide.foot.demo": "Espace de démonstration",
      "guide.foot.features": "Fonctionnalités",
      "guide.foot.pricing": "Tarifs",
      "guide.foot.matrix": "Modèle de matrice des allergènes",
      "guide.foot.eu14us9": "UE 14 et États-Unis 9",
      "guide.foot.maycontain": "« Peut contenir » ou « Contient »",
      "guide.foot.audit": "Piste d’audit",
      "guide.foot.method": "Méthodologie",
      "guide.foot.limits": "Limites connues",
      "guide.foot.privacy": "Confidentialité",
      "guide.foot.terms": "Conditions",
      "guide.foot.refunds": "Remboursements"
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
