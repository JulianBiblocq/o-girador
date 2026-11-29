import { create } from 'zustand';
import { GlobalSwing, PreRollSettings } from '../types';

export const defaultPreRollSettings: PreRollSettings = {
  enabled: false,
  measuresCount: 1,
  startSignalMeasure1Id: null,
  startSignalMeasure2Id: null,
};

export interface TransportState {
  isPlaying: boolean;
  isPaused: boolean;
  isMetroOn: boolean;
  isVisualMetronomeActive: boolean;
  metroVolume: number;
  metroSound: 'synth' | 'clave' | 'cowbell';
  globalSwing: GlobalSwing;
  soloPatternPlayId: number | null;
  soloPatternVariationId: string | null;
  preRollSettings: PreRollSettings;

  setIsPlaying: (isPlaying: boolean) => void;
  setIsPaused: (isPaused: boolean) => void;
  setIsMetroOn: (isMetroOn: boolean) => void;
  setIsVisualMetronomeActive: (isVisualMetronomeActive: boolean) => void;
  toggleVisualMetronome: () => void;
  setMetroVolume: (metroVolume: number) => void;
  setMetroSound: (metroSound: 'synth' | 'clave' | 'cowbell') => void;
  setGlobalSwing: (globalSwing: GlobalSwing) => void;
  setSoloPatternPlayId: (soloPatternPlayId: number | null) => void;
  setSoloPatternVariationId: (soloPatternVariationId: string | null) => void;
  setSoloPatternPlayback: (soloPatternPlayId: number | null, soloPatternVariationId?: string | null) => void;
  setPreRollSettings: (settings: Partial<PreRollSettings> | ((prev: PreRollSettings) => PreRollSettings)) => void;
}

export const useTransportStore = create<TransportState>((set) => ({
  isPlaying: false,
  isPaused: false,
  isMetroOn: false,
  isVisualMetronomeActive: false,
  metroVolume: 80,
  metroSound: 'synth',
  globalSwing: { mode: 'maracatu', customOffsets: [0, 8, -29, -58], swingIntensity: 100 },
  soloPatternPlayId: null,
  soloPatternVariationId: null,
  preRollSettings: defaultPreRollSettings,

  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setIsPaused: (isPaused) => set({ isPaused }),
  setIsMetroOn: (isMetroOn) => set({ isMetroOn }),
  setIsVisualMetronomeActive: (isVisualMetronomeActive) => set({ isVisualMetronomeActive }),
  toggleVisualMetronome: () => set((state) => ({ isVisualMetronomeActive: !state.isVisualMetronomeActive })),
  setMetroVolume: (metroVolume) => set({ metroVolume: Math.max(0, Math.min(100, metroVolume)) }),
  setMetroSound: (metroSound) => set({ metroSound }),
  setGlobalSwing: (globalSwing) => set({ globalSwing }),
  setSoloPatternPlayId: (soloPatternPlayId) => set({ soloPatternPlayId }),
  setSoloPatternVariationId: (soloPatternVariationId) => set({ soloPatternVariationId }),
  setSoloPatternPlayback: (soloPatternPlayId, soloPatternVariationId = null) =>
    set({
      soloPatternPlayId,
      soloPatternVariationId: soloPatternPlayId === null ? null : (soloPatternVariationId ?? 'ensemble'),
    }),
  setPreRollSettings: (settings) =>
    set((state) => {
      const next =
        typeof settings === 'function'
          ? settings(state.preRollSettings)
          : { ...state.preRollSettings, ...settings };

      const normalizeSig = (val: string | null | undefined): string | null => {
        if (!val || val === 'none' || val === 'neutre' || val === 'null' || !val.trim()) {
          return null;
        }
        return val.trim();
      };

      return {
        preRollSettings: {
          ...next,
          startSignalMeasure1Id: normalizeSig(next.startSignalMeasure1Id),
          startSignalMeasure2Id: normalizeSig(next.startSignalMeasure2Id),
        },
      };
    }),
}));

