// @ts-ignore
import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getMaxSectionPlayers, isSectionEnsembleEligible } from '../../../../constants/sectionEnsembleLimits';
import { useWizardStore } from '../../../../stores/useWizardStore';
import { buildSectionPresetLayout, resizeSectionPlayers } from '../../../../utils/sectionStagePresets';
import { consolidateWizardPlacedTracks } from '../../../wizard/wizardTrackConsolidator';
import { buildPlacedFromFormation, computeSmartSinglePlacement, WIZARD_EXPRESS_FORMATIONS } from '../../../wizard/wizardFormations';
import { serializeMasterRadarTicks } from '../../master/MasterPanRadarStrip';
import { GlobalStageConeCanvas } from '../GlobalStageConeCanvas';
import { buildGlobalStagePawns, isApitoTrack, isVocalStageTrack, resolveStageVocalState } from '../globalStagePawnModel';

describe('La Place (140°) & Assistant — Exclusion Apito + Voix & ancrages fixes MESTRE · PUXADOR / CORO', () => {
  it('exclut apito, puxador, coro et toada des pions mobiles du cône 140° et des ticks du radar Master', () => {
    const tracks: any[] = [
      { id: 101, instrumentIdx: 3, customName: 'Caixa', panVal: -25, volumeVal: 75 },
      { id: 109, instrumentIdx: 9, customName: 'Apito Mestre', panVal: 0, volumeVal: 75, sectionPlayers: [{ id: 'ap_1', x: 35, y: 55, panVal: -30 }] },
      { id: 900, instrumentIdx: 12, customName: 'Toada', isBusFolder: true, isToadaBus: true },
      { id: 110, instrumentIdx: 10, customName: 'Puxador', busId: '900', panVal: -10, volumeVal: 75 },
      { id: 111, instrumentIdx: 11, customName: 'Coro', busId: '900', panVal: 15, volumeVal: 75 },
    ];

    expect(isApitoTrack(tracks[1])).toBe(true);
    expect(isVocalStageTrack(tracks[2])).toBe(true);
    expect(isVocalStageTrack(tracks[3])).toBe(true);
    expect(isVocalStageTrack(tracks[4])).toBe(true);
    expect(isVocalStageTrack(tracks[0])).toBe(false);

    const pawns = buildGlobalStagePawns(tracks, {}, 640, 400, (id) => id);
    expect(pawns.map((p) => p.trackId)).toEqual([101]);

    const radarKey = serializeMasterRadarTicks(tracks);
    expect(radarKey).toBe('101:-25');
  });

  it('résout hasPuxador/hasCoro et leur audibilité (mute piste, mute bus Toada, Solo exclusif) + rendu SVG', () => {
    const baseTracks: any[] = [
      { id: 101, instrumentIdx: 3, customName: 'Caixa', isMute: false, isSolo: false },
      { id: 900, instrumentIdx: 12, customName: 'Toada', isBusFolder: true, isToadaBus: true, isMute: false, isSolo: false },
      { id: 110, instrumentIdx: 10, customName: 'Puxador', busId: '900', isMute: false, isSolo: false },
      { id: 111, instrumentIdx: 11, customName: 'Coro', busId: '900', isMute: false, isSolo: false },
    ];

    expect(resolveStageVocalState([baseTracks[0]])).toEqual({
      hasPuxador: false, isPuxadorAudible: false, hasCoro: false, isCoroAudible: false,
    });
    expect(resolveStageVocalState(baseTracks)).toEqual({
      hasPuxador: true, isPuxadorAudible: true, hasCoro: true, isCoroAudible: true,
    });

    const coroMuted = baseTracks.map((t) => (t.id === 111 ? { ...t, isMute: true } : t));
    expect(resolveStageVocalState(coroMuted)).toEqual({
      hasPuxador: true, isPuxadorAudible: true, hasCoro: true, isCoroAudible: false,
    });

    const busMuted = baseTracks.map((t) => (t.id === 900 ? { ...t, isMute: true } : t));
    expect(resolveStageVocalState(busMuted)).toEqual({
      hasPuxador: true, isPuxadorAudible: false, hasCoro: true, isCoroAudible: false,
    });

    const caixaSoloOnly = baseTracks.map((t) => (t.id === 101 ? { ...t, isSolo: true } : t));
    expect(resolveStageVocalState(caixaSoloOnly)).toEqual({
      hasPuxador: true, isPuxadorAudible: false, hasCoro: true, isCoroAudible: false,
    });

    const htmlNoVocals = renderToStaticMarkup(
      React.createElement(GlobalStageConeCanvas, { pawns: [], widthPx: 600, heightPx: 360, isFr: true, onDragStart: () => {}, onUpdatePawnMix: () => {} })
    );
    expect(htmlNoVocals).toContain('MESTRE');
    expect(htmlNoVocals).not.toContain('PUXADOR');
    expect(htmlNoVocals).not.toContain('stage-cone-vocal-flanks');

    const htmlMutedVocals = renderToStaticMarkup(
      React.createElement(GlobalStageConeCanvas, {
        pawns: [], widthPx: 600, heightPx: 360, isFr: false,
        vocalState: { hasPuxador: true, isPuxadorAudible: false, hasCoro: true, isCoroAudible: false },
        onDragStart: () => {}, onUpdatePawnMix: () => {},
      })
    );
    expect(htmlMutedVocals).toContain('· PUXADOR');
    expect(htmlMutedVocals).toContain('opacity-40');
    expect(htmlMutedVocals).toContain('stage-cone-vocal-flanks');
    expect(htmlMutedVocals).toContain('opacity-25');

    const flanksSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/mixer/spatial/StageConeVocalFlanks.tsx'), 'utf8');
    expect(flanksSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('verrouille l’éligibilité d’escouade et l’ancrage Assistant pour apito et rôles vocaux', () => {
    for (const role of ['apito', 'puxador', 'coro', 'toada']) {
      expect(getMaxSectionPlayers(role)).toBe(1);
      expect(isSectionEnsembleEligible(role)).toBe(false);
    }
    expect(resizeSectionPlayers([{ id: 'ap1', x: 40, y: 60 }], 3, 'apito')).toBeUndefined();
    expect(buildSectionPresetLayout('arc', 3, 'apito')).toEqual([{ id: 'apito_p1', x: 50, y: 100, panVal: 0, detuneCents: 0 }]);

    for (const formation of WIZARD_EXPRESS_FORMATIONS) {
      expect(buildPlacedFromFormation(formation).some((p) => ['apito', 'puxador', 'coro', 'toada'].includes(p.instrumentType))).toBe(false);
    }
    expect(computeSmartSinglePlacement('apito', [])).toEqual({ x: 50, y: 100 });

    useWizardStore.getState().resetWizard();
    useWizardStore.getState().addPlacedInstrument('apito', 32, 48);
    useWizardStore.getState().addPlacedInstrument('puxador', 40, 50);
    expect(useWizardStore.getState().hasApito).toBe(true);
    expect(useWizardStore.getState().hasToada).toBe(true);
    expect(useWizardStore.getState().placedInstruments).toHaveLength(0);

    useWizardStore.getState().setPlacedInstruments([
      { id: 'cx1', instrumentType: 'caixa', x: 40, y: 56 },
      { id: 'legacy_ap', instrumentType: 'apito', x: 25, y: 40 },
      { id: 'legacy_coro', instrumentType: 'coro', x: 75, y: 40 },
    ]);
    expect(useWizardStore.getState().placedInstruments.map((i) => i.instrumentType)).toEqual(['caixa']);

    const generated = consolidateWizardPlacedTracks({
      placedInstruments: useWizardStore.getState().placedInstruments,
      hasApito: true,
      resolveLabel: (id) => id,
      resolveSwing: () => 100,
      buildPatterns: () => [{ id: 1, name: 'Base', steps: 16, activeSteps: Array(16).fill(0), lyrics: [], notes: [], measureAssignments: [true] }],
      selectedBalancoId: 'maracatu-trad',
      instrumentTunings: {},
      instrumentDecays: {},
    });
    const apitoTrack = generated.find((tr) => tr.instrumentIdx === 9)!;
    expect(apitoTrack.panVal).toBe(0);
    expect(apitoTrack.sectionPlayers).toBeUndefined();
    useWizardStore.getState().resetWizard();
  });
});
