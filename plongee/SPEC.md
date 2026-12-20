# Désatyves — calculateur de décompression (spécification et contrat d'interface)

Application web statique (HTML + CSS + modules ES natifs, **aucune dépendance, aucun build**),
en français, utilisable sur ordinateur et smartphone. Dossier : `plongee/`.
Servie par `./start.sh` à la racine du dépôt → http://localhost:8000/plongee/
(en ligne après fusion : https://liliplouf.github.io/cyanotype/plongee/).

> ⚠️ Outil pédagogique de planification. Ne remplace ni un ordinateur de plongée, ni des tables
> officielles, ni une formation. Ce message doit être visible dans l'interface.

## Modèle

- **Bühlmann ZHL-16C**, 16 compartiments azote (coefficients a/b ZHL-16C, demi-vies
  4 ; 8 ; 12,5 ; 18,5 ; 27 ; 38,3 ; 54,3 ; 77 ; 109 ; 146 ; 187 ; 239 ; 305 ; 390 ; 498 ; 635 min).
- **Facteurs de gradient** GF bas / GF haut (Baker) : GF bas appliqué au premier palier, GF haut
  à la surface, interpolation linéaire en profondeur entre les deux.
- Équation de **Schreiner** pour les segments à profondeur variable, **Haldane** à profondeur
  constante. Vapeur d'eau alvéolaire : `PH2O = 0,0627 bar`. Fraction d'azote de l'air : `0,7902`.
- **Altitude** : pression atmosphérique de surface
  `Psurf = 1,01325 × (1 − 2,25577e-5 × h)^5,25588` (bar, h en m). Les tissus partent à
  l'équilibre avec `(Psurf − PH2O) × 0,7902`, sauf acclimatation incomplète (voir plus bas).
  La surface ciblée par la remontée est `Psurf` (et non 1,013 bar) : la plongée en altitude
  rallonge naturellement la décompression.
- **Eau** : mer (masse volumique 1,025 kg/L) ou douce (1,000 kg/L).
  `Pamb(prof) = Psurf + prof × ρ × 9,80665 / 100` (bar, prof en m, ρ en kg/L).
- **Paliers** : multiples de `stopIncrement` (3 m), dernier palier `lastStopDepth` (3 ou 6 m),
  durées arrondies à la minute supérieure. Palier de sécurité facultatif (si aucun palier
  obligatoire) : `safetyStop.time` minutes à `safetyStop.depth` m.
- **Désaturation** : en surface, simulation jusqu'à ce que chaque compartiment ait un excès
  `pN2 − pN2équilibre ≤ desatThreshold × pN2équilibre` (défaut 0,02 soit 2 %), plafonnée à 96 h.
- **Avion / montée en altitude** : le modèle calcule le temps après la sortie avant que le
  plafond de tous les compartiments (avec GF haut) soit compatible avec une pression de cabine
  de 0,75 bar (≈ 2 400 m) — souvent quelques dizaines de minutes seulement, valeur **théorique**
  qui ne doit jamais être présentée seule. La valeur affichée en premier est la
  **recommandation usuelle** (DAN) : la plus longue de 12 h (plongée unique sans palier),
  18 h (plusieurs plongées, ou plusieurs jours), 24 h (paliers obligatoires, pour cette plongée
  ou la précédente) et de la valeur du modèle.
- **Oxygène** : PpO2 à chaque instant, % CNS (table NOAA, interpolation) et OTU ; alertes si
  PpO2 > `ppo2Max` (fond) ou > `ppo2MaxDeco` (paliers), si PpO2 < 0,18 bar.
- **Consommation** (facultative) : `conso(segment) = SAC × Pamb_moyenne × durée` (litres
  surface) ; pression restante = `P_gonflage − conso_totale / volume`. Alerte si la réserve
  est entamée. Gaz de déco éventuels : consommation comptée sur une bouteille séparée
  seulement si un volume lui est donné, sinon simplement « litres ».

## Contrat du moteur — `plongee/js/planificateur.js`

```js
import { planifier, PARAMETRES_DEFAUT } from './planificateur.js';
const res = planifier(params);   // fonction pure, synchrone, sans DOM
```

### Entrée `params` (tous les champs ont une valeur par défaut dans `PARAMETRES_DEFAUT`)

```js
{
  niveaux: [{ profondeur: 30, duree: 20 }],   // m, min ; plongée multiniveaux dans l'ordre
  dureeInclutDescente: true,  // convention française : temps au fond compté depuis l'immersion
                              // (s'applique au 1er niveau ; les transitions entre niveaux
                              //  sont comptées dans la durée du niveau d'arrivée)
  gaz: { o2: 0.21 },          // fraction O2 du mélange fond (air = 0.21, nitrox 0.32…) ; N2 = 1 − o2
  gazDeco: [],                // facultatif : [{ o2: 0.50, profondeurBascule: 21 }, …]
  altitude: 0,                // m (altitude de la surface de l'eau)
  eau: 'mer',                 // 'mer' | 'douce'
  vitesseDescente: 20,        // m/min
  vitesseRemontee: 10,        // m/min (jusqu'au 1er palier et entre paliers)
  gfBas: 40, gfHaut: 85,      // %
  stopIncrement: 3,           // m
  lastStopDepth: 3,           // m (3 ou 6)
  safetyStop: { actif: true, profondeur: 5, duree: 3 },
  ppo2Max: 1.4, ppo2MaxDeco: 1.6,
  desatThreshold: 0.02,
  // Plongées successives (facultatif) : plongées précédentes dans l'ordre chronologique, chacune
  // suivie de son intervalle de surface ; la plongée « courante » est la dernière (niveaux ci-dessus).
  // L'ancien champ `plongeePrecedente` (une seule plongée) reste accepté.
  plongeesPrecedentes: [],    // [{ niveaux:[…], gaz:{o2}, intervalle: 120 /* min après cette plongée */ }, …] (5 au plus)
  // Acclimatation (facultatif) : arrivée récente en altitude depuis un lieu plus bas
  acclimatation: null,        // { altitudeOrigine: 0, heuresDepuisArrivee: 2 }
  // Consommation (facultatif : null si non renseignée)
  consommation: null,         // { sac: 20 /* L/min */, volume: 12 /* L */, pression: 200, reserve: 50 /* bar */ }
}
```

### Sortie

```js
{
  ok: true,                       // false si paramètres invalides (erreurs non vide)
  erreurs: ['…'],                 // messages français, pour l'utilisateur
  alertes: [{ niveau: 'info'|'attention'|'danger', message: '…' }],
  psurf: 0.899,                   // bar, pression de surface à l'altitude
  compartiments: [{ n: 1, demiVie: 4, a: 1.2599, b: 0.5050 }, …16],
  // Phases (pour légende / frise)
  phases: [{ type: 'descente'|'fond'|'transition'|'remontee'|'palier'|'surface',
             debut: 0, fin: 1.5, profDebut: 0, profFin: 30, gaz: 'Air', libelle: 'Descente vers 30 m' }],
  paliers: [{ profondeur: 6, duree: 2, debut: 23.4, gaz: 'Air', securite: false }],
  // Série temporelle dense pour les courbes (pas ≤ 0,25 min sous l'eau, adaptatif en surface,
  // ≤ 2 000 points au total). t en minutes depuis l'immersion de CETTE plongée
  // (la plongée précédente et l'intervalle éventuels ont des t négatifs).
  echantillons: [{
    t: 12.5, profondeur: 30, pamb: 3.91, phase: 'fond',
    pN2: [16 nombres, bar],
    pctMAmb: [16],   // pN2 / M-value à la pression ambiante courante × 100
    pctMSurf: [16],  // pN2 / M-value à Psurf (pression de surface à l'altitude) × 100
    pctGF: [16],     // (pN2 − pamb) / (M(pamb) − pamb) × 100, négatif si sous-saturé
    plafond: 4.2,    // m (0 si aucun), plafond avec le GF courant
    directeur: 3,    // n° (1–16) du compartiment directeur
    ppo2: 1.04,
  }, …],
  // Lignes du tableau : instants clés
  tableau: [{ t, libelle: 'Fin de descente', profondeur, phase, pN2:[16], pctMAmb:[16], pctMSurf:[16], pctGF:[16], plafond, directeur }],
  // Instants clés au minimum : début (état initial), fin de descente, fin de chaque niveau,
  // arrivée au 1er palier, début et fin de chaque palier, sortie, puis en surface
  // +10 min, +30 min, +1 h, +2 h, +4 h, +6 h, +12 h, +24 h, +48 h (si avant désaturation)
  // et la désaturation complète.
  resume: {
    dureeTotale: 34,          // min, de l'immersion à la sortie (DTR comprise)
    dtr: 6,                   // min, durée totale de remontée depuis la fin du fond
    profondeurMax: 30,
    tempsFond: 20,
    ndl: 12,                  // min restantes sans palier au début du dernier niveau (null si déjà en déco)
    paliersObligatoires: true,
    desaturation: 2820,       // min après la sortie
    avion: 600,               // min après la sortie (cabine 0,75 bar), indicatif
    cns: 8.5, otu: 21,        // %, unités
    mod: 56.6,                // m, profondeur max d'utilisation du gaz fond à ppo2Max
    consommation: null | { litres: 1450, pressionRestante: 79, reserveEntamee: false,
                           parPhase: [{ type, litres }] },
  },
}
```

Fonctions utilitaires exportées (aussi testées) depuis `physique.js` / `buhlmann.js` :
`pressionAltitude(h)`, `pressionAmbiante(prof, psurf, eau)`, `profondeurDepuisPression(p, psurf, eau)`,
`COMPARTIMENTS_ZHL16C`, `haldane(p0, pi, duree, demiVie)`, `schreiner(p0, pi0, r, duree, demiVie)`,
`mValue(a, b, pamb)`, `plafondCompartiment(pN2, a, b, gf)`.

## Interface — `plongee/index.html`, `plongee/css/`, `plongee/js/app.js` etc.

- Saisie : niveaux (profondeur, durée ; ajout / suppression de lignes), gaz (air / nitrox %),
  altitude (défaut 0, bouton « Ma position » → géolocalisation + API d'élévation Open-Meteo
  `https://api.open-meteo.com/v1/elevation?latitude=…&longitude=…`, ou l'altitude GPS si
  fournie), type d'eau, section « Consommation » facultative (volume, pression, réserve, SAC),
  section repliée « Réglages avancés » (GF, vitesses, palier de sécurité, dernier palier,
  gaz de déco, PpO2 max, plongée successive, acclimatation).
- Résultat : résumé (DTR, paliers, durée totale, désaturation, avion, CNS, gaz), alertes,
  profil de plongée.
- Sortie au choix (onglets) :
  1. **Tableau** des charges des 16 compartiments aux instants clés (unité au choix :
     pN2 bar / % M-value surface / % M-value ambiante / % gradient), cellules colorées
     (carte de chaleur), compartiment directeur mis en évidence, export CSV.
  2. **Courbes** : toutes les courbes sur un même graphique (profil de profondeur en fond,
     ligne d'équilibre de surface, sélection des compartiments par cases à cocher, info-bulle
     au survol / toucher, zoom « plongée seule » / « jusqu'à désaturation » avec axe temps
     adapté), ou **un petit graphique par compartiment** (petits multiples).
- Graphiques en SVG faits main (pas de bibliothèque). Mobile d'abord, accessible (labels,
  contraste, clavier), mode sombre automatique. Paramètres mémorisés en localStorage
  (try/catch). Les calculs se relancent à la validation du formulaire.

