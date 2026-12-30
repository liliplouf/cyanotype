# HL Heures

Suivi des heures d'une entreprise de nettoyage : clients, employés, déclarations, contrôles, envoi au comptable.

En ligne (une fois sur `main`) : https://liliplouf.github.io/cyanotype/menage/

Application statique, sans build, sans dépendance, sans serveur. Les données restent dans le navigateur
de la gérance (localStorage) : **faire des sauvegardes** (Réglages).

> Le dépôt est public : ne jamais y déposer de sauvegarde ni de vraies données d'employés.

## Le mois, étape par étape

1. **Clients** : les lieux, leur responsable et, s'il y en a un, le groupe et son PDG.
2. **Employés** : statut (salarié ou sous-traitance avec sa société), taux, planning, mutuelle (salariés seulement).
3. **Lien de déclaration** : chaque employé reçoit son lien personnel. `heures.html` lui permet de noter ses
   interventions, puis de les envoyer par WhatsApp ou SMS.
4. **Réception** : ouvrir le lien reçu (ou coller le message) enregistre la déclaration.
5. **Vérification** : ajuster, confirmer les alertes, valider chaque fiche. L'heure déclarée reste visible.
6. **Comptable** : clôturer (taux et statuts figés), puis e-mail, impression ou tableaux Excel (CSV),
   salariés et sous-traitance séparés.

## Partage dans Google Sheets

Réglages > *Relier une feuille Google* : la gérance colle un petit script (Apps Script) dans sa propre feuille, puis
HL Heures y écrit à chaque « Mettre à jour » un onglet par mois, *Détail*, *Employés* et *Clients*. Copie à sens unique, protégée
par une clé secrète. Montants, mutuelle et coordonnées ne partent que si on le demande ; notes et messages jamais.
Le script ne touche qu'aux onglets dont le nom commence par « HL Heures ». Partager la feuille en **lecteur**.

## Contrôles

- **À corriger** (empêche la clôture) : statut, société ou taux manquant, lieu à préciser, date hors du mois,
  durée nulle, interventions simultanées, plus de 24 h par jour, fiche non validée.
- **À vérifier** (corriger ou confirmer) : déclaration absente, doublon, écart avec le planning ou le contrat, lieu non
  prévu, journée, semaine ou mois trop long, 7 jours d'affilée, durée inhabituelle (99,45 h ou 99h45 ?), taux sous le
  minimum réglé, montant sans heures, mutuelle non renseignée ou attestation expirée.

## Limites

- Une seule personne gère, sur un seul appareil (transfert possible par sauvegarde).
- Les liens ne sont pas signés : ils évitent les erreurs, pas la fraude. La vérification reste humaine.
- Les jours fériés et congés ne sont pas connus : ils apparaissent comme des écarts avec le planning.
- L'outil ne calcule ni cotisations ni majorations : c'est le travail du comptable.

## Fichiers

`js/modele.js` (données, calculs), `js/controles.js`, `js/echange.js` (liens), `js/export.js`, `js/partage.js` (Google Sheets), `js/stockage.js`,
`js/exemple.js` (fictif), `js/app.js` et `js/heures.js` (interfaces). Tests : `tests/menage.test.mjs`.
