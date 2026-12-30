// controles.js — Contrôles de cohérence d'un mois. Fonction pure : (état, mois, aujourd'hui) → anomalies.
// Niveaux : 'bloquant' (empêche la clôture), 'alerte' (à corriger ou à confirmer), 'info'.
// `cle` contient les valeurs en cause : une alerte confirmée réapparaît si les chiffres changent.
import {
  moisDe, employesDuMois, nomEmploye, parId, totaux, prevuDuMois, lignesRetenues, ficheVide, formatDuree,
  formatEuro, numeroJour, jourSemaine, dateCourte, dateFr, lireHeure, decalerMois, dateDeNumero, presentCeMois,
} from './modele.js';

export const TEMPS_PLEIN = 9100; // 151h40 par mois
const MAX_MOIS = 208 * 60; // 48 h par semaine en moyenne sur un mois
const ORDRE = { bloquant: 0, alerte: 1, info: 2 };

const liste = (t, max = 5) => t.slice(0, max).join(', ') + (t.length > max ? ` et ${t.length - max} autres` : '');

export function controler(etat, mois, aujourdhui) {
  const res = [];
  const m = moisDe(etat, mois);
  const r = etat.reglages;
  const nomSite = (id) => parId(etat.sites, id)?.nom ?? 'lieu inconnu';

  for (const e of employesDuMois(etat, mois)) {
    const f = m.fiches[e.id];
    const nom = nomEmploye(e);
    const ajoute = (niveau, code, titre, detail = '') =>
      res.push({ niveau, cle: `${e.id}|${code}`, employeId: e.id, employe: nom, titre, detail });

    // — Dossier de l'employé
    if (!e.statut) ajoute('bloquant', 'statut', 'Statut à préciser', 'Salarié ou sous-traitance ? Le comptable ne reçoit une feuille de paie à faire que pour les salariés.');
    if (e.statut === 'soustraitant' && !parId(etat.societes, e.societeId)) ajoute('bloquant', 'societe', 'Société de sous-traitance manquante');
    if (e.statut === 'salarie') {
      const mu = e.mutuelle;
      if (!mu.type) ajoute('alerte', 'mutuelle', 'Mutuelle à renseigner', 'Mutuelle de l’entreprise, CMU / CSS ou autre dispense.');
      if (mu.type === 'cmu' || mu.type === 'autre') {
        if (!mu.fin) ajoute('alerte', 'mutuelle-date', 'Date de fin de l’attestation mutuelle manquante', 'Sans attestation à jour, la dispense de mutuelle d’entreprise n’est pas justifiée.');
        else if (mu.fin < aujourdhui) ajoute('alerte', `mutuelle-fin-${mu.fin}`, 'Attestation mutuelle expirée', `Depuis le ${dateFr(mu.fin)}. Demander la nouvelle attestation.`);
        else if (numeroJour(mu.fin) - numeroJour(aujourdhui) <= 60) ajoute('info', `mutuelle-bientot-${mu.fin}`, 'Attestation mutuelle bientôt expirée', `Fin le ${dateFr(mu.fin)}.`);
      }
      const min = e.tauxType === 'brut' ? r.minBrut : r.minNet;
      if (e.taux != null && min != null && e.taux < min) {
        ajoute('alerte', `taux-${e.taux}-${min}`, 'Taux horaire sous le minimum', `${formatEuro(e.taux)} ${e.tauxType} de l’heure, minimum réglé à ${formatEuro(min)}.`);
      }
    }

    // — Déclaration manquante
    if (ficheVide(f)) {
      const avant = !ficheVide(moisDe(etat, decalerMois(mois, -1)).fiches[e.id]);
      if (presentCeMois(e, mois) && (e.affectations.length || avant)) ajoute('alerte', 'absente', 'Aucune heure déclarée', e.affectations.length ? 'Pourtant des interventions sont prévues au planning.' : 'Il y en avait le mois précédent.');
      continue;
    }

    const lignes = lignesRetenues(f);
    const t = totaux(etat, mois, e.id);
    if (!f.valideeLe) ajoute('bloquant', 'validation', 'Fiche à valider', 'Vérifier les lignes puis cliquer sur « Valider la fiche ».');
    if (t.minutes && e.taux == null) ajoute('bloquant', 'taux', 'Taux horaire manquant');

    if (t.montants && !t.minutes && e.statut !== 'soustraitant') ajoute('alerte', `forfait-${t.montants}`, 'Montant sans heures', `${formatEuro(t.montants)} sans aucune heure : une feuille de paie doit indiquer des heures.`);

    // — Lignes
    for (const l of lignes) {
      const quand = l.date ? dateCourte(l.date) : 'total du mois';
      if (!parId(etat.sites, l.siteId)) ajoute('bloquant', `lieu-${l.id}`, 'Lieu à préciser', `${quand}, ${formatDuree(l.minutes)}${l.note ? ` — « ${l.note} »` : ''}`);
      else if (!parId(etat.sites, l.siteId).actif) ajoute('alerte', `inactif-${l.siteId}`, `Heures chez un client arrêté : ${nomSite(l.siteId)}`);
      if (!(l.minutes > 0)) ajoute('bloquant', `duree-${l.id}`, 'Durée nulle ou manquante', quand);
      if (l.date && l.date.slice(0, 7) !== mois) ajoute('bloquant', `mois-${l.id}`, 'Date hors du mois', dateFr(l.date));
      if (l.date && ((e.debut && l.date < e.debut) || (e.fin && l.date > e.fin))) ajoute('alerte', `contrat-${l.date}`, 'Travail hors des dates de contrat', quand);
      if (l.minutes % 5) ajoute('alerte', `minutes-${l.id}-${l.minutes}`, 'Durée inhabituelle', `${quand}, ${nomSite(l.siteId)} : ${formatDuree(l.minutes)}. Confusion entre heures décimales et minutes ? (99,45 h = 99h27, pas 99h45)`);
      if (l.date && l.date > aujourdhui) ajoute('alerte', `futur-${l.id}-${l.date}`, 'Date dans le futur', quand);
    }
    const sansDate = lignes.filter((l) => !l.date);
    if (sansDate.length) ajoute('info', 'sans-date', 'Heures sans détail par jour', 'Doublons, durées par jour et par semaine ne peuvent pas être vérifiés pour ces heures.');

    // — Doublons et chevauchements
    const datees = lignes.filter((l) => l.date).sort((a, b) => (a.date + (a.debut ?? '')).localeCompare(b.date + (b.debut ?? '')));
    const doublon = new Set();
    datees.forEach((a, i) => {
      const da = a.debut ? numeroJour(a.date) * 1440 + lireHeure(a.debut) : null;
      for (const b of datees.slice(i + 1)) {
        const db = b.debut ? numeroJour(b.date) * 1440 + lireHeure(b.debut) : null;
        if (da !== null && db !== null) {
          if (da < db + b.minutes && db < da + a.minutes) {
            ajoute('bloquant', `chevauche-${a.id}-${b.id}`, 'Deux interventions en même temps', `${dateCourte(a.date)} : ${nomSite(a.siteId)} à ${a.debut} (${formatDuree(a.minutes)}) et ${nomSite(b.siteId)} à ${b.debut} (${formatDuree(b.minutes)})`);
          }
        } else if (a.date === b.date && a.siteId === b.siteId && a.minutes === b.minutes && !doublon.has(b.id)) {
          doublon.add(b.id);
          ajoute('alerte', `doublon-${a.id}-${b.id}`, 'Doublon possible', `${dateCourte(a.date)}, ${nomSite(a.siteId)} : deux fois ${formatDuree(a.minutes)}`);
        }
      }
    });

    // — Durées par jour, par semaine (à cheval sur les mois voisins), jours de suite
    const parJour = new Map();
    for (const mo of [decalerMois(mois, -1), mois, decalerMois(mois, 1)]) {
      for (const l of lignesRetenues(moisDe(etat, mo).fiches[e.id])) {
        if (l.date) parJour.set(l.date, (parJour.get(l.date) ?? 0) + l.minutes);
      }
    }
    const semaines = new Map();
    let suite = 0, veille = null;
    for (const [date, min] of [...parJour].sort(([a], [b]) => a.localeCompare(b))) {
      const n = numeroJour(date);
      const ici = date.slice(0, 7) === mois;
      if (ici && min > 1440) ajoute('bloquant', `jour24-${date}`, 'Plus de 24 h dans une journée', dateCourte(date));
      else if (ici && min > r.maxJour * 60) ajoute('alerte', `jour-${date}-${min}`, `Journée de plus de ${r.maxJour} h`, `${dateCourte(date)} : ${formatDuree(min)}`);
      const lundi = n - jourSemaine(date) + 1;
      const s = semaines.get(lundi) ?? { min: 0, ici: false };
      s.min += min;
      s.ici ||= ici;
      semaines.set(lundi, s);
      suite = veille === n - 1 ? suite + 1 : 1;
      veille = n;
      if (suite === 7 && ici) ajoute('alerte', `repos-${date}`, '7 jours de travail d’affilée', `Jusqu’au ${dateCourte(date)} : pas de jour de repos.`);
    }
    for (const [lundi, s] of semaines) {
      if (!s.ici) continue;
      const lib = `Semaine du ${dateCourte(dateDeNumero(lundi))} : ${formatDuree(s.min)}`;
      if (s.min > r.maxSemaine * 60) ajoute('alerte', `semaine-${lundi}-${s.min}`, `Semaine de plus de ${r.maxSemaine} h`, lib);
      else if (s.min > 35 * 60 && e.statut === 'salarie') ajoute('alerte', `sup-${lundi}-${s.min}`, 'Semaine de plus de 35 h', `${lib}. Heures supplémentaires à signaler au comptable.`);
    }

    // — Total du mois et contrat
    if (t.minutes > MAX_MOIS) ajoute('alerte', `max-mois-${t.minutes}`, 'Total du mois très élevé', `${formatDuree(t.minutes)}, soit plus de 48 h par semaine en moyenne.`);
    else if (t.minutes > TEMPS_PLEIN && e.statut === 'salarie') ajoute('alerte', `plein-${t.minutes}`, 'Plus qu’un temps plein', `${formatDuree(t.minutes)} pour 151h40 : heures supplémentaires à signaler au comptable.`);
    if (e.statut === 'salarie' && e.heuresContrat) {
      const d = t.minutes - Math.round(e.heuresContrat * 60);
      if (Math.abs(d) >= 30) ajoute('alerte', `contrat-heures-${d}`, d > 0 ? 'Plus d’heures que le contrat' : 'Moins d’heures que le contrat', `${formatDuree(t.minutes)} pour ${formatDuree(Math.round(e.heuresContrat * 60))} prévues (${d > 0 ? '+' : ''}${formatDuree(d)}).`);
    }

    // — Comparaison avec le planning, lieu par lieu
    if (e.affectations.length) {
      const prevu = prevuDuMois(e, mois);
      for (const siteId of new Set([...prevu.map((p) => p.siteId), ...lignes.map((l) => l.siteId)])) {
        if (!parId(etat.sites, siteId)) continue;
        const p = prevu.filter((x) => x.siteId === siteId);
        const fait = t.parSite[siteId] ?? 0;
        if (!e.affectations.some((a) => a.siteId === siteId)) {
          ajoute('alerte', `hors-planning-${siteId}-${fait}`, `Pas affecté à ce lieu : ${nomSite(siteId)}`, `${formatDuree(fait)} déclarées. Remplacement ?`);
          continue;
        }
        if (p.some((x) => !x.minutes)) continue; // horaires non précisés : rien à comparer
        const attendu = p.reduce((s, x) => s + x.minutes, 0);
        const d = fait - attendu;
        if (Math.abs(d) < 60 || Math.abs(d) <= (attendu * r.ecartPct) / 100) continue;
        const dates = new Set(lignes.filter((l) => l.siteId === siteId).map((l) => l.date));
        const manquants = dates.has(null) ? [] : [...new Set(p.map((x) => x.date))].filter((x) => !dates.has(x));
        ajoute('alerte', `ecart-${siteId}-${fait}-${attendu}`, `Écart avec le planning : ${nomSite(siteId)}`,
          `${formatDuree(fait)} pour ${formatDuree(attendu)} prévues (${d > 0 ? '+' : ''}${formatDuree(d)}).${d < 0 && manquants.length ? ` Jours prévus sans heures : ${liste(manquants.map(dateCourte))}.` : ''}`);
      }
    }
  }

  // Une même anomalie peut être détectée par plusieurs lignes : on ne garde que la première.
  const vues = new Set();
  return res
    .filter((a) => !vues.has(a.cle) && vues.add(a.cle))
    .map((a) => ({ ...a, vu: a.niveau !== 'bloquant' && !!m.vus[a.cle] }))
    .sort((a, b) => ORDRE[a.niveau] - ORDRE[b.niveau] || a.employe.localeCompare(b.employe, 'fr'));
}

/** Ce qui empêche encore la clôture : anomalies bloquantes et alertes non confirmées. */
export const restantes = (anomalies) => anomalies.filter((a) => a.niveau === 'bloquant' || (a.niveau === 'alerte' && !a.vu));