## Tests

`tests/plongee-*.test.mjs` (node:test), lancés par `npm test` avec le reste du dépôt.

## Moteur : conventions et ajouts au contrat (aucun champ retiré ni renommé)

### Conventions de calcul

- **Unités des GF** : `gfBas` / `gfHaut` en % dans `params` ; les fonctions de `buhlmann.js`
  (`plafondCompartiment`, `gfInterpole`, `plafondGlobal`) prennent le GF en **fraction** (0,85).
  `plafondCompartiment(pN2, a, b, gf)` renvoie la **pression ambiante tolérée** (bar) ;
  `plafondProfondeur(tissus, gf, psurf, eau)` la convertit en mètres.
- **Air** : `o2 = 0,21` → fraction d'azote 0,7902 (convention Bühlmann) ; autres mélanges `1 − o2`.
- **Déco obligatoire** : oui si une remontée directe (à `vitesseRemontee`, sur la grille des paliers)
  n'est pas possible avec le **GF haut** sur le **seul gaz fond** — même convention que la NDL
  (Shearwater, etc.). Une plongée qui ne serait « sans palier » que grâce à un gaz de déco est
  donc une plongée à paliers (le gaz de déco sert pendant la remontée, mais n'efface pas les
  paliers obligatoires ni la règle des 24 h pour l'avion).
  Sinon : remontée directe + palier de sécurité (si `profondeurMax > safetyStop.profondeur`).
  En déco : méthode de Baker — remontée projetée avec le GF bas → 1er palier (≥ 1 min),
  puis GF interpolé entre le 1er palier (GF bas) et la surface (GF haut). On ne quitte une
  profondeur que si, après la remontée jusqu'à la suivante, le plafond calculé avec le GF de
  la profondeur d'arrivée est respecté ; attente par minutes entières.
- **NDL** : temps restant au début du dernier niveau pendant lequel la remontée directe reste
  possible avec le GF haut, **sur le seul gaz fond** (aucune bascule de gaz créditée), la
  désaturation pendant la remontée à `vitesseRemontee` étant créditée. Arrondie à la minute
  inférieure, comptée depuis l'arrivée au niveau (la descente n'est pas incluse). Plafonnée à
  999 min (`ndlIllimite: true`). `null` si une remontée directe est déjà impossible à
  l'arrivée au dernier niveau.
