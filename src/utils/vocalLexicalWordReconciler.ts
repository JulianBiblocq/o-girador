/**
 * vocalLexicalWordReconciler.ts — Réconciliation lexicale pure des syllabes en vrais mots :
 * - Nettoie `assignedLyricsText` / paroles de référence (balises HTML, tags `[1]`/`[M1•1]`, apostrophes).
 * - Construit un lexique normalisé depuis les paroles de la Toada (+ lexique Maracatu/PT-BR de secours).
 * - Regroupe gloutonnement les syllabes consécutives sans marqueurs (`-` / `' '`) en vrais mots soudés
 *   tout en préservant les coordonnées exactes de chaque syllabe pour la Roda et le Folheto.
 */
import type { LetraSyllableItem, LetraWordItem } from './vocalLetraStepCollector';
import { normalizeElisionApostrophes } from './vocalGrammarV2';

const FALLBACK_MARACATU_PT_WORDS = [
  'maracatu', 'maracatus', 'maraca', 'maracas', 'tambor', 'tambores',
  'batuque', 'batuqueiro', 'batuqueiros', 'batucada', 'luanda', 'aruanda',
  'negro', 'negra', 'negros', 'negras', 'nacao', 'nacoes', 'baque', 'virado',
  'trazendo', 'calunga', 'caboclo', 'cabocla', 'alfaia', 'alfaias', 'gongue',
  'mineiro', 'abebe', 'coroa', 'coroado', 'rainha', 'estrela', 'brilhante',
  'pernambuco', 'recife', 'olinda', 'atabaque', 'xequere', 'caixa', 'caixas',
  'tarol', 'sambador', 'puxador', 'cantador', 'toada', 'toadas', 'terreiro',
  'cortejo', 'estandarte', 'malungo', 'malungos', 'senzala', 'quilombo',
  'mocambo', 'oxala', 'xango', 'iemanja', 'orixa', 'orixas', 'guerreiro',
  'guerreiros', 'batalhao', 'sagrado', 'sagrada', 'ciranda', 'jurema',
  'umbanda', 'candomble', 'brasil', 'africa', 'africano', 'africana',
  'senhor', 'senhora', 'menino', 'menina', 'coracao', 'alegria', 'saudade',
  'liberdade', 'encanto', 'encantado', 'festeiro', 'festeira', 'chegou',
  'chegando', 'cantando', 'tocando', 'batendo', 'girando', 'dancando',
  'brincando', 'trouxe', 'trouxeram', 'chegar', 'cantar', 'tocar', 'bater',
];

