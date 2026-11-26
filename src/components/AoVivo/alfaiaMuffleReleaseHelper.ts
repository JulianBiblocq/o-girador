/**
 * alfaiaMuffleReleaseHelper.ts — Lookahead inter-mains Abafado (A/a) Alfaia pur (< 65 L).
 */
import { sumLookaheadDurationMs } from '../../audio/animations/aoVivoBallisticMath';

export const isMufflingStickRef: { current: boolean } = { current: false };

export interface AlfaiaCrossHandLookahead {
  msUntilNextAnyHand: number | null;
  nextIsOtherHand: boolean;
}

const OTHER_HAND_OR_DUAL_UPPER = new Set(['D', 'S', 'C', 'X', 'B', 'T', 'R', 'F', '~']);

function extractStepTokens(raw: any): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((x) => String(x || '').trim());
  if (typeof raw === 'object' && Array.isArray(raw.sim)) return raw.sim.map((x: any) => String(x || '').trim());
  return [String(raw).trim()];
}

function isActiveStrokeToken(tok: string): boolean {
  return Boolean(tok && tok !== '-' && tok !== '.' && tok !== '/' && tok !== '0');
}

export function findAlfaiaCrossHandLookahead(
  activePlayingSteps: any[] | undefined,
  currentStep: number,
  stepDurationMs: number,
  _isLeftHanded: boolean,
  isSubStep = false,
  stepDurationsMs?: readonly number[]
): AlfaiaCrossHandLookahead {
  if (!activePlayingSteps || activePlayingSteps.length === 0) {
    return { msUntilNextAnyHand: null, nextIsOtherHand: false };
  }
  const len = activePlayingSteps.length;
  if (!isSubStep && Array.isArray(activePlayingSteps[currentStep]) && activePlayingSteps[currentStep].length > 1) {
    const subTok = String(activePlayingSteps[currentStep][1] || '').trim();
    if (isActiveStrokeToken(subTok)) {
      return {
        msUntilNextAnyHand: sumLookaheadDurationMs(currentStep, currentStep, false, true, stepDurationMs, stepDurationsMs),
        nextIsOtherHand: OTHER_HAND_OR_DUAL_UPPER.has(subTok.toUpperCase()),
      };
    }
  }
  const maxScan = Math.min(len, 16);
  for (let offset = 1; offset <= maxScan; offset++) {
    const nextIdx = currentStep + offset;
    if (nextIdx >= len) break;
    const raw = activePlayingSteps[nextIdx], tokens = extractStepTokens(raw);
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!isActiveStrokeToken(tok)) continue;
      const msUntilNextAnyHand = sumLookaheadDurationMs(currentStep, nextIdx, isSubStep, i > 0 && Array.isArray(raw), stepDurationMs, stepDurationsMs);
      const sameSliceHasOther = Array.isArray(raw)
        ? OTHER_HAND_OR_DUAL_UPPER.has(tok.toUpperCase())
        : tokens.some((t) => isActiveStrokeToken(t) && OTHER_HAND_OR_DUAL_UPPER.has(t.toUpperCase()));
      return { msUntilNextAnyHand, nextIsOtherHand: sameSliceHasOther };
    }
  }
  return { msUntilNextAnyHand: null, nextIsOtherHand: false };
}

export function resetAlfaiaMuffleState(): void {
  isMufflingStickRef.current = false;
}