- **GF courant** (champ `gf` des échantillons, utilisé pour `plafond` et `directeur`) :
  GF haut pour une plongée sans palier obligatoire et en surface ; pour une plongée avec déco,
  GF bas jusqu'à l'arrivée au 1er palier, puis GF interpolé selon la profondeur.
- **Bascule de gaz** : à l'arrivée à une profondeur de la grille ≤ `profondeurBascule`, vers le
  gaz le plus riche en O2 dont la PpO2 ≤ `ppo2MaxDeco` + 0,02 bar (tolérance pour l'O2 pur à 6 m
  en eau de mer, 1,616 bar). Pas de bascule au fond.
- **Plongée précédente** : simulée avec les mêmes réglages (vitesses, GF, paliers, gaz de déco)
  que la plongée courante. Le % CNS résiduel décroît avec une demi-vie de 90 min ;
  `resume.cns` = CNS de la plongée + résiduel, `resume.otu` = somme des deux plongées.
- **Acclimatation** : non échantillonnée (seul l'état initial en tient compte).
- **CNS** : interpolation linéaire des durées NOAA entre 0,6 et 1,6 bar ; taux nul sous 0,5 bar,
  linéaire de 0,5 à 0,6 bar ; au-delà de 1,6 bar, durée limite divisée par 2 tous les 0,1 bar.
- **Pas d'échantillonnage** : 0,25 min sous l'eau, sauf si la durée sous l'eau dépasse ≈ 6 h
  (le pas grandit pour rester sous 2 000 points) ; en surface, ≈ 300 points espacés
  logarithmiquement + instants clés, jusqu'à max(désaturation, 60 min) (≤ 96 h).
- **Avion** : modèle avec le GF haut et une cabine à 0,75 bar (`resume.avion`, théorique) ;
  `resume.avionRecommande` = max(règle usuelle, `avion`) est la valeur à afficher (l'alerte
  `info` commence par elle). En altitude, si `Psurf` < 0,75 bar, le délai du modèle est nul :
  seule la règle compte. Le franchissement d'un col plus haut que le site n'est pas modélisé
  autrement (même règle).
- **Alerte PpO2 < 0,18 bar** : seulement pour un mélange autre que l'air (respirer de l'air en
  altitude est normal). Validation : O2 < 18 % refusé (mélange hypoxique en surface).

