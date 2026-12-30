// partage.js — Copie de consultation dans Google Sheets, à sens unique (HL Heures → feuille).
// La gérance colle un petit script dans SA feuille ; HL Heures lui envoie les onglets à réécrire.
// Montants, mutuelle et coordonnées ne partent que si la case correspondante est cochée.
// Les notes et messages ne partent jamais (ils peuvent contenir des codes d'accès).
import {
  moisDe, employesDuMois, ficheVide, totaux, parId, nomMois, nomEmploye, formatAffectation, STATUTS, MUTUELLES,
} from './modele.js';

export const PREFIXE_ONGLET = 'HL Heures ';
export const OPTIONS = {
  montants: 'Taux et montants en euros',
  mutuelle: 'Mutuelle des salariés',
  contacts: 'Téléphones et e-mails',
};

const heures = (min) => (min ? Math.round((min / 60) * 100) / 100 : '');
const date = (d) => (d ? { d } : '');

/** Onglets à écrire : [{nom, entete: n° de la ligne d'en-tête, rangs}]. Cellules : texte, nombre ou {d:'AAAA-MM-JJ'}. */
export function construireOnglets(etat, options, quand) {
  const { montants, mutuelle, contacts } = options;
  const si = (cond, ...x) => (cond ? x : []);
  const onglets = [];
  const detail = [];

  for (const mois of Object.keys(etat.mois).sort().reverse()) {
    const m = moisDe(etat, mois);
    const emps = employesDuMois(etat, mois).filter((e) => !ficheVide(m.fiches[e.id]))
      .sort((a, b) => a.statut.localeCompare(b.statut));
    if (!emps.length) continue;
    const t = new Map(emps.map((e) => [e.id, totaux(etat, mois, e.id)]));
    const ids = new Set([...t.values()].flatMap((x) => Object.keys(x.parSite)));
    const sites = etat.sites.filter((s) => ids.has(s.id));
    const colonnes = [...sites.map((s) => [s.id, s.nom]), ...si([...ids].some((id) => !parId(etat.sites, id)), ['', 'Lieu à préciser'])];
    const somme = (f) => emps.reduce((s, e) => s + (f(t.get(e.id)) ?? 0), 0);
    onglets.push({
      nom: PREFIXE_ONGLET + mois, entete: 3,
      rangs: [
        [`Heures de ${nomMois(mois)}${m.cloture ? '' : ' (provisoire)'}`],
        [`Mis à jour le ${quand}`],
        ['Employé', 'Statut', 'Société', ...colonnes.map(([, n]) => n), 'Total heures', ...si(montants, 'Taux horaire', 'Primes et ajustements', 'Total euros'), 'Fiche'],
        ...emps.map((e) => {
          const x = t.get(e.id);
          return [nomEmploye(e), STATUTS[e.statut], parId(etat.societes, e.societeId)?.nom ?? '', ...colonnes.map(([id]) => heures(x.parSite[id])), heures(x.minutes),
            ...si(montants, e.taux ?? '', x.montants || '', x.total ?? 'taux manquant'), m.fiches[e.id].valideeLe ? 'Validée' : 'À valider'];
        }),
        ['Total', '', '', ...colonnes.map(([id]) => heures(somme((x) => x.parSite[id]))), heures(somme((x) => x.minutes)),
          ...si(montants, '', Math.round(somme((x) => x.montants) * 100) / 100, Math.round(somme((x) => x.total) * 100) / 100), ''],
      ],
    });
    for (const e of emps) {
      const lignes = m.fiches[e.id].lignes.filter((l) => !l.exclue).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
      for (const l of lignes) {
        const s = parId(etat.sites, l.siteId);
        detail.push([mois, l.date ? date(l.date) : 'Total du mois', nomEmploye(e), STATUTS[e.statut], s?.nom ?? 'Lieu à préciser', parId(etat.groupes, s?.groupeId)?.nom ?? '', l.debut || '', heures(l.minutes)]);
      }
    }
  }

  const ouQuand = (e) => e.affectations.map((a) => `${parId(etat.sites, a.siteId)?.nom ?? '?'} ${formatAffectation(a)}`).join('\n');
  onglets.push(
    { nom: `${PREFIXE_ONGLET}Détail`, entete: 1, rangs: [['Mois', 'Date', 'Employé', 'Statut', 'Lieu', 'Groupe', 'Arrivée', 'Heures'], ...detail] },
    {
      nom: `${PREFIXE_ONGLET}Employés`, entete: 1,
      rangs: [['Nom', 'Statut', 'Société', 'Où et quand', ...si(mutuelle, 'Mutuelle', 'Attestation jusqu’au'), ...si(contacts, 'Téléphone', 'E-mail')],
        ...etat.employes.filter((e) => e.actif).map((e) => [nomEmploye(e), STATUTS[e.statut], parId(etat.societes, e.societeId)?.nom ?? '', ouQuand(e),
          ...si(mutuelle, e.statut === 'soustraitant' ? 'Non suivie' : MUTUELLES[e.mutuelle.type], date(e.mutuelle.fin)), ...si(contacts, e.telephone, e.email)])],
    },
    {
      nom: `${PREFIXE_ONGLET}Clients`, entete: 1,
      rangs: [['Lieu', 'Groupe', 'PDG', 'Responsable', 'Adresse', 'Qui y travaille, et quand', ...si(contacts, 'Téléphone', 'E-mail')],
        ...etat.sites.filter((s) => s.actif).map((s) => {
          const g = parId(etat.groupes, s.groupeId);
          return [s.nom, g?.nom ?? '', g?.pdg ?? '', s.responsable ?? '', s.adresse ?? '',
            etat.employes.filter((e) => e.actif).flatMap((e) => e.affectations.filter((a) => a.siteId === s.id).map((a) => `${nomEmploye(e)} ${formatAffectation(a)}`)).join('\n'),
            ...si(contacts, s.telephone ?? '', s.email ?? '')];
        })],
    },
  );
  return onglets;
}

