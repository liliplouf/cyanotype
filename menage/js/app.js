// app.js — Interface de la gérance. Chaque modification relit l'état enregistré avant d'écrire :
// un second onglet (ouvert par le lien d'une déclaration) n'écrase donc pas le premier.
import * as M from './modele.js';
import { controler, restantes } from './controles.js';
import * as X from './echange.js';
import * as E from './export.js';
import * as P from './partage.js';
import { lire, ecrire, estPersistant as testerStockage, PREFIXE } from './stockage.js';
import { etatExemple } from './exemple.js';

const $ = (id) => document.getElementById(id);
const vue = $('vue'), dialogue = $('dialogue');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const aujourdhui = () => M.dateLocale();
const options = (paires, choisi) => paires.map(([v, t]) => `<option value="${esc(v)}"${v === choisi ? ' selected' : ''}>${esc(t)}</option>`).join('');

// Testé une seule fois : chaque test écrit dans le stockage, ce qui réveillerait les autres onglets.
const persistant = testerStockage();
const estPersistant = () => persistant;

let etat = charger();
let mois = M.moisATraiter(aujourdhui());
let filtre = 'tous';
let enregistre = true;

function charger() {
  try { return M.normaliser(lire('etat', M.etatVide())); } catch { return M.etatVide(); }
}
/** Seul point d'écriture. `fn` reçoit l'état le plus récent. */
function modifier(fn, { sauvegarde = false } = {}) {
  if (estPersistant()) etat = charger();
  fn(etat);
  if (!sauvegarde) etat.modifieLe = Date.now();
  enregistre = ecrire('etat', etat);
  afficher();
}
addEventListener('storage', (ev) => {
  if (ev.key !== null && ev.key !== `${PREFIXE}etat`) return;
  etat = charger();
  if (!dialogue.open) afficher();
});

function annoncer(texte) {
  $('annonce').textContent = texte;
  clearTimeout(annoncer.t);
  annoncer.t = setTimeout(() => { $('annonce').textContent = ''; }, 4000);
}
async function copier(texte, bouton) {
  try { await navigator.clipboard.writeText(texte); annoncer('Copié'); if (bouton) bouton.textContent = 'Copié'; } catch {
    ouvrir('À copier', `<textarea readonly rows="8">${esc(texte)}</textarea>`, { fermer: 'Fermer' });
  }
}
function telecharger(nom, contenu, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenu], { type: `${type};charset=utf-8` }));
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
}

// ---------- Google Sheets ----------

const partageActif = () => !!etat.partage.url && !etat.exemple;
const boutonPartage = () => (partageActif() ? `<button data-a="partager">Mettre à jour Google Sheets${(etat.modifieLe ?? 0) > (etat.partage.envoyeLe ?? 0) ? ' •' : ''}</button>` : '');
function etatPartage() {
  const p = etat.partage;
  if (!p.url) return '';
  if (!p.envoyeLe) return 'Feuille reliée, jamais mise à jour.';
  return `Dernière mise à jour : ${new Date(p.envoyeLe).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}.${etat.modifieLe > p.envoyeLe ? ' <b>Des changements ont été faits depuis.</b>' : ''}`;
}

// ---------- Dialogue ----------

let surValidation = null;
function ouvrir(titre, corps, { valider, action, fermer = 'Annuler', extra = '' } = {}) {
  surValidation = action ?? null;
  dialogue.innerHTML = `<form method="dialog"><h2>${esc(titre)}</h2>${corps}<p class="erreur" id="d-erreur" role="alert"></p>
    <div class="actions">${valider ? `<button class="principal" value="ok">${esc(valider)}</button>` : ''}<button type="button" data-a="fermer">${fermer}</button>${extra}</div></form>`;
  if (!dialogue.open) dialogue.showModal();
}
const fermer = () => { dialogue.close(); dialogue.innerHTML = ''; };
dialogue.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const d = Object.fromEntries(new FormData(ev.target));
  const erreur = surValidation?.(d, ev.target);
  if (typeof erreur === 'string') $('d-erreur').textContent = erreur;
  else if (erreur !== false) fermer();
});
const champ = (nom, libelle, valeur, attr = '') => `<label>${libelle}<input name="${nom}" value="${esc(valeur ?? '')}" ${attr}></label>`;
const confirmer = (titre, texte, valider, action) => ouvrir(titre, `<p>${esc(texte)}</p>`, { valider, action });

// ---------- Vues ----------

const cloture = () => M.moisDe(etat, mois).cloture;
const navMois = () => `<div class="nav-mois"><button data-a="mois" data-n="-1" aria-label="Mois précédent">‹</button><h1>${M.nomMois(mois)}</h1><button data-a="mois" data-n="1" aria-label="Mois suivant">›</button></div>`;
const heures = (min) => (min ? M.formatDuree(min) : '');
const pastille = (classe, t) => `<span class="pastille ${classe}">${esc(t)}</span>`;

function statutFiche(e, f, an) {
  if (M.ficheVide(f)) return pastille('gris', 'Rien reçu');
  const n = restantes(an).filter((a) => a.employeId === e.id && a.cle !== `${e.id}|validation`).length;
  if (n) return pastille('rouge', `${n} à vérifier`);
  return f.valideeLe ? pastille('vert', 'Validée') : pastille('jaune', 'À valider');
}

function listeAnomalies(an, avecNom = true) {
  if (!an.length) return '<p class="rien">Rien à signaler.</p>';
  const nomNiveau = { bloquant: 'À corriger', alerte: 'À vérifier', info: 'Info' };
  return `<ul class="anomalies">${an.map((a) => `<li class="${a.niveau}${a.vu ? ' vu' : ''}">
    <span class="niveau">${a.vu ? 'Confirmé' : nomNiveau[a.niveau]}</span>
    <div><b>${avecNom ? `<a href="#fiche-${esc(a.employeId)}">${esc(a.employe)}</a> : ` : ''}${esc(a.titre)}</b>${a.detail ? `<br>${esc(a.detail)}` : ''}</div>
    ${a.niveau === 'alerte' && !cloture() ? `<button data-a="vu" data-cle="${esc(a.cle)}">${a.vu ? 'Annuler' : 'C’est normal'}</button>` : ''}</li>`).join('')}</ul>`;
}