### Ajouts en entrée

- `gazDeco[i].volume`, `gazDeco[i].pression`, `gazDeco[i].reserve` (facultatifs) : bouteille séparée
  pour ce gaz de déco (sinon seuls les litres sont donnés).
- Les nombres peuvent être passés en chaînes (`'30'`) ; une chaîne vide = valeur par défaut pour
  les réglages, erreur pour les niveaux.

### Ajouts en sortie

- `echantillons[i]` et `tableau[i]` : `gaz` (nom du mélange respiré), `gf` (GF courant, %) ;
  les lignes du `tableau` ont aussi `pamb` et `ppo2`.
- `phases[i].securite` (booléen, phases `palier` seulement). `phases` ne décrit que la plongée
  courante (t ≥ 0) + la phase `surface` finale ; les plongées précédentes sont dans `plongeesPrecedentes`.
- `resume` : `ndlIllimite` (bool), `premierPalier` (m ou `null`), `desaturationPlafonnee` (bool,
  > 96 h), `cnsResiduel` (%, issu de la plongée précédente), `gaz` (nom du gaz fond),
  `avionRecommande` (min, délai à afficher : max de la règle usuelle et du modèle),
  `avionRegle` (min : 720, 1 080 ou 1 440), `avionMotif` (texte de la règle appliquée).
- `resume.consommation` : `litresFond` (gaz fond seul, base de `pressionRestante`) et
  `parGaz: [{ gaz, o2, litres, volume, pressionRestante, reserveEntamee }]` (`null` sans volume).
- `plongeesPrecedentes` : `[{ numero, debut, sortie, intervalle, niveaux, gaz, profondeurMax, dureeTotale,
  dtr, paliersObligatoires, premierPalier, paliers, phases, cns, otu }]` (t négatifs ; la dernière a
  `sortie = −intervalle`). `plongeePrecedente` = la plus récente (ou `null`), pour compatibilité.
  Le `tableau` détaille chaque plongée (« Plongée 1 — fin du palier à 3 m », …).
