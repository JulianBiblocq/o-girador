/**
 * Impression A4 Portrait sans pop-up via `printViaInvisibleIframe` et téléchargement `.musicxml`.
 */
import { safeSuspendAudioContext } from '../../../audio/audioContextSuspendManager';
import { printViaInvisibleIframe } from '../../../utils/print/printIframeHelper';

function sanitizeFileSlug(raw: string): string {
  return (raw || 'o-girador-score')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'o-girador-score';
}

export function printScoreSheetA4(svgPages: string[], songTitle: string): void {
  if (!svgPages || svgPages.length === 0) return;
  try {
    safeSuspendAudioContext();
  } catch {
    // Contexte audio déjà inactif
  }

  const pagesHtml = svgPages
    .map((svg) => `<div class="score-a4-page">${svg}</div>`)
    .join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${songTitle} - A4</title>
  <style>
    @page { size: A4 portrait; margin: 6mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { margin: 0; padding: 0; background: #ffffff !important; color: #111111 !important; }
    .score-a4-page {
      width: 100%;
      page-break-after: always;
      break-after: page;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      background: #ffffff !important;
    }
    .score-a4-page:last-child { page-break-after: auto; break-after: auto; }
    svg { width: 100%; height: auto; max-height: 284mm; display: block; background: #ffffff !important; }
  </style>
</head>
<body>${pagesHtml}</body>
</html>`;

  printViaInvisibleIframe(html, songTitle);
}

export function downloadMusicXmlFile(xmlContent: string, songTitle: string): void {
  if (!xmlContent || typeof document === 'undefined') return;
  const blob = new Blob([xmlContent], { type: 'application/vnd.recordare.musicxml+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${sanitizeFileSlug(songTitle)}.musicxml`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
