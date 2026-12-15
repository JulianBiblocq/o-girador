import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  BILINGUAL_KEY_RE,
  checkDictionaryParity,
  extractStaticText,
  getKey,
  hasLangIdentifier,
  isBilingualObject,
  isLikelyHardcodedFrench,
  PARSE_OPTS,
  SKIP_SCAN_RE,
  TOAST_CALLEES,
  UI_OBJ_KEYS,
  VISIBLE_JSX_ATTRS,
  walkSrcFiles,
} from './audit_sequenciador_i18n_rules.mjs';

const require = createRequire(import.meta.url);
const { parse } = require('@babel/parser');

export function runI18nAstAudit(rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')) {
  const srcFiles = walkSrcFiles(path.join(rootDir, 'src'));
  const findings = [];
  for (const filePath of srcFiles) {
    const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
    if (SKIP_SCAN_RE.test(rel)) continue;
    const code = fs.readFileSync(filePath, 'utf8');
    let ast;
    try { ast = parse(code, PARSE_OPTS); } catch { continue; }
    const add = (kind, node, text) => {
      if (isLikelyHardcodedFrench(text)) {
        findings.push({ file: rel, line: node.loc?.start?.line || 0, kind, text: text.replace(/\s+/g, ' ').trim().slice(0, 100) });
      }
    };
    const visit = (node, inLang, inJsxChild = false) => {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'JSXText' && !inLang) return add('JSXText', node, node.value);
      if ((node.type === 'StringLiteral' || node.type === 'TemplateLiteral') && inJsxChild && !inLang) {
        const txt = extractStaticText(node);
        if (txt !== null) add('JSXExprText', node, txt);
        return;
      }
      if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
        if (node.openingElement) visit(node.openingElement, inLang, false);
        for (const ch of node.children || []) {
          if (ch.type === 'JSXExpressionContainer') visit(ch.expression, inLang, true);
          else visit(ch, inLang, false);
        }
        return;
      }
      if (node.type === 'JSXAttribute' && !inLang) {
        const attr = node.name?.name || '';
        if (VISIBLE_JSX_ATTRS.has(attr) && node.value) {
          if (node.value.type === 'StringLiteral') return add(`JSXAttr:${attr}`, node, node.value.value);
          if (node.value.type === 'JSXExpressionContainer') {
            const txt = extractStaticText(node.value.expression);
            return txt !== null ? add(`JSXAttr:${attr}`, node, txt) : visit(node.value.expression, inLang, true);
          }
        }
        return;
      }
      if (node.type === 'ConditionalExpression' || node.type === 'IfStatement') {
        const nextLang = inLang || hasLangIdentifier(node.test, code);
        visit(node.test, inLang, false);
        visit(node.consequent, nextLang, inJsxChild);
        visit(node.alternate, nextLang, inJsxChild);
        return;
      }
      if (node.type === 'LogicalExpression') {
        visit(node.left, inLang, false);
        visit(node.right, inLang, inJsxChild);
        return;
      }
      if (node.type === 'ObjectExpression') {
        const objLang = inLang || isBilingualObject(node);
        for (const prop of node.properties) {
          if (prop.type === 'ObjectProperty') {
            const k = getKey(prop.key);
            if (!objLang && !BILINGUAL_KEY_RE.test(k) && UI_OBJ_KEYS.has(k)) {
              const txt = extractStaticText(prop.value);
              if (txt !== null) { add(`ObjProp:${k}`, prop, txt); continue; }
            }
            visit(prop.value, objLang || BILINGUAL_KEY_RE.test(k), false);
          } else visit(prop, objLang, false);
        }
        return;
      }
      if (node.type === 'CallExpression' && !inLang) {
        const callee = node.callee.type === 'Identifier' ? node.callee.name : node.callee.type === 'MemberExpression' ? node.callee.property?.name : '';
        if (TOAST_CALLEES.has(callee)) {
          for (const arg of node.arguments) {
            const txt = extractStaticText(arg);
            if (txt !== null) add(`Toast:${callee}`, arg, txt);
            else visit(arg, inLang, false);
          }
          return;
        }
      }
      for (const k of Object.keys(node)) {
        if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra' || k === 'leadingComments' || k === 'trailingComments') continue;
        const v = node[k];
        if (Array.isArray(v)) v.forEach((item) => visit(item, inLang, false));
        else if (v && typeof v.type === 'string') visit(v, inLang, false);
      }
    };
    visit(ast.program, false);
  }
  return { scannedFiles: srcFiles.length, findings, parityErrors: checkDictionaryParity(rootDir, srcFiles) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = runI18nAstAudit();
  const byFile = new Map();
  for (const f of res.findings) {
    if (!byFile.has(f.file)) byFile.set(f.file, []);
    byFile.get(f.file).push(f);
  }
  console.log(`Scanned ${res.scannedFiles} src files | Findings: ${res.findings.length} across ${byFile.size} files | Parity errors: ${res.parityErrors.length}`);
  for (const [file, items] of [...byFile.entries()].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`  [${items.length}] ${file}`);
    if (process.argv.includes('--verbose')) items.forEach((it) => console.log(`      L${it.line} (${it.kind}): ${it.text}`));
  }
  res.parityErrors.forEach((e) => console.error('PARITY ERROR:', JSON.stringify(e)));
  process.exit(res.findings.length > 0 || res.parityErrors.length > 0 ? 1 : 0);
}
