/**
 * drawCenterKaraoke.ts — Médaillon central Letra de la Roda (Cordel 100 % jetons, mode `both`).
 */
import type { TrackGroup } from '../../types';
import { applyCordelInkedPatina } from '../../utils/colorHelpers';
import type { ThemeColors } from './circleSequencerTypes';
import { drawCenterKaraokeText, drawCenterLetraDualLines } from './drawCenterKaraokeText';
import {
  filterLetraWordsForWindow,
  findActiveLetraWordAtStep,
  getUnifiedPatternWords,
} from './karaokeHelpers';
import {
  resolveActiveVoiceState,
  type ActiveVoiceState,
  type VoiceCursorInput,
  type VoiceRoleResolvedState,
} from './resolveActiveVoiceState';
import { getActiveVoiceThemeColors } from './useThemeColors';

function resolveWordsForVoiceSubState(sub: VoiceRoleResolvedState | null) {
  if (!sub) return { words: [], activeWord: null, activeSyllableIndex: -1 };
  const unified = getUnifiedPatternWords(sub.pattern, sub.cellsPerMeasure);
  const preLen = sub.pattern.preRollActiveSteps?.length || sub.cellsPerMeasure;
  const mainLen = sub.pattern.steps || sub.cellsPerMeasure;
  const tailLen = sub.pattern.tailActiveSteps?.length || 0;

  let winStart = sub.stepOffset;
  let winEnd = sub.stepOffset + sub.cellsPerMeasure - 1;
  if (sub.source === 'preRoll' || sub.source === 'anacrusis') {
    winStart = -preLen;
    winEnd = -1;
  } else if (sub.source === 'tail') {
    winStart = mainLen;
    winEnd = mainLen + Math.max(0, tailLen - 1);
  }

  const windowWords = filterLetraWordsForWindow(unified, winStart, winEnd);
  const words = windowWords.length > 0 ? windowWords : unified;
  const { activeWord, activeSyllableIndex } = findActiveLetraWordAtStep(words, sub.globalStep);
  return { words, activeWord, activeSyllableIndex };
}

function paintRoleBadge(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  dynamicScale: number,
  roleLabel: string,
  badgeFill: string,
  badgeSecondaryFill: string | null,
  borderColor: string,
  inkOnFill: string
): void {
  const badgeW = (roleLabel.length > 12 ? 168 : roleLabel.length > 9 ? 148 : 110) * dynamicScale;
  const badgeH = 22 * dynamicScale;
  const badgeX = centerX - badgeW / 2;
  const badgeY = centerY - 92 * dynamicScale;

  ctx.beginPath();
  if (typeof (ctx as any).roundRect === 'function') {
    (ctx as any).roundRect(badgeX, badgeY, badgeW, badgeH, 6 * dynamicScale);
  } else {
    ctx.rect(badgeX, badgeY, badgeW, badgeH);
  }

  if (badgeSecondaryFill) {
    const grad = ctx.createLinearGradient(badgeX, badgeY, badgeX + badgeW, badgeY);
    grad.addColorStop(0, badgeFill);
    grad.addColorStop(0.5, badgeFill);
    grad.addColorStop(0.5, badgeSecondaryFill);
    grad.addColorStop(1, badgeSecondaryFill);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = badgeFill;
  }
  ctx.fill();
  ctx.lineWidth = 1.5 * dynamicScale;
  ctx.strokeStyle = borderColor;
  ctx.stroke();

  ctx.font = `900 ${Math.floor(10 * dynamicScale)}px "Outfit", "Inter", sans-serif`;
  ctx.fillStyle = inkOnFill;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(roleLabel, centerX, badgeY + badgeH / 2 + 0.5);
}