export const urlValide = (u) => /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/.test(u);

export const nouvelleCle = () => [...globalThis.crypto.getRandomValues(new Uint8Array(24))].map((o) => o.toString(16).padStart(2, '0')).join('');

/** Envoie les onglets ; lève une erreur lisible en cas d'échec. */
export async function envoyer({ url, cle }, onglets, appel = fetch) {
  let r;
  try {
    // text/plain : requête « simple », la seule que Google Apps Script accepte depuis une autre page.
    const reponse = await appel(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ cle, onglets }) });
    r = await reponse.json();
  } catch {
    throw new Error('Google ne répond pas comme prévu. Vérifiez votre connexion, puis que l’accès est réglé sur « Tout le monde » dans le déploiement.');
  }
  if (!r?.ok) throw new Error(r?.erreur || 'La feuille Google a refusé la mise à jour.');
}

/** Script à coller dans Extensions > Apps Script de la feuille Google. */
export const scriptGoogle = (cle) => `// HL Heures : reçoit les heures et les écrit dans cette feuille.
// Gardez ce script pour vous : il contient votre clé.
// Il ne modifie que les onglets dont le nom commence par « ${PREFIXE_ONGLET.trim()} ».
const CLE = '${cle}';
const PREFIXE = '${PREFIXE_ONGLET}';

function doPost(e) {
  const verrou = LockService.getScriptLock();
  try {
    verrou.waitLock(20000);
    const recu = JSON.parse(e.postData.contents);
    if (recu.cle !== CLE) return repondre({ ok: false, erreur: 'Clé incorrecte : recopiez le script depuis HL Heures.' });
    const onglets = recu.onglets;
    if (!onglets.length || onglets.some(function (o) { return o.nom.indexOf(PREFIXE) !== 0; })) throw new Error('Onglets inattendus');
    const classeur = SpreadsheetApp.getActiveSpreadsheet();
    onglets.forEach(function (o, i) { ecrire(classeur, o, i); });
    const noms = onglets.map(function (o) { return o.nom; });
    classeur.getSheets().forEach(function (f) {
      if (f.getName().indexOf(PREFIXE) === 0 && noms.indexOf(f.getName()) < 0) classeur.deleteSheet(f);
    });
    return repondre({ ok: true });
  } catch (err) {
    return repondre({ ok: false, erreur: 'Erreur dans la feuille Google : ' + err.message });
  } finally {
    verrou.releaseLock();
  }
}

function ecrire(classeur, o, position) {
  const f = classeur.getSheetByName(o.nom) || classeur.insertSheet(o.nom, position);
  f.clear();
  const largeur = Math.max.apply(null, o.rangs.map(function (r) { return r.length; }));
  const formats = [];
  const valeurs = o.rangs.map(function (r) {
    const ligne = [], format = [];
    for (let c = 0; c < largeur; c++) {
      const v = r[c];
      if (v && v.d) {
        const d = v.d.split('-').map(Number);
        ligne.push(new Date(d[0], d[1] - 1, d[2], 12)); format.push('dd/mm/yyyy');
      } else if (typeof v === 'number') {
        ligne.push(v); format.push('#,##0.00');
      } else {
        // L'apostrophe force le texte : pas de formule, et les numéros gardent leur zéro.
        ligne.push(v ? "'" + v : ''); format.push('General');
      }
    }
    formats.push(format);
    return ligne;
  });
  const zone = f.getRange(1, 1, valeurs.length, largeur);
  zone.setNumberFormats(formats).setValues(valeurs).setVerticalAlignment('top');
  f.getRange(o.entete, 1, 1, largeur).setFontWeight('bold').setBackground('#ffd23f').setFontColor('#1b1a2e');
  f.setFrozenRows(o.entete);
}

function repondre(r) {
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}
`;