function vueMois() {
  if (!etat.employes.length && !etat.sites.length) return accueil();
  const m = M.moisDe(etat, mois);
  const emps = M.employesDuMois(etat, mois);
  const an = controler(etat, mois, aujourdhui());
  const t = new Map(emps.map((e) => [e.id, M.totaux(etat, mois, e.id)]));
  const utilises = new Set(emps.flatMap((e) => [...Object.keys(t.get(e.id).parSite), ...(M.presentCeMois(e, mois) ? e.affectations.map((a) => a.siteId) : [])]));
  const sites = etat.sites.filter((s) => utilises.has(s.id));
  const inconnu = [...t.values()].some((x) => x.parSite['']);
  const recues = emps.filter((e) => !M.ficheVide(m.fiches[e.id]));
  const reste = restantes(an);
  const groupe = (titre, liste) => {
    if (!liste.length) return '';
    const col = (id) => liste.reduce((s, e) => s + (t.get(e.id).parSite[id] ?? 0), 0);
    const tot = liste.reduce((s, e) => s + (t.get(e.id).total ?? 0), 0);
    return `<tbody><tr class="groupe"><th colspan="${sites.length + 4 + inconnu}"><span>${titre}</span></th></tr>
      ${liste.map((e) => { const x = t.get(e.id); return `<tr><th class="nom"><a href="#fiche-${esc(e.id)}">${esc(M.nomEmploye(e))}</a></th>
        ${sites.map((s) => `<td class="h">${heures(x.parSite[s.id])}</td>`).join('')}${inconnu ? `<td class="h">${heures(x.parSite[''])}</td>` : ''}
        <td class="h total">${heures(x.minutes)}</td><td class="euro">${x.total === null ? 'taux ?' : x.minutes || x.montants ? M.formatEuro(x.total) : ''}</td><td>${statutFiche(e, m.fiches[e.id], an)}</td></tr>`; }).join('')}
      <tr class="somme"><th class="nom">Total</th>${sites.map((s) => `<td class="h">${heures(col(s.id))}</td>`).join('')}${inconnu ? `<td class="h">${heures(col(''))}</td>` : ''}
        <td class="h total">${heures(liste.reduce((s, e) => s + t.get(e.id).minutes, 0))}</td><td class="euro">${M.formatEuro(tot)}</td><td></td></tr></tbody>`;
  };
  return `${navMois()}
  <p class="resume">${m.cloture ? `<b>Mois clôturé le ${M.dateFr(m.cloture.le)}.</b> ` : ''}<b>${recues.length}</b> fiche${recues.length > 1 ? 's' : ''} sur ${emps.length}, dont <b>${recues.filter((e) => m.fiches[e.id].valideeLe).length}</b> validée(s). ${m.cloture ? '' : reste.length ? `<b class="alerte-texte">${reste.length} point${reste.length > 1 ? 's' : ''} à régler</b> avant l’envoi au comptable.` : recues.length ? 'Tout est cohérent : prêt pour le comptable.' : ''}</p>
  <div class="actions">${m.cloture ? '' : '<button class="principal" data-a="importer">Coller une déclaration reçue</button><button data-a="demander">Demander les heures</button>'}<a class="bouton" href="#comptable">Préparer l’envoi au comptable</a>${boutonPartage()}</div>
  ${emps.length ? `<div class="defile"><table class="grille"><thead><tr><th class="nom">Employé</th>${sites.map((s) => `<th class="site"><span>${esc(s.nom)}</span></th>`).join('')}${inconnu ? '<th class="site"><span>Lieu à préciser</span></th>' : ''}<th>Total heures</th><th class="euro">Total euros</th><th>Fiche</th></tr></thead>
    ${groupe('Statut à préciser', emps.filter((e) => !e.statut))}${groupe('Salariés', emps.filter((e) => e.statut === 'salarie'))}${groupe('Sous-traitance', emps.filter((e) => e.statut === 'soustraitant'))}</table></div>` : '<p>Aucun employé ce mois-ci. <a href="#employes">Ajouter un employé</a></p>'}
  <h2>Contrôles</h2>${listeAnomalies(m.cloture ? an.filter((a) => a.vu) : an)}`;
}

function accueil() {
  return `<section class="accueil"><h1>Les heures de ménage, du téléphone des employés au comptable</h1>
  <ol><li><b>Vos clients et vos employés</b> : qui travaille où, quels jours, avec quel statut et quelle mutuelle.</li>
  <li><b>Les employés déclarent leurs heures</b> sur leur téléphone et vous les envoient par WhatsApp ou SMS.</li>
  <li><b>Vous vérifiez</b> : doublons, chevauchements, écarts avec le planning sont signalés.</li>
  <li><b>Le comptable reçoit</b> un tableau propre, salariés et sous-traitance séparés.</li></ol>
  <div class="actions"><a class="bouton principal" href="#clients">Commencer par mes clients</a><button data-a="exemple">Voir un exemple</button><button data-a="restaurer">Restaurer une sauvegarde</button></div></section>`;
}

function vueFiche(id) {
  const e = M.employeDuMois(etat, mois, id);
  if (!e) return '<p>Employé introuvable. <a href="#mois">Retour au mois</a></p>';
  const f = M.moisDe(etat, mois).fiches[id] ?? { lignes: [], montants: [] };
  const clos = !!cloture();
  const an = controler(etat, mois, aujourdhui()).filter((a) => a.employeId === id);
  const t = M.totaux(etat, mois, id);
  const emps = M.employesDuMois(etat, mois);
  const k = emps.findIndex((x) => x.id === id);
  const d = clos ? 'disabled' : '';
  const sites = (choisi) => options([['', 'Lieu à préciser'], ...etat.sites.filter((s) => s.actif || s.id === choisi).map((s) => [s.id, s.nom])], choisi);
  const bornes = `min="${mois}-01" max="${M.joursDuMois(mois).at(-1)}"`;
  const lignes = [...f.lignes].sort((a, b) => ((a.date ?? '9') + (a.debut ?? '')).localeCompare((b.date ?? '9') + (b.debut ?? '')));
  const cibles = new Set(an.filter((a) => a.niveau !== 'info' && !a.vu).flatMap((a) => lignes.filter((l) => a.cle.split(/[|-]/).includes(l.id)).map((l) => l.id)));
  const bloque = an.some((a) => a.niveau === 'bloquant' && !a.cle.endsWith('|validation'));
  return `<p class="fil"><a href="#mois">‹ ${M.nomMois(mois)}</a><span>${k > 0 ? `<a href="#fiche-${esc(emps[k - 1].id)}">‹ ${esc(emps[k - 1].prenom)}</a>` : ''}${k >= 0 && k < emps.length - 1 ? `<a href="#fiche-${esc(emps[k + 1].id)}">${esc(emps[k + 1].prenom)} ›</a>` : ''}</span></p>
  <div class="titre"><h1>${esc(M.nomEmploye(e))}</h1><button data-a="employe" data-id="${esc(id)}">Modifier l’employé</button></div>
  <p class="resume">${esc(M.STATUTS[e.statut])}${e.statut === 'soustraitant' ? ` (${esc(M.parId(etat.societes, e.societeId)?.nom ?? 'société à préciser')})` : ` ; mutuelle : ${esc(M.MUTUELLES[e.mutuelle.type])}`}${e.heuresContrat ? ` ; contrat de ${M.formatDuree(Math.round(e.heuresContrat * 60))} par mois` : ''}.
   ${f.recueLe ? `Déclaration reçue le ${M.dateFr(f.recueLe)}.` : 'Aucune déclaration reçue de l’employé.'}</p>
  ${f.message ? `<blockquote>${esc(f.message)}</blockquote>` : ''}
  <dl class="chiffres"><div><dt>Heures déclarées</dt><dd class="h">${M.formatDuree(t.declarees)}</dd></div><div><dt>Heures retenues</dt><dd class="h">${M.formatDuree(t.minutes)}</dd></div><div><dt>Taux horaire</dt><dd>${e.taux == null ? '—' : M.formatEuro(e.taux)}</dd></div><div><dt>Total</dt><dd class="euro">${t.total === null ? 'taux ?' : M.formatEuro(t.total)}</dd></div></dl>
  ${an.length ? listeAnomalies(an.filter((a) => !a.cle.endsWith('|validation')), false) : ''}
  <h2>Interventions</h2>
  <div class="defile"><table class="lignes"><thead><tr><th>Date</th><th>Lieu</th><th>Arrivée</th><th>Durée</th><th>Déclaré</th><th>Note</th><th></th></tr></thead><tbody>
  ${lignes.map((l) => `<tr class="${l.exclue ? 'exclue' : ''}${cibles.has(l.id) ? ' cible' : ''}" data-l="${esc(l.id)}">
    <td>${l.date ? `<span class="jour">${M.JOURS[M.jourSemaine(l.date)]}</span>` : ''}<input type="date" id="${esc(l.id)}-date" data-c="date" aria-label="Date" value="${esc(l.date ?? '')}" ${bornes} ${d}>${l.date ? '' : '<small>total du mois</small>'}</td>
    <td><select id="${esc(l.id)}-siteId" data-c="siteId" aria-label="Lieu" ${d}>${sites(l.siteId)}</select></td>
    <td><input type="time" id="${esc(l.id)}-debut" data-c="debut" aria-label="Arrivée" value="${esc(l.debut)}" ${d}></td>
    <td><input class="court h" id="${esc(l.id)}-minutes" data-c="minutes" aria-label="Durée" value="${M.formatDuree(l.minutes)}" ${d}></td>
    <td class="${l.declare != null && (l.exclue || l.declare !== l.minutes) ? 'modifie' : ''}">${l.declare == null ? '<small>ajouté par vous</small>' : M.formatDuree(l.declare)}</td>
    <td><input id="${esc(l.id)}-note" data-c="note" aria-label="Note" value="${esc(l.note)}" ${d}></td>
    <td>${clos ? '' : `<button data-a="ligne-retirer" data-id="${esc(l.id)}">${l.exclue ? 'Remettre' : 'Retirer'}</button>`}</td></tr>`).join('') || '<tr><td colspan="7">Aucune intervention.</td></tr>'}</tbody></table></div>
  ${clos ? '' : `<form id="ajout" class="rangee"><h3>Ajouter des heures</h3><label>Date <small>(vide : total du mois)</small><input type="date" id="a-date" name="date" ${bornes}></label><label>Lieu<select id="a-site" name="siteId">${sites(e.affectations[0]?.siteId ?? '')}</select></label><label>Arrivée <small>(facultatif)</small><input type="time" id="a-debut" name="debut"></label><label>Durée<input id="a-duree" name="duree" placeholder="2h30" class="court" required></label><button>Ajouter</button></form>`}
  <h2>Primes, forfaits et ajustements</h2>
  ${f.montants.length ? `<ul class="montants">${f.montants.map((x) => `<li>${esc(x.libelle)} <b class="euro">${M.formatEuro(x.montant)}</b>${clos ? '' : ` <button data-a="montant-retirer" data-id="${esc(x.id)}">Retirer</button>`}</li>`).join('')}</ul>` : ''}
  ${clos ? '' : `<form id="montant" class="rangee"><label>Libellé<input id="m-lib" name="libelle" placeholder="Sortie des poubelles" required></label><label>Montant en euros <small>(négatif : à déduire)</small><input id="m-mt" name="montant" class="court" inputmode="text" placeholder="150" required></label><button>Ajouter</button></form>
  <div class="actions bas">${f.valideeLe ? `${pastille('vert', `Validée le ${M.dateFr(f.valideeLe)}`)}<button data-a="devalider" data-id="${esc(id)}">Annuler la validation</button>` : M.ficheVide(f) ? '' : `<button class="principal" data-a="valider" data-id="${esc(id)}" ${bloque ? 'disabled' : ''}>Valider la fiche</button>${bloque ? '<span>Corriger d’abord les points « À corriger ».</span>' : ''}`}</div>`}`;
}

