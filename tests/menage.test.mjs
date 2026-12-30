// Tests de « HL Heures » (menage/) : durées, dates, totaux, contrôles, échanges, exports.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../menage/js/modele.js';
import { controler, restantes } from '../menage/js/controles.js';
import * as X from '../menage/js/echange.js';
import * as E from '../menage/js/export.js';
import * as P from '../menage/js/partage.js';
import { etatExemple } from '../menage/js/exemple.js';

const MOIS = '2026-11', JOUR = '2026-12-02';
let n = 0;
const ligne = (date, minutes, plus = {}) => ({ id: `l${n++}`, siteId: 's1', date, debut: '', minutes, declare: minutes, exclue: false, note: '', ...plus });
function base(lignes = [], employe = {}, fiche = {}) {
  const e = M.etatVide();
  e.sites = [{ id: 's1', nom: 'Resto Un', groupeId: '', actif: true }, { id: 's2', nom: 'Resto Deux', groupeId: '', actif: true }];
  e.societes = [{ id: 'c1', nom: 'Presta' }];
  e.employes = [{ ...M.nouvelEmploye(), id: 'e1', prenom: 'Awa', statut: 'salarie', taux: 9, mutuelle: { type: 'entreprise', fin: '', note: '' }, ...employe }];
  Object.assign(M.assurerFiche(e, MOIS, 'e1'), { recueLe: JOUR, valideeLe: JOUR, lignes }, fiche);
  return e;
}
const titres = (e, jour = JOUR) => controler(e, MOIS, jour).map((a) => a.titre);
const a = (titre, e, jour) => assert.ok(titres(e, jour).some((t) => t.includes(titre)), `« ${titre} » attendu dans ${titres(e, jour)}`);
const pas = (titre, e) => assert.ok(!titres(e).some((t) => t.includes(titre)), `« ${titre} » inattendu`);

describe('durées et dates', () => {
  test('lireDuree', () => {
    for (const [t, v] of [['7h30', 450], ['7:30', 450], ['7,5', 450], ['7.5', 450], ['7h', 420], ['45 min', 45], ['99h45', 5985], ['99,45', 5967], ['218,5', 13110], ['7h75', null], ['abc', null], ['', null], ['-3', null]]) assert.equal(M.lireDuree(t), v, t);
  });
  test('formatDuree', () => { assert.equal(M.formatDuree(450), '7h30'); assert.equal(M.formatDuree(5), '0h05'); assert.equal(M.formatDuree(-90), '−1h30'); });
  test('dureeEntre passe minuit', () => { assert.equal(M.dureeEntre('22:00', '01:30'), 210); assert.equal(M.dureeEntre('06:00', '06:00'), null); });
  test('dates', () => {
    assert.equal(M.jourSemaine('2026-12-30'), 3);
    assert.equal(M.decalerMois('2026-01', -1), '2025-12');
    assert.equal(M.decalerMois('2026-12', 1), '2027-01');
    assert.equal(M.joursDuMois('2028-02').length, 29);
    assert.equal(M.moisATraiter('2027-01-04'), '2026-12');
    assert.equal(M.moisATraiter('2026-12-30'), '2026-12');
    assert.equal(M.formatJours([1, 2, 3, 4, 5]), 'lun–ven');
    assert.equal(M.formatJours([1, 3]), 'lun, mer');
  });
});

describe('totaux', () => {
  test('heures × taux + primes, au centime', () => {
    const e = base([ligne(null, 5967)], {}, { montants: [{ id: 'm', libelle: 'Poubelles', montant: 150 }] });
    const t = M.totaux(e, MOIS, 'e1');
    assert.equal(t.salaire, 895.05);
    assert.equal(t.total, 1045.05);
  });
  test('lignes retirées non comptées, mais toujours déclarées', () => {
    const t = M.totaux(base([ligne(null, 60), ligne(null, 120, { exclue: true })]), MOIS, 'e1');
    assert.deepEqual([t.minutes, t.declarees], [60, 180]);
  });
  test('taux manquant : pas de total inventé', () => assert.equal(M.totaux(base([ligne(null, 60)], { taux: null }), MOIS, 'e1').total, null));
  test('la clôture fige taux et statut', () => {
    const e = base([ligne(null, 60)]);
    M.cloturer(e, MOIS, JOUR);
    Object.assign(e.employes[0], { taux: 20, statut: 'soustraitant' });
    assert.equal(M.totaux(e, MOIS, 'e1').total, 9);
    assert.equal(E.recapitulatif(e, MOIS).salaries.length, 1);
  });
});

