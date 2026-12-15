// @ts-ignore
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { TrackGroup } from '../../../types';
import { instrumentsConfig } from '../../../data';

vi.mock('zustand', async (importOriginal) => {
  const actual = (await importOriginal()) as any;
  return {
    ...actual,
    create: ((initializer: any) => {
      if (!initializer) return actual.create;
      const store = actual.create(initializer);
      const useLiveSnapshot = (selector?: any) => {
        const snapshot = store.getState();
        return selector ? selector(snapshot) : snapshot;
      };
      return Object.assign(useLiveSnapshot, store);
    }),
  };
});

vi.mock('../../../contexts/SequencerContext', () => ({
  useSequencer: () => ({
    confirmAsync: vi.fn().mockResolvedValue(true),
    alertAsync: vi.fn().mockResolvedValue(undefined),
  }),
}));

import { useSequencerStore } from '../../../stores/useSequencerStore';
import { useNomenclatureStore } from '../../../stores/useNomenclatureStore';
import { WorkspaceTrackCard } from '../WorkspaceTrackCard';
import { ChannelStripFxPan } from '../../mixer/channels/ChannelStripFxPan';
import { SectionSquadTriggerBadge } from '../../mixer/spatial/SectionSquadTriggerBadge';

function createEnsembleTrack(id: number, instrumentId: string, playerCount: number): TrackGroup {
  const instrumentIdx = instrumentsConfig.findIndex((inst) => inst.id === instrumentId);
  const sectionPlayers = Array.from({ length: playerCount }, (_, idx) => ({
    id: `p${idx + 1}`,
    x: 40 + idx * 5,
    y: 70,
    panVal: (idx - 1) * 15,
    volumeVal: 75,
    detuneCents: 0,
  }));

  return {
    id,
    instrumentIdx: instrumentIdx >= 0 ? instrumentIdx : 0,
    customName: instrumentsConfig[instrumentIdx >= 0 ? instrumentIdx : 0].name,
    isMute: false,
    isSolo: false,
    isHidden: false,
    volumeVal: 75,
    panVal: 0,
    selectedPatternId: id * 100,
    sectionPlayers,
    patterns: [
      {
        id: id * 100,
        name: 'Base',
        steps: 16,
        activeSteps: ['D', ...Array(15).fill(0)],
        lyrics: [],
        notes: [],
        measureAssignments: [true],
      },
    ],
  };
}

describe('Cartouche piste colonne gauche Roda vs Tranche Table de Mixage (×N)', () => {
  beforeEach(() => {
    const marcante4 = createEnsembleTrack(1, 'marcante', 4);
    const timbal3 = createEnsembleTrack(2, 'timbal', 3);
    const caixa1 = createEnsembleTrack(3, 'caixa', 1);

    useSequencerStore.setState({
      lang: 'fr',
      tracks: [marcante4, timbal3, caixa1],
      isPracticeMode: false,
      isFocusActive: false,
      focusTrackId: null,
      activeAoVivoTrackId: null,
      isLetraActive: false,
    });
  });

  it('n’affiche aucun badge visuel ×N dans le cartouche Roda tout en conservant le title complet', () => {
    const tracks = useSequencerStore.getState().tracks;
    const marcanteLabel = useNomenclatureStore.getState().getInstrumentLabel(tracks[0]);
    const timbalLabel = useNomenclatureStore.getState().getInstrumentLabel(tracks[1]);
    const caixaLabel = useNomenclatureStore.getState().getInstrumentLabel(tracks[2]);

    const marcanteHtml = renderToStaticMarkup(
      React.createElement(WorkspaceTrackCard, {
        track: tracks[0],
        index: 0,
        tracks,
        isPistasOpen: false,
        onOpenDetailEditor: vi.fn(),
      })
    );
    expect(marcanteHtml).toContain(`1. ${marcanteLabel}`);
    expect(marcanteHtml).toContain(`title="1. ${marcanteLabel} (×4)"`);
    expect(marcanteHtml.replace(/title="[^"]*"/g, '')).not.toContain('×4');

    const timbalHtml = renderToStaticMarkup(
      React.createElement(WorkspaceTrackCard, {
        track: tracks[1],
        index: 1,
        tracks,
        isPistasOpen: false,
        onOpenDetailEditor: vi.fn(),
      })
    );
    expect(timbalHtml).toContain(`2. ${timbalLabel}`);
    expect(timbalHtml).toContain(`title="2. ${timbalLabel} (×3)"`);
    expect(timbalHtml.replace(/title="[^"]*"/g, '')).not.toContain('×3');

    const soloCaixaHtml = renderToStaticMarkup(
      React.createElement(WorkspaceTrackCard, {
        track: tracks[2],
        index: 2,
        tracks,
        isPistasOpen: false,
        onOpenDetailEditor: vi.fn(),
      })
    );
    expect(soloCaixaHtml).toContain(`3. ${caixaLabel}`);
    expect(soloCaixaHtml).toContain(`title="3. ${caixaLabel}"`);
    expect(soloCaixaHtml.replace(/title="[^"]*"/g, '')).not.toContain('×1');
  });

  it('conserve le badge ×N visible sur la tranche de la Table de Mixage', () => {
    const tracks = useSequencerStore.getState().tracks;
    const mixerStripMarcante = renderToStaticMarkup(
      React.createElement(ChannelStripFxPan, {
        track: tracks[0],
        isRevActive: false,
        hasRevAuto: false,
        isPanActive: false,
        hasPanAuto: false,
        reverbGaugeRef: { current: null },
        reverbTextRef: { current: null },
        panKnobRef: { current: null },
      })
    );
    expect(mixerStripMarcante).toContain('data-testid="section-squad-badge-1"');
    expect(mixerStripMarcante).toContain('<span>×4</span>');

    const mixerBadgeTimbal = renderToStaticMarkup(
      React.createElement(SectionSquadTriggerBadge, { trackId: 2, compact: true })
    );
    expect(mixerBadgeTimbal).toContain('data-testid="section-squad-badge-2"');
    expect(mixerBadgeTimbal).toContain('<span>×3</span>');
  });
});
