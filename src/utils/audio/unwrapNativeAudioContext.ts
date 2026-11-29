/**
 * unwrapNativeAudioContext.ts — Déballage sans cycle du vrai `window.AudioContext` / `AudioNode` natif
 * sous `standardized-audio-context` + détection du profil matériel Audio Mobile (< 55 L).
 */

export function unwrapNativeAudioContext(ctx: unknown): AudioContext | null {
  let curr: any = ctx;
  const hasWin = typeof window !== 'undefined';
  const NativeCtx = hasWin ? (window.AudioContext || (window as any).webkitAudioContext) : null;
  for (let i = 0; i < 6 && curr; i++) {
    if (hasWin && NativeCtx && window.BaseAudioContext) {
      if (curr instanceof window.BaseAudioContext && curr.constructor === NativeCtx) return curr as AudioContext;
    } else if (!hasWin && curr && typeof curr.createGain === 'function' && !curr._nativeAudioContext && !curr._nativeContext) {
      return curr as AudioContext;
    }
    curr = curr._nativeAudioContext || curr._nativeContext || curr.rawContext || curr.context || null;
  }
  return null;
}

export function unwrapNativeAudioNode(target: unknown): AudioNode | null {
  let curr: any = target;
  const hasWinNode = typeof window !== 'undefined' && typeof window.AudioNode !== 'undefined';
  for (let i = 0; i < 10 && curr; i++) {
    if (hasWinNode ? curr instanceof window.AudioNode : (typeof curr.connect === 'function' && !curr._nativeAudioNode && !curr._gainNode && !curr.input)) {
      return curr as AudioNode;
    }
    curr = curr._nativeAudioNode || curr._nativeGainNode || curr._nativeBiquadFilterNode || curr._nativeAudioDestinationNode || curr._nativeNode
      || curr._gainNode || (curr.input && curr.input !== curr ? curr.input : null) || (curr.output && curr.output !== curr ? curr.output : null);
  }
  return null;
}

export function isMobileOrTouchAudioDevice(): boolean {
  if (typeof window === 'undefined' && typeof navigator === 'undefined') return false;
  if (typeof navigator !== 'undefined') {
    if ((navigator.maxTouchPoints ?? 0) > 0) return true;
    if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')) return true;
  }
  try { return Boolean(typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches); } catch { return false; }
}

export function isNarrowMobileViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth < 1024;
}
