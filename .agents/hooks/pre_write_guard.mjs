import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Expression régulière Règle 0 codée sans aucun littéral interdit
const RULE0_APOS_RE = /\b(?:O[\x27\u2019\u02BC\s-]*)?(?:Organizad|S[e\u00e9]quenciad|Cantad|Or(?:qu|ch)estrad|Mostrad|Dan[c\u00e7]ad|Afinad|Girad)[\x27\u2019\u02BC`][Oo]r\b/u;
const RULE0_ACCENT_SEQ_RE = /\bS\u00e9quenciador\b/u;
const RULE0_ORCH_RE = /\bOrchestrador\b/i;

const RULES_FILE_RE = /(?:^|\/)[^/]*(?:firestore|storage)[^/]*\.rules(?:\.[^/]*)?$/i;
const SRC_CODE_RE = /(?:^|\/)src\/.*\.(?:js|jsx|ts|tsx|mjs|cjs|css|scss)$/i;
const EXEMPT_LOCALE_RE = /(?:^|\/)src\/(?:locales|i18n)\//i;
const ALGO_ENGINE_RE = /(?:^|\/)src\/(?:audio|music|dsp)\//i;
const LEGAL_ALLOWLIST_RE = /(?:LegalView|legalNotice|MentionsLegales|PrivacyPolicy|CGU|CGV)/i;

export const STANDARD_USEFUL_LINE_CEILING = 220;
export const ALGO_USEFUL_LINE_CEILING = 280;

export function countRealLines(text) {
  if (!text) return 0;
  return text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').length;
}

/**
 * Supprime les commentaires (// et /* ... * /) par analyse lexicale tout en
 * préservant intégralement les chaînes '...', "...", `...` (avec ${...}) et
 * les séquences échappées (ex. URLs "https://..." et regex /foo\//).
 */
export function stripComments(code) {
  if (!code) return '';
  const src = String(code).replace(/\r\n?/g, '\n');
  let out = '';
  let state = 'normal';
  const templateExprDepths = [];

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1];

    if (state === 'normal') {
      if (ch === '\\') {
        out += ch + (next ?? '');
        i++;
        continue;
      }
      if (ch === '/' && next === '/') {
        state = 'lineComment';
        i++;
        continue;
      }
      if (ch === '/' && next === '*') {
        state = 'blockComment';
        i++;
        continue;
      }
      if (ch === "'") {
        state = 'single';
        out += ch;
        continue;
      }
      if (ch === '"') {
        state = 'double';
        out += ch;
        continue;
      }
      if (ch === '`') {
        state = 'template';
        out += ch;
        continue;
      }
      if (templateExprDepths.length > 0) {
        if (ch === '{') {
          templateExprDepths[templateExprDepths.length - 1]++;
        } else if (ch === '}') {
          templateExprDepths[templateExprDepths.length - 1]--;
          if (templateExprDepths[templateExprDepths.length - 1] === 0) {
            templateExprDepths.pop();
            state = 'template';
          }
        }
      }
      out += ch;
    } else if (state === 'single') {
      if (ch === '\\') {
        out += ch + (next ?? '');
        i++;
      } else {
        if (ch === "'") state = 'normal';
        out += ch;
      }
    } else if (state === 'double') {
      if (ch === '\\') {
        out += ch + (next ?? '');
        i++;
      } else {
        if (ch === '"') state = 'normal';
        out += ch;
      }
    } else if (state === 'template') {
      if (ch === '\\') {
        out += ch + (next ?? '');
        i++;
      } else if (ch === '$' && next === '{') {
        templateExprDepths.push(1);
        state = 'normal';
        out += '${';
        i++;
      } else {
        if (ch === '`') state = 'normal';
        out += ch;
      }
    } else if (state === 'lineComment') {
      if (ch === '\n') {
        state = 'normal';
        out += '\n';
      }
    } else if (state === 'blockComment') {
      if (ch === '*' && next === '/') {
        state = 'normal';
        i++;
      } else if (ch === '\n') {
        out += '\n';
      }
    }
  }

  return out;
}

export function countUsefulLines(content) {
  if (!content) return 0;
  const stripped = stripComments(content);
  let count = 0;
  for (const line of stripped.split('\n')) {
    if (line.trim().length > 0) count++;
  }
  return count;
}

