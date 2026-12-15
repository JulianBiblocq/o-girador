import React from 'react';
import { CONFIG_AGBE_LAB, updateAgbeLabConfig } from '../../audio/animations/agbeKeyframes';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { getAoVivoShakersStrings } from './aoVivoShakersI18n';

export type AgbeLabTabId = 'pendulum' | 'salto_volta' | 'kinematics';

const S: React.FC<{
  label: string; val: string; min: number; max: number; step: number; v: number; cb: (n: number) => void;
}> = ({ label, val, min, max, step, v, cb }) => (
  <label className="block space-y-0.5">
    <div className="flex justify-between text-[10px] font-bold">
      <span>{label}</span>
      <span>{val}</span>
    </div>
    <input
      type="range" min={min} max={max} step={step} value={v}
      onChange={(e) => cb(Number(e.target.value))}
      className="w-full h-1.5 accent-[var(--cordel-accent)] cursor-pointer"
    />
  </label>
);

export const AoVivoAgbeLabSliders: React.FC<{ activeTab: AgbeLabTabId; onFocusStroke?: (s: string) => void }> = ({ activeTab, onFocusStroke }) => {
  const lang = useSequencerStore((s) => s.lang);
  const lb = getAoVivoShakersStrings(lang);
  const c = CONFIG_AGBE_LAB;
  const upd = (patch: Partial<typeof c>, st?: string) => {
    updateAgbeLabConfig(patch);
    if (st && onFocusStroke) onFocusStroke(st);
  };

  if (activeTab === 'pendulum') {
    return (
      <div className="space-y-1.5 pt-0.5 md:max-h-[245px] md:overflow-y-auto pr-1">
        <div className="grid grid-cols-2 gap-2">
          <S label={lb.agbePivotY} val={`${c.pivotYPercent}%`} min={0} max={50} step={1} v={c.pivotYPercent} cb={(n) => upd({ pivotYPercent: n }, 'D')} />
          <S label={lb.agbeBeadInertia} val={`${c.beadInertiaPx}px`} min={0} max={20} step={1} v={c.beadInertiaPx} cb={(n) => upd({ beadInertiaPx: n })} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <S label={lb.agbeStrongX} val={`${c.strongTranslateX}px`} min={10} max={160} step={2} v={c.strongTranslateX} cb={(n) => upd({ strongTranslateX: n }, 'D')} />
          <S label={lb.agbeStrongRot} val={`${c.strongRotateZ}°`} min={0} max={45} step={1} v={c.strongRotateZ} cb={(n) => upd({ strongRotateZ: n }, 'D')} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <S label={lb.agbeWeakX} val={`${c.weakTranslateX}px`} min={4} max={100} step={2} v={c.weakTranslateX} cb={(n) => upd({ weakTranslateX: n }, 'd')} />
          <S label={lb.agbeWeakRot} val={`${c.weakRotateZ}°`} min={0} max={25} step={1} v={c.weakRotateZ} cb={(n) => upd({ weakRotateZ: n }, 'd')} />
        </div>
      </div>
    );
  }

  if (activeTab === 'salto_volta') {
    return (
      <div className="space-y-1.5 pt-0.5 md:max-h-[245px] md:overflow-y-auto pr-1">
        <div className="grid grid-cols-2 gap-2">
          <S label={lb.agbeSaltoY} val={`${c.saltoJumpY}px`} min={-120} max={80} step={2} v={c.saltoJumpY} cb={(n) => upd({ saltoJumpY: n }, 'S')} />
          <S label={lb.agbeSaltoSquash} val={c.saltoSquash.toFixed(2)} min={0.75} max={1.35} step={0.01} v={c.saltoSquash} cb={(n) => upd({ saltoSquash: n }, 'S')} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <S label={lb.agbeVoltaY} val={`${c.voltaDropY > 0 ? '+' : ''}${c.voltaDropY}px`} min={-60} max={140} step={2} v={c.voltaDropY} cb={(n) => upd({ voltaDropY: n }, 'V')} />
          <S label={lb.agbeVoltaSquash} val={c.voltaSquash.toFixed(2)} min={0.75} max={1.45} step={0.01} v={c.voltaSquash} cb={(n) => upd({ voltaSquash: n }, 'V')} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <S label={lb.agbeVoltaRot} val={`${c.voltaRotationDeg}°`} min={0} max={45} step={1} v={c.voltaRotationDeg} cb={(n) => upd({ voltaRotationDeg: n }, 'V')} />
          <S label={lb.agbeVoltaZ} val={c.voltaScaleZ.toFixed(2)} min={0.8} max={1.45} step={0.02} v={c.voltaScaleZ} cb={(n) => upd({ voltaScaleZ: n }, 'V')} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5 pt-0.5 md:max-h-[245px] md:overflow-y-auto pr-1">
      <div className="grid grid-cols-2 gap-2">
        <S label={lb.attackSpeed} val={`${Math.round(c.attackOffset * 100)}%`} min={0.08} max={0.4} step={0.01} v={c.attackOffset} cb={(n) => upd({ attackOffset: n })} />
        <S label={lb.agbePendulumDur} val={`${c.pendulumDurationMs}ms`} min={100} max={450} step={10} v={c.pendulumDurationMs} cb={(n) => upd({ pendulumDurationMs: n })} />
      </div>
      <S label={lb.agbeNextAntic} val={`${Math.round(c.nextAnticipationRatio * 100)}%`} min={0} max={1} step={0.05} v={c.nextAnticipationRatio} cb={(n) => upd({ nextAnticipationRatio: n })} />
      <div className="grid grid-cols-2 gap-2">
        <S label={lb.barulhoAmp} val={`${c.barulhoJitterPx}px`} min={1} max={30} step={1} v={c.barulhoJitterPx} cb={(n) => upd({ barulhoJitterPx: n }, 'B')} />
        <S label={lb.barulhoFreq} val={`${c.barulhoFreq}`} min={2} max={10} step={1} v={c.barulhoFreq} cb={(n) => upd({ barulhoFreq: n })} />
      </div>
    </div>
  );
};
