/**
 * vocalSpanTempoAndDspPrewarm.test.ts
 * Tests unitaires Lot 9c-bis (Raccord 3) :
 * - Incompatibilité d'un motif multi-mesures (2M) traversant un saut de tempo intra-bloc > 30 %
 *   (ex. M16 = 55 BPM -> M17 = 110 BPM), y compris sans audio ou lorsque M16 seule était compatible.
 * - Pré-chauffage DSP ciblé (`resolvePrewarmTargetBpmsForPattern` & `prewarmProjectVocalDspBuffers`) :
 *   filtrage strict des BPM hors plage ±30 % et non-calcul de `liveBpm` quand le chant est assigné ailleurs.
 */
// @ts-ignore — vitest est exécuté via npx vitest
import { afterEach, describe, expect, it } from 'vitest';
import {
  evaluateVocalSpanTempoCompatibility,
  formatVocalTempoCompatibilityTooltip,
} from '../vocalTempoCompatibility';
import { deployToadaCycleFromSlot } from '../toadaCycleDeployer';
import { resolveCellTempoMismatch } from '../../../components/timeline/canvas/timelineVocalMismatchHelper';
import {
  prewarmProjectVocalDspBuffers,
  registerVocalDspSequencerStoreGetter,
  resolvePrewarmTargetBpmsForPattern,
} from '../../../audio/vocalDsp/vocalDspPrewarmer';
import {
  clearVocalPatternDspCache,
  getVocalDspCacheKeys,
} from '../../../audio/vocalDsp/vocalPatternBufferCache';
import { useAudioStore } from '../../../stores/useAudioStore';
import type { Pattern } from '../../../types/pattern.types';

function makeAudioBuffer(sampleRate = 16000, durationSec = 0.15): AudioBuffer {
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const ch0 = new Float32Array(length);
  for (let i = 0; i < length; i++) ch0[i] = Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 0.25;
  return {
    sampleRate,
    length,
    duration: length / sampleRate,
    numberOfChannels: 1,
    getChannelData: () => ch0,
    copyFromChannel: (dst: Float32Array, _c: number, start = 0) => dst.set(ch0.subarray(start, start + dst.length)),
    copyToChannel: (src: Float32Array, _c: number, start = 0) => ch0.set(src, start),
  } as unknown as AudioBuffer;
}

function makePattern(overrides: Partial<Pattern>): Pattern {
  const steps = overrides.steps ?? 16;
  return {
    id: 1,
    name: 'Phrase',
    steps,
    activeSteps: Array(steps).fill(0),
    lyrics: Array(steps).fill(''),
    notes: Array(steps).fill(''),
    measureAssignments: Array(20).fill(false),
    ...overrides,
  };
}