export function isExemptFromLineLimit(fsPath) {
  const normPath = String(fsPath || '').replace(/\\/g, '/');
  return EXEMPT_LOCALE_RE.test(normPath);
}

export function getUsefulLineCeiling(fsPath) {
  const normPath = String(fsPath || '').replace(/\\/g, '/');
  return ALGO_ENGINE_RE.test(normPath) ? ALGO_USEFUL_LINE_CEILING : STANDARD_USEFUL_LINE_CEILING;
}

export function evaluateWriteGuard({ fsPath, existsBefore, oldContent = '', newContent = '', addedText = '' }) {
  const normPath = String(fsPath || '').replace(/\\/g, '/');
  if (!normPath) return { decision: 'allow' };

  const isOrquestrador = /(?:^|\/)o-girador-orquestrador(?:\/|$)/i.test(normPath);
  const isBackupArchive = /(?:^|\/)\.backups_rules_/i.test(normPath);

  // 1. Intégrité SSOT Firebase (fichiers .rules et firebase.json satellites)
  if (RULES_FILE_RE.test(normPath) && !isOrquestrador && !isBackupArchive) {
    return {
      decision: 'deny',
      reason: `[SSOT Firebase] Interdiction formelle de créer ou modifier un fichier de règles hors de o-girador-orquestrador (${normPath}).`
    };
  }
  if (/(?:^|\/)firebase\.json$/i.test(normPath) && !isOrquestrador) {
    try {
      const parsed = JSON.parse(newContent);
      const forbidden = ['firestore', 'storage'].filter((k) => k in parsed);
      if (forbidden.length > 0) {
        return {
          decision: 'deny',
          reason: `[SSOT Firebase] Sections interdites (${forbidden.join(', ')}) dans un firebase.json satellite (${normPath}).`
        };
      }
    } catch {
      return { decision: 'deny', reason: `[SSOT Firebase] JSON invalide dans ${normPath}.` };
    }
  }

  // 2. Loi des Lignes Utiles (<= 220 général, <= 280 audio/music/dsp, exemption locales/i18n) & Mode Cliquet
  if (SRC_CODE_RE.test(normPath) && !isExemptFromLineLimit(normPath)) {
    const ceiling = getUsefulLineCeiling(normPath);
    const newUseful = countUsefulLines(newContent);
    if (!existsBefore) {
      if (newUseful > ceiling) {
        return {
          decision: 'deny',
          reason: `[Plafond <= ${ceiling} L utiles] Nouveau fichier refusé (${newUseful} L utiles > ${ceiling} dans ${normPath}). Restructurez en sous-modules.`
        };
      }
    } else {
      const oldUseful = countUsefulLines(oldContent);
      if (oldUseful <= ceiling && newUseful > ceiling) {
        return {
          decision: 'deny',
          reason: `[Plafond <= ${ceiling} L utiles] Fichier conforme (${oldUseful} L utiles) poussé à ${newUseful} L utiles (> ${ceiling}) dans ${normPath}. Extrayez un sous-module.`
        };
      }
      if (oldUseful > ceiling && newUseful > oldUseful) {
        return {
          decision: 'deny',
          reason: `[Cliquet Anti-Monolithe] Croissance interdite sur fichier legacy (${oldUseful} L utiles -> ${newUseful} L utiles dans ${normPath}). Appliquez le protocole Boy-Scout (newUsefulLines <= oldUsefulLines).`
        };
      }
    }
  }

  // 3. Règle 0 : Orthographe brésilienne pure des 8 applications
  const aposMatch = addedText.match(RULE0_APOS_RE) || addedText.match(RULE0_ACCENT_SEQ_RE) || addedText.match(RULE0_ORCH_RE);
  if (aposMatch) {
    return {
      decision: 'deny',
      reason: `[Règle 0 Nommage] Graphie interdite détectée ("${aposMatch[0]}") dans ${normPath}. Utilisez exclusivement : O Girador, Orquestrador, Organizador, Sequenciador, Cantador, Dançador, Mostrador, Afinador.`
    };
  }

  // 4. Interdiction de "Bateria" en contexte Maracatu & de "IA" dans l'interface utilisateur
  const isSrcFile = /(?:^|\/)src\//i.test(normPath);
  const isUiOrLocale = isSrcFile && (/\.(?:jsx|tsx)$/i.test(normPath) || /(?:locales|Translations|I18n|i18n)/i.test(normPath));
  const isMaracatuPath = /(?:^|\/)maracatu(?:\/|$)/i.test(normPath) || /maracatu/i.test(path.basename(normPath));
  const isSambaOrBatucadaPath = /(?:^|\/)(?:samba|batucada|sambareggae|samba_reggae)(?:\/|$)/i.test(normPath);

  if (isMaracatuPath && /\b[Bb]ateria\b/.test(addedText)) {
    return {
      decision: 'deny',
      reason: `[Lexique Maracatu] Le terme "Bateria" est interdit dans l'univers Maracatu (${normPath}). Utilisez "Batuque" ou "Baque".`
    };
  }
  if (isUiOrLocale && !isSambaOrBatucadaPath) {
    const offendingBateriaLine = addedText.split(/\r?\n/).find(
      (line) => /\b[Bb]ateria\b/.test(line) && !/(?:samba|batucada|capoeira)/i.test(line)
    );
    if (offendingBateriaLine) {
      return {
        decision: 'deny',
        reason: `[Lexique Maracatu] "Bateria" interdit hors dictionnaire Samba/Batucada explicite (${normPath}). Utilisez "Batuque", "Baque" ou terminology.instrumentGroup.`
      };
    }
  }

  if (isUiOrLocale && !LEGAL_ALLOWLIST_RE.test(normPath)) {
    const codeWithoutComments = stripComments(addedText);
    const iaMatch = codeWithoutComments.match(/\bIA\b|\bIntelligence\s+Artificielle\b|\bIntelig[\u00ea\u00e9e]ncia\s+Artificial\b/u);
    if (iaMatch) {
      return {
        decision: 'deny',
        reason: `[Lexique UI] Mention "${iaMatch[0]}" interdite dans l'interface utilisateur (${normPath}). Utilisez un terme métier artisanal.`
      };
    }
  }

  return { decision: 'allow' };
}

