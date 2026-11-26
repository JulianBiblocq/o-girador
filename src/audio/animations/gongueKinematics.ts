/**
 * gongueKinematics.ts — Exports purs de configuration, poses et lookahead Gonguê (< 25 L, `0` rAF séparé).
 */
import { findGongueLookahead, resolveGongueEndPose } from './gongueLookahead';
import { buildGonguePoseForStroke, lerpGongueState } from './gonguePoseBuilder';

export * from './gongueStickConfig';
export { buildGonguePoseForStroke, findGongueLookahead, lerpGongueState, resolveGongueEndPose };

export function stopGongueTwoNodeAnimation(): void {}
export function resetGonguePostureMemory(): void {}
