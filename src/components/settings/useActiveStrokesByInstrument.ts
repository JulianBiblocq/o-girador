import { useMemo } from 'react';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useSequencerSettingsStore } from '../../stores/useSequencerSettingsStore';
import { getVisualStrokeSymbol, instrumentsConfig } from '../../data';
import { getStrokesForInstrument } from '../../utils/instrumentStrokes';
import { Pattern, TrackGroup } from '../../types';

const EMPTY_TRACKS: TrackGroup[] = [];
const EMPTY_FORCED: Record<string, boolean> = {};

function collectStepSymbols(step: unknown, out: Set<string>): void {
  if (Array.isArray(step)) {
    step.forEach((sub) => collectStepSymbols(sub, out));
    return;
  }
  if (step !== 0 && step !== '0' && typeof step === 'string' && step.trim()) {
    out.add(step.trim());
  }
}

function collectPatternListSymbols(patterns: Pattern[] | undefined, out: Set<string>): void {
  patterns?.forEach((p) => {
    p.activeSteps?.forEach((s) => collectStepSymbols(s, out));
    p.preRollActiveSteps?.forEach((s) => collectStepSymbols(s, out));
    p.variations?.forEach((v) => v.steps?.forEach((s) => collectStepSymbols(s, out)));
  });
}

const isNonEmptyVocalStep = (s: unknown): boolean =>
  s !== 0 && s !== '' && s !== null && s !== undefined && s !== '-';

export function useActiveStrokesByInstrument(lang: string, isLeftHanded: boolean) {
  const tracks = useSequencerStore((state) => state.tracks ?? EMPTY_TRACKS);
  const forcedStrokes = useSequencerSettingsStore((state) => state.forcedStrokes ?? EMPTY_FORCED);

  return useMemo(() => {
    const dict: Record<string, string[]> = {};
    let hasActiveVoice = false;

    tracks.forEach((t) => {
      if (t.instrumentIdx === undefined) return;
      const conf = instrumentsConfig[t.instrumentIdx];
      if (!conf) return;

      if (conf.type === 'voice') {
        const vocalUsed = t.patterns?.some(
          (p) =>
            p.activeSteps?.some(isNonEmptyVocalStep) ||
            p.preRollActiveSteps?.some(isNonEmptyVocalStep) ||
            p.variations?.some((v) => v.steps?.some(isNonEmptyVocalStep))
        );
        if (vocalUsed) hasActiveVoice = true;
        return;
      }

      if (t.isBusFolder || t.isLinkFolder) return;

      const semanticSet = new Set<string>();
      collectPatternListSymbols(t.patterns, semanticSet);

      if (t.linkedToTrackId) {
        const linkedSource = tracks.find(
          (p) => String(p.id) === String(t.linkedToTrackId) && (p.isLinkFolder || !p.isBusFolder)
        );
        if (linkedSource) collectPatternListSymbols(linkedSource.patterns, semanticSet);
      }

      const visualSet = new Set<string>();
      semanticSet.forEach((sym) => {
        const normalized = sym === 'a' && ['marcante', 'meiao', 'repique', 'alfaia'].includes(conf.id) ? 'A' : sym;
        visualSet.add(String(getVisualStrokeSymbol(normalized, isLeftHanded, conf.id)));
      });

      const id = conf.id;
      const allStrokes = getStrokesForInstrument(conf.id, conf.type, lang, isLeftHanded);
      if (!dict[id]) dict[id] = [];

      allStrokes.forEach((strokeDef) => {
        const stroke = strokeDef.symbol;
        const semanticMirror = String(getVisualStrokeSymbol(stroke, isLeftHanded, conf.id));
        const isUsed = visualSet.has(stroke);
        const forced = forcedStrokes[`${t.id}:${stroke}`] ?? forcedStrokes[`${t.id}:${semanticMirror}`];
        const isActive = forced !== undefined ? forced : isUsed;
        if (isActive && !dict[id].includes(stroke)) {
          dict[id].push(stroke);
        }
      });
    });

    if (hasActiveVoice) {
      dict.voice = ['P', 'C', '_', '0'];
    }
    return dict;
  }, [tracks, forcedStrokes, lang, isLeftHanded]);
}
