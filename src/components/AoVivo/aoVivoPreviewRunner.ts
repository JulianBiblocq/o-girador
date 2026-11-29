/**
 * aoVivoPreviewRunner.ts — Exécuteur analytique borné hors-lecture (Labo coups/séquences & Pas-à-Pas, < 65 L).
 * Démarre un `rAF` éphémère qui s'éteint automatiquement (`0 FPS`) dès que `nowSec >= timeline.maxEndSec`.
 */
import { evaluateAndApplyAoVivoPose } from '../../audio/animations/aoVivoPoseEvaluator';
import { buildPreviewAoVivoTimeline } from './aoVivoHitTable';
import { AoVivoDomRefs, AoVivoTrackTimeline, createAoVivoDomWriteCache } from './aoVivoTimelineTypes';
import { AoVivoResolvedFamily } from './resolveAoVivoFamily';

let previewRafId: number | null = null;
const previewCache = createAoVivoDomWriteCache();

const nowPerfSec = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;

export function stopAoVivoPreviewRunner(): void {
  if (previewRafId !== null) {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(previewRafId);
    else clearTimeout(previewRafId);
    previewRafId = null;
  }
}

export function runAoVivoTimelinePreview(timeline: AoVivoTrackTimeline, getRefs: () => AoVivoDomRefs | null): void {
  stopAoVivoPreviewRunner();
  Object.assign(previewCache, createAoVivoDomWriteCache());
  const tick = () => {
    previewRafId = null;
    const refs = getRefs();
    if (!refs) return;
    const tSec = nowPerfSec();
    evaluateAndApplyAoVivoPose(tSec, timeline, refs, previewCache);
    if (tSec < timeline.maxEndSec) {
      previewRafId = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(tick)
        : (setTimeout(tick, 16) as unknown as number);
    }
  };
  tick();
}

export function triggerAoVivoPreviewSteps(params: {
  family: AoVivoResolvedFamily; activeTrack: any; isLeftHanded: boolean;
  steps: any[]; stepDurMs: number; getRefs: () => AoVivoDomRefs | null; leadSec?: number;
}): void {
  const { family, activeTrack, isLeftHanded, steps, stepDurMs, getRefs, leadSec = 0.032 } = params;
  const timeline = buildPreviewAoVivoTimeline({
    family, activeTrack, isLeftHanded, steps, startHitSec: nowPerfSec() + leadSec, stepDurMs,
  });
  runAoVivoTimelinePreview(timeline, getRefs);
}