function etatMutuelle(e) {
  if (e.statut === 'soustraitant') return '<span class="attenue">Non suivie</span>';
  const mu = e.mutuelle;
  if (!mu.type) return pastille('rouge', 'À renseigner');
  if (mu.type === 'entreprise') return pastille('vert', 'Entreprise');
  const nom = mu.type === 'cmu' ? 'CMU / CSS' : 'Autre dispense';
  if (!mu.fin) return pastille('rouge', `${nom}, date manquante`);
  return pastille(mu.fin < aujourdhui() ? 'rouge' : 'vert', `${nom}, ${mu.fin < aujourdhui() ? 'expirée le' : 'jusqu’au'} ${M.dateFr(mu.fin)}`);
}
const mutuelleOk = (e) => e.statut === 'soustraitant' || e.mutuelle.type === 'entreprise' || (e.mutuelle.type && e.mutuelle.fin >= aujourdhui());

function vueEmployes() {
  const filtres = {
    tous: ['Tous', () => true], salarie: ['Salariés', (e) => e.statut === 'salarie'], soustraitant: ['Sous-traitance', (e) => e.statut === 'soustraitant'],
    mutuelle: ['Mutuelle à vérifier', (e) => e.actif && !mutuelleOk(e)], inactif: ['Partis', (e) => !e.actif],
  };
  const visible = (k) => etat.employes.filter((e) => (k === 'inactif' || e.actif) && filtres[k][1](e));
  const l = visible(filtre).sort((a, b) => M.nomEmploye(a).localeCompare(M.nomEmploye(b), 'fr'));
  return `<div class="titre"><h1>Employés</h1><button class="principal" data-a="employe">Ajouter un employé</button></div>
  <div class="filtres" role="group" aria-label="Filtrer">${Object.entries(filtres).map(([k, [n]]) => `<button data-a="filtre" data-f="${k}" aria-pressed="${k === filtre}">${n} (${visible(k).length})</button>`).join('')}</div>
  ${l.length ? `<div class="defile"><table class="liste"><thead><tr><th>Nom</th><th>Statut</th><th>Où et quand</th><th>Taux</th><th>Mutuelle</th><th></th></tr></thead><tbody>
  ${l.map((e) => `<tr><th><button class="lien" data-a="employe" data-id="${esc(e.id)}">${esc(M.nomEmploye(e))}</button>${e.telephone ? `<br><small>${esc(e.telephone)}</small>` : ''}</th>
    <td>${e.statut ? pastille(e.statut === 'salarie' ? 'bleu' : 'jaune', M.STATUTS[e.statut]) : pastille('rouge', 'À préciser')}${e.statut === 'soustraitant' ? `<br><small>${esc(M.parId(etat.societes, e.societeId)?.nom ?? 'société à préciser')}</small>` : ''}</td>
    <td>${e.affectations.map((a) => `${esc(M.parId(etat.sites, a.siteId)?.nom)} <small>${esc(M.formatAffectation(a))}</small>`).join('<br>') || '<span class="attenue">Aucun planning</span>'}</td>
    <td>${e.taux == null ? '—' : `${M.formatEuro(e.taux)}${e.statut === 'soustraitant' ? '' : ` <small>${esc(e.tauxType)}</small>`}`}</td><td>${etatMutuelle(e)}</td>
    <td>${e.actif ? `<button data-a="lien" data-id="${esc(e.id)}">Lien de déclaration</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="rien">Personne dans cette liste.</p>'}
  <div class="titre"><h2>Sociétés de sous-traitance</h2><button data-a="societe">Ajouter une société</button></div>
  <ul class="simple">${etat.societes.map((s) => `<li><button class="lien" data-a="societe" data-id="${esc(s.id)}">${esc(s.nom)}</button> ${esc([s.contact, s.telephone, s.email].filter(Boolean).join(', '))} <small>${etat.employes.filter((e) => e.statut === 'soustraitant' && e.societeId === s.id && e.actif).length} intervenant(s)</small></li>`).join('') || '<li class="attenue">Aucune.</li>'}</ul>`;
}

function vueClients() {
  const fiches = Object.values(M.moisDe(etat, mois).fiches);
  const minutes = (id) => fiches.flatMap(M.lignesRetenues).filter((l) => l.siteId === id).reduce((s, l) => s + l.minutes, 0);
  const contact = (x) => [x.telephone, x.email].filter(Boolean).map(esc).join('<br>');
  const table = (sites) => (sites.length ? `<div class="defile"><table class="liste clients"><thead><tr><th>Lieu</th><th>Responsable</th><th>Qui y travaille, et quand</th><th>${M.nomMois(mois)}</th></tr></thead><tbody>${sites.map((s) => `<tr class="${s.actif ? '' : 'exclue'}"><th><button class="lien" data-a="site" data-id="${esc(s.id)}">${esc(s.nom)}</button>${s.actif ? '' : ' <small>arrêté</small>'}${s.adresse ? `<br><small>${esc(s.adresse)}</small>` : ''}</th>
    <td>${esc(s.responsable) || '<span class="attenue">À renseigner</span>'}${contact(s) ? `<br><small>${contact(s)}</small>` : ''}</td>
    <td>${etat.employes.filter((e) => e.actif).flatMap((e) => e.affectations.filter((a) => a.siteId === s.id).map((a) => `${esc(M.nomEmploye(e))} <small>${esc(M.formatAffectation(a))}</small>`)).join('<br>') || '<span class="attenue">Personne au planning</span>'}</td><td class="h">${heures(minutes(s.id)) || '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="rien">Aucun lieu.</p>');
  const seuls = etat.sites.filter((s) => !M.parId(etat.groupes, s.groupeId));
  return `<div class="titre"><h1>Clients</h1><div class="actions"><button class="principal" data-a="site">Ajouter un lieu</button><button data-a="groupe">Ajouter un groupe</button></div></div>
  ${etat.groupes.map((g) => `<section class="groupe-client"><div class="titre"><h2>${esc(g.nom)}</h2><button data-a="groupe" data-id="${esc(g.id)}">Modifier le groupe</button></div><p>PDG : <b>${esc(g.pdg) || 'à renseigner'}</b>${[g.telephone, g.email].filter(Boolean).map((x) => `, ${esc(x)}`).join('')}</p>${table(etat.sites.filter((s) => s.groupeId === g.id))}</section>`).join('')}
  ${seuls.length || !etat.groupes.length ? `<section class="groupe-client"><h2>${etat.groupes.length ? 'Clients indépendants' : 'Lieux'}</h2>${table(seuls)}</section>` : ''}`;
}

function vueComptable() {
  const r = E.recapitulatif(etat, mois);
  const an = controler(etat, mois, aujourdhui());
  const reste = restantes(an);
  const vide = !r.salaries.length && !r.soustraitants.length && !r.aPreciser.length;
  const rangs = (l, st) => l.map((x) => `<tr><th><a href="#fiche-${esc(x.id)}">${esc(x.nom)}</a>${st ? `<br><small>${esc(x.societe || 'société à préciser')}</small>` : ''}</th><td class="h">${M.formatDuree(x.minutes)}</td><td>${x.taux == null ? '—' : M.formatEuro(x.taux)}${st ? '' : ` <small>${esc(x.tauxType)}</small>`}</td><td>${esc(x.libelles) || ''}</td><td class="euro">${x.total === null ? 'taux ?' : M.formatEuro(x.total)}</td><td>${st ? '' : `${esc(x.mutuelle)}<br>`}<small>${esc(x.lieux)}</small></td></tr>`).join('') +
    `<tr class="somme"><th>Total</th><td class="h">${M.formatDuree(E.somme(l, 'minutes'))}</td><td></td><td></td><td class="euro">${M.formatEuro(E.somme(l, 'total'))}</td><td></td></tr>`;
  const table = (l, st) => (l.length ? `<div class="defile"><table class="liste"><thead><tr><th>${st ? 'Intervenant' : 'Salarié'}</th><th>Heures</th><th>Taux</th><th>Primes, ajustements</th><th>Total</th><th>${st ? 'Détail par lieu' : 'Mutuelle et détail par lieu'}</th></tr></thead><tbody>${rangs(l, st)}</tbody></table></div>` : '<p class="rien">Personne ce mois-ci.</p>');
  return `${navMois()}
  ${vide ? '<p>Aucune heure pour ce mois.</p>' : r.cloture ? `<p class="resume"><b>Mois clôturé le ${M.dateFr(r.cloture.le)}.</b> Les fiches, les taux et les statuts de ce mois sont figés.</p>` : reste.length ? `<p class="resume"><b class="alerte-texte">Provisoire : ${reste.length} point${reste.length > 1 ? 's' : ''} à régler</b> avant de clôturer. <a href="#mois">Voir les contrôles</a></p>` : '<p class="resume">Tout est vérifié. Clôturez le mois, puis envoyez les documents au comptable.</p>'}
  ${vide ? '' : `<div class="actions sans-impression">${r.cloture ? '<button data-a="rouvrir">Rouvrir le mois</button>' : `<button class="principal" data-a="cloturer" ${reste.length ? 'disabled' : ''}>Clôturer le mois</button>`}
    <button data-a="mail">Écrire au comptable</button><button data-a="copier-texte">Copier le récapitulatif</button><button data-a="imprimer">Imprimer ou PDF</button></div>
  <div class="actions sans-impression"><span>Tableaux pour Excel :</span><button data-a="csv" data-t="salaries">Salariés</button><button data-a="csv" data-t="soustraitance">Sous-traitance</button><button data-a="csv" data-t="detail">Détail jour par jour</button>${boutonPartage()}</div>
  ${r.aPreciser.length ? `<p class="erreur">Statut à préciser, donc absents des tableaux : ${r.aPreciser.map((x) => `<a href="#fiche-${esc(x.id)}">${esc(x.nom)}</a>`).join(', ')}.</p>` : ''}
  <h2>Salariés : feuilles de paie</h2>${table(r.salaries, false)}<h2>Sous-traitance : contrôle des factures</h2>${table(r.soustraitants, true)}`}`;
}

function vueReglages() {
  const r = etat.reglages;
  const n = (v) => (v == null ? '' : String(v).replace('.', ','));
  return `<h1>Réglages</h1><form id="reglages">
  <h2>Votre entreprise</h2><div class="champs">${champ('entreprise', 'Nom de l’entreprise', r.entreprise, 'id="r-ent"')}${champ('telephone', 'Votre numéro WhatsApp <small>(les employés y envoient leurs heures)</small>', r.telephone, 'id="r-tel" type="tel"')}${champ('emailComptable', 'E-mail du comptable', r.emailComptable, 'id="r-mail" type="email"')}</div>
  <h2>Seuils des contrôles</h2><p>Demandez au comptable le minimum horaire à jour (SMIC et convention collective de la propreté). Sans valeur, ce contrôle est inactif.</p>
  <div class="champs">${champ('minNet', 'Taux horaire minimum net, en €', n(r.minNet), 'id="r-mn" inputmode="decimal"')}${champ('minBrut', 'Taux horaire minimum brut, en €', n(r.minBrut), 'id="r-mb" inputmode="decimal"')}${champ('maxJour', 'Heures maximum par jour', n(r.maxJour), 'id="r-mj" inputmode="decimal" required')}${champ('maxSemaine', 'Heures maximum par semaine', n(r.maxSemaine), 'id="r-ms" inputmode="decimal" required')}${champ('ecartPct', 'Écart toléré avec le planning, en %', n(r.ecartPct), 'id="r-ec" inputmode="decimal" required')}</div>
  <div class="actions"><button class="principal">Enregistrer</button></div></form>
  <h2>Partage dans Google Sheets</h2>
  <p>Une copie à consulter, dans une feuille Google qui vous appartient. Les changements faits dans la feuille ne reviennent pas dans HL Heures et sont remplacés à la mise à jour suivante. ${etatPartage()}</p>
  ${etat.exemple ? '<p>Effacez d’abord l’exemple pour relier votre feuille.</p>' : `<fieldset><legend>Ajouter aussi à la feuille, visible par toutes les personnes invitées</legend>${Object.entries(P.OPTIONS).map(([k, t]) => `<label class="case"><input type="checkbox" id="p-${k}" data-partage="${k}" ${etat.partage[k] ? 'checked' : ''}> ${t}</label>`).join('')}</fieldset>
  <div class="actions">${boutonPartage()}<button data-a="relier">${etat.partage.url ? 'Revoir la liaison' : 'Relier une feuille Google'}</button>${etat.partage.url ? '<button data-a="delier">Ne plus partager</button>' : ''}</div>`}
  <h2>Sauvegarde</h2><p>Vos données restent dans ce navigateur, sur cet appareil. Elles n’en sortent que si vous les envoyez : comptable, Google Sheets, sauvegarde. Si vous effacez les données du navigateur ou changez d’appareil, seule une sauvegarde permet de les retrouver. ${etat.sauvegardeLe ? `Dernière sauvegarde : ${new Date(etat.sauvegardeLe).toLocaleDateString('fr-FR')}.` : 'Aucune sauvegarde faite.'}</p>
  <div class="actions"><button data-a="sauvegarder">Télécharger une sauvegarde</button><button data-a="restaurer">Restaurer une sauvegarde</button><button class="danger" data-a="effacer">Tout effacer</button></div>`;
}

const VUES = { mois: vueMois, employes: vueEmployes, clients: vueClients, comptable: vueComptable, reglages: vueReglages };

function afficher() {
  const h = decodeURIComponent(location.hash.slice(1)) || 'mois';
  const page = h.startsWith('fiche-') ? 'mois' : VUES[h] ? h : 'mois';
  const actif = document.activeElement?.id;
  vue.innerHTML = h.startsWith('fiche-') ? vueFiche(h.slice(6)) : VUES[page]();
  for (const a of $('nav').children) a.toggleAttribute('aria-current', a.hash === `#${page}`);
  $('entreprise').textContent = etat.reglages.entreprise;
  const semaine = 7 * 864e5;
  const aSauver = !etat.exemple && etat.modifieLe && etat.employes.length && (etat.modifieLe > (etat.sauvegardeLe ?? 0)) && Date.now() - (etat.sauvegardeLe ?? 0) > semaine;
  $('bandeau').innerHTML = !enregistre || !estPersistant() ? '<p class="bandeau grave">Ce navigateur n’enregistre pas les données : elles seront perdues à la fermeture. Quittez la navigation privée ou téléchargez une sauvegarde. <button data-a="sauvegarder">Sauvegarder</button></p>'
    : etat.exemple ? '<p class="bandeau">Vous regardez un exemple fictif. <button data-a="fin-exemple">Effacer l’exemple et commencer</button></p>'
      : aSauver ? '<p class="bandeau">Pas de sauvegarde récente de vos données. <button data-a="sauvegarder">Sauvegarder maintenant</button></p>' : '';
  if (actif && !dialogue.open) $(actif)?.focus({ preventScroll: true });
}

// ---------- Formulaires ----------

function champsAffectation(a = { siteId: '', jours: [], debut: '', fin: '' }) {
  return `<fieldset class="affectation"><label>Lieu<select data-k="siteId">${options([['', 'Choisir…'], ...etat.sites.filter((s) => s.actif || s.id === a.siteId).map((s) => [s.id, s.nom])], a.siteId)}</select></label>
  <div class="jours">${[1, 2, 3, 4, 5, 6, 7].map((j) => `<label><input type="checkbox" value="${j}" ${a.jours.includes(j) ? 'checked' : ''}><span>${M.JOURS[j]}</span></label>`).join('')}</div>
  <label>De<input type="time" data-k="debut" value="${esc(a.debut)}"></label><label>à<input type="time" data-k="fin" value="${esc(a.fin)}"></label><button type="button" data-a="affectation-retirer">Retirer</button></fieldset>`;
}
function lierStatut() {
  const s = dialogue.querySelector('[name=statut]:checked')?.value ?? '';
  $('bloc-mutuelle').hidden = s === 'soustraitant';
  $('bloc-societe').hidden = s !== 'soustraitant';
  $('bloc-contrat').hidden = s === 'soustraitant';
  $('bloc-attestation').hidden = !['cmu', 'autre'].includes(dialogue.querySelector('[name=mutuelleType]').value);
}

function editerEmploye(id) {
  const e = id ? structuredClone(M.parId(etat.employes, id)) : M.nouvelEmploye();
  const n = (v) => (v == null ? '' : String(v).replace('.', ','));
  ouvrir(id ? M.nomEmploye(e) : 'Nouvel employé', `
  <div class="champs">${champ('prenom', 'Prénom', e.prenom, 'required')}${champ('nom', 'Nom', e.nom)}${champ('telephone', 'Téléphone', e.telephone, 'type="tel"')}${champ('email', 'E-mail', e.email, 'type="email"')}</div>
  <fieldset class="choix"><legend>Statut</legend>${[['salarie', 'Salarié <small>feuille de paie chez nous</small>'], ['soustraitant', 'Sous-traitance <small>employé par une autre société</small>']].map(([v, t]) => `<label><input type="radio" name="statut" value="${v}" ${e.statut === v ? 'checked' : ''} required><span>${t}</span></label>`).join('')}</fieldset>
  <div id="bloc-societe" class="champs"><label>Société<select name="societeId">${options([['', 'Choisir…'], ...etat.societes.map((s) => [s.id, s.nom])], e.societeId)}</select></label>${champ('societeNouvelle', 'ou nouvelle société', '')}</div>
  <div class="champs">${champ('taux', 'Taux horaire en €', n(e.taux), 'inputmode="decimal"')}<label>Ce taux est<select name="tauxType">${options([['net', 'net'], ['brut', 'brut']], e.tauxType)}</select></label></div>
  <div id="bloc-contrat" class="champs">${champ('heuresContrat', 'Heures par mois au contrat <small>(facultatif)</small>', n(e.heuresContrat), 'inputmode="decimal" placeholder="75"')}</div>
  <div class="champs">${champ('debut', 'Début', e.debut, 'type="date"')}${champ('fin', 'Fin', e.fin, 'type="date"')}</div>
  <div id="bloc-mutuelle"><h3>Mutuelle</h3><div class="champs"><label>Couverture<select name="mutuelleType">${options(Object.entries(M.MUTUELLES), e.mutuelle.type)}</select></label><span id="bloc-attestation">${champ('mutuelleFin', 'Attestation valable jusqu’au', e.mutuelle.fin, 'type="date"')}</span>${champ('mutuelleNote', 'Note', e.mutuelle.note)}</div></div>
  <h3>Où et quand</h3><div id="affectations">${e.affectations.map(champsAffectation).join('')}</div>${etat.sites.length ? '<button type="button" data-a="affectation-ajouter">Ajouter un lieu et des horaires</button>' : '<p>Ajoutez d’abord vos clients pour créer le planning.</p>'}
  <label>Notes<textarea name="notes" rows="2">${esc(e.notes)}</textarea></label>
  ${id ? `<label class="case"><input type="checkbox" name="actif" ${e.actif ? 'checked' : ''}> Travaille toujours avec nous</label>` : ''}`, {
    valider: 'Enregistrer',
    extra: id ? `<button type="button" class="danger" data-a="supprimer" data-t="employes" data-id="${esc(id)}">Supprimer</button>` : '',
    action(d) {
      const taux = M.lireNombre(d.taux), contrat = M.lireNombre(d.heuresContrat);
      if ((d.taux.trim() && !(taux > 0)) || (d.heuresContrat.trim() && !(contrat > 0))) return 'Taux ou heures au contrat : nombre illisible.';
      if (d.debut && d.fin && d.fin < d.debut) return 'La fin est avant le début.';
      const affectations = [...dialogue.querySelectorAll('.affectation')].map((x) => ({
        siteId: x.querySelector('[data-k=siteId]').value, jours: [...x.querySelectorAll('.jours input:checked')].map((i) => +i.value),
        debut: x.querySelector('[data-k=debut]').value, fin: x.querySelector('[data-k=fin]').value,
      }));
      if (affectations.some((a) => !a.siteId || !a.jours.length)) return 'Planning : choisissez un lieu et au moins un jour, ou retirez la ligne.';
      if (affectations.some((a) => !a.debut !== !a.fin || (a.debut && a.debut === a.fin))) return 'Planning : indiquez l’heure de début et l’heure de fin.';
      modifier((s) => {
        let societeId = d.societeId;
        if (d.statut === 'soustraitant' && d.societeNouvelle.trim()) {
          societeId = M.nouvelId('c');
          s.societes.push({ id: societeId, nom: d.societeNouvelle.trim(), contact: '', telephone: '', email: '' });
        }
        const x = {
          ...e, prenom: d.prenom.trim(), nom: d.nom.trim(), telephone: d.telephone.trim(), email: d.email.trim(), statut: d.statut,
          societeId: d.statut === 'soustraitant' ? societeId : '', taux, tauxType: d.tauxType, heuresContrat: d.statut === 'soustraitant' ? null : contrat, debut: d.debut, fin: d.fin,
          mutuelle: d.statut === 'soustraitant' ? M.nouvelEmploye().mutuelle : { type: d.mutuelleType, fin: ['cmu', 'autre'].includes(d.mutuelleType) ? d.mutuelleFin : '', note: d.mutuelleNote.trim() },
          affectations, notes: d.notes.trim(), actif: id ? !!d.actif : true, id: id || M.nouvelId('e'),
        };
        const k = s.employes.findIndex((y) => y.id === id);
        if (k >= 0) s.employes[k] = x; else s.employes.push(x);
      });
    },
  });
  lierStatut();
}

/** Formulaire simple (client, groupe, société) : liste de champs [clé, libellé, attributs]. */
function editerSimple(type, id) {
  const def = {
    site: { liste: 'sites', nouveau: 'Nouveau lieu', p: 's', champs: [['nom', 'Nom du restaurant ou de l’entreprise', 'required'], ['responsable', 'Responsable sur place'], ['telephone', 'Téléphone du responsable', 'type="tel"'], ['email', 'E-mail du responsable', 'type="email"'], ['adresse', 'Adresse'], ['notes', 'Notes (code, clés…)']] },
    groupe: { liste: 'groupes', nouveau: 'Nouveau groupe', p: 'g', champs: [['nom', 'Nom du groupe', 'required'], ['pdg', 'PDG'], ['telephone', 'Téléphone du PDG', 'type="tel"'], ['email', 'E-mail du PDG', 'type="email"']] },
    societe: { liste: 'societes', nouveau: 'Nouvelle société', p: 'c', champs: [['nom', 'Nom de la société', 'required'], ['contact', 'Contact'], ['telephone', 'Téléphone', 'type="tel"'], ['email', 'E-mail', 'type="email"']] },
  }[type];
  const x = M.parId(etat[def.liste], id) ?? {};
  ouvrir(id ? x.nom : def.nouveau, `<div class="champs">${def.champs.map(([k, l, a = '']) => champ(k, l, x[k], a)).join('')}
    ${type === 'site' ? `<label>Groupe<select name="groupeId">${options([['', 'Aucun (indépendant)'], ...etat.groupes.map((g) => [g.id, g.nom])], x.groupeId ?? '')}</select></label>` : ''}</div>
    ${type === 'site' && id ? `<label class="case"><input type="checkbox" name="actif" ${x.actif ? 'checked' : ''}> Toujours client</label>` : ''}`, {
    valider: 'Enregistrer',
    extra: id ? `<button type="button" class="danger" data-a="supprimer" data-t="${def.liste}" data-id="${esc(id)}">Supprimer</button>` : '',
    action(d) {
      const nom = d.nom.trim();
      if (!nom) return 'Indiquez un nom.';
      if (etat[def.liste].some((y) => y.id !== id && y.nom.toLowerCase() === nom.toLowerCase())) return 'Ce nom existe déjà.';
      modifier((s) => {
        const y = { ...x, ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.trim()])), id: id || M.nouvelId(def.p) };
        if (type === 'site') y.actif = id ? !!d.actif : true;
        const k = s[def.liste].findIndex((z) => z.id === id);
        if (k >= 0) s[def.liste][k] = y; else s[def.liste].push(y);
      });
    },
  });
}

function supprimer(liste, id) {
  const fiches = Object.values(etat.mois).flatMap((m) => Object.entries(m.fiches));
  const utilise = {
    employes: () => fiches.some(([k, f]) => k === id && !M.ficheVide(f)) && 'Des heures sont enregistrées pour cette personne. Décochez plutôt « Travaille toujours avec nous ».',
    sites: () => (fiches.some(([, f]) => f.lignes.some((l) => l.siteId === id)) && 'Des heures sont enregistrées pour ce lieu. Décochez plutôt « Toujours client ».') || (etat.employes.some((e) => e.affectations.some((a) => a.siteId === id)) && 'Ce lieu est au planning d’un employé. Retirez-le d’abord du planning.'),
    groupes: () => etat.sites.some((s) => s.groupeId === id) && 'Ce groupe contient des lieux. Changez d’abord leur groupe.',
    societes: () => etat.employes.some((e) => e.societeId === id) && 'Des intervenants sont rattachés à cette société.',
  }[liste]();
  if (utilise) { $('d-erreur').textContent = utilise; return; }
  confirmer('Supprimer ?', 'La suppression est définitive.', 'Supprimer', () => modifier((s) => { s[liste] = s[liste].filter((x) => x.id !== id); }));
}

// ---------- Échanges avec les employés ----------

const adresse = (page) => new URL(page, location.href.split('#')[0]).href;
function messageInvitation(e) {
  const url = `${adresse('heures.html')}#e=${X.encoder(X.creerInvitation(etat, e))}`;
  return { url, texte: `Bonjour ${e.prenom || e.nom}, voici votre lien personnel pour noter vos heures. Gardez-le : il sert tous les mois. Notez chaque intervention, puis envoyez-moi le tout en fin de mois.\n${url}` };
}
function boutonsEnvoi(e) {
  const { texte } = messageInvitation(e);
  return `${e.telephone ? `<a class="bouton principal" target="_blank" rel="noopener" href="${esc(X.lienWhatsApp(e.telephone, texte))}">WhatsApp</a><a class="bouton" href="${esc(X.lienSMS(e.telephone, texte))}">SMS</a>` : '<small>Pas de téléphone</small>'}<button type="button" data-a="copier-lien" data-id="${esc(e.id)}">Copier</button>`;
}
const sansNumero = () => (etat.reglages.telephone ? '' : '<p class="erreur">Indiquez d’abord votre numéro dans les Réglages : sans lui, l’employé devra choisir lui-même à qui envoyer ses heures.</p>');

function importer(texte) {
  let d;
  try {
    const code = X.extraireCode(texte, 'd');
    if (!code) return 'Aucune déclaration trouvée dans ce texte. Copiez le message entier, avec le lien.';
    d = X.lireDeclaration(code);
  } catch { return 'Déclaration illisible : le lien a peut-être été coupé. Demandez à l’employé de la renvoyer.'; }
  const e = M.parId(etat.employes, d.employeId);
  if (!e) return 'Cette déclaration vient d’une personne inconnue sur cet appareil.';
  if (M.moisDe(etat, d.mois).cloture) return `${M.nomMois(d.mois)} est déjà clôturé. Rouvrez le mois (rubrique Comptable) pour accepter cette déclaration.`;
  const f = M.moisDe(etat, d.mois).fiches[e.id];
  const total = d.lignes.reduce((s, l) => s + l.minutes, 0);
  const deja = f?.recueLe;
  const ajuste = f?.lignes.some((l) => l.declare != null && (l.exclue || l.minutes !== l.declare));
  ouvrir(`Heures de ${M.nomEmploye(e)}`, `<p><b>${M.nomMois(d.mois)}</b> : ${d.lignes.length} intervention${d.lignes.length > 1 ? 's' : ''}, <b class="h">${M.formatDuree(total)}</b>.</p>${d.message ? `<blockquote>${esc(d.message)}</blockquote>` : ''}
    ${deja ? `<p class="erreur">Une déclaration de ${M.formatDuree(M.totaux(etat, d.mois, e.id).declarees)} a déjà été reçue le ${M.dateFr(deja)}. Elle sera remplacée${ajuste ? ', et vos ajustements sur ses lignes seront perdus' : ''}.</p>` : ''}`, {
    valider: deja ? 'Remplacer' : 'Enregistrer',
    action() {
      mois = d.mois;
      modifier((s) => X.appliquerDeclaration(s, d, aujourdhui()));
      location.hash = `fiche-${e.id}`;
      annoncer('Déclaration enregistrée');
    },
  });
  return false;
}

// ---------- Actions ----------

const surLigne = (id, fn) => modifier((s) => {
  const f = M.assurerFiche(s, mois, id);
  fn(f);
  f.valideeLe = null;
});
const idFiche = () => decodeURIComponent(location.hash.slice(1)).replace(/^fiche-/, '');

const ACTIONS = {
  fermer,
  mois: (b) => { mois = M.decalerMois(mois, +b.dataset.n); afficher(); },
  filtre: (b) => { filtre = b.dataset.f; afficher(); },
  employe: (b) => editerEmploye(b.dataset.id),
  site: (b) => editerSimple('site', b.dataset.id),
  groupe: (b) => editerSimple('groupe', b.dataset.id),
  societe: (b) => editerSimple('societe', b.dataset.id),
  supprimer: (b) => supprimer(b.dataset.t, b.dataset.id),
  'affectation-ajouter': () => $('affectations').insertAdjacentHTML('beforeend', champsAffectation()),
  'affectation-retirer': (b) => b.closest('fieldset').remove(),
  vu: (b) => modifier((s) => { const v = M.assurerMois(s, mois).vus; if (v[b.dataset.cle]) delete v[b.dataset.cle]; else v[b.dataset.cle] = aujourdhui(); }),
  'ligne-retirer': (b) => surLigne(idFiche(), (f) => {
    const l = M.parId(f.lignes, b.dataset.id);
    if (l.declare == null) f.lignes = f.lignes.filter((x) => x !== l); else l.exclue = !l.exclue;
  }),
  'montant-retirer': (b) => surLigne(idFiche(), (f) => { f.montants = f.montants.filter((x) => x.id !== b.dataset.id); }),
  valider: (b) => modifier((s) => { M.assurerFiche(s, mois, b.dataset.id).valideeLe = aujourdhui(); }),
  devalider: (b) => modifier((s) => { M.assurerFiche(s, mois, b.dataset.id).valideeLe = null; }),
  importer: () => ouvrir('Coller une déclaration reçue', '<p>Le plus simple : touchez le lien dans le message de l’employé. Sinon, copiez tout le message et collez-le ici.</p><label>Message<textarea name="texte" rows="6" required></textarea></label>', { valider: 'Lire', action: (d) => importer(d.texte) }),
  demander: () => {
    const m = M.moisDe(etat, mois);
    const l = M.employesDuMois(etat, mois).filter((e) => M.presentCeMois(e, mois) && !m.fiches[e.id]?.recueLe);
    ouvrir('Demander les heures', `${sansNumero()}<p>${l.length ? `Pas encore de déclaration pour ${M.nomMois(mois)} :` : 'Toutes les déclarations sont arrivées.'}</p><ul class="envois">${l.map((e) => `<li><b>${esc(M.nomEmploye(e))}</b><span class="actions">${boutonsEnvoi(e)}</span></li>`).join('')}</ul>`, { fermer: 'Fermer' });
  },
  lien: (b) => {
    const e = M.parId(etat.employes, b.dataset.id);
    ouvrir(`Lien de ${M.nomEmploye(e)}`, `${sansNumero()}<p>Ce lien ouvre la page de déclaration avec les lieux et horaires de cette personne. Il ne contient ni taux ni salaire. Renvoyez-le si son planning change.</p><div class="actions">${boutonsEnvoi(e)}<a class="bouton" target="_blank" rel="noopener" href="${esc(messageInvitation(e).url)}">Voir la page</a></div>`, { fermer: 'Fermer' });
  },
  'copier-lien': (b) => copier(messageInvitation(M.parId(etat.employes, b.dataset.id)).texte, b),
  cloturer: () => confirmer(`Clôturer ${M.nomMois(mois)} ?`, 'Les fiches ne seront plus modifiables, et les taux et statuts de ce mois seront figés. Vous pourrez rouvrir le mois si besoin.', 'Clôturer', () => modifier((s) => {
    if (!restantes(controler(s, mois, aujourdhui())).length) M.cloturer(s, mois, aujourdhui());
  })),
  rouvrir: () => confirmer(`Rouvrir ${M.nomMois(mois)} ?`, 'Les documents déjà envoyés au comptable pourraient ne plus correspondre.', 'Rouvrir', () => modifier((s) => { M.assurerMois(s, mois).cloture = null; })),
  mail: () => { location.href = `mailto:${encodeURIComponent(etat.reglages.emailComptable).replace('%40', '@')}?subject=${encodeURIComponent(`Heures de ${M.nomMois(mois)}`)}&body=${encodeURIComponent(E.texteComptable(etat, mois).replace(/\n/g, '\r\n'))}`; },
  'copier-texte': () => copier(E.texteComptable(etat, mois)),
  imprimer: () => print(),
  csv: (b) => {
    const [nom, fn] = { salaries: ['salaries', E.csvSalaries], soustraitance: ['sous-traitance', E.csvSousTraitance], detail: ['detail', E.csvDetail] }[b.dataset.t];
    telecharger(`heures-${mois}-${nom}${cloture() ? '' : '-PROVISOIRE'}.csv`, fn(etat, mois));
  },
  exemple: () => { mois = M.decalerMois(aujourdhui().slice(0, 7), -1); modifier((s) => Object.assign(s, etatExemple(mois))); },
  'fin-exemple': () => { mois = M.moisATraiter(aujourdhui()); modifier((s) => { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, M.etatVide()); }); location.hash = 'mois'; },
  relier: () => {
    if (!etat.partage.cle) modifier((s) => { s.partage.cle = P.nouvelleCle(); }, { sauvegarde: true });
    ouvrir('Relier une feuille Google', `<p>À faire une seule fois, de préférence sur un ordinateur.</p><ol class="etapes">
      <li>Créez une feuille vide sur <a href="https://sheets.new" target="_blank" rel="noopener">sheets.new</a> et donnez-lui un nom.</li>
      <li>Dans la feuille : menu <b>Extensions</b>, puis <b>Apps Script</b>.</li>
      <li>Effacez ce qui s’affiche, collez le script, puis enregistrez. <button type="button" data-a="copier-script">Copier le script</button></li>
      <li>En haut à droite : <b>Déployer</b>, <b>Nouveau déploiement</b>, type <b>Application Web</b>. Exécuter en tant que : <b>Moi</b>. Qui a accès : <b>Tout le monde</b>.</li>
      <li>Cliquez sur <b>Déployer</b> et autorisez l’accès. Si Google affiche « application non validée », c’est votre propre script : <b>Paramètres avancés</b>, puis <b>Accéder au projet</b>.</li>
      <li>Copiez l’<b>URL de l’application Web</b> et collez-la ici.</li></ol>
      <p><small>« Tout le monde » concerne l’adresse du script, pas la feuille : sans votre clé secrète, il refuse tout, et il ne permet pas de lire la feuille.</small></p>
      ${champ('url', 'URL de l’application Web', etat.partage.url, 'id="p-url" type="url" placeholder="https://script.google.com/macros/s/…/exec" required')}`, {
      valider: 'Relier',
      action(d) {
        const url = d.url.trim();
        if (!P.urlValide(url)) return 'Cette adresse ne convient pas : elle commence par https://script.google.com/ et finit par /exec.';
        modifier((s) => { s.partage.url = url; }, { sauvegarde: true });
        annoncer('Feuille reliée. Choisissez quoi partager, puis mettez à jour.');
      },
    });
  },
  'copier-script': async (b) => {
    try { await navigator.clipboard.writeText(P.scriptGoogle(etat.partage.cle)); b.textContent = 'Script copié'; $('d-erreur').textContent = ''; } catch { $('d-erreur').textContent = 'Copie impossible dans ce navigateur : essayez avec Chrome, Edge ou Safari.'; }
  },
  delier: () => confirmer('Ne plus partager ?', 'HL Heures n’enverra plus rien. La feuille Google reste telle quelle : supprimez-la ou retirez les accès dans Google si besoin.', 'Ne plus partager', () => modifier((s) => { Object.assign(s.partage, M.etatVide().partage); }, { sauvegarde: true })),
  partager: async (b) => {
    b.disabled = true;
    b.textContent = 'Envoi…';
    const debut = Date.now();
    try {
      await P.envoyer(etat.partage, P.construireOnglets(etat, etat.partage, new Date().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })));
      modifier((s) => { s.partage.envoyeLe = debut; }, { sauvegarde: true });
      annoncer('Google Sheets est à jour');
    } catch (err) {
      afficher();
      ouvrir('Google Sheets n’est pas à jour', `<p>${esc(err.message)}</p>`, { fermer: 'Fermer' });
    }
  },
  sauvegarder: () => {
    modifier((s) => { s.sauvegardeLe = Date.now(); }, { sauvegarde: true });
    telecharger(`hl-heures-sauvegarde-${aujourdhui()}.json`, JSON.stringify(etat, null, 1), 'application/json');
  },
  restaurer: () => ouvrir('Restaurer une sauvegarde', `<p>${etat.employes.length || etat.sites.length ? 'Le contenu du fichier remplacera toutes les données actuelles.' : 'Choisissez votre fichier hl-heures-sauvegarde.'}</p><label>Fichier<input type="file" name="fichier" accept=".json,application/json" required></label>`, {
    valider: 'Restaurer',
    action(d) {
      d.fichier.text().then((t) => {
        const neuf = M.normaliser(JSON.parse(t));
        const mm = Object.keys(neuf.mois).sort().at(-1);
        if (mm) mois = mm;
        modifier((s) => { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, neuf); });
        fermer();
        annoncer('Sauvegarde restaurée');
      }).catch(() => { $('d-erreur').textContent = 'Ce fichier n’est pas une sauvegarde HL Heures.'; });
      return false;
    },
  }),
  effacer: () => confirmer('Tout effacer ?', 'Clients, employés et heures seront définitivement effacés de cet appareil. Téléchargez une sauvegarde avant.', 'Tout effacer', () => ACTIONS['fin-exemple']()),
};

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-a]');
  if (b) ACTIONS[b.dataset.a](b);
});
dialogue.addEventListener('change', (ev) => { if (['statut', 'mutuelleType'].includes(ev.target.name)) lierStatut(); });