export const drawCenterKaraoke = (
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  live: VoiceCursorInput,
  _tracks: TrackGroup[],
  rawTracks: TrackGroup[],
  totalMeasures: number,
  isLoopRegionActive?: boolean,
  loopStartMeasure?: number | null,
  loopEndMeasure?: number | null,
  soloPlayId?: number | null,
  dynamicScale = 1,
  timeSig?: string,
  measureTimeSigs?: Record<number, string> | string[],
  disableShadow = false,
  preResolvedVoiceState?: ActiveVoiceState,
  theme?: Partial<ThemeColors>
): void => {
  ctx.save();
  try {
    const voiceState = preResolvedVoiceState ?? resolveActiveVoiceState(
      live, rawTracks, totalMeasures, isLoopRegionActive, loopStartMeasure, loopEndMeasure, soloPlayId, timeSig, measureTimeSigs
    );
    const { activeRole, isAnacrusis, puxador, coro } = voiceState;
    if (activeRole === 'none') return;

    const voiceTheme = getActiveVoiceThemeColors();
    const puxColor = applyCordelInkedPatina(theme?.voicePuxador || voiceTheme.voicePuxador);
    const coroColor = applyCordelInkedPatina(theme?.voiceCoro || voiceTheme.voiceCoro);
    const inkOnFill = theme?.voiceInkOnFill || voiceTheme.voiceInkOnFill;
    const diskBg = theme?.skinBg || theme?.themeBg || 'rgb(244, 236, 216)';
    const diskBorder = theme?.skinBorder || theme?.themeBorder || 'rgb(26, 26, 26)';
    const diskWood = theme?.skinWood || theme?.themeWood || 'rgb(139, 42, 26)';
    const diskInk = theme?.skinInk || theme?.themeText || 'rgb(26, 26, 26)';
    const textColors = { ink: diskInk, muted: diskWood };

    const isPauseBaque = activeRole === 'baque';
    const puxResolved = resolveWordsForVoiceSubState(puxador);
    const coroResolved = resolveWordsForVoiceSubState(coro);

    if (!isPauseBaque) {
      const hasAnyWords = activeRole === 'both'
        ? (puxResolved.words.length > 0 || coroResolved.words.length > 0)
        : (activeRole === 'coro' ? coroResolved.words.length > 0 : puxResolved.words.length > 0);
      if (!hasAnyWords) return;
    }

    const diskRadius = 135 * dynamicScale;
    ctx.beginPath();
    ctx.arc(centerX, centerY, diskRadius, 0, Math.PI * 2);
    ctx.fillStyle = diskBg;
    ctx.fill();
    ctx.lineWidth = 3.5 * dynamicScale;
    ctx.strokeStyle = diskBorder;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(centerX, centerY, diskRadius - 8 * dynamicScale, 0, Math.PI * 2);
    ctx.lineWidth = 1 * dynamicScale;
    ctx.strokeStyle = diskWood;
    ctx.stroke();

    const roleColor = isPauseBaque
      ? diskInk
      : (activeRole === 'coro' ? coroColor : puxColor);
    const badgeSecondary = !isPauseBaque && activeRole === 'both' ? coroColor : null;
    const roleLabel = isPauseBaque
      ? 'BAQUE'
      : (activeRole === 'both'
        ? (isAnacrusis ? 'ANACROUSE P+C' : 'PUXADOR + CORO')
        : (isAnacrusis ? 'ANACROUSE T1' : (activeRole === 'coro' ? 'CORO' : 'PUXADOR')));

    paintRoleBadge(ctx, centerX, centerY, dynamicScale, roleLabel, roleColor, badgeSecondary, diskBorder, inkOnFill);

    if (isPauseBaque) {
      ctx.globalAlpha = 0.78;
      ctx.font = `900 ${Math.floor(24 * dynamicScale)}px "Outfit", "Inter", sans-serif`;
      ctx.fillStyle = diskInk;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Baque', centerX, centerY);
      return;
    }

    if (activeRole === 'both') {
      const puxWordTxt = puxResolved.activeWord?.fullWord?.trim().toLowerCase() || '';
      const coroWordTxt = coroResolved.activeWord?.fullWord?.trim().toLowerCase() || '';
      const isUnisonText = Boolean(puxWordTxt && coroWordTxt && puxWordTxt === coroWordTxt);
      if (isUnisonText || !coroResolved.activeWord) {
        drawCenterKaraokeText(
          ctx, centerX, centerY,
          puxResolved.activeWord, puxResolved.activeSyllableIndex, puxResolved.words,
          puxColor, dynamicScale, disableShadow, textColors
        );
      } else if (!puxResolved.activeWord) {
        drawCenterKaraokeText(
          ctx, centerX, centerY,
          coroResolved.activeWord, coroResolved.activeSyllableIndex, coroResolved.words,
          coroColor, dynamicScale, disableShadow, textColors
        );
      } else {
        drawCenterLetraDualLines(
          ctx, centerX, centerY,
          { activeWord: puxResolved.activeWord, activeSyllableIndex: puxResolved.activeSyllableIndex, roleColor: puxColor },
          { activeWord: coroResolved.activeWord, activeSyllableIndex: coroResolved.activeSyllableIndex, roleColor: coroColor },
          dynamicScale,
          textColors
        );
      }
      return;
    }

    const chosen = activeRole === 'coro' ? coroResolved : puxResolved;
    drawCenterKaraokeText(
      ctx, centerX, centerY,
      chosen.activeWord, chosen.activeSyllableIndex, chosen.words,
      roleColor, dynamicScale, disableShadow, textColors
    );
  } finally {
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.globalAlpha = 1.0;
    ctx.restore();
  }
};
