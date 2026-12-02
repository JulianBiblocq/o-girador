/**
 * SectionSquadToolbar.tsx — Effectif `[ - ×N + ]`, remise à ×1, dispositions rapides et, sur mobile (< 768 px),
 * commutateur compact `[ Curseurs | La Place 140° ]` (< 100 lignes).
 */
import React from 'react';
import { Compass, Minus, Plus, RotateCcw, Sliders } from 'lucide-react';
import type { SectionStageLayoutPreset } from '../../../utils/sectionStagePresets';

export type SquadModalTab = 'mixer' | 'cone';

interface SectionSquadToolbarProps {
  count: number;
  maxPlayers: number;
  isFr: boolean;
  showReset: boolean;
  isDesktop: boolean;
  tab: SquadModalTab;
  onTabChange: (tab: SquadModalTab) => void;
  onCountDelta: (delta: number) => void;
  onPreset: (preset: SectionStageLayoutPreset) => void;
  onReset: () => void;
}

const btn = 'cordel-border-sm flex items-center justify-center font-bold bg-[var(--cordel-surface)] text-[var(--cordel-text)] cursor-pointer';
const presetCls = 'px-1.5 py-1 cordel-border-sm bg-[var(--cordel-surface)] text-[var(--cordel-text)] hover:bg-[var(--cordel-wood)] hover:text-[var(--cordel-on-accent)] text-[9px] font-bold uppercase cursor-pointer truncate';
const tabCls = (on: boolean) => `h-6 px-2 flex items-center gap-1 text-[9px] font-bold cursor-pointer ${on ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)]' : 'bg-[var(--cordel-surface)] text-[var(--cordel-text)]'}`;

export const SectionSquadToolbar: React.FC<SectionSquadToolbarProps> = ({
  count, maxPlayers, isFr, showReset, isDesktop, tab, onTabChange, onCountDelta, onPreset, onReset,
}) => (
  <>
    <div className="flex items-center justify-between gap-1.5">
      <div className="flex items-center gap-1">
        <button type="button" data-testid="section-count-dec" disabled={count <= 1} onClick={() => onCountDelta(-1)} className={`w-6 h-6 disabled:opacity-35 ${btn}`}><Minus size={11} /></button>
        <span data-testid="section-count-value" className="min-w-[34px] text-center font-mono text-xs font-black px-1.5 py-0.5 bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)]">×{count}</span>
        <button type="button" data-testid="section-count-inc" disabled={count >= maxPlayers} onClick={() => onCountDelta(1)} className={`w-6 h-6 disabled:opacity-35 ${btn}`}><Plus size={11} /></button>
      </div>
      {showReset && (
        <button type="button" data-testid="section-reset-solo" onClick={onReset} title={isFr ? 'Réinitialiser solo' : 'Redefinir solo'} className={`h-6 px-1.5 gap-0.5 text-[9px] ${btn}`}>
          <RotateCcw size={10} /><span>×1</span>
        </button>
      )}
    </div>

    {!isDesktop && (
      <div data-testid="section-squad-mobile-switch" className="flex items-stretch border-2 border-[var(--cordel-border-strong)] self-stretch">
        <button type="button" onClick={() => onTabChange('mixer')} className={`flex-1 justify-center ${tabCls(tab === 'mixer')}`}>
          <Sliders size={10} /><span>{isFr ? 'Curseurs' : 'Controles'}</span>
        </button>
        <button type="button" onClick={() => onTabChange('cone')} className={`flex-1 justify-center border-l-2 border-[var(--cordel-border-strong)] ${tabCls(tab === 'cone')}`}>
          <Compass size={10} /><span>{isFr ? 'La Place 140°' : 'A Praça 140°'}</span>
        </button>
      </div>
    )}

    <div className="grid grid-cols-3 gap-1">
      <button type="button" data-testid="section-preset-arc" onClick={() => onPreset('arc')} className={presetCls}>{isFr ? 'En arc' : 'Em arco'}</button>
      <button type="button" data-testid="section-preset-column" onClick={() => onPreset('column')} className={presetCls}>{isFr ? 'En colonne' : 'Em coluna'}</button>
      <button type="button" data-testid="section-preset-quincunx" onClick={() => onPreset('quincunx')} className={presetCls}>{isFr ? 'Quinconce rue' : 'Quincôncio'}</button>
    </div>
  </>
);
