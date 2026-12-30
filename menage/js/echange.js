// echange.js — Liens échangés avec les employés, sans serveur : les données sont dans la partie
// « # » de l'adresse, que le navigateur n'envoie jamais au site.
import { estMois, joursDuMois, formatHeure, lireHeure, dureeEntre, nouvelId, assurerFiche, moisDe, parId, formatDuree, nomMois } from './modele.js';

export function encoder(objet) {
  const octets = new TextEncoder().encode(JSON.stringify(objet));
  let s = '';
  for (const o of octets) s += String.fromCharCode(o);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decoder(texte) {
  const s = atob(texte.replace(/-/g, '+').replace(/_/g, '/'));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0))));
}

/** Lieux proposés à un employé : ceux de son planning et ceux où il a déjà travaillé ; à défaut, tous. */
export function lieuxProposes(etat, employe) {
  const ids = new Set(employe.affectations.map((a) => a.siteId));
  for (const m of Object.values(etat.mois)) for (const l of m.fiches[employe.id]?.lignes ?? []) ids.add(l.siteId);
  const actifs = etat.sites.filter((s) => s.actif);
  const siens = actifs.filter((s) => ids.has(s.id));
  return siens.length ? siens : actifs;
}

/** Invitation personnelle : prénom, lieux et horaires prévus. Ni taux, ni salaire. */
export function creerInvitation(etat, employe) {
  const lieux = lieuxProposes(etat, employe);
  return {
    v: 1, i: employe.id, p: employe.prenom || employe.nom, n: etat.reglages.entreprise, t: etat.reglages.telephone,
    s: lieux.map((s) => [s.id, s.nom]),
    a: employe.affectations
      .map((a) => [lieux.findIndex((s) => s.id === a.siteId), a.jours.join(''), lireHeure(a.debut), dureeEntre(a.debut, a.fin)])
      .filter((a) => a[0] >= 0 && a[2] !== null && a[3]),
  };
}
export function lireInvitation(code) {
  const o = decoder(code);
  if (o?.v !== 1 || typeof o.i !== 'string' || !Array.isArray(o.s)) throw new Error('Lien incorrect');
  return {
    id: o.i, prenom: String(o.p ?? ''), entreprise: String(o.n ?? ''), telephone: String(o.t ?? ''),
    lieux: o.s.map(([id, nom]) => ({ id: String(id), nom: String(nom) })),
    habitudes: (o.a ?? []).map(([s, jours, debut, minutes]) => ({ lieu: String(o.s[s]?.[0] ?? ''), jours: [...String(jours)].map(Number), debut: +debut, minutes: +minutes })),
  };
}

/** Déclaration : lignes [{date, lieu (id) ou autre (texte), debut 'HH:MM'|'', minutes}]. */
export function creerDeclaration({ id, mois, message, lignes, quand }) {
  const s = [];
  const l = lignes.map((x) => {
    let k = -1;
    if (x.lieu) { k = s.indexOf(x.lieu); if (k < 0) k = s.push(x.lieu) - 1; }
    const base = [+x.date.slice(8), k, x.debut ? lireHeure(x.debut) : -1, x.minutes];
    return k < 0 ? [...base, x.autre] : base;
  });
  return { v: 1, i: id, m: mois, e: quand, s, l, ...(message ? { t: message } : {}) };
}

const entier = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

/** Lit et vérifie une déclaration (contenu venu de l'extérieur : rien n'est supposé correct). */
export function lireDeclaration(code) {
  const o = decoder(code);
  if (o?.v !== 1 || typeof o.i !== 'string' || !estMois(o.m) || !Array.isArray(o.l) || !Array.isArray(o.s)) throw new Error('Déclaration illisible');
  const nb = joursDuMois(o.m).length;
  const lignes = o.l.map((x) => {
    const [j, s, d, min, autre] = x;
    if (!entier(j, 1, nb) || !entier(d, -1, 1439) || !entier(min, 1, 1440)) throw new Error('Déclaration illisible');
    return {
      date: `${o.m}-${String(j).padStart(2, '0')}`, siteId: typeof o.s[s] === 'string' ? o.s[s] : '',
      debut: d < 0 ? '' : formatHeure(d), minutes: min, autre: String(autre ?? '').slice(0, 80),
    };
  });
  return { employeId: o.i, mois: o.m, envoyeeLe: String(o.e ?? '').slice(0, 16), message: String(o.t ?? '').slice(0, 500), lignes };
}

/** Retrouve le code dans une adresse, un message WhatsApp entier, ou le code seul. */
export function extraireCode(texte, lettre) {
  const m = String(texte).match(new RegExp(`#${lettre}=([A-Za-z0-9_-]+)`));
  return m ? m[1] : null;
}

/** Enregistre la déclaration dans la fiche : remplace les lignes de l'employé, garde celles ajoutées à la main. */
export function appliquerDeclaration(etat, d, quand) {
  if (!parId(etat.employes, d.employeId)) throw new Error('Employé inconnu');
  if (moisDe(etat, d.mois).cloture) throw new Error('Ce mois est clôturé');
  const f = assurerFiche(etat, d.mois, d.employeId);
  const connus = new Set(etat.sites.map((s) => s.id));
  f.lignes = [
    ...d.lignes.map((l) => ({
      id: nouvelId('l'), siteId: connus.has(l.siteId) ? l.siteId : '', date: l.date, debut: l.debut,
      minutes: l.minutes, declare: l.minutes, exclue: false, note: l.autre,
    })),
    ...f.lignes.filter((l) => l.declare == null),
  ];
  f.recueLe = quand;
  f.envoyeeLe = d.envoyeeLe;
  f.message = d.message;
  f.valideeLe = null;
}

/** Numéro pour wa.me : 06 12 34 56 78 → 33612345678. */
export function numeroInternational(tel) {
  const n = String(tel ?? '').replace(/[^\d+]/g, '');
  if (n.startsWith('+')) return n.slice(1);
  if (n.startsWith('00')) return n.slice(2);
  return n.startsWith('0') ? `33${n.slice(1)}` : n;
}
export const lienWhatsApp = (tel, texte) => `https://wa.me/${numeroInternational(tel)}?text=${encodeURIComponent(texte)}`;
export const lienSMS = (tel, texte) => `sms:${tel ? `+${numeroInternational(tel)}` : ''}?&body=${encodeURIComponent(texte)}`;

export function texteDeclaration({ prenom, mois, lignes, nomLieu, url, message }) {
  const parLieu = new Map();
  for (const l of lignes) parLieu.set(nomLieu(l), (parLieu.get(nomLieu(l)) ?? 0) + l.minutes);
  const total = lignes.reduce((s, l) => s + l.minutes, 0);
  return [
    `Heures de ${prenom} — ${nomMois(mois)}`,
    ...[...parLieu].map(([n, min]) => `• ${n} : ${formatDuree(min)}`),
    `Total : ${formatDuree(total)}`,
    ...(message ? [`Message : ${message}`] : []),
    '', 'Pour enregistrer :', url,
  ].join('\n');
}
