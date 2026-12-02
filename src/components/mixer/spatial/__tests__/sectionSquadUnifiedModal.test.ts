// @ts-ignore
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { stagePointPxToMixParams } from '../../../../utils/stagePlaceBidirectionalMath';
import { SectionSquadGlobalPanBar } from '../SectionSquadGlobalPanBar';
import { SectionSquadPlayerStrip } from '../SectionSquadPlayerStrip';
import { SectionSquadToolbar } from '../SectionSquadToolbar';
import { StagePolarGridSvg } from '../StagePolarGridSvg';
import {
  applyStagePointToPlayer, computeSquadOutputPan, formatSquadOffset, formatSquadOutput, isSquadPanAtCeiling, squadPlayerStagePoint,
} from '../sectionSquadStageMath';
import { buildSquadBackdropKey, parseSquadBackdropKey } from '../squadStageBackdrop';

const noop = () => {};
const player = (panVal: number, volumeVal = 75) => ({ id: 'p', x: 50, y: 60, panVal, volumeVal, detuneCents: 0 });
const SRC = ['SectionSquadMiniMixerModal', 'SectionStageConeCanvas', 'SectionSquadGlobalPanBar', 'SectionSquadPlayerStrip', 'SectionSquadToolbar', 'SectionStagePawn', 'SectionStageBackdropPawns', 'StagePolarGridSvg'];
const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Mini-Mixeur de Pupitre unifié — Axe + Écart -> Sortie, cône embarqué, Fenêtre Satellite', () => {
  it('combine Axe (Pan Tranche) + Écart individuel avec plafond ±100 (exemple E80 / -30 / +30)', () => {
    expect(computeSquadOutputPan(player(-30), -80)).toBe(-100);
    expect(computeSquadOutputPan(player(30), -80)).toBe(-50);
    expect(isSquadPanAtCeiling(player(-30), -80)).toBe(true);
    expect(isSquadPanAtCeiling(player(30), -80)).toBe(false);
    expect(formatSquadOffset(20)).toBe('+20');
    expect(formatSquadOffset(-30)).toBe('-30');
    expect(formatSquadOutput(player(20), 25, 'fr')).toBe('D45');
    expect(formatSquadOutput(player(-45), 0, 'fr')).toBe('G45');
    expect(formatSquadOutput(player(-45), 0, 'pt')).toBe('E45');
  });

  it('assure la bijection cône 140° <-> (Écart, trim) sans toucher à l’Axe de la tranche', () => {
    const W = 356, H = 200;
    for (const [own, vol, trackPan] of [[-30, 75, -20], [0, 60, 15], [35, 85, 0]] as const) {
      const p = player(own, vol);
      const pt = squadPlayerStagePoint(p, trackPan, 75, W, H);
      const back = stagePointPxToMixParams(pt.pxX, pt.pxY, W, H);
      const next = applyStagePointToPlayer(p, trackPan, 75, back.panVal, back.faderDb);
      expect(Math.abs((next.panVal ?? 0) - own)).toBeLessThanOrEqual(1);
      expect(Math.abs(computeSquadOutputPan(next, trackPan) - computeSquadOutputPan(p, trackPan))).toBeLessThanOrEqual(1);
    }
  });

  it('filigrane des autres pupitres : clé primitive stable, sans la piste active ni les pistes muettes', () => {
    const tracks: any[] = [
      { id: 1, instrumentIdx: 3, panVal: -30, volumeVal: 75 },
      { id: 2, instrumentIdx: 5, panVal: 40, volumeVal: 75 },
      { id: 3, instrumentIdx: 7, panVal: 10, volumeVal: 75, isMute: true },
    ];
    const key = buildSquadBackdropKey(tracks, 1, {});
    expect(Object.is(key, buildSquadBackdropKey(tracks, 1, {}))).toBe(true);
    const parsed = parseSquadBackdropKey(key, 356, 200);
    expect(parsed.map((p) => p.id)).toEqual(['2']);
    expect(parseSquadBackdropKey('', 356, 200)).toEqual([]);
  });

  it('rend Écart -> Sortie et alerte douce de plafond (G100 en FR, E100 en BR)', () => {
    const mk = (isFr: boolean, trackPanVal: number) => renderToStaticMarkup(
      React.createElement(SectionSquadPlayerStrip, { player: player(-30), playerIdx: 0, trackPanVal, isEcoMuted: false, isFr, onAudioDragVol: noop, onCommitVol: noop, onCommitPan: noop })
    );
    const fr = mk(true, -80), pt = mk(false, -80), calm = mk(true, 0);
    expect(fr).toContain('squad-strip-ceiling-1');
    expect(fr).toContain('Écart');
    expect(fr).toContain('G100');
    expect(pt).toContain('Desvio');
    expect(pt).toContain('E100');
    expect(calm).not.toContain('squad-strip-ceiling-1');
    expect(calm).toContain('G30');
  });

  it('rend la barre Bascule Globale (Centrer / Centralizar, verrou d’automation) et le commutateur mobile', () => {
    const bar = (isFr: boolean, isLocked: boolean) => renderToStaticMarkup(React.createElement(SectionSquadGlobalPanBar, { trackId: 1, panVal: -45, isFr, isLocked }));
    expect(bar(true, false)).toContain('Centrer (C)');
    expect(bar(true, false)).toContain('Bascule Globale du Pupitre (Pan Tranche)');
    expect(bar(false, false)).toContain('Centralizar (C)');
    expect(bar(true, true)).toContain('disabled');
    expect(bar(true, true)).toContain('Automation de Pan active');
    const tb = (isFr: boolean, isDesktop: boolean) => renderToStaticMarkup(React.createElement(SectionSquadToolbar, { count: 3, maxPlayers: 4, isFr, showReset: true, isDesktop, tab: 'mixer', onTabChange: noop, onCountDelta: noop, onPreset: noop, onReset: noop }));
    expect(tb(true, false)).toContain('section-squad-mobile-switch');
    expect(tb(true, false)).toContain('La Place 140°');
    expect(tb(false, false)).toContain('A Praça 140°');
    expect(tb(true, true)).not.toContain('section-squad-mobile-switch');
  });

  it('trace le rayon d’Axe du pupitre sur le fond polaire partagé (Axe G45 / Eixo E45)', () => {
    const svg = (lang: string) => renderToStaticMarkup(React.createElement('svg', null, React.createElement(StagePolarGridSvg, { widthPx: 356, heightPx: 200, lang, compact: true, sectionAxisPanVal: -45 })));
    expect(svg('fr')).toContain('data-axis-pan="-45"');
    expect(svg('fr')).toContain('Axe G45');
    expect(svg('pt')).toContain('Eixo E45');
    expect(renderToStaticMarkup(React.createElement('svg', null, React.createElement(StagePolarGridSvg, { widthPx: 356, heightPx: 200, lang: 'fr' })))).not.toContain('stage-section-axis');
  });

  it('garantit jetons var(--cordel-*), 0 emoji, fenêtre hôte (Satellite) et 0 RAF / resize global', () => {
    const files = SRC.map((n) => [n, read(`src/components/mixer/spatial/${n}.tsx`)] as const);
    for (const [name, src] of files) {
      expect(src, `Hex en dur dans ${name}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(/[\u{1D100}-\u{1D1FF}\p{Extended_Pictographic}]/u.test(src), `Emoji dans ${name}`).toBe(false);
      expect(src, `window global dans ${name}`).not.toMatch(/(?<![.\w])(?:requestAnimationFrame|cancelAnimationFrame)\(|window\.(?:innerWidth|innerHeight|addEventListener)/);
    }
    const modal = read('src/components/mixer/spatial/SectionSquadMiniMixerModal.tsx');
    expect(modal).toContain('usePortalRoot');
    expect(modal).toContain('useHostViewport');
    expect(modal).toContain('useHostElementSize');
    expect(read('src/hooks/useHostElementSize.ts')).toContain('ownerDocument');
    expect(read('src/components/mixer/spatial/useSquadStageDrag.ts')).toContain('hostWin.requestAnimationFrame');
    expect(read('src/components/mixer/spatial/SectionSquadGlobalPanBar.tsx')).toContain('hostWin.requestAnimationFrame');
  });
});
