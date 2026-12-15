import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parse } = require('@babel/parser');
export const PARSE_OPTS = { sourceType: 'module', plugins: ['typescript', 'jsx'] };

export const VISIBLE_JSX_ATTRS = new Set([
  'title', 'placeholder', 'aria-label', 'alt', 'label', 'tooltip', 'confirmLabel', 'cancelLabel',
]);
export const UI_OBJ_KEYS = new Set([
  'label', 'title', 'subtitle', 'description', 'hint', 'tooltip',
  'emptyLabel', 'error', 'placeholder', 'heading', 'confirmLabel', 'cancelLabel',
]);
export const TOAST_CALLEES = new Set([
  'notifyToast', 'showToast', 'addToast', 'alertAsync', 'confirmAsync',
  'setError', 'setErrorMsg', 'setSaveError', 'setBounceError', 'setStatusMessage', 'setFeedback',
]);
export const LANG_ID_RE = /\b([a-z]*Lang|lang|isFr|isPt|isFrench|isPortuguese|locale|language|langue)\b/i;
export const BILINGUAL_KEY_RE = /^(fr|pt|ptBr|frFr|.*(Fr|Pt|Br))$/;
export const SKIP_SCAN_RE = /(^|\/)(i18n\/|.*I18n\.ts$|universes\/.*\/i18n|legal\/legalNoticeContent|data\/guide\/|data\/legends\/|data\/strokePedagogy|data\/instruments|data\/audioConfig)/;

