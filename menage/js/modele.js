// modele.js — Données et calculs de « HL Heures » (fonctions pures, testables sous Node).
// Les durées sont en minutes entières, les dates en 'AAAA-MM-JJ', les mois en 'AAAA-MM'.
// Jours de semaine : 1 = lundi … 7 = dimanche.

export const JOURS = ['', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export const STATUTS = { salarie: 'Salarié', soustraitant: 'Sous-traitance', '': 'À préciser' };
export const MUTUELLES = {
  '': 'À renseigner',
  entreprise: 'Mutuelle de l’entreprise',
  cmu: 'CMU / Complémentaire santé solidaire',
  autre: 'Autre dispense (conjoint, etc.)',
};

export function etatVide() {
  return {
    version: 1,
    reglages: {
      entreprise: 'HL Propreté', telephone: '', emailComptable: '',
      minNet: null, minBrut: null, maxJour: 10, maxSemaine: 48, ecartPct: 10,
    },
    groupes: [], sites: [], societes: [], employes: [], mois: {},
    partage: { url: '', cle: '', montants: false, mutuelle: false, contacts: false, envoyeLe: null },
    exemple: false,
  };
}

/** Complète un état lu (sauvegarde, ancienne version) ; lève une erreur si ce n'en est pas un. */
export function normaliser(brut) {
  if (!brut || typeof brut !== 'object' || brut.version !== 1 || !Array.isArray(brut.employes) || !Array.isArray(brut.sites)) {
    throw new Error('Ce fichier n’est pas une sauvegarde HL Heures.');
  }
  const vide = etatVide();
  const e = { ...vide, ...brut, reglages: { ...vide.reglages, ...brut.reglages }, partage: { ...vide.partage, ...brut.partage } };
  e.employes = e.employes.map((x) => ({ ...nouvelEmploye(), ...x, mutuelle: { ...nouvelEmploye().mutuelle, ...x.mutuelle } }));
  for (const m of Object.values(e.mois)) {
    m.fiches ??= {};
    m.vus ??= {};
    for (const f of Object.values(m.fiches)) { f.lignes ??= []; f.montants ??= []; }
  }
  return e;
}

export function nouvelEmploye() {
  return {
    id: '', prenom: '', nom: '', telephone: '', email: '', statut: '', societeId: '',
    taux: null, tauxType: 'net', heuresContrat: null, debut: '', fin: '', actif: true,
    mutuelle: { type: '', fin: '', note: '' }, affectations: [], notes: '',
  };
}

export function nouvelId(prefixe = 'x') {
  const o = new Uint8Array(6);
  globalThis.crypto.getRandomValues(o);
  return prefixe + [...o].map((n) => (n % 36).toString(36)).join('');
}

// ---------- Durées et dates ----------

/** « 7h30 », « 7:30 », « 7,5 », « 45 min », « 7h » → minutes ; null si illisible. */
export function lireDuree(texte) {
  const t = String(texte ?? '').trim().toLowerCase().replace(/\s+/g, '');
  let m;
  if ((m = t.match(/^(\d{1,3})(?:h|:)(\d{1,2})?(?:min|mn|m)?$/))) {
    const min = +(m[2] ?? 0);
    return min < 60 ? +m[1] * 60 + min : null;
  }
  if ((m = t.match(/^(\d{1,4})(?:min|mn|m)$/))) return +m[1];
  if (/^\d{1,3}([.,]\d+)?$/.test(t)) return Math.round(parseFloat(t.replace(',', '.')) * 60);
  return null;
}

/** 450 → « 7h30 » ; 420 → « 7h ». */
export function formatDuree(min) {
  if (!Number.isFinite(min)) return '';
  const a = Math.abs(Math.round(min));
  const r = a % 60;
  return `${min < 0 ? '−' : ''}${Math.floor(a / 60)}h${r ? String(r).padStart(2, '0') : ''}`;
}

/** Heures décimales à la française : 450 → « 7,5 ». */
export const heuresDecimales = (min) => String(Math.round((min / 60) * 100) / 100).replace('.', ',');

export function formatEuro(n) {
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}

/** Nombre saisi à la française ; null si vide ou illisible. */
export function lireNombre(t) {
  const s = String(t ?? '').replace(/[\s€]/g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

export function lireHeure(t) {
  const m = String(t ?? '').match(/^(\d{1,2}):(\d{2})$/);
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
}
export const formatHeure = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Durée entre deux heures 'HH:MM' ; passe minuit si la fin précède le début. */
export function dureeEntre(debut, fin) {
  const a = lireHeure(debut), b = lireHeure(fin);
  if (a === null || b === null || a === b) return null;
  return b > a ? b - a : b + 1440 - a;
}

/** Numéro de jour absolu d'une date (indépendant du fuseau et de l'heure d'été). */
export function numeroJour(date) {
  const [a, m, j] = date.split('-').map(Number);
  return Math.round(Date.UTC(a, m - 1, j) / 864e5);
}
export const dateDeNumero = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
export const jourSemaine = (date) => ((numeroJour(date) + 3) % 7) + 1; // 1970-01-01 = jeudi
export const estDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '') && dateDeNumero(numeroJour(d)) === d;
export const estMois = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m ?? '');

export function dateLocale(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function decalerMois(mois, n) {
  const [a, m] = mois.split('-').map(Number);
  const t = a * 12 + m - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
/** Mois à traiter : le mois précédent jusqu'au 15, le mois en cours ensuite. */
export function moisATraiter(aujourdhui) {
  return +aujourdhui.slice(8) <= 15 ? decalerMois(aujourdhui.slice(0, 7), -1) : aujourdhui.slice(0, 7);
}
export function joursDuMois(mois) {
  const a = numeroJour(`${mois}-01`), b = numeroJour(`${decalerMois(mois, 1)}-01`);
  return Array.from({ length: b - a }, (_, i) => dateDeNumero(a + i));
}
export function nomMois(mois) {
  const [a, m] = mois.split('-');
  return `${MOIS[+m - 1]} ${a}`;
}
export function dateCourte(date) {
  return `${JOURS[jourSemaine(date)]} ${date.slice(8)}/${date.slice(5, 7)}`;
}
export const dateFr = (d) => (d ? d.split('-').reverse().join('/') : '');

/** [1,2,3,4,5] → « lun–ven » ; [1,3] → « lun, mer ». */
export function formatJours(jours) {
  const j = [...jours].sort((a, b) => a - b);
  if (j.length === 7) return 'tous les jours';
  if (j.length > 2 && j.at(-1) - j[0] === j.length - 1) return `${JOURS[j[0]]}–${JOURS[j.at(-1)]}`;
  return j.map((x) => JOURS[x]).join(', ');
}
export function formatAffectation(a) {
  return `${formatJours(a.jours)}${a.debut && a.fin ? ` ${a.debut}–${a.fin}` : ''}`;
}

// ---------- Accès ----------

export const nomEmploye = (e) => (e ? `${e.prenom} ${e.nom}`.trim() || 'Sans nom' : 'Inconnu');
export const parId = (liste, id) => liste.find((x) => x.id === id);

export function moisDe(etat, mois) {
  return etat.mois[mois] ?? { cloture: null, fiches: {}, vus: {} };
}
export function assurerMois(etat, mois) {
  return (etat.mois[mois] ??= { cloture: null, fiches: {}, vus: {} });
}
export function assurerFiche(etat, mois, employeId) {
  return (assurerMois(etat, mois).fiches[employeId] ??= { recueLe: null, valideeLe: null, message: '', lignes: [], montants: [] });
}

/** Employé tel qu'il était à la clôture du mois (taux, statut…), sinon tel qu'il est aujourd'hui. */
export function employeDuMois(etat, mois, employeId) {
  const e = parId(etat.employes, employeId);
  const fige = moisDe(etat, mois).cloture?.fige?.[employeId];
  return fige ? { ...e, ...fige } : e;
}

export const ficheVide = (f) => !f || (!f.lignes.length && !f.montants.length && !f.recueLe);
export const lignesRetenues = (f) => (f?.lignes ?? []).filter((l) => !l.exclue);

/** L'employé est-il sous contrat au moins un jour de ce mois ? */
export function presentCeMois(e, mois) {
  if (!e.actif) return false;
  return !(e.fin && e.fin < `${mois}-01`) && !(e.debut && e.debut.slice(0, 7) > mois);
}

/** Employés à afficher pour un mois : ceux présents, et tous ceux qui ont une fiche non vide. */
export function employesDuMois(etat, mois) {
  const fiches = moisDe(etat, mois).fiches;
  return etat.employes
    .filter((e) => presentCeMois(e, mois) || !ficheVide(fiches[e.id]))
    .map((e) => employeDuMois(etat, mois, e.id))
    .sort((a, b) => nomEmploye(a).localeCompare(nomEmploye(b), 'fr'));
}

// ---------- Calculs ----------

const centimes = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Totaux d'un employé pour un mois. `total` est null si le taux manque alors qu'il y a des heures. */
export function totaux(etat, mois, employeId) {
  const e = employeDuMois(etat, mois, employeId);
  const f = moisDe(etat, mois).fiches[employeId];
  const parSite = {};
  let minutes = 0, declarees = 0;
  for (const l of f?.lignes ?? []) {
    if (l.declare != null) declarees += l.declare;
    if (l.exclue) continue;
    minutes += l.minutes;
    parSite[l.siteId || ''] = (parSite[l.siteId || ''] ?? 0) + l.minutes;
  }
  const montants = centimes((f?.montants ?? []).reduce((s, m) => s + m.montant, 0));
  const salaire = minutes === 0 ? 0 : e?.taux == null ? null : centimes((minutes * e.taux) / 60);
  return { minutes, declarees, parSite, montants, salaire, total: salaire === null ? null : centimes(salaire + montants) };
}

/** Interventions prévues par le planning : [{date, siteId, debut, minutes}]. */
export function prevuDuMois(employe, mois) {
  const res = [];
  for (const date of joursDuMois(mois)) {
    if ((employe.debut && date < employe.debut) || (employe.fin && date > employe.fin)) continue;
    for (const a of employe.affectations) {
      const minutes = dureeEntre(a.debut, a.fin);
      if (a.jours.includes(jourSemaine(date))) res.push({ date, siteId: a.siteId, debut: a.debut, minutes });
    }
  }
  return res;
}

export function cloturer(etat, mois, quand) {
  const m = assurerMois(etat, mois);
  const fige = {};
  for (const id of Object.keys(m.fiches)) {
    const e = parId(etat.employes, id);
    if (!e) continue;
    const { prenom, nom, statut, societeId, taux, tauxType, heuresContrat, mutuelle } = e;
    fige[id] = structuredClone({ prenom, nom, statut, societeId, taux, tauxType, heuresContrat, mutuelle });
  }
  m.cloture = { le: quand, fige };
}
