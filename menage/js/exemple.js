// exemple.js — Entreprise fictive, pour découvrir l'application.
import { etatVide, nouvelEmploye, joursDuMois, jourSemaine, dureeEntre, assurerFiche } from './modele.js';

export function etatExemple(mois) {
  const e = etatVide();
  e.exemple = true;
  Object.assign(e.reglages, { entreprise: 'Éclat Propreté (exemple)', telephone: '06 00 00 00 00', emailComptable: 'comptable@exemple.fr' });
  e.groupes = [{ id: 'g1', nom: 'Groupe Belle Table', pdg: 'Hélène Marchand', telephone: '06 00 00 00 01', email: 'direction@exemple.fr' }];
  const site = (id, nom, groupeId, responsable) => ({ id, nom, groupeId, responsable, telephone: '', email: '', adresse: '', notes: '', actif: true });
  e.sites = [
    site('s1', 'Le Grand Café', 'g1', 'Marc Tessier'), site('s2', 'Brasserie du Port', 'g1', 'Inès Caron'),
    site('s3', 'La Petite Cour', 'g1', 'Paul Rivet'), site('s4', 'Cabinet Orme', '', 'Lucie Blin'), site('s5', 'Bureaux Delta', '', 'Yann Morel'),
  ];
  e.societes = [{ id: 'c1', nom: 'Net Services', contact: 'Sophie Lang', telephone: '', email: '' }];
  const an = +mois.slice(0, 4);
  const semaine = [1, 2, 3, 4, 5];
  const employe = (id, prenom, nom, plus) => ({ ...nouvelEmploye(), id, prenom, nom, statut: 'salarie', taux: 13, tauxType: 'brut', debut: `${an - 2}-03-01`, ...plus });
  const a = (siteId, jours, debut, fin) => ({ siteId, jours, debut, fin });
  e.employes = [
    employe('e1', 'Awa', 'Exemple', { mutuelle: { type: 'entreprise', fin: '', note: '' }, affectations: [a('s1', semaine, '06:00', '09:00'), a('s4', [2, 4], '18:00', '20:00')] }),
    employe('e2', 'Bruno', 'Exemple', { mutuelle: { type: 'cmu', fin: `${an - 1}-10-31`, note: '' }, affectations: [a('s2', [1, 2, 3, 4, 5, 6], '06:30', '09:00')] }),
    employe('e3', 'Chloé', 'Exemple', { affectations: [a('s3', semaine, '07:00', '09:30')] }),
    employe('e4', 'Driss', 'Exemple', { statut: 'soustraitant', societeId: 'c1', taux: 22, affectations: [a('s5', [1, 3, 5], '19:00', '21:30')] }),
    employe('e5', 'Elsa', 'Exemple', { statut: 'soustraitant', societeId: 'c1', taux: 22, affectations: [a('s1', [6, 7], '08:00', '11:00')] }),
  ];
  let n = 0;
  for (const x of e.employes.filter((y) => y.id !== 'e5')) {
    const f = assurerFiche(e, mois, x.id);
    f.recueLe = `${mois}-28`;
    for (const date of joursDuMois(mois)) {
      for (const p of x.affectations) {
        if (!p.jours.includes(jourSemaine(date))) continue;
        if (x.id === 'e3' && +date.slice(8) > 17) continue; // Chloé : jours manquants
        const minutes = dureeEntre(p.debut, p.fin);
        f.lignes.push({ id: `l${n++}`, siteId: p.siteId, date, debut: p.debut, minutes, declare: minutes, exclue: false, note: '' });
      }
    }
  }
  const fiches = e.mois[mois].fiches;
  fiches.e1.valideeLe = `${mois}-28`;
  fiches.e1.montants.push({ id: 'm1', libelle: 'Sortie des poubelles', montant: 40 });
  const l = fiches.e2.lignes[3]; // Bruno : chevauchement et un ajustement
  fiches.e2.lignes.push({ id: 'lx', siteId: 's1', date: l.date, debut: '08:30', minutes: 90, declare: 90, exclue: false, note: '' });
  fiches.e2.lignes[6].minutes = 120;
  fiches.e2.message = 'J’ai remplacé une collègue au Grand Café.';
  return e;
}