const WHITELIST_EXACT = new Set([
  'bpm', 'db', 'dbfs', 'hz', 'khz', 'ms', 'midi', 'wav', 'mp3', 'm4a', 'ogg', 'json', 'pdf', 'a4', 'ok', 'on', 'off',
  'fr', 'br', 'pt', 'pt-br', 'eq', 'vca', 'hpf', 'lpf', 'rms', 'lufs', 'dsp', 'url', 'id', 'auto', 'local', 'cloud',
  'solo', 'mute', 'pan', 'mix', 'gain', 'volume', 'tempo', 'master', 'studio', 'reverb', 'drive', 'punch', 'sustain',
  'o girador', 'sequenciador', 'organizador', 'mostrador', 'cantador', 'dançador', 'afinador', 'orquestrador',
  'alfaia', 'marcante', 'meião', 'repique', 'caixa', 'tarol', 'gonguê', 'agbê', 'mineiro', 'timbal', 'apito', 'xequerê',
  'ganzá', 'toada', 'baque', 'baque virado', 'batuque', 'roda', 'maracatu', 'batucada', 'samba', 'samba-reggae', 'capoeira',
  'puxador', 'coro', 'mestre', 'nação', 'cordel', 'ao vivo', 'tocar junto', 'speed trainer', 'o balanço', 'balanço',
  'a oficina', 'oficina', 'pistas', 'timeline', 'console', 'varal', 'mini-roda', 'mini-rodas', 'google', 'youtube',
  'preset', 'presets', 'bus', 'rack', 'bypass', 'ratio', 'gr', 'sc', 'fx', 'swing', 'groove', 'comp', 'barulho',
  'virada', 'chamada', 'parada', 'luanda', 'martelo', 'trovão', 'igarassu', 'intro', 'outro', 'loop', 'sample',
]);
const FR_DIACRITICS_RE = /[èëùûœæîï«»]/i;
const FR_CONTRACTIONS_RE = /(?:^|[\s(])(?:l'|d'|n'|c'|s'|qu'|j'|l’|d’|n’|c’|s’|qu’|j’)[a-zàâéèêëîïôùûç]/i;
const FR_WORDS_RE = /\b(le|la|les|des|du|un|une|au|aux|dans|sur|pour|avec|sans|par|est|sont|être|avoir|votre|vos|mon|ma|mes|notre|nos|tout|tous|toute|toutes|aucun|aucune|erreur|échec|impossible|fermer|annuler|valider|enregistrer|sauvegarder|supprimer|modifier|ajouter|créer|charger|ouvrir|réinitialiser|réessayer|cliquer|cliquez|glisser|glissez|choisir|sélectionner|afficher|masquer|activer|désactiver|inverser|basculer|coller|collez|acquitter|lier|piste|pistes|mesure|mesures|morceau|morceaux|frappe|frappes|motif|motifs|peau|peaux|fût|corps|attaque|résonance|brillance|amortissement|accordage|réglage|réglages|paramètre|paramètres|son|sons|bruit|souffle|grave|graves|aigu|aigus|médium|médiums|largeur|hauteur|profondeur|longueur|épaisseur|inclinaison|distance|symétrie|amplitude|courbure|recul|déport|inertie|souplesse|finesse|écrasement|écartement|grossissement|balancier|anticipation|fluidité|fouetté|poignet|paume|olive|bout|élan|levée|repos|portée|enchaînements|chaleur|clarté|précision|durée|boucle|lecture|enregistrement|brouillon|groupe|atelier|papier|grille|partition|chant|voix|paroles|signe|geste|baguette|baguettes|gaucher|droitier|écran|fenêtre|retour|suivant|précédent|oui|copier|couper|effacer|vider|renommer|dupliquer|verrouiller|déverrouiller|partager|télécharger|imprimer|rechercher|filtrer|trier|vide|chargement|terminé|prêt|actif|inactif|nouveau|nouvelle|personnalisé|défaut|automatique|manuel|manuelle|avancé|avancée|complet|complète|rapide|lent|doux|humide|claquant|métallique|boisé|naturel|naturelle|répétition|répétitions|écoute|sélection|catégorie|dossier|nom|titre|auteur|instrument|instruments|fréquence|puissance|intensité|équilibre|tension|timbres|enveloppe|coupure|seuil|relâchement|niveau|sortie|entrée|déclenchement|vitesse|décalage|micro-timing|nuance|nuances|accent|accents|silence|silences|édition|éditeur|affichage|calibrage|qualité|résolution|connexion|déconnexion|compte|profil|membre|élève|visiteur|abonnement|essai|gratuit|gratuite|illimité|illimitée|disponible|indisponible|introuvable|requis|requise|obligatoire|optionnel|optionnelle|exemple|astuce|aide|raccourci|raccourcis|clavier|souris|tactile|plié|déplié|ouvert|fermé|étouffé|pression|chute|rebond|marteau|cercle|cerclage|corde|cordes|coquille|cloche|graine|graines|perle|perles|bille|billes|secousse|frottement|roulement|coup|coups|main|mains|droite|gauche|panier|paysage|feuille|feuilles|cible|syllabes|caméra|voyant|stéréo)\b/i;

export function isLikelyHardcodedFrench(raw) {
  if (typeof raw !== 'string') return false;
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text || text.length < 2) return false;
  if (/^(https?:\/\/|\/[a-z0-9_./-]+|#[0-9a-f]{3,8}|var\(--|\d+[\d.,:%\s°x×+-]*(px|ms|hz|khz|db|bpm|st|s|%|°)?)$/i.test(text)) {
    return false;
  }
  if (WHITELIST_EXACT.has(text.toLowerCase())) return false;
  return FR_DIACRITICS_RE.test(text) || FR_CONTRACTIONS_RE.test(text) || FR_WORDS_RE.test(text);
}

export const getKey = (k) => (k?.type === 'Identifier' ? k.name : k?.type === 'StringLiteral' ? k.value : '');
export const unwrapExpr = (n) => (n?.type === 'TSAsExpression' || n?.type === 'TSSatisfiesExpression' ? n.expression : n);
export const objKeys = (o) => (o.properties || []).filter((p) => p.type === 'ObjectProperty').map((p) => getKey(p.key)).filter(Boolean);

export function walkSrcFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory() && e.name !== '__tests__' && e.name !== 'node_modules') walkSrcFiles(full, out);
    else if (e.isFile() && /\.(ts|tsx)$/.test(e.name) && !/\.(test|spec|d)\.(ts|tsx)$/.test(e.name)) out.push(full);
  }
  return out;
}