const MAX_SYLLABLE_SPAN = 6;
const TRAILING_PUNCT_RE = /[,.;:!?]+$/;
const LEADING_PUNCT_RE = /^[,.;:!?¿¡"«»()]+/;
const HOLD_ONLY_RE = /^[-─–—_~0𝄽\s]+$/;
const VOWEL_START_RE = /^[aeiou]/;

export function normalizeLexicalLookupKey(raw: string): string {
  return normalizeElisionApostrophes(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(LEADING_PUNCT_RE, '')
    .replace(TRAILING_PUNCT_RE, '')
    .replace(/[^a-z0-9']/g, '');
}

/**
 * Nettoie un texte de paroles humaines (`assignedLyricsText`, `parolesOriginales`, `rawTxtCode`)
 * en retirant les balises HTML, les tags de mesure/temps `[1]`, `[M1•1]`, `[sig:4/4]` et les tenues.
 */
export function sanitizeAssignedLyricsText(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = normalizeElisionApostrophes(raw);
  text = text
    .replace(/<br\s*\/?>|<\/(?:p|div|li|h[1-6])>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\[(?:M\d+[•.:·])?(?:\d+(?:\.\d+)?|\+|sig:[^\]]+|PAUSE|SILENCE|[^\]]*)\]/gi, ' ')
    .replace(/[───_~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
  if (!text || HOLD_ONLY_RE.test(text)) return '';
  return text;
}

/**
 * Extrait un texte de paroles multi-lignes propre depuis un pack Toada Cantador.
 */
export function extractPackReferenceLyrics(pack: any): string {
  if (!pack || typeof pack !== 'object') return '';
  const candidates: unknown[] = [
    pack.songMetadata?.lyrics,
    pack.metadata?.lyrics,
    pack.toadaMeta?.parolesOriginales,
    pack.toadaMeta?.rawTxtCode,
    pack.project?.toadaMeta?.parolesOriginales,
    pack.project?.toadaMeta?.rawTxtCode,
  ];
  for (const raw of candidates) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const lines = raw
      .replace(/<br\s*\/?>|<\/(?:p|div|li|h[1-6])>/gi, '\n')
      .split(/\r?\n/)
      .map((line) => sanitizeAssignedLyricsText(line))
      .filter((line) => line.length > 0 && !/^#/.test(line));
    if (lines.length > 0) return lines.join('\n');
  }
  return '';
}

/**
 * Construit le dictionnaire normalisé des vrais mots d'une Toada depuis les sources textuelles
 * disponibles (`assignedLyricsText`, `letras`, `metadata.toada`, etc.) + lexique Maracatu/PT de secours.
 */
export function extractReferenceWordLexicon(
  sources: readonly (string | undefined | null)[]
): Set<string> {
  const lexicon = new Set<string>(FALLBACK_MARACATU_PT_WORDS);
  for (let s = 0; s < sources.length; s++) {
    const clean = sanitizeAssignedLyricsText(sources[s]);
    if (!clean) continue;
    const rawTokens = clean.split(/\s+/).filter(Boolean);
    const normalizedTokens: string[] = [];
    for (let i = 0; i < rawTokens.length; i++) {
      const key = normalizeLexicalLookupKey(rawTokens[i]);
      if (key.length >= 2) {
        lexicon.add(key);
        normalizedTokens.push(key);
      } else if (key.length === 1) {
        normalizedTokens.push(key);
      }
    }
    for (let i = 0; i + 1 < normalizedTokens.length; i++) {
      const left = normalizedTokens[i];
      const right = normalizedTokens[i + 1];
      if (left.length >= 1 && right.length >= 1 && VOWEL_START_RE.test(right)) {
        lexicon.add(`${left}'${right}`);
      }
    }
  }
  return lexicon;
}

function mergeWordSlice(slice: readonly LetraWordItem[]): LetraWordItem {
  const mergedSyllables: LetraSyllableItem[] = [];
  for (let i = 0; i < slice.length; i++) {
    const w = slice[i];
    for (let j = 0; j < w.syllables.length; j++) {
      mergedSyllables.push({
        ...w.syllables[j],
        hasSpace: false,
      });
    }
  }
  if (mergedSyllables.length > 0) {
    mergedSyllables[mergedSyllables.length - 1].hasSpace = true;
  }
  return {
    startStep: slice[0].startStep,
    endStep: slice[slice.length - 1].endStep,
    fullWord: slice.map((w) => w.fullWord).join(''),
    syllables: mergedSyllables,
  };
}

/**
 * Regroupe gloutonnement les syllabes isolées consécutives (`s_k + s_{k+1} + ...`)
 * dès que leur concaténation correspond à un vrai mot du lexique de référence,
 * en conservant intactes les plages `step..endStep` de chaque syllabe pour la Roda.
 */
export function reconcileSyllableWordsWithLexicon(
  words: readonly LetraWordItem[],
  referenceSources: readonly (string | undefined | null)[]
): LetraWordItem[] {
  if (words.length < 2) return [...words];
  const lexicon = extractReferenceWordLexicon(referenceSources);
  const result: LetraWordItem[] = [];

  let i = 0;
  while (i < words.length) {
    let matchedSpan = 1;
    const maxSpan = Math.min(MAX_SYLLABLE_SPAN, words.length - i);

    for (let span = maxSpan; span >= 2; span--) {
      let hasInternalStopPunct = false;
      for (let k = 0; k < span - 1; k++) {
        if (TRAILING_PUNCT_RE.test(words[i + k].fullWord)) {
          hasInternalStopPunct = true;
          break;
        }
      }
      if (hasInternalStopPunct) continue;

      const candidateRaw = words
        .slice(i, i + span)
        .map((w) => w.fullWord)
        .join('');
      const candidateKey = normalizeLexicalLookupKey(candidateRaw);
      if (candidateKey.length >= 3 && lexicon.has(candidateKey)) {
        matchedSpan = span;
        break;
      }
    }

    if (matchedSpan > 1) {
      result.push(mergeWordSlice(words.slice(i, i + matchedSpan)));
    } else {
      result.push(words[i]);
    }
    i += matchedSpan;
  }

  return result;
}
