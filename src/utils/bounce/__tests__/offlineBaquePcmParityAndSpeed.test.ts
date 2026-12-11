// @ts-ignore
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { packBarulhoOriginCoord } from '../../../audio/barulho/barulhoRampPlanner';
import { SavePresetActionButtons } from '../../../components/save-preset/SavePresetActionButtons';
import { SavePresetFields } from '../../../components/save-preset/SavePresetFields';
import { isBounceAbortError } from '../../bounceAbortController';
import { computeBaqueCycleTiming } from '../../baqueBounceTiming';
import { processPcmTrackStripIntoSubBus } from '../baquePcmTrackStripDsp';
import { bakeBarulhoPcmView, type PcmHitEvent, type PcmSampleView, type PcmTrackEvent } from '../baquePcmTypes';
import { renderPcmTrackVoicesAsync } from '../baquePcmVoiceSynth';
import { nowPerfMs } from '../offlineProgressHelper';
import { findPeakFreqHz, goertzelMag, makeHit, makeToneSample } from './offlineBaquePcmTestHelpers';

describe('Passe 1 Batuque PCM Direct — Parité Acoustique, Vitesse & UI SavePresetModal', () => {
  it('1. restitue la hauteur exacte 48 kHz -> 44,1 kHz via Hermite (440 Hz et +2 st 493,88 Hz)', async () => {
    const targetSr = 44100, nSamples = Math.round(1.5 * targetSr);
    const trackL = new Float32Array(nSamples), trackR = new Float32Array(nSamples);
    const sample48k = makeToneSample(440, 1.5, 48000, 0.8);

    await renderPcmTrackVoicesAsync({
      events: [makeHit(0, 0, 'marcante', 'D', sample48k, 1.0)],
      trackL, trackR, nSamples, sampleRate: targetSr, sliceRef: { value: nowPerfMs() },
    });
    const f1 = findPeakFreqHz(trackL, 4410, 44100, 437, 443, targetSr);
    const mag1 = goertzelMag(trackL, 4410, 44100, f1, targetSr);
    const h2 = goertzelMag(trackL, 4410, 44100, f1 * 2, targetSr);
    expect(Math.abs(f1 - 440)).toBeLessThan(0.3);
    expect(h2 / Math.max(1e-6, mag1)).toBeLessThan(0.01);

    const plus2 = Math.pow(2, 2 / 12);
    await renderPcmTrackVoicesAsync({
      events: [makeHit(0, 0, 'marcante', 'D', sample48k, plus2)],
      trackL, trackR, nSamples, sampleRate: targetSr, sliceRef: { value: nowPerfMs() },
    });
    const f2 = findPeakFreqHz(trackL, 4410, 36000, 491, 497, targetSr);
    expect(Math.abs(f2 - 440 * plus2)).toBeLessThan(0.3);
  });

  it('2. applique chokes Alfaia sans clic et Timbal LP Choke (< 160 Hz) sur G -> P', async () => {
    const sr = 44100, nSamples = sr;
    const trackL = new Float32Array(nSamples), trackR = new Float32Array(nSamples);
    const alfaiaHit = makeToneSample(180, 0.8, sr, 0.8);
    const silent = makeToneSample(100, 0.1, sr, 0);

    await renderPcmTrackVoicesAsync({
      events: [makeHit(0, Math.round(0.02 * sr), 'marcante', 'D', alfaiaHit), makeHit(1, Math.round(0.25 * sr), 'marcante', 'A', silent)],
      trackL, trackR, nSamples, sampleRate: sr, sliceRef: { value: nowPerfMs() },
    });
    let maxJump = 0;
    for (let i = Math.round(0.245 * sr); i < Math.round(0.285 * sr); i++) {
      maxJump = Math.max(maxJump, Math.abs(trackL[i] - trackL[i - 1]));
    }
    expect(maxJump).toBeLessThan(0.05);
    expect(Math.abs(trackL[Math.round(0.31 * sr)])).toBeLessThan(1e-4);

    const timbalLen = Math.round(0.8 * sr), timbalCh0 = new Float32Array(timbalLen);
    for (let i = 0; i < timbalLen; i++) {
      timbalCh0[i] = 0.45 * Math.sin((2 * Math.PI * 100 * i) / sr) + 0.45 * Math.sin((2 * Math.PI * 1200 * i) / sr);
    }
    const timbalSample: PcmSampleView = { ch0: timbalCh0, ch1: null, sampleRate: sr, length: timbalLen };
    await renderPcmTrackVoicesAsync({
      events: [makeHit(0, Math.round(0.01 * sr), 'timbal', 'G', timbalSample), makeHit(1, Math.round(0.20 * sr), 'timbal', 'P', silent)],
      trackL, trackR, nSamples, sampleRate: sr, sliceRef: { value: nowPerfMs() },
    });
    const preRatio = goertzelMag(trackL, Math.round(0.05 * sr), Math.round(0.18 * sr), 1200, sr) / goertzelMag(trackL, Math.round(0.05 * sr), Math.round(0.18 * sr), 100, sr);
    const postRatio = goertzelMag(trackL, Math.round(0.23 * sr), Math.round(0.33 * sr), 1200, sr) / goertzelMag(trackL, Math.round(0.23 * sr), Math.round(0.33 * sr), 100, sr);
    expect(20 * Math.log10(preRatio / Math.max(1e-6, postRatio))).toBeGreaterThan(18);
  });

  it('3. enchaîne Barulho legato sans trou ni NaN et applique eqLow en série (+9 dB)', async () => {
    const sr = 44100, nSamples = Math.round(2.4 * sr);
    const trackL = new Float32Array(nSamples), trackR = new Float32Array(nSamples);
    const baked = bakeBarulhoPcmView(makeToneSample(300, 1.0, sr, 0.6), 'caixa');
    const events: PcmTrackEvent[] = [
      { kind: 'barulho_spawn', seq: 0, startFrame: Math.round(0.05 * sr), trackId: 1, instId: 'caixa', symbol: 'B', playerIdx: 0, partnerRank: 0, baked, playbackRate: 1, targetGain: 0.8, gainL: 1, gainR: 1, originCoord: packBarulhoOriginCoord(0, 0, false), rampSec: 0.04 },
      { kind: 'barulho_spawn', seq: 1, startFrame: Math.round(0.95 * sr), trackId: 1, instId: 'caixa', symbol: 'B', playerIdx: 0, partnerRank: 0, baked, playbackRate: 1, targetGain: 0.8, gainL: 1, gainR: 1, originCoord: packBarulhoOriginCoord(1, 0, false), rampSec: 0.04 },
      { kind: 'barulho_control', seq: 2, startFrame: Math.round(1.60 * sr), trackId: 1, instId: 'caixa', symbol: '/', rampSec: 0.20 } as any,
    ];
    await renderPcmTrackVoicesAsync({ events, trackL, trackR, nSamples, sampleRate: sr, sliceRef: { value: nowPerfMs() } });
    for (let i = 0; i < nSamples; i++) expect(Number.isFinite(trackL[i])).toBe(true);
    expect(goertzelMag(trackL, Math.round(0.9 * sr), Math.round(1.2 * sr), 300, sr)).toBeGreaterThan(0.1);
    expect(Math.abs(trackL[Math.round(2.1 * sr)])).toBeLessThan(1e-4);

    const sub0L = new Float32Array(sr), sub0R = new Float32Array(sr);
    const subBoostL = new Float32Array(sr), subBoostR = new Float32Array(sr);
    const rev = new Float32Array(sr), dist = new Float32Array(sr);
    const tone100 = makeToneSample(100, 1.0, sr, 0.4).ch0;
    const timing = computeBaqueCycleTiming({ totalMeasures: 1, bpm: 120, sampleRate: sr });
    const baseTrack = { id: 1, instrumentIdx: 0, volumeVal: 80, panVal: 0, lowCut: false, eqBands: { low: { f: 100, g: 0 } } };
    const boostTrack = { ...baseTrack, eqBands: { low: { f: 100, g: 9 } } };
    const route = { stemIndex: 0, sign: 1 as const, stemScale: 1 };
    processPcmTrackStripIntoSubBus({ trackL: new Float32Array(tone100), trackR: new Float32Array(tone100), subBusL: sub0L, subBusR: sub0R, revSendL: rev, revSendR: dist, distSendL: rev, distSendR: dist, track: baseTrack, allTracks: [baseTrack], route, timing, sr, nSamples: sr, disableEq: false, disableFx: true, globalBypass: {}, effectiveVolumePos: 80 });
    processPcmTrackStripIntoSubBus({ trackL: new Float32Array(tone100), trackR: new Float32Array(tone100), subBusL: subBoostL, subBusR: subBoostR, revSendL: rev, revSendR: dist, distSendL: rev, distSendR: dist, track: boostTrack, allTracks: [boostTrack], route, timing, sr, nSamples: sr, disableEq: false, disableFx: true, globalBypass: {}, effectiveVolumePos: 80 });
    const g0 = goertzelMag(sub0L, 4410, sr - 100, 100, sr);
    const g9 = goertzelMag(subBoostL, 4410, sr - 100, 100, sr);
    expect(20 * Math.log10(g9 / Math.max(1e-6, g0))).toBeGreaterThan(4);
  });

  it('4. rend 4 000 frappes sur 60 s en < 800 ms, interrompt en < 40 ms et garde SavePresetModal sur 1 ligne', async () => {
    const sr = 44100, nSamples = 60 * sr, trackL = new Float32Array(nSamples), trackR = new Float32Array(nSamples);
    const shortHit = makeToneSample(200, 0.25, sr, 0.5);
    const perTrackEvents: PcmHitEvent[][] = Array.from({ length: 4 }, (_, t) =>
      Array.from({ length: 1000 }, (__, k) => makeHit(k, Math.floor((k / 1000) * (nSamples - sr)), 'marcante', 'D', shortHit, 1 + t * 0.01))
    );

    const t0 = nowPerfMs();
    for (const evts of perTrackEvents) {
      await renderPcmTrackVoicesAsync({ events: evts, trackL, trackR, nSamples, sampleRate: sr, sliceRef: { value: nowPerfMs() } });
    }
    expect(nowPerfMs() - t0).toBeLessThan(800);

    const ac = new AbortController();
    const tAbort0 = nowPerfMs();
    await expect(
      renderPcmTrackVoicesAsync({
        events: perTrackEvents[0], trackL, trackR, nSamples, sampleRate: sr,
        sliceRef: { value: 0 }, signal: ac.signal,
        onChunkProgress: (ratio) => { if (ratio >= 0.15 && !ac.signal.aborted) ac.abort('cancel-bounce'); },
      })
    ).rejects.toSatisfy((err: unknown) => isBounceAbortError(err));
    expect(nowPerfMs() - tAbort0).toBeLessThan(40);

    const fieldsHtml = renderToStaticMarkup(React.createElement(SavePresetFields, {
      name: 'Opanijé', setName: () => {}, disabled: false, groupDisplayName: 'Group', canPublishToGroup: true,
      canUploadAudio: true, autoGenerateAudio: true, setAutoGenerateAudio: () => {}, isDraft: false, setIsDraft: () => {},
      isSuperAdmin: false, isShowcase: false, setIsShowcase: () => {}, keepInGroup: false, setKeepInGroup: () => {},
      ownedPrivateCount: 0, maxPrivateCloudPresets: 2, isBouncingCloud: false, lang: 'fr',
    }));
    expect(fieldsHtml).toContain('save-preset-audio-warning');
    expect(fieldsHtml).toContain('mixage complet du morceau');

    const footerHtml = renderToStaticMarkup(React.createElement(SavePresetActionButtons, {
      onClose: () => {}, handleSave: () => {}, isExistingPreset: true, canUpdate: true, name: 'Opanijé',
      isSaving: true, isBouncingCloud: true, hasUser: true, isMestre: true, isLocked: false, lang: 'fr',
    }));
    expect(footerHtml).toContain('flex-nowrap');
    expect(footerHtml).toContain('Interrompre');
    expect(footerHtml).not.toContain('Sauvegarder une copie');
  });
});