export const extractStaticText = (n) => (
  n?.type === 'StringLiteral'
    ? n.value
    : n?.type === 'TemplateLiteral'
      ? n.quasis.map((q) => q.value.cooked ?? q.value.raw).join(' ').trim()
      : null
);

export const hasLangIdentifier = (n, src) => Boolean(n && typeof n.start === 'number' && LANG_ID_RE.test(src.slice(n.start, n.end)));

export const isBilingualObject = (o) => {
  const keys = new Set(objKeys(o));
  return (keys.has('fr') && keys.has('pt')) || [...keys].some((k) => (k.endsWith('Fr') && keys.has(`${k.slice(0, -2)}Pt`)) || (k.startsWith('fr') && keys.has(`pt${k.slice(2)}`)));
};

function readTopLevelObjKeys(filePath) {
  const ast = parse(fs.readFileSync(filePath, 'utf8'), PARSE_OPTS);
  const maps = { all: new Set(), fr: null, pt: null };
  for (const stmt of ast.program.body) {
    const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt;
    if (decl?.type !== 'VariableDeclaration') continue;
    for (const d of decl.declarations) {
      const init = unwrapExpr(d.init);
      if (init?.type !== 'ObjectExpression') continue;
      const keys = objKeys(init);
      keys.forEach((k) => maps.all.add(k));
      const name = d.id?.name || '';
      if (/^(FR|.*Fr)$/.test(name)) maps.fr = new Set(keys);
      if (/^(PT|.*Pt)$/.test(name)) maps.pt = new Set(keys);
      if (keys.includes('fr') && keys.includes('pt')) {
        const frProp = init.properties.find((p) => p.type === 'ObjectProperty' && getKey(p.key) === 'fr');
        const ptProp = init.properties.find((p) => p.type === 'ObjectProperty' && getKey(p.key) === 'pt');
        const frObj = unwrapExpr(frProp?.value);
        const ptObj = unwrapExpr(ptProp?.value);
        if (frObj?.type === 'ObjectExpression' && ptObj?.type === 'ObjectExpression') {
          maps.fr = new Set(objKeys(frObj));
          maps.pt = new Set(objKeys(ptObj));
        }
      }
    }
  }
  return maps;
}

export function checkDictionaryParity(rootDir, srcFiles) {
  const errors = [];
  const dictFiles = srcFiles.filter((f) => /[\\/](i18n)[\\/]|(I18n|Translations)\.ts$|i18n(Fr|Pt)Part\d+\.ts$|legalNoticeContent\.ts$/.test(f));
  const diff = (a, b) => [[...a].filter((k) => !b.has(k)), [...b].filter((k) => !a.has(k))];
  for (const frFile of dictFiles.filter((f) => /(Fr|FrPart\d+)\.ts$/.test(f))) {
    const ptFile = frFile.replace(/Fr(Part\d+)?\.ts$/, 'Pt$1.ts');
    if (!fs.existsSync(ptFile)) {
      errors.push({ file: path.relative(rootDir, frFile), message: `Missing ${path.basename(ptFile)}` });
      continue;
    }
    const [missingInPt, missingInFr] = diff(readTopLevelObjKeys(frFile).all, readTopLevelObjKeys(ptFile).all);
    if (missingInPt.length || missingInFr.length) errors.push({ file: path.relative(rootDir, frFile), missingInPt, missingInFr });
  }
  for (const df of dictFiles.filter((f) => /(I18n|Translations)\.ts$|legalNoticeContent\.ts$/.test(f))) {
    const { fr, pt } = readTopLevelObjKeys(df);
    if (!fr || !pt) continue;
    const [missingInPt, missingInFr] = diff(fr, pt);
    if (missingInPt.length || missingInFr.length) errors.push({ file: path.relative(rootDir, df), missingInPt, missingInFr });
  }
  return errors;
}
