// heures.js — Page de l'employé : noter ses interventions, puis les envoyer. Tout reste sur son téléphone.
import * as M from './modele.js';
import * as X from './echange.js';
import { lire, ecrire, estPersistant } from './stockage.js';

const $ = (id) => document.getElementById(id);
const vue = $('vue');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const aujourdhui = () => M.dateLocale();

let moi = null, carnet = {};
let mois = M.moisATraiter(aujourdhui());
let saisie = { date: aujourdhui(), lieu: '', autre: '', debut: '', fin: '' };

function demarrer() {
  const code = X.extraireCode(location.hash, 'e');
  if (code) {
    try { moi = X.lireInvitation(code); ecrire('moi', moi); } catch { /* lien abîmé : on garde le précédent */ }
  }
  moi ??= lire('moi');
  if (!moi) {
    vue.innerHTML = '<h1>Mes heures</h1><p>Ouvrez le lien personnel que votre responsable vous a envoyé.</p>';
    return;
  }
  carnet = lire(`carnet:${moi.id}`, {});
  if (moi.lieux.length === 1) saisie.lieu = moi.lieux[0].id;
  // En début de mois, on termine le mois précédent s'il n'est pas envoyé ; sinon on note le mois en cours.
  if (carnet[mois]?.envoye || !carnet[mois]?.lignes.length) mois = aujourdhui().slice(0, 7);
  afficher();
}

const page = () => (carnet[mois] ??= { lignes: [], message: '', envoye: null });
function enregistrer() {
  if (!ecrire(`carnet:${moi.id}`, carnet)) annoncer('Attention : votre téléphone n’enregistre pas les données.');
}
function annoncer(t) {
  $('annonce').textContent = t;
  clearTimeout(annoncer.t);
  annoncer.t = setTimeout(() => { $('annonce').textContent = ''; }, 4500);
}
const nomLieu = (l) => (l.lieu ? moi.lieux.find((s) => s.id === l.lieu)?.nom ?? 'Ancien lieu' : l.autre);
const empreinte = (p) => JSON.stringify([p.lignes, p.message]);

function afficher() {
  const p = page();
  const max = [M.joursDuMois(mois).at(-1), aujourdhui()].sort()[0];
  if (saisie.date.slice(0, 7) !== mois || saisie.date > max) saisie.date = max;
  const lignes = [...p.lignes].sort((a, b) => (b.date + b.debut).localeCompare(a.date + a.debut));
  const total = lignes.reduce((s, l) => s + l.minutes, 0);
  const habitudes = moi.habitudes.filter((h) => h.jours.includes(M.jourSemaine(saisie.date))
    && !p.lignes.some((l) => l.date === saisie.date && l.lieu === h.lieu && l.debut === M.formatHeure(h.debut)));
  const duree = M.dureeEntre(saisie.debut, saisie.fin);
  const envoye = p.envoye && p.envoye.empreinte === empreinte(p);
  vue.innerHTML = `<header class="tete-tel"><h1>Heures de ${esc(moi.prenom)}</h1>${moi.entreprise ? `<p>${esc(moi.entreprise)}</p>` : ''}
    <div class="nav-mois"><button data-a="mois" data-n="-1" aria-label="Mois précédent">‹</button><b>${M.nomMois(mois)}</b><button data-a="mois" data-n="1" aria-label="Mois suivant" ${mois >= aujourdhui().slice(0, 7) ? 'disabled' : ''}>›</button></div>
    <p class="gros">${M.formatDuree(total)}</p></header>
  ${estPersistant() ? '' : '<p class="bandeau grave">Ce navigateur ne garde pas vos heures. Quittez la navigation privée.</p>'}
  <form id="ajout"><h2>Ajouter une intervention</h2>
    <label>Jour<input type="date" id="f-date" name="date" value="${saisie.date}" min="${mois}-01" max="${max}" required></label>
    ${habitudes.length ? `<p>Horaires prévus ce jour, une touche pour les ajouter :</p><div class="habitudes">${habitudes.map((h) => `<button type="button" data-a="habitude" data-k="${moi.habitudes.indexOf(h)}"><b>${esc(nomLieu(h))}</b> ${M.formatHeure(h.debut)} à ${M.formatHeure(h.debut + h.minutes)}</button>`).join('')}</div>` : ''}
    <fieldset class="choix"><legend>Lieu</legend>${moi.lieux.map((l) => `<label><input type="radio" name="lieu" value="${esc(l.id)}" ${saisie.lieu === l.id ? 'checked' : ''} required><span>${esc(l.nom)}</span></label>`).join('')}<label><input type="radio" name="lieu" value="?" ${saisie.lieu === '?' ? 'checked' : ''} required><span>Autre lieu</span></label></fieldset>
    ${saisie.lieu === '?' ? `<label>Nom du lieu<input id="f-autre" name="autre" value="${esc(saisie.autre)}" maxlength="80" required></label>` : ''}
    <div class="deux"><label>Arrivée<input type="time" id="f-debut" name="debut" value="${saisie.debut}" required></label><label>Départ<input type="time" id="f-fin" name="fin" value="${saisie.fin}" required></label></div>
    <button class="principal">${duree ? `Ajouter ${M.formatDuree(duree)}` : 'Ajouter'}</button></form>
  <h2>Mes interventions</h2>
  ${lignes.length ? `<ul class="carnet">${lignes.map((l) => `<li><div><b>${M.dateCourte(l.date)}</b> ${esc(nomLieu(l))}<br><small>${l.debut} à ${M.formatHeure(M.lireHeure(l.debut) + l.minutes)}</small></div><b class="h">${M.formatDuree(l.minutes)}</b><button data-a="retirer" data-id="${esc(l.id)}">Retirer</button></li>`).join('')}</ul>
  <section class="envoi"><h2>Envoyer mes heures</h2><p>${envoye ? 'Vous avez déjà préparé l’envoi de ces heures.' : p.envoye ? '<b>Vos heures ont changé depuis le dernier envoi : renvoyez-les.</b>' : 'À la fin du mois, quand tout est noté.'} Dans WhatsApp ou SMS, il faut encore appuyer sur « Envoyer ».</p>
    <label>Message <small>(facultatif)</small><textarea id="f-message" rows="2" maxlength="500" placeholder="Remplacement, absence, question…">${esc(p.message)}</textarea></label>
    <div class="actions"><a class="bouton principal" data-a="envoyer" data-par="wa" href="#" target="_blank" rel="noopener">Envoyer par WhatsApp</a><a class="bouton" data-a="envoyer" data-par="sms" href="#">Par SMS</a><button data-a="envoyer" data-par="copie">Copier</button></div></section>` : '<p class="rien">Rien de noté pour ce mois.</p>'}`;
}

