// @ts-ignore
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const mockCancel = vi.fn();
const mockUnsubscribe = vi.fn();
const mockSetDoc = vi.fn(async () => {});
const mockLogError = vi.fn();
const mockUploadBytesResumable = vi.fn();
const mockGetDownloadURL = vi.fn(async () => 'https://example.com/audio.wav');

vi.mock('tone', () => ({
  getContext: () => ({ rawContext: null }),
  context: null,
}));
vi.mock('../../../firebase/config', () => ({
  auth: { currentUser: { uid: 'uid-bounce-test' } },
  storage: {},
  db: {},
}));
vi.mock('firebase/storage', () => ({
  ref: vi.fn(() => ({})),
  uploadBytesResumable: (...args: any[]) => mockUploadBytesResumable(...args),
  getDownloadURL: (...args: any[]) => mockGetDownloadURL(...args),
}));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(() => ({})),
  setDoc: (...args: any[]) => mockSetDoc(...args),
  serverTimestamp: vi.fn(() => 12345),
}));
vi.mock('../../../services/telemetryService', () => ({
  telemetryService: { logError: (...args: any[]) => mockLogError(...args) },
}));

import {
  createBounceAbortError,
  getBounceAbortReason,
  isBounceAbortError,
  throwIfBounceAborted,
} from '../../bounceAbortController';
import { renderOfflineContextWithProgress } from '../offlineProgressHelper';
import { normalizeAndUploadPresetAudio } from '../../../hooks/cloud-bounce/cloudPresetUploader';
import {
  formatSampleRateKhzLabel,
  SavePresetProgressBar,
} from '../../../components/save-preset/SavePresetProgressBar';

function makeFakeTiming() {
  return {
    safeTenantId: 'batucada-sol',
    numLoops: 1,
    loopStart: null,
    loopEnd: null,
    isLoopRegionActive: false,
    expandedMeasures: [{ baseMeasure: 0, iteration: 1 }],
    dureeTotaleSec: 2,
    totalDurationSec: 4,
    measureStartTimes: [0],
    measureBpmsAbsolus: [100],
    measureBpmTransitionsAbsolus: ['immediate'],
    measureTimeSigsAbsolus: ['4/4'],
    sinaisDoMestreAbsolus: [],
    expandedMeasuresData: [],
  };
}

describe('Piste B — BounceAbortController, Promise.race Offline, Protection audioUrl & UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('distingue cancel-bounce, skip-audio et storage/canceled dans bounceAbortController', () => {
    const errCancel = createBounceAbortError('cancel-bounce');
    const errSkip = createBounceAbortError('skip-audio');
    expect(isBounceAbortError(errCancel)).toBe(true);
    expect(isBounceAbortError(errSkip)).toBe(true);
    expect(getBounceAbortReason(errCancel)).toBe('cancel-bounce');
    expect(getBounceAbortReason(errSkip)).toBe('skip-audio');
    expect(getBounceAbortReason({ code: 'storage/canceled' })).toBe('cancel-bounce');
    expect(isBounceAbortError(new Error('network'))).toBe(false);

    const ac = new AbortController();
    ac.abort('skip-audio');
    expect(() => throwIfBounceAborted(ac.signal)).toThrow(/skip-audio/);
  });

  it('interrompt immédiatement renderOfflineContextWithProgress via Promise.race et nettoie le timer', async () => {
    vi.useFakeTimers();
    try {
      let rejectOrphan!: (err: unknown) => void;
      const fakeCtx: any = {
        currentTime: 2,
        startRendering: () => new Promise((_, rej) => { rejectOrphan = rej; }),
      };

      const ac = new AbortController();
      const events: number[] = [];
      const renderPromise = renderOfflineContextWithProgress({
        offlineCtx: fakeCtx,
        totalDurationSec: 40,
        pctStart: 25,
        pctEnd: 70,
        signal: ac.signal,
        onProgress: (pct) => events.push(pct),
      });

      const countBefore = events.length;
      ac.abort('skip-audio');
      await expect(renderPromise).rejects.toMatchObject({ reason: 'skip-audio' });

      await vi.advanceTimersByTimeAsync(500);
      expect(events.length).toBe(countBefore);
      rejectOrphan(new Error('orphan offline rejection'));
      await Promise.resolve();
    } finally {
      vi.useRealTimers();
    }
  });

  it('annule uploadTask sans logError ni écriture { audioUrl: null } sur presets existant', async () => {
    const ac = new AbortController();
    mockUploadBytesResumable.mockImplementation(() => {
      let rejectTask!: (err: any) => void;
      const task: any = new Promise((_, rej) => { rejectTask = rej; });
      task.on = (_ev: string) => mockUnsubscribe;
      task.cancel = () => {
        mockCancel();
        rejectTask({ code: 'storage/canceled' });
      };
      return task;
    });

    const uploadPromise = normalizeAndUploadPresetAudio(
      new Blob(['wav'], { type: 'audio/wav' }),
      'preset_123',
      makeFakeTiming(),
      { name: 'Test' },
      100,
      () => {},
      { skipNormalization: true, signal: ac.signal }
    );

    ac.abort('cancel-bounce');
    await expect(uploadPromise).rejects.toMatchObject({ reason: 'cancel-bounce' });
    expect(mockCancel).toHaveBeenCalledTimes(1);
    expect(mockUnsubscribe).toHaveBeenCalled();
    expect(mockLogError).not.toHaveBeenCalled();
    expect(mockSetDoc).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mockUploadBytesResumable.mockImplementation(() => {
      const task: any = Promise.reject(new Error('storage/quota-exceeded'));
      task.on = () => mockUnsubscribe;
      task.cancel = mockCancel;
      return task;
    });

    const failedUrl = await normalizeAndUploadPresetAudio(
      new Blob(['wav'], { type: 'audio/wav' }),
      'preset_123',
      makeFakeTiming(),
      { name: 'Test' },
      100,
      () => {},
      { skipNormalization: true }
    );
    expect(failedUrl).toBeNull();
    expect(mockLogError).toHaveBeenCalledTimes(1);
    expect(mockSetDoc).not.toHaveBeenCalled();
  });

  it('affiche le bouton Passer l audio uniquement en mode bounce et formate la fréquence réelle 44,1 kHz', () => {
    const baseProps = { progress: 42, stepLabel: 'Mixage...', lang: 'fr' as const, onSkipAudioAndFinish: () => {} };
    const htmlBounce = renderToStaticMarkup(React.createElement(SavePresetProgressBar, { ...baseProps, isBouncingCloud: true }));
    const htmlNoBounce = renderToStaticMarkup(React.createElement(SavePresetProgressBar, { ...baseProps, isBouncingCloud: false }));

    expect(htmlBounce).toContain('save-preset-skip-audio-btn');
    expect(htmlBounce).toContain("Passer l&#x27;audio (sauver la partition)");
    expect(htmlNoBounce).not.toContain('save-preset-skip-audio-btn');
    expect(formatSampleRateKhzLabel(44100)).toBe('44,1 kHz');
    expect(formatSampleRateKhzLabel(48000)).toBe('48 kHz');
  });
});