vue.addEventListener('change', (ev) => {
  const option = ev.target.dataset.partage;
  if (option) { const coche = ev.target.checked; modifier((s) => { s.partage[option] = coche; }); return; }
  const c = ev.target.dataset.c;
  if (!c) return;
  const ligne = ev.target.closest('[data-l]').dataset.l;
  let v = ev.target.value;
  if (c === 'minutes') {
    v = M.lireDuree(v);
    if (v === null) { annoncer('Durée illisible. Exemples : 2h30, 2,5 ou 45 min.'); afficher(); return; }
  }
  if (c === 'date') v ||= null;
  const id = idFiche();
  // Après le passage au champ suivant, pour ne pas perdre le curseur en redessinant.
  setTimeout(() => surLigne(id, (f) => { const l = M.parId(f.lignes, ligne); if (l) l[c] = v; }));
});

vue.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const d = Object.fromEntries(new FormData(ev.target));
  if (ev.target.id === 'ajout') {
    const minutes = M.lireDuree(d.duree);
    if (!minutes) { annoncer('Durée illisible. Exemples : 2h30, 2,5 ou 45 min.'); return; }
    surLigne(idFiche(), (f) => f.lignes.push({ id: M.nouvelId('l'), siteId: d.siteId, date: d.date || null, debut: d.debut, minutes, declare: null, exclue: false, note: '' }));
  } else if (ev.target.id === 'montant') {
    const montant = M.lireNombre(d.montant);
    if (!montant) { annoncer('Montant illisible.'); return; }
    surLigne(idFiche(), (f) => f.montants.push({ id: M.nouvelId('m'), libelle: d.libelle.trim(), montant }));
  } else if (ev.target.id === 'reglages') {
    const r = { entreprise: d.entreprise.trim(), telephone: d.telephone.trim(), emailComptable: d.emailComptable.trim() };
    for (const k of ['minNet', 'minBrut', 'maxJour', 'maxSemaine', 'ecartPct']) {
      r[k] = M.lireNombre(d[k]);
      if ((d[k].trim() && r[k] === null) || r[k] < 0) { annoncer('Un des seuils est illisible.'); return; }
    }
    modifier((s) => Object.assign(s.reglages, r));
    annoncer('Réglages enregistrés');
  }
});

function naviguer() {
  if (location.hash.startsWith('#d=')) {
    const h = location.hash;
    history.replaceState(null, '', '#mois');
    afficher();
    const erreur = importer(h);
    if (typeof erreur === 'string') ouvrir('Déclaration non enregistrée', `<p>${esc(erreur)}</p>`, { fermer: 'Fermer' });
    return;
  }
  if (dialogue.open) fermer();
  afficher();
  scrollTo(0, 0);
}
addEventListener('hashchange', naviguer);
naviguer();
navigator.storage?.persist?.().catch(() => {});