function ajouter(l) {
  const debut = (x) => M.numeroJour(x.date) * 1440 + M.lireHeure(x.debut);
  const conflit = Object.values(carnet).flatMap((p) => p.lignes).find((x) => debut(x) < debut(l) + l.minutes && debut(l) < debut(x) + x.minutes);
  if (conflit) { annoncer(`Impossible : vous avez déjà noté ${nomLieu(conflit)} à ${conflit.debut} le ${M.dateCourte(conflit.date)}.`); return; }
  page().lignes.push({ id: M.nouvelId('l'), ...l });
  Object.assign(saisie, { debut: '', fin: '' });
  enregistrer();
  afficher();
  annoncer(`Ajouté : ${nomLieu(l)}, ${M.formatDuree(l.minutes)}`);
}

const ACTIONS = {
  mois: (b) => { mois = M.decalerMois(mois, +b.dataset.n); afficher(); },
  habitude: (b) => { const h = moi.habitudes[+b.dataset.k]; ajouter({ date: saisie.date, lieu: h.lieu, autre: '', debut: M.formatHeure(h.debut), minutes: h.minutes }); },
  retirer: (b) => { page().lignes = page().lignes.filter((l) => l.id !== b.dataset.id); enregistrer(); afficher(); },
  envoyer: (b, ev) => {
    const p = page();
    const lignes = [...p.lignes].sort((x, y) => (x.date + x.debut).localeCompare(y.date + y.debut));
    const code = X.encoder(X.creerDeclaration({ id: moi.id, mois, message: p.message.trim(), lignes, quand: aujourdhui() }));
    const url = `${new URL('./', location.href.split('#')[0]).href}#d=${code}`;
    const texte = X.texteDeclaration({ prenom: moi.prenom, mois, lignes, nomLieu, url, message: p.message.trim() });
    const fait = () => { p.envoye = { le: aujourdhui(), empreinte: empreinte(p) }; enregistrer(); setTimeout(afficher, 600); };
    if (b.dataset.par === 'copie') {
      ev.preventDefault();
      navigator.clipboard.writeText(texte).then(() => { annoncer('Copié : collez-le dans un message à votre responsable.'); fait(); }, () => annoncer('Copie impossible sur ce téléphone.'));
      return;
    }
    b.href = b.dataset.par === 'wa' ? X.lienWhatsApp(moi.telephone, texte) : X.lienSMS(moi.telephone, texte);
    fait();
  },
};
document.addEventListener('click', (ev) => { const b = ev.target.closest('[data-a]'); if (b) ACTIONS[b.dataset.a](b, ev); });
vue.addEventListener('input', (ev) => { if (ev.target.id === 'f-message') { page().message = ev.target.value; enregistrer(); } else if (ev.target.name === 'autre') saisie.autre = ev.target.value; });
vue.addEventListener('change', (ev) => {
  const { name, value, id } = ev.target;
  if (!(name in saisie)) return;
  if (name === 'date' && !value) return;
  saisie[name] = value;
  if (name === 'debut' || name === 'fin') { // ne pas redessiner : le sélecteur d'heure du téléphone se fermerait
    const d = M.dureeEntre(saisie.debut, saisie.fin);
    vue.querySelector('#ajout .principal').textContent = d ? `Ajouter ${M.formatDuree(d)}` : 'Ajouter';
    return;
  }
  if (name === 'date' && value.slice(0, 7) !== mois) return;
  setTimeout(() => {
    const actif = document.activeElement;
    const [aId, aVal] = [actif?.id, actif?.value];
    afficher();
    (aId ? $(aId) : [...vue.querySelectorAll('[name=lieu]')].find((x) => x.value === aVal) ?? $(id))?.focus({ preventScroll: true });
  });
});
vue.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const minutes = M.dureeEntre(saisie.debut, saisie.fin);
  if (!minutes) { annoncer('L’heure d’arrivée et l’heure de départ sont identiques.'); return; }
  if (minutes > 720) { annoncer(`${M.formatDuree(minutes)}, c’est plus de 12 heures : vérifiez l’arrivée et le départ.`); return; }
  const autre = saisie.lieu === '?';
  if (autre && !saisie.autre.trim()) { annoncer('Indiquez le nom du lieu.'); return; }
  ajouter({ date: saisie.date, lieu: autre ? '' : saisie.lieu, autre: autre ? saisie.autre.trim() : '', debut: saisie.debut, minutes });
});
addEventListener('hashchange', demarrer);
demarrer();
