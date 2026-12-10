/**
 * drawCenterKaraokeText.ts — Peinture typographique du médaillon Letra central
 * (mode simple + mode simultané `Puxador + Coro`, 100 % jetons Cordel, zéro hex en dur).
 */
import type { WordItem } from './circleSequencerTypes';

export interface CenterLetraTextColors {
  ink: string;
  muted: string;
}

export interface CenterLetraStackedLine {
  activeWord: WordItem | null;
  activeSyllableIndex: number;
  roleColor: string;
}

function paintSingleWordRow(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  wordY: number,
  activeWord: WordItem,
  activeSyllableIndex: number,
  roleColor: string,
  inkColor: string,
  fontSize: number,
  dynamicScale: number
): string | undefined {
  ctx.font = `900 ${fontSize}px "Outfit", "Inter", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const sylWidths = activeWord.syllables.map((s) => ctx.measureText(s.cleanText).width);
  const totalWordWidth = sylWidths.reduce((a, b) => a + b, 0);
  let curX = centerX - totalWordWidth / 2;
  let activeNote: string | undefined;

  for (let i = 0; i < activeWord.syllables.length; i++) {
    const syl = activeWord.syllables[i];
    const w = sylWidths[i];
    const isHitNow = i === activeSyllableIndex;

    if (isHitNow) {
      activeNote = syl.note;
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = roleColor;
      ctx.fillText(syl.cleanText, curX + 1.2 * dynamicScale, wordY + 1.2 * dynamicScale);
      ctx.globalAlpha = 1.0;
      ctx.fillText(syl.cleanText, curX, wordY);
    } else {
      ctx.globalAlpha = 0.40;
      ctx.fillStyle = inkColor;
      ctx.fillText(syl.cleanText, curX, wordY);
    }
    curX += w;
  }

  ctx.globalAlpha = 1.0;
  return activeNote;
}

export const drawCenterKaraokeText = (
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  activeWord: WordItem | null,
  activeSyllableIndex: number,
  words: WordItem[],
  roleColor: string,
  dynamicScale: number,
  _disableShadow = false,
  textColors?: CenterLetraTextColors
): void => {
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';

  const inkColor = textColors?.ink || 'rgb(26, 26, 26)';
  const mutedColor = textColors?.muted || inkColor;

  if (activeWord) {
    const fontSize = Math.floor(
      Math.min(38, Math.max(20, 160 / Math.max(4, activeWord.fullWord.length))) * dynamicScale
    );
    const activeNote = paintSingleWordRow(
      ctx,
      centerX,
      centerY - 6 * dynamicScale,
      activeWord,
      activeSyllableIndex,
      roleColor,
      inkColor,
      fontSize,
      dynamicScale
    );

    if (activeNote) {
      ctx.globalAlpha = 0.72;
      ctx.font = `bold ${Math.floor(11 * dynamicScale)}px "Outfit", "Inter", sans-serif`;
      ctx.fillStyle = mutedColor;
      ctx.textAlign = 'center';
      ctx.fillText(activeNote, centerX, centerY + 24 * dynamicScale);
      ctx.globalAlpha = 1.0;
    }
  }

  if (words.length > 0) {
    const contextY = centerY + 62 * dynamicScale;
    ctx.font = `bold ${Math.floor(10.5 * dynamicScale)}px "Outfit", "Inter", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    const wordWidths = words.map((w) => ctx.measureText(w.fullWord).width);
    const spacing = 8 * dynamicScale;
    const totalPhraseWidth = wordWidths.reduce((a, b) => a + b, 0) + (words.length - 1) * spacing;
    let lineX = centerX - totalPhraseWidth / 2;

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const wWidth = wordWidths[i];
      const isCurrentWord = w === activeWord;

      if (isCurrentWord) {
        ctx.globalAlpha = 1.0;
        ctx.fillStyle = roleColor;
        ctx.fillText(w.fullWord, lineX + wWidth / 2, contextY);

        ctx.beginPath();
        ctx.arc(lineX + wWidth / 2, contextY + 11 * dynamicScale, 2.2 * dynamicScale, 0, Math.PI * 2);
        ctx.fillStyle = roleColor;
        ctx.fill();
      } else {
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = inkColor;
        ctx.fillText(w.fullWord, lineX + wWidth / 2, contextY);
      }
      lineX += wWidth + spacing;
    }

    ctx.globalAlpha = 1.0;
  }
};

/**
 * Peint deux lignes compactes superposées lorsque `Puxador` et `Coro` chantent
 * des mots divergents simultanément (tuilage).
 */
export const drawCenterLetraDualLines = (
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  topLine: CenterLetraStackedLine,
  bottomLine: CenterLetraStackedLine,
  dynamicScale: number,
  textColors?: CenterLetraTextColors
): void => {
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  const inkColor = textColors?.ink || 'rgb(26, 26, 26)';
  const mutedColor = textColors?.muted || inkColor;

  if (topLine.activeWord) {
    const topSize = Math.floor(
      Math.min(28, Math.max(16, 130 / Math.max(4, topLine.activeWord.fullWord.length))) * dynamicScale
    );
    const topNote = paintSingleWordRow(
      ctx,
      centerX,
      centerY - 22 * dynamicScale,
      topLine.activeWord,
      topLine.activeSyllableIndex,
      topLine.roleColor,
      inkColor,
      topSize,
      dynamicScale
    );
    if (topNote) {
      ctx.globalAlpha = 0.68;
      ctx.font = `bold ${Math.floor(9.5 * dynamicScale)}px "Outfit", "Inter", sans-serif`;
      ctx.fillStyle = mutedColor;
      ctx.textAlign = 'center';
      ctx.fillText(topNote, centerX, centerY - 2 * dynamicScale);
      ctx.globalAlpha = 1.0;
    }
  }

  if (bottomLine.activeWord) {
    const botSize = Math.floor(
      Math.min(28, Math.max(16, 130 / Math.max(4, bottomLine.activeWord.fullWord.length))) * dynamicScale
    );
    const botNote = paintSingleWordRow(
      ctx,
      centerX,
      centerY + 26 * dynamicScale,
      bottomLine.activeWord,
      bottomLine.activeSyllableIndex,
      bottomLine.roleColor,
      inkColor,
      botSize,
      dynamicScale
    );
    if (botNote) {
      ctx.globalAlpha = 0.68;
      ctx.font = `bold ${Math.floor(9.5 * dynamicScale)}px "Outfit", "Inter", sans-serif`;
      ctx.fillStyle = mutedColor;
      ctx.textAlign = 'center';
      ctx.fillText(botNote, centerX, centerY + 46 * dynamicScale);
      ctx.globalAlpha = 1.0;
    }
  }
};
