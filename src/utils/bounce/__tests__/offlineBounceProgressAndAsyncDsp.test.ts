// @ts-ignore
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SavePresetProgressBar } from '../../../components/save-preset/SavePresetProgressBar';
import { processOfflineStereoArraysThroughMasterBus } from '../../../audio/worklet/master-bus/masterBusProcessor';
import { audioBufferToWav } from '../../audio-buffer/audioBufferWavConverter';
import { calibrateBounceLoudnessInPlace } from '../../bounceLoudnessCalibrator';
import { calibrateBounceLoudnessAsync, processOfflineMasterBusAsync } from '../asyncBounceMastering';
import { encodeStereoPcmWavAsync } from '../asyncWavPcmEncoder';
import { renderOfflineContextWithProgress } from '../offlineProgressHelper';

describe('Progression temps réel OfflineAudioContext & parité bit-à-bit Mastering / WAV async', () => {
  it('fait progresser continuellement le % et le sous-texte bilingue pendant startRendering() et nettoie setInterval en finally', async () => {
    vi.useFakeTimers();
    try {
      let fakeCurrentTime = 0;
      let resolveRender!: (buf: any) => void;
      const fakeCtx: any = {
        get currentTime() {
          return fakeCurrentTime;
        },
        startRendering: () =>
          new Promise((res) => {
            resolveRender = res;
          }),
      };

      const events: Array<{ pct: number; fr: string; pt: string }> = [];
      const promise = renderOfflineContextWithProgress({
        offlineCtx: fakeCtx,
        totalDurationSec: 38,
        pctStart: 25,
        pctEnd: 70,
        onProgress: (pct, fr, pt) => events.push({ pct, fr, pt }),
      });

      expect(events[0]).toEqual({
        pct: 25,
        fr: 'Mixage audio du morceau (0 s / 38 s)...',
        pt: 'Mixagem de áudio da música (0 s / 38 s)...',
      });

      fakeCurrentTime = 14.4;
      await vi.advanceTimersByTimeAsync(120);
      expect(events.at(-1)).toEqual({
        pct: Math.round(25 + (45 * 14.4) / 38),
        fr: 'Mixage audio du morceau (14 s / 38 s)...',
        pt: 'Mixagem de áudio da música (14 s / 38 s)...',
      });

      fakeCurrentTime = 38;
      await vi.advanceTimersByTimeAsync(120);
      expect(events.at(-1)?.pct).toBe(70);
      expect(events.at(-1)?.fr).toBe('Mixage audio du morceau (38 s / 38 s)...');

      const dummyBuffer = { length: 100 };
      resolveRender(dummyBuffer);
      const out = await promise;
      expect(out).toBe(dummyBuffer);

      const countAfterResolve = events.length;
      await vi.advanceTimersByTimeAsync(600);
      expect(events.length).toBe(countAfterResolve);
    } finally {
      vi.useRealTimers();
    }
  });

  it('garantit la parité bit-à-bit entre le Master Bus / -14 LUFS synchrone et sa version découpée async', async () => {
    const sr = 48000;
    const n = sr * 2;
    const syncL = new Float32Array(n), syncR = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const env = 0.25 + 0.2 * Math.sin((2 * Math.PI * 2 * i) / sr);
      syncL[i] = env * Math.sin((2 * Math.PI * 110 * i) / sr);
      syncR[i] = env * Math.cos((2 * Math.PI * 220 * i) / sr);
    }
    const asyncL = new Float32Array(syncL), asyncR = new Float32Array(syncR);

    processOfflineStereoArraysThroughMasterBus(syncL, syncR, sr, { compressorEnabled: true });
    const syncCal = calibrateBounceLoudnessInPlace(syncL, syncR, sr);

    await processOfflineMasterBusAsync(asyncL, asyncR, sr, { compressorEnabled: true }, null, null, 0);
    const asyncCal = await calibrateBounceLoudnessAsync(asyncL, asyncR, sr, undefined, 0);

    expect(asyncCal).toEqual(syncCal);
    expect(Array.from(asyncL.subarray(0, 2048))).toEqual(Array.from(syncL.subarray(0, 2048)));
    expect(Array.from(asyncR.subarray(n - 2048))).toEqual(Array.from(syncR.subarray(n - 2048)));
  });

  it('garantit la parité octet-par-octet entre audioBufferToWav et encodeStereoPcmWavAsync', async () => {
    const sr = 48000, n = 4096;
    const chL = new Float32Array(n), chR = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      chL[i] = Math.sin(i * 0.05) * 0.9;
      chR[i] = Math.cos(i * 0.03) * -0.8;
    }
    const fakeAudioBuffer: any = {
      numberOfChannels: 2,
      sampleRate: sr,
      length: n,
      getChannelData: (c: number) => (c === 0 ? chL : chR),
    };

    const syncBlob = audioBufferToWav(fakeAudioBuffer);
    const asyncBlob = await encodeStereoPcmWavAsync(chL, chR, sr, 0);

    const syncBytes = new Uint8Array(await syncBlob.arrayBuffer());
    const asyncBytes = new Uint8Array(await asyncBlob.arrayBuffer());
    expect(asyncBytes.byteLength).toBe(syncBytes.byteLength);
    expect(Array.from(asyncBytes)).toEqual(Array.from(syncBytes));

    const barHtml = renderToStaticMarkup(
      React.createElement(SavePresetProgressBar, { progress: 55, stepLabel: 'Mixage audio du morceau (14 s / 38 s)...', lang: 'fr' })
    );
    expect(barHtml).toContain('55%');
    expect(barHtml).toContain('1 s');
    expect(barHtml).toContain('translateX(-45%)');
    expect(barHtml).toContain('cordel-hatch-');
  });
});