function runCli() {
  const rawStdin = fs.readFileSync(0, 'utf8').trim();
  if (!rawStdin) {
    process.stdout.write(JSON.stringify({ decision: 'allow' }) + '\n');
    process.exit(0);
  }
  const payload = JSON.parse(rawStdin);
  const toolName = payload?.toolCall?.name || payload?.tool_name || '';
  const args = payload?.toolCall?.args || payload?.tool_input || {};
  const baseCwd = payload?.cwd || process.cwd();

  if (toolName !== 'write_file' && toolName !== 'edit_file') {
    process.stdout.write(JSON.stringify({ decision: 'allow' }) + '\n');
    process.exit(0);
  }

  const rawTarget = args.Path || args.file_path || args.path || '';
  const fsPath = path.isAbsolute(rawTarget) ? rawTarget : path.resolve(baseCwd, rawTarget);
  const existsBefore = fs.existsSync(fsPath);
  const oldContent = existsBefore ? fs.readFileSync(fsPath, 'utf8') : '';

  let newContent = oldContent;
  let addedText = '';
  if (toolName === 'write_file') {
    const content = String(args.Content ?? args.content ?? '');
    newContent = args.Append ? oldContent + content : content;
    addedText = content;
  } else {
    const edits = Array.isArray(args.Edits)
      ? args.Edits
      : [{ Target: args.Target ?? args.old_string ?? '', Replacement: args.Replacement ?? args.new_string ?? '' }];
    let working = oldContent;
    const addedParts = [];
    for (const edit of edits) {
      const target = String(edit.Target ?? edit.old_string ?? '');
      const replacement = String(edit.Replacement ?? edit.new_string ?? '');
      if (target) working = working.split(target).join(replacement);
      addedParts.push(replacement);
    }
    newContent = working;
    addedText = addedParts.join('\n');
  }

  const result = evaluateWriteGuard({ fsPath, existsBefore, oldContent, newContent, addedText });
  process.stdout.write(JSON.stringify(result) + '\n');
  if (result.decision === 'deny') {
    if (!process.argv.includes('--agy-hook')) {
      process.stderr.write(`❌ ${result.reason}\n`);
      process.exit(2);
    }
  }
  process.exit(0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  runCli();
}