describe('contrôles', () => {
  test('mois correct : rien à régler', () => assert.deepEqual(restantes(controler(base([ligne('2026-11-03', 120, { debut: '06:00' })]), MOIS, JOUR)), []));
  test('chevauchement, y compris après minuit ; pas quand les heures se touchent', () => {
    a('en même temps', base([ligne('2026-11-03', 120, { debut: '06:00' }), ligne('2026-11-03', 60, { debut: '07:30' })]));
    a('en même temps', base([ligne('2026-11-03', 180, { debut: '23:00' }), ligne('2026-11-04', 60, { debut: '01:00' })]));
    pas('en même temps', base([ligne('2026-11-03', 120, { debut: '06:00' }), ligne('2026-11-03', 60, { debut: '08:00' })]));
  });
  test('doublon sans heure d’arrivée', () => a('Doublon', base([ligne('2026-11-03', 120), ligne('2026-11-03', 120)])));
  test('date hors du mois, lieu inconnu, durée nulle', () => {
    a('hors du mois', base([ligne('2026-10-31', 60)]));
    a('Lieu à préciser', base([ligne('2026-11-03', 60, { siteId: '' })]));
    a('Durée nulle', base([ligne('2026-11-03', 0)]));
  });
  test('confusion minutes / décimales', () => { a('Durée inhabituelle', base([ligne(null, M.lireDuree('99,45'))])); pas('Durée inhabituelle', base([ligne(null, M.lireDuree('99h45'))])); });
  test('journée, semaine (mois voisin compris), repos', () => {
    a('Journée de plus de 10 h', base([ligne('2026-11-03', 660)]));
    const e = base([ligne('2026-11-30', 600)]); // lundi ; la semaine continue en décembre
    M.assurerFiche(e, '2026-12', 'e1').lignes = ['01', '02', '03', '04'].map((j) => ligne(`2026-12-${j}`, 590));
    a('Semaine de plus de 48 h', e);
    a('7 jours', base([2, 3, 4, 5, 6, 7, 8].map((j) => ligne(`2026-11-0${j}`, 60))));
  });
  test('totaux mensuels : temps plein et plafond', () => { a('temps plein', base([ligne(null, 10000)])); a('très élevé', base([ligne(null, 13110)])); });
  test('contrat', () => { a('Plus d’heures', base([ligne(null, 7020)], { heuresContrat: 75 })); a('Moins d’heures', base([ligne(null, 60)], { heuresContrat: 75 })); });
  test('statut, société, taux, validation : bloquants', () => {
    a('Statut', base([ligne(null, 60)], { statut: '' }));
    a('Société', base([ligne(null, 60)], { statut: 'soustraitant' }));
    a('Taux horaire manquant', base([ligne(null, 60)], { taux: null }));
    a('à valider', base([ligne(null, 60)], {}, { valideeLe: null }));
  });
  test('taux minimum, seulement si le seuil est réglé et pour le bon type', () => {
    const e = base([ligne(null, 60)]);
    pas('minimum', e);
    e.reglages.minBrut = 12; pas('minimum', e);
    e.reglages.minNet = 9.5; a('minimum', e);
  });
  test('mutuelle : suivie pour les salariés seulement', () => {
    const vide = { type: '', fin: '', note: '' };
    a('Mutuelle à renseigner', base([ligne(null, 60)], { mutuelle: vide }));
    a('expirée', base([ligne(null, 60)], { mutuelle: { type: 'cmu', fin: '2026-10-01' } }));
    a('Date de fin', base([ligne(null, 60)], { mutuelle: { type: 'cmu', fin: '' } }));
    const st = titres(base([ligne(null, 60)], { statut: 'soustraitant', societeId: 'c1', mutuelle: vide }));
    assert.ok(!st.some((t) => /mutuelle/i.test(t)));
  });
  test('planning : absence, écart, lieu non prévu', () => {
    const planning = { affectations: [{ siteId: 's1', jours: [1], debut: '06:00', fin: '08:00' }] }; // 5 lundis en novembre 2026
    a('Aucune heure', base([], planning, { recueLe: null }));
    a('Écart avec le planning', base([ligne('2026-11-02', 120)], planning));
    a('Pas affecté', base([ligne('2026-11-03', 120, { siteId: 's2' })], planning));
    pas('Écart', base([2, 9, 16, 23, 30].map((j) => ligne(`2026-11-${String(j).padStart(2, '0')}`, 120)), planning));
  });
  test('une alerte confirmée revient si les chiffres changent', () => {
    const e = base([ligne('2026-11-03', 660)]);
    const [x] = restantes(controler(e, MOIS, JOUR));
    M.assurerMois(e, MOIS).vus[x.cle] = JOUR;
    assert.equal(restantes(controler(e, MOIS, JOUR)).length, 0);
    e.mois[MOIS].fiches.e1.lignes[0].minutes = 700;
    assert.equal(restantes(controler(e, MOIS, JOUR)).length, 1);
  });
  test('forfait sans heures', () => a('Montant sans heures', base([], {}, { montants: [{ id: 'm', libelle: 'Forfait', montant: 200 }] })));
});