- Limites : `MAX_PHASES` = 40 phases par plongée, `MAX_PLONGEES_PRECEDENTES` = 5.
- En cas d'erreur (`ok: false`) : tableaux vides, `resume: null`, `psurf` si l'altitude est valide.
- Exports supplémentaires : `tempsDesaturation(tissus, psurf, seuil)`, `tempsAvion(tissus, psurf, gf)`,
  `NDL_MAX`, `DESAT_MAX`, `PRESSION_CABINE`, `REGLES_AVION`,
  `recommandationAvion(avionModele, { paliersObligatoires, plongeesMultiples })` (planificateur.js) ; `barParMetre`, `nomGaz`,
  `fractionN2`, `profondeurMOD`, `equilibreN2`, `pressionInspiree`, `estAir` (physique.js) ;
  `gfInterpole`, `plafondGlobal`, `plafondProfondeur`, `pourcentages`, `haldaneTous`,
  `schreinerTous` (buhlmann.js) ; `ppO2`, `tauxCNS`, `tauxOTU`, `expositionOxygene`,
  `decroissanceCNS` (oxygene.js) ; `consoSegment`, `bilanConsommation` (consommation.js).

### Conventions qui diffèrent d'autres logiciels (écarts légitimes, pas des erreurs)

- **Compartiment 1** : demi-vie 4 min, a = 1,2599, b = 0,5050 (ZHL-16C de Bühlmann 2002, firmware
  OSTC, DecoTengu `ZH_L16C_GF`). Subsurface utilise le compartiment « 1b » (5 min, 1,1696 / 0,5578) ;
  les compartiments 2 à 16 sont identiques (vérifié sur `core/deco.cpp`).
- **Ancrage du GF bas** : méthode de Baker, GF bas au **1er palier** trouvé par une remontée projetée.
  Subsurface ancre le GF bas au plafond le plus profond atteint pendant la plongée
  (`gf_low_pressure_this_dive`) : les paliers profonds peuvent différer d'un cran.
- **Au moins 1 min au 1er palier** (même si le GF interpolé permettrait de repartir aussitôt) ;
  paliers en minutes entières ; on quitte un palier quand le plafond **à l'arrivée au palier
  suivant** est respecté.
- **Eau de mer** : 1,025 kg/L (Subsurface et la norme EN 13319 utilisent 1,020–1,030) ; à 30 m,
  l'écart est de ±0,015 bar.
- **Arrondis d'affichage** : DTR, durée totale et désaturation sont arrondies à la minute (ou à
  l'heure) **supérieure** dans l'interface ; la NDL à la minute inférieure.

### Vérification indépendante

`tests/plongee-reference.test.mjs` contient une implémentation de référence écrite sans le code du
moteur (intégration numérique pas à pas de 1 s au lieu de Schreiner, pression d'altitude recalculée
depuis l'atmosphère standard, table NOAA recopiée) et compare, sur 12 cas (air / nitrox, 18–60 m,
GF 100/100, 40/85, 30/70, altitude 0 / 1 000 / 2 500 m, eau douce, gaz de déco, multiniveaux,
plongée successive) : paliers, 1er palier, DTR, NDL, pN2 des 16 compartiments à la sortie
(écart < 2·10⁻⁴ bar), désaturation et délai avion (± 1 min), CNS (± 0,1 %) et OTU (± 1).

### Interface : plongée affichée et axe du temps (profil, courbes, tableau)

- « Plongée affichée » (s'il y a plusieurs plongées) : « Plongée n » ou « Toutes »
  (`fenetreTemps(res, echelle, plongee)`, `bornesPlongee`, `plongeeEffective` dans graphiques.js).
  Le profil et les courbes superposées partagent la même fenêtre et les mêmes marges horizontales
  (`MARGES_TEMPS`) : ils sont posés l'un sous l'autre, axes alignés. Le tableau ne garde que les
  lignes de la plongée choisie (de son immersion à l'immersion suivante, ou jusqu'à désaturation
  pour la dernière) ; les instants comptent depuis l'immersion de la plongée choisie.
- « Plongée » : de l'immersion à un peu après la sortie (linéaire).
- « Jusqu'à désaturation » : **commence à l'immersion de la plongée choisie** (état initial,
  azote résiduel compris), linéaire jusqu'à la sortie puis compressé (logarithmique) ; pour une
  plongée qui n'est pas la dernière, s'arrête à l'immersion suivante (« avec l'intervalle de surface »).
- « Toutes » : axe par morceaux — chaque plongée linéaire, chaque intervalle de surface et la
  désaturation compressés (`echelleMorceaux` dans graphiques.js).