describe('Lot 9c-bis — Saut de tempo intra-bloc 2M et pré-chauffage DSP ciblé', () => {
  afterEach(() => {
    clearVocalPatternDspCache();
    useAudioStore.setState({ vocalBuffers: {}, vocalBlobs: {} });
  });

  it('signale incompatible un motif 2M à cheval sur M16=55 BPM et M17=110 BPM même sans audio ou avec M16 compatible', () => {
    const bpms = Array.from({ length: 20 }, (_, i) => (i <= 15 ? 55 : 110));

    // Cas 1 : motif 2M purement synthétique (sans audio) à cheval sur M16 (55) -> M17 (110)
    const patSynth2M = makePattern({ id: 201, steps: 32, measureAssignments: Array.from({ length: 20 }, (_, i) => i === 15 || i === 16) });
    const synthCompat = evaluateVocalSpanTempoCompatibility(patSynth2M, 15, bpms, 55);
    expect(synthCompat.isIncompatible).toBe(true);
    expect(synthCompat.hasIntraBlockTempoJump).toBe(true);
    expect(synthCompat.patternRefBpm).toBeNull();
    expect(synthCompat.offendingMeasureIdx).toBe(16);
    expect(formatVocalTempoCompatibilityTooltip(synthCompat, 'fr')).toContain('55 BPM -> 110 BPM');

    // Cas 2 : motif 2M audio à 58 BPM (M16=55 seule est compatible à 5.2 %, mais M17=110 est hors plage)
    const patSlow2M = makePattern({
      id: 202,
      steps: 32,
      hasVocalAudio: true,
      vocalBaseBpm: 58,
      vocalClip: { baseBpm: 58, sampleBpm: 58, recordedBpm: 58, trimStartSec: 0, trimEndSec: 4, nudgeMs: 0, anacrusisBeats: 0 },
      measureAssignments: Array.from({ length: 20 }, (_, i) => i === 15 || i === 16),
    });
    const slowCompat = evaluateVocalSpanTempoCompatibility(patSlow2M, 15, bpms, 55);
    expect(slowCompat.isIncompatible).toBe(true);
    expect(slowCompat.hasIntraBlockTempoJump).toBe(true);
    expect(slowCompat.patternRefBpm).toBe(58);
    expect(slowCompat.effectiveMeasureBpm).toBe(110);

    // Cas 3 : motif 2M audio à 80 BPM traversant M16=60 -> M17=100 (chacune à 25 % de 80, mais saut intra-bloc = 66.7 %)
    const bpms60To100 = Array.from({ length: 20 }, (_, i) => (i <= 15 ? 60 : 100));
    const patMid2M = makePattern({
      id: 203,
      steps: 32,
      hasVocalAudio: true,
      vocalBaseBpm: 80,
      vocalClip: { baseBpm: 80, sampleBpm: 80, recordedBpm: 80, trimStartSec: 0, trimEndSec: 3, nudgeMs: 0, anacrusisBeats: 0 },
    });
    const jumpCompat = evaluateVocalSpanTempoCompatibility(patMid2M, 15, bpms60To100, 60);
    expect(jumpCompat.isIncompatible).toBe(true);
    expect(jumpCompat.hasIntraBlockTempoJump).toBe(true);

    // Cas 4 : motif 2M sur section homogène (55 -> 60 BPM, écart 9.1 %) => compatible
    const bpmsSmooth = Array.from({ length: 20 }, (_, i) => (i <= 15 ? 55 : 60));
    expect(evaluateVocalSpanTempoCompatibility(patSlow2M, 15, bpmsSmooth, 55).isIncompatible).toBe(false);
    expect(evaluateVocalSpanTempoCompatibility(patSynth2M, 15, bpmsSmooth, 55).isIncompatible).toBe(false);

    // Vérification dans resolveCellTempoMismatch : M16 ET M17 remontent l'alerte sur le bloc 2M
    const mismatchM16 = resolveCellTempoMismatch({
      isToada: false, instId: 'puxador', instType: 'voice', activePattern: patSynth2M,
      measureIdx: 15, effectiveMeasureBpm: 55, measureBpms: bpms, fallbackBpm: 55,
    });
    const mismatchM17 = resolveCellTempoMismatch({
      isToada: false, instId: 'puxador', instType: 'voice', activePattern: patSynth2M,
      measureIdx: 16, effectiveMeasureBpm: 110, measureBpms: bpms, fallbackBpm: 55,
    });
    expect(mismatchM16?.hasIntraBlockTempoJump).toBe(true);
    expect(mismatchM17?.hasIntraBlockTempoJump).toBe(true);

    // Vérification dans deployToadaCycleFromSlot : arrêt avant M16 même pour un motif 2M sans audio
    const deployRes = deployToadaCycleFromSlot(
      {
        bpm: 55, timeSig: '4/4', totalMeasures: 20, measureBpms: bpms,
        toadaConductorSlots: [{ puxadorPatternId: 201, measuresCount: 2, advanceMeasures: 2 }],
        tracks: [{ id: 10, instrumentIdx: 10, patterns: [patSynth2M] }],
      },
      0,
      15
    );
    expect(deployRes.stoppedAtTempoBoundary).toBe(true);
    expect(deployRes.stoppedMeasureIdx).toBe(15);
    expect(deployRes.deployedSlotsCount).toBe(0);
  });

  it('ne pré-chauffe que les BPM assignés compatibles à <= 30 % (et évite tout calcul Worker à 110 BPM pour un chant lent 58 BPM)', () => {
    const bpms = [55, 55, 55, 55, 110, 110, 110, 110];
    const slowAssignedPat = makePattern({
      id: 501,
      name: 'Chant Lent',
      hasVocalAudio: true,
      vocalBaseBpm: 58,
      vocalClip: { baseBpm: 58, sampleBpm: 58, recordedBpm: 58, trimStartSec: 0, trimEndSec: 0.15, nudgeMs: 0, anacrusisBeats: 0 },
      measureAssignments: [true, true, false, false, false, false, false, false],
    });
    const slowMixedPat = makePattern({
      id: 502,
      name: 'Chant Lent Mixte',
      hasVocalAudio: true,
      vocalBaseBpm: 58,
      vocalClip: { baseBpm: 58, sampleBpm: 58, recordedBpm: 58, trimStartSec: 0, trimEndSec: 0.15, nudgeMs: 0, anacrusisBeats: 0 },
      measureAssignments: [true, false, false, false, true, false, false, false],
    });
    const slowBankPat = makePattern({
      id: 503,
      name: 'Chant Banque',
      hasVocalAudio: true,
      vocalBaseBpm: 58,
      vocalClip: { baseBpm: 58, sampleBpm: 58, recordedBpm: 58, trimStartSec: 0, trimEndSec: 0.15, nudgeMs: 0, anacrusisBeats: 0 },
      measureAssignments: Array(8).fill(false),
    });

    // 1. Résolution pure des BPM cibles
    expect(resolvePrewarmTargetBpmsForPattern(slowAssignedPat, 110, bpms)).toEqual([55]);
    expect(resolvePrewarmTargetBpmsForPattern(slowMixedPat, 110, bpms)).toEqual([55]);
    expect(resolvePrewarmTargetBpmsForPattern(slowBankPat, 110, bpms)).toEqual([]);
    expect(resolvePrewarmTargetBpmsForPattern(slowBankPat, 60, bpms)).toEqual([60]);

    // 2. Exécution réelle de prewarmProjectVocalDspBuffers : zéro variante DSP générée à 110 BPM
    clearVocalPatternDspCache();
    const buf = makeAudioBuffer();
    useAudioStore.setState({ vocalBuffers: { '10_501': buf, '10_502': buf, '10_503': buf }, vocalBlobs: {} });
    registerVocalDspSequencerStoreGetter(() => ({
      bpm: 110,
      vocalTransposeSteps: 0,
      measureBpms: bpms,
      metadata: { officialBpm: 58 },
      tracks: [{ id: 10, instrumentIdx: 10, tuning: 0, patterns: [slowAssignedPat, slowMixedPat, slowBankPat] }],
    }));

    prewarmProjectVocalDspBuffers(110, 0, true);
    const keysAt110 = getVocalDspCacheKeys();
    expect(keysAt110).toContain('10_501__dsp_55_0');
    expect(keysAt110).toContain('10_502__dsp_55_0');
    expect(keysAt110.some((k) => k.includes('__dsp_110_'))).toBe(false);
    expect(keysAt110.some((k) => k.startsWith('10_503__dsp_'))).toBe(false);

    // 3. Lorsque liveBpm = 60, le chant non assigné (banque) est pré-chauffé à 60 BPM
    prewarmProjectVocalDspBuffers(60, 0, true);
    expect(getVocalDspCacheKeys()).toContain('10_503__dsp_60_0');
  });
});