describe('échanges', () => {
  test('invitation : aller-retour, sans taux ni salaire', () => {
    const e = base([], { prenom: 'Zoé', affectations: [{ siteId: 's1', jours: [1, 2], debut: '22:00', fin: '01:00' }] });
    const brut = X.creerInvitation(e, e.employes[0]);
    assert.ok(!/taux|salaire/.test(JSON.stringify(brut)));
    const i = X.lireInvitation(X.encoder(brut));
    assert.equal(i.prenom, 'Zoé');
    assert.deepEqual(i.lieux, [{ id: 's1', nom: 'Resto Un' }]);
    assert.deepEqual(i.habitudes, [{ lieu: 's1', jours: [1, 2], debut: 1320, minutes: 180 }]);
  });
  const lignes = [{ date: '2026-11-03', lieu: 's1', autre: '', debut: '06:00', minutes: 120 }, { date: '2026-11-04', lieu: '', autre: 'Café été', debut: '', minutes: 60 }];
  const code = X.encoder(X.creerDeclaration({ id: 'e1', mois: MOIS, message: 'Merci 🙂', lignes, quand: JOUR }));
  test('déclaration : retrouvée dans un message, puis enregistrée', () => {
    const d = X.lireDeclaration(X.extraireCode(`Bonjour\nhttps://x.fr/menage/#d=${code}\nmerci`, 'd'));
    assert.equal(d.message, 'Merci 🙂');
    const e = base([ligne('2026-11-10', 30, { declare: null }), ligne('2026-11-11', 45)]);
    X.appliquerDeclaration(e, d, JOUR);
    const f = e.mois[MOIS].fiches.e1;
    assert.deepEqual(f.lignes.map((l) => [l.date, l.siteId, l.debut, l.minutes, l.declare]), [['2026-11-03', 's1', '06:00', 120, 120], ['2026-11-04', '', '', 60, 60], ['2026-11-10', 's1', '', 30, null]]);
    assert.equal(f.valideeLe, null);
    a('Lieu à préciser', e);
  });
  test('refus : mois clôturé, employé inconnu, contenu invalide', () => {
    const d = X.lireDeclaration(code);
    const e = base([ligne(null, 60)]);
    M.cloturer(e, MOIS, JOUR);
    assert.throws(() => X.appliquerDeclaration(e, d, JOUR), /clôturé/);
    assert.throws(() => X.appliquerDeclaration(base(), { ...d, employeId: 'zz' }, JOUR), /inconnu/);
    for (const l of [[[31, 0, 0, 60]], [[1, 0, 0, -5]], [[1, 0, 9999, 60]], [['1', 0, 0, 60]]]) assert.throws(() => X.lireDeclaration(X.encoder({ v: 1, i: 'e1', m: MOIS, s: ['s1'], l })));
    assert.throws(() => X.lireDeclaration(code.slice(0, 30)));
  });
  test('un mois chargé (60 interventions) tient dans un lien raisonnable', () => {
    const l = Array.from({ length: 60 }, (_, i) => ({ date: `2026-11-${String((i % 30) + 1).padStart(2, '0')}`, lieu: `s${i % 4}abcdef`, debut: '06:30', minutes: 150 }));
    assert.ok(X.encoder(X.creerDeclaration({ id: 'e1', mois: MOIS, message: '', lignes: l, quand: JOUR })).length < 1800);
  });
  test('numéros de téléphone', () => { assert.equal(X.numeroInternational('06 12 34 56 78'), '33612345678'); assert.equal(X.numeroInternational('+32 470 00'), '3247000'); });
});

