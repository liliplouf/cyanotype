// export.js — Documents pour le comptable : tableaux (salariés, sous-traitance, détail), CSV Excel, texte.
import {
  moisDe, employesDuMois, ficheVide, totaux, parId, nomMois, dateFr, heuresDecimales, formatDuree, formatEuro,
  nomEmploye, MUTUELLES,
} from './modele.js';

function detailLieux(etat, t) {
  return Object.entries(t.parSite).map(([id, min]) => `${parId(etat.sites, id)?.nom ?? 'Lieu à préciser'} ${formatDuree(min)}`).join(' ; ');
}

/** Données d'un mois, salariés et sous-traitants séparés (et ceux dont le statut manque). */
export function recapitulatif(etat, mois) {
  const m = moisDe(etat, mois);
  const lignes = employesDuMois(etat, mois).filter((e) => !ficheVide(m.fiches[e.id])).map((e) => {
    const t = totaux(etat, mois, e.id);
    const f = m.fiches[e.id];
    return {
      id: e.id, nom: nomEmploye(e), statut: e.statut, societe: parId(etat.societes, e.societeId)?.nom ?? '', taux: e.taux, tauxType: e.tauxType,
      heuresContrat: e.heuresContrat, minutes: t.minutes, lieux: detailLieux(etat, t), salaire: t.salaire, montants: t.montants,
      libelles: f.montants.map((x) => `${x.libelle || 'Montant'} ${formatEuro(x.montant)}`).join(' ; '),
      total: t.total, mutuelle: MUTUELLES[e.mutuelle.type], valide: !!f.valideeLe,
    };
  });
  const de = (s) => lignes.filter((l) => l.statut === s);
  const societes = [...new Set(de('soustraitant').map((l) => l.societe))].sort((a, b) => a.localeCompare(b, 'fr'));
  return { cloture: m.cloture, salaries: de('salarie'), soustraitants: de('soustraitant').sort((a, b) => a.societe.localeCompare(b.societe, 'fr')), aPreciser: de(''), societes };
}

export const somme = (lignes, champ) => Math.round(lignes.reduce((s, l) => s + (l[champ] ?? 0), 0) * 100) / 100;

const nombre = (n) => (n == null ? '' : { n: String(n).replace('.', ',') });
function cellule(v) {
  if (v && typeof v === 'object') return v.n; // nombre
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // pas de formule cachée dans un nom
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
/** CSV pour Excel français : points-virgules, virgule décimale, BOM UTF-8. */
export const csv = (rangs) => '\ufeff' + rangs.map((r) => r.map(cellule).join(';')).join('\r\n') + '\r\n';

const h = (min) => ({ n: heuresDecimales(min) });

export function csvSalaries(etat, mois) {
  const { salaries: s } = recapitulatif(etat, mois);
  return csv([
    ['Mois', 'Salarié', 'Heures au contrat', 'Heures retenues', 'Taux horaire', 'Net ou brut', 'Montant des heures', 'Primes et ajustements', 'Détail des primes', 'Total', 'Mutuelle', 'Heures par lieu'],
    ...s.map((l) => [nomMois(mois), l.nom, nombre(l.heuresContrat), h(l.minutes), nombre(l.taux), l.tauxType, nombre(l.salaire), nombre(l.montants), l.libelles, nombre(l.total), l.mutuelle, l.lieux]),
    ['', 'TOTAL', '', h(somme(s, 'minutes')), '', '', nombre(somme(s, 'salaire')), nombre(somme(s, 'montants')), '', nombre(somme(s, 'total')), '', ''],
  ]);
}
export function csvSousTraitance(etat, mois) {
  const { soustraitants: s } = recapitulatif(etat, mois);
  return csv([
    ['Mois', 'Société', 'Intervenant', 'Heures retenues', 'Taux horaire', 'Montant des heures', 'Primes et ajustements', 'Détail des primes', 'Total', 'Heures par lieu'],
    ...s.map((l) => [nomMois(mois), l.societe, l.nom, h(l.minutes), nombre(l.taux), nombre(l.salaire), nombre(l.montants), l.libelles, nombre(l.total), l.lieux]),
    ['', '', 'TOTAL', h(somme(s, 'minutes')), '', nombre(somme(s, 'salaire')), nombre(somme(s, 'montants')), '', nombre(somme(s, 'total')), ''],
  ]);
}
export function csvDetail(etat, mois) {
  const m = moisDe(etat, mois);
  const rangs = [];
  for (const e of employesDuMois(etat, mois)) {
    for (const l of m.fiches[e.id]?.lignes ?? []) {
      const site = parId(etat.sites, l.siteId);
      rangs.push([nomEmploye(e), e.statut === 'soustraitant' ? 'Sous-traitance' : e.statut === 'salarie' ? 'Salarié' : 'À préciser', l.date ? dateFr(l.date) : 'Total du mois',
        site?.nom ?? 'À préciser', parId(etat.groupes, site?.groupeId)?.nom ?? '', l.debut || '', l.declare == null ? '' : h(l.declare), h(l.exclue ? 0 : l.minutes), l.note ?? '']);
    }
  }
  return csv([['Employé', 'Statut', 'Date', 'Lieu', 'Groupe', 'Arrivée', 'Heures déclarées', 'Heures retenues', 'Note'], ...rangs]);
}

/** Message pour le comptable : uniquement les salariés ; la sous-traitance est rappelée à part. */
export function texteComptable(etat, mois) {
  const r = recapitulatif(etat, mois);
  const t = [`${etat.reglages.entreprise ? `${etat.reglages.entreprise} — ` : ''}Heures de ${nomMois(mois)}${r.cloture ? '' : ' (PROVISOIRE)'}`, '', `SALARIÉS (${r.salaries.length}) — feuilles de paie à établir`];
  for (const l of r.salaries) {
    t.push(`- ${l.nom} : ${formatDuree(l.minutes)} (${heuresDecimales(l.minutes)} h)${l.taux == null ? '' : ` × ${formatEuro(l.taux)} ${l.tauxType}`}${l.libelles ? ` ; ${l.libelles}` : ''} ; total ${formatEuro(l.total ?? NaN)} ; mutuelle : ${l.mutuelle}`);
  }
  t.push(`Total salariés : ${formatDuree(somme(r.salaries, 'minutes'))}, ${formatEuro(somme(r.salaries, 'total'))}`);
  if (r.soustraitants.length) {
    t.push('', 'SOUS-TRAITANCE — pour contrôle des factures, pas de feuille de paie');
    for (const s of r.societes) {
      const x = r.soustraitants.filter((l) => l.societe === s);
      t.push(`- ${s || 'Société à préciser'} : ${x.length} intervenant${x.length > 1 ? 's' : ''}, ${formatDuree(somme(x, 'minutes'))}, ${formatEuro(somme(x, 'total'))}`);
    }
  }
  return t.join('\n');
}
