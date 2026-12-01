// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { instrumentsConfig } from '../../../data';
import {
  DESKTOP_APITO_SHAKE_MEDIA_QUERY, drainApitoVisualShakes, getApitoVisualShakeSubscriberCount,
  isDesktopApitoShakeAllowed, purgeApitoVisualShakes, scheduleApitoVisualShake,
} from '../../../audio/visual-buffer/apitoVisualShakeBus';
import { purgeVisualTickBuffer } from '../../../audio/visualTickBuffer';
import { schedulePercussionNotes } from '../../../hooks/audio-sync/audioSyncPercussionScheduler';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { useTransportStore } from '../../../stores/useTransportStore';
import { buildFlatSongSchedule } from '../../../workers/compiler/flatScheduleBuilder';
import { attachApitoShakeController } from '../useApitoShake';

const apitoIdx = instrumentsConfig.findIndex((c) => c.id === 'apito');
const marcanteIdx = instrumentsConfig.findIndex((c) => c.id === 'marcante');

function mockMatchMedia(opts: { desktopWide: boolean; finePointer: boolean }) {
  const prevWin = (globalThis as any).window;
  (globalThis as any).window = {
    ...(prevWin || {}),
    matchMedia: vi.fn((query: string) => ({
      matches: query === DESKTOP_APITO_SHAKE_MEDIA_QUERY
        ? (opts.desktopWide && opts.finePointer)
        : (query.includes('any-pointer: fine') ? opts.finePointer : false),
      media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    })),
  };
  return () => { (globalThis as any).window = prevWin; };
}

function makeMockCenterDom(opacity = '0.85', display = 'flex') {
  const anims: any[] = [];
  const afficheurEl: any = {
    style: {},
    animate: vi.fn((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
      const anim: any = { keyframes, options, playState: 'running', onfinish: null, cancel: vi.fn(() => { anim.playState = 'idle'; }) };
      anims.push(anim);
      return anim;
    }),
  };
  return { afficheurRef: { current: afficheurEl }, overlayRef: { current: { style: { opacity, display } } as any }, afficheurEl, anims };
}

