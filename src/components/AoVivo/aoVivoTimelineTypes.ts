/**
 * aoVivoTimelineTypes.ts — Structures de données du moteur analytique `Ao Vivo` (< 110 L).
 */
import { CompiledCurve } from '../../audio/animations/aoVivoCurveSampler';
import { GongueDynamicState } from '../../audio/animations/gongueStickConfig';
import { AoVivoResolvedFamily } from './resolveAoVivoFamily';

export interface AoVivoCurveStickEvent {
  kind: 'curve';
  startSec: number;
  hitSec: number;
  endSec: number;
  mainCurve: CompiledCurve;
  holdTransform: string;
  shadowCurve?: CompiledCurve;
  holdShadowTransform?: string;
  holdShadowOpacity?: string;
  tipCurve?: CompiledCurve;
  holdTipTransform?: string;
  fingerCurves?: CompiledCurve[];
  isTimbalSlap?: boolean;
}

export interface AoVivoRollStickEvent {
  kind: 'roll';
  startSec: number;
  hitSec: number;
  rollOriginSec: number;
  rollEndSec: number;
  endSec: number;
  cycleSec: number;
  approachCurve?: CompiledCurve;
  loopCurve: CompiledCurve;
  releaseCurve?: CompiledCurve;
  holdTransform: string;
  shadowContactTransform?: string;
  shadowContactOpacity?: string;
  holdShadowTransform?: string;
  holdShadowOpacity?: string;
}

export type AoVivoChannelEvent = AoVivoCurveStickEvent | AoVivoRollStickEvent;

export interface AoVivoStickChannel {
  restTransform: string;
  shadowRestTransform?: string;
  shadowRestOpacity?: string;
  tipRestTransform?: string;
  pivotOrigin?: string;
  events: AoVivoChannelEvent[];
}

export interface AoVivoGongueCurveEvent {
  kind: 'curve';
  startSec: number;
  strikeMs: number;
  holdMs: number;
  retMs: number;
  endSec: number;
  isAbafadoX: boolean;
  startPose: GongueDynamicState;
  impPose: GongueDynamicState;
  rebPose: GongueDynamicState;
  endPose: GongueDynamicState;
}

export interface AoVivoGongueRollEvent {
  kind: 'roll';
  startSec: number;
  hitSec: number;
  rollOriginSec: number;
  rollEndSec: number;
  endSec: number;
  cycleSec: number;
  amp: number;
  startPose: GongueDynamicState;
  impPose: GongueDynamicState;
  altPose: GongueDynamicState;
  endPose: GongueDynamicState;
}

export type AoVivoGongueEvent = AoVivoGongueCurveEvent | AoVivoGongueRollEvent;

export interface AoVivoShockEvent {
  hitSec: number;
  isRoll: boolean;
  isRimshot: boolean;
}

export interface AoVivoTrackTimeline {
  family: AoVivoResolvedFamily;
  isLeftHanded: boolean;
  leftStick?: AoVivoStickChannel;
  rightStick?: AoVivoStickChannel;
  singleNode?: AoVivoStickChannel;
  gongue?: { restPose: GongueDynamicState; events: AoVivoGongueEvent[] };
  shockwaves: AoVivoShockEvent[];
  maxEndSec: number;
}

export interface AoVivoDomRefs {
  leftStickEl: SVGSVGElement | null;
  rightStickEl: SVGSVGElement | null;
  mineiroStickEl: SVGSVGElement | null;
  agbeWholeEl: SVGGElement | null;
  gongueStickEl: SVGSVGElement | null;
  haloEl: HTMLDivElement | null;
  geometry: { targetX: number; targetY: number; width: number; height: number };
}

export interface AoVivoDomWriteCache {
  leftEl?: Element | null; rightEl?: Element | null; singleEl?: Element | null;
  leftTr: string; leftShTr: string; leftShOp: string; leftTipTr: string; leftSlap: boolean | null; leftFingers: string[];
  rightTr: string; rightShTr: string; rightShOp: string; rightTipTr: string; rightSlap: boolean | null; rightFingers: string[];
  singleTr: string; singlePivot: string; gongueKey: string;
  haloPos: string; pTr: string; pOp: string; sTr: string; sOp: string; shockActive: boolean;
}

export function createAoVivoDomWriteCache(): AoVivoDomWriteCache {
  return {
    leftEl: null, rightEl: null, singleEl: null,
    leftTr: '', leftShTr: '', leftShOp: '', leftTipTr: '', leftSlap: null, leftFingers: ['', '', '', ''],
    rightTr: '', rightShTr: '', rightShOp: '', rightTipTr: '', rightSlap: null, rightFingers: ['', '', '', ''],
    singleTr: '', singlePivot: '', gongueKey: '',
    haloPos: '', pTr: '', pOp: '', sTr: '', sOp: '', shockActive: false,
  };
}