describe('exports et sauvegarde', () => {
  test('salariés et sous-traitance ne se mélangent pas', () => {
    const e = etatExemple(MOIS);
    assert.ok(E.csvSalaries(e, MOIS).includes('Awa') && !E.csvSalaries(e, MOIS).includes('Driss'));
    assert.ok(E.csvSousTraitance(e, MOIS).includes('Driss') && !E.csvSousTraitance(e, MOIS).includes('Awa'));
    assert.match(E.texteComptable(e, MOIS), /PROVISOIRE/);
  });
  test('CSV : BOM, virgule décimale, guillemets, pas de formule ; nombres négatifs intacts', () => {
    const e = base([ligne(null, 450)], { prenom: '=1+1', nom: 'A;"B"' }, { montants: [{ id: 'm', libelle: 'Avance', montant: -100 }] });
    const t = E.csvSalaries(e, MOIS);
    assert.ok(t.startsWith('\ufeff') && t.includes(`"'=1+1 A;""B"""`) && t.includes(';7,5;9;') && t.includes(';-100;'));
  });
  test('sauvegarde : aller-retour ; fichier étranger refusé', () => {
    const e = etatExemple(MOIS);
    assert.deepEqual(M.normaliser(JSON.parse(JSON.stringify(e))), e);
    assert.throws(() => M.normaliser({ foo: 1 }));
  });
  test('l’exemple montre les principaux contrôles', () => {
    const e = etatExemple(MOIS);
    for (const t of ['en même temps', 'expirée', 'Mutuelle à renseigner', 'Aucune heure', 'Écart avec le planning']) a(t, e);
  });
});