describe('Tremblement Apito sur #center-afficheur (PC uniquement, VSync & Verrous 350 ms)', () => {
  let restoreWin: (() => void) | null = null;

  beforeEach(() => {
    purgeApitoVisualShakes();
    useSequencerStore.setState({ isPlaying: true, isPreRolling: false, ecoConfig: { disableAnimations: false, disableFx: false } as any });
    useTransportStore.setState({ isPlaying: true, soloPatternPlayId: null });
  });

  afterEach(() => {
    purgeApitoVisualShakes();
    if (restoreWin) { restoreWin(); restoreWin = null; }
  });

  it('garantit 0 écouteur sur smartphone/tablette et autorise un PC portable hybride Windows tactile', () => {
    restoreWin = mockMatchMedia({ desktopWide: false, finePointer: false });
    expect(isDesktopApitoShakeAllowed(false)).toBe(false);
    const dom = makeMockCenterDom();
    const detachMob = attachApitoShakeController(dom.afficheurRef, dom.overlayRef, true, false, false);
    expect(getApitoVisualShakeSubscriberCount()).toBe(0);
    detachMob(); restoreWin();

    restoreWin = mockMatchMedia({ desktopWide: true, finePointer: true });
    expect(isDesktopApitoShakeAllowed(false)).toBe(true);
    expect(isDesktopApitoShakeAllowed(true)).toBe(false);
    const detachFlagged = attachApitoShakeController(dom.afficheurRef, dom.overlayRef, true, true, false);
    expect(getApitoVisualShakeSubscriberCount()).toBe(0);
    detachFlagged();
    const detachPc = attachApitoShakeController(dom.afficheurRef, dom.overlayRef, true, false, false);
    expect(getApitoVisualShakeSubscriberCount()).toBe(1);
    detachPc();
  });

  it('ne tremble jamais en mode Karaoké (isLetraActive) ni quand #center-afficheur est vide (opacity 0)', () => {
    restoreWin = mockMatchMedia({ desktopWide: true, finePointer: true });
    const domEmpty = makeMockCenterDom('0', 'flex');
    const detachEmpty = attachApitoShakeController(domEmpty.afficheurRef, domEmpty.overlayRef, true, false, false);
    scheduleApitoVisualShake(1.0, 'short', 0); drainApitoVisualShakes(1.01);
    expect(domEmpty.afficheurEl.animate).not.toHaveBeenCalled();
    detachEmpty();

    const domKaraoke = makeMockCenterDom('0.85', 'none');
    const detachKaraoke = attachApitoShakeController(domKaraoke.afficheurRef, domKaraoke.overlayRef, true, false, true);
    expect(getApitoVisualShakeSubscriberCount()).toBe(0);
    detachKaraoke();
  });

  it('respecte le lookahead de 350 ms sur "." / "/" sans couper en avance, et annule net sur Pause/Stop', () => {
    restoreWin = mockMatchMedia({ desktopWide: true, finePointer: true });
    const dom = makeMockCenterDom('0.85', 'flex');
    const detach = attachApitoShakeController(dom.afficheurRef, dom.overlayRef, true, false, false);

    scheduleApitoVisualShake(1.000, 'long', 0.800);
    scheduleApitoVisualShake(1.350, 'stop', 0);
    drainApitoVisualShakes(0.950); expect(dom.anims.length).toBe(0);
    drainApitoVisualShakes(1.005); expect(dom.anims.length).toBe(1);
    expect(dom.anims[0].options.duration).toBe(800);
    drainApitoVisualShakes(1.200); expect(dom.anims[0].cancel).not.toHaveBeenCalled();
    drainApitoVisualShakes(1.352); expect(dom.anims[0].cancel).toHaveBeenCalledTimes(1);

    scheduleApitoVisualShake(2.000, 'short', 0);
    drainApitoVisualShakes(2.002); expect(dom.anims[1].options.duration).toBe(240);
    purgeVisualTickBuffer(); expect(dom.anims[1].cancel).toHaveBeenCalledTimes(1);
    detach();
  });

  it('secoue sur Apito œil masqué + Worklet actif, mais reste à 0 sur Apito Mute ou Solo autre piste', () => {
    restoreWin = mockMatchMedia({ desktopWide: true, finePointer: true });
    const dom = makeMockCenterDom('0.94', 'flex');
    const detach = attachApitoShakeController(dom.afficheurRef, dom.overlayRef, true, false, false);
    const runStep0 = (tracks: any[]) => {
      useSequencerStore.setState({ tracks });
      const flat = buildFlatSongSchedule(tracks, 1, ['4/4'], instrumentsConfig, null, null, true);
      schedulePercussionNotes({
        time: 2.0, stepIdx: 0, currentTicks: 96, currentMeasureIdx: 0, currentTimeSig: '4/4', tick96nSec: 0.025,
        swingJitter: 0, globalMode: 'straight', stepDurationSec: 0.15, isDocHidden: false, tracks, soloPatternPlayId: null,
        globalSwing: { mode: 'straight', amount: 0 } as any, familyMuteSet: new Set(), flatCompiledSchedule: flat as any,
        flatArrayPointerRef: { current: 0 }, lastCompiledScheduleRef: { current: null }, lastAbsoluteTickRef: { current: -1 },
        currentMeasureStartTick: 0, busChannels: {},
        audioEngine: { getCurrentTime: () => 1.7, isTrackRoutedToWorklet: () => true, getTrackBalancoAdherence: () => 1, playNote: vi.fn() } as any,
      });
    };
    const hiddenApito = { id: 77, instrumentIdx: apitoIdx, isHidden: true, isMute: false, isSolo: false, volumeVal: 75, patterns: [{ id: 1, steps: 16, activeSteps: ['C', ...Array(15).fill(0)], measureAssignments: [true] }] };
    const marcante = { id: 10, instrumentIdx: marcanteIdx, isHidden: false, isMute: false, isSolo: false, volumeVal: 75, patterns: [{ id: 2, steps: 16, activeSteps: ['D', ...Array(15).fill(0)], measureAssignments: [true] }] };
    runStep0([marcante, hiddenApito]); drainApitoVisualShakes(2.01); expect(dom.anims.length).toBe(1);
    runStep0([marcante, { ...hiddenApito, isMute: true }]); drainApitoVisualShakes(2.01); expect(dom.anims.length).toBe(1);
    runStep0([{ ...marcante, isSolo: true }, hiddenApito]); drainApitoVisualShakes(2.01); expect(dom.anims.length).toBe(1);
    detach();
  });
});