describe('partage Google Sheets', () => {
  const secret = () => {
    const e = base([ligne('2026-11-03', 450, { note: 'code 4321' })], { telephone: '0611', email: 'a@b.fr', mutuelle: { type: 'cmu', fin: '2027-05-01', note: '' }, notes: 'NOTE' }, { montants: [{ id: 'm', libelle: 'Avance', montant: -10 }], message: 'MSG' });
    e.sites[0].notes = 'digicode';
    return e;
  };
  const choix = (o = {}) => ({ montants: false, mutuelle: false, contacts: false, ...o });
  test('par défaut : ni euros, ni mutuelle, ni coordonnées ; notes et messages jamais', () => {
    const t = JSON.stringify(P.construireOnglets(secret(), choix(), 'x'));
    for (const mot of ['uro', 'Taux', 'CMU', 'utuelle', '0611', 'a@b.fr', '4321', 'NOTE', 'MSG', 'digicode', 'Avance']) assert.ok(!t.includes(mot), mot);
    const tout = JSON.stringify(P.construireOnglets(secret(), choix({ montants: true, mutuelle: true, contacts: true }), 'x'));
    for (const mot of ['Total euros', 'CMU', '0611', '57.5']) assert.ok(tout.includes(mot), mot);
    for (const mot of ['4321', 'NOTE', 'MSG', 'digicode']) assert.ok(!tout.includes(mot), mot);
  });
  test('colonnes alignées et totaux exacts', () => {
    const e = etatExemple(MOIS);
    for (const o of P.construireOnglets(e, choix({ montants: true, mutuelle: true, contacts: true }), 'x')) {
      for (const r of o.rangs.slice(o.entete)) assert.equal(r.length, o.rangs[o.entete - 1].length, o.nom);
    }
    const [m] = P.construireOnglets(e, choix(), 'x');
    assert.equal(m.rangs.at(-1).at(-2), 205);
  });
  test('adresse du script', () => {
    assert.ok(P.urlValide('https://script.google.com/macros/s/AKfy-_1/exec') && P.urlValide('https://script.google.com/a/macros/boite.fr/s/AK/exec'));
    for (const u of ['https://script.google.com/macros/s/AK/dev', 'https://evil.fr/macros/s/AK/exec', 'https://docs.google.com/spreadsheets/d/x']) assert.ok(!P.urlValide(u));
  });
  // Faux Google : vérifie la logique du script, pas le service réel.
  function google(noms) {
    const f = new Map();
    const feuille = (nom) => ({ nom, v: null, getName: () => nom, clear() { this.v = null; }, setFrozenRows() {},
      getRange(l, c, h, w) { const s = this; const z = new Proxy({}, { get: (_, k) => (x) => { if (k === 'setValues') { assert.ok(x.length === h && x.every((r) => r.length === w)); s.v = x; } return z; } }); return z; } });
    for (const n of noms) f.set(n, feuille(n));
    const classeur = { getSheetByName: (n) => f.get(n) ?? null, insertSheet: (n) => { f.set(n, feuille(n)); return f.get(n); }, getSheets: () => [...f.values()], deleteSheet: (s) => f.delete(s.nom) };
    const doPost = new Function('LockService', 'SpreadsheetApp', 'ContentService', `${P.scriptGoogle('cle1')};return doPost`)(
      { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, { getActiveSpreadsheet: () => classeur },
      { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => t }) });
    return { f, appel: async (_u, o) => ({ json: async () => JSON.parse(doPost({ postData: { contents: o.body } })) }) };
  }
  test('script : écrit, retire les anciens onglets HL Heures, laisse les autres', async () => {
    const g = google(['Feuille 1', 'HL Heures 2020-01']);
    const e = secret();
    e.employes[0].prenom = '=1+1';
    await P.envoyer({ url: 'u', cle: 'cle1' }, P.construireOnglets(e, choix({ contacts: true }), 'x'), g.appel);
    assert.deepEqual([...g.f.keys()].sort(), ['Feuille 1', 'HL Heures 2026-11', 'HL Heures Clients', 'HL Heures Détail', 'HL Heures Employés']);
    assert.equal(g.f.get('HL Heures 2026-11').v[3][0], "'=1+1");
    assert.equal(g.f.get('HL Heures Employés').v[1][4], "'0611");
    assert.ok(g.f.get('HL Heures Détail').v[1][1] instanceof Date);
  });
  test('script : mauvaise clé ou onglet étranger refusés, rien n’est écrit', async () => {
    const g = google(['Feuille 1']);
    await assert.rejects(P.envoyer({ cle: 'non' }, [{ nom: 'HL Heures X', entete: 1, rangs: [['a']] }], g.appel), /Clé incorrecte/);
    await assert.rejects(P.envoyer({ cle: 'cle1' }, [{ nom: 'Feuille 1', entete: 1, rangs: [['a']] }], g.appel), /inattendus/);
    assert.deepEqual([...g.f.keys()], ['Feuille 1']);
    await assert.rejects(P.envoyer({ cle: 'cle1' }, [], async () => { throw new TypeError(); }), /ne répond pas/);
  });
  test('ancienne sauvegarde sans partage : complétée', () => { const e = M.etatVide(); delete e.partage; assert.equal(M.normaliser(e).partage.url, ''); });
});
