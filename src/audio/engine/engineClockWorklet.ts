/**
 * O Girador - AudioWorklet & Fallback Timer Initializer (< 95 L)
 */

export interface WorkletClockHandle {
  clockNode: AudioWorkletNode | null;
  fallbackTimerId: number | null;
  hasWorkletTicked: boolean;
  ensureWorkletReady: () => Promise<boolean>;
}

export function createEngineClock(
  audioContext: AudioContext,
  lookaheadInterval: number,
  onTick: () => void
): WorkletClockHandle {
  const handle: WorkletClockHandle = {
    clockNode: null,
    fallbackTimerId: null,
    hasWorkletTicked: false,
    ensureWorkletReady: () => Promise.resolve(false),
  };

  const initFallback = () => {
    if (handle.hasWorkletTicked || handle.clockNode !== null || handle.fallbackTimerId !== null) return;
    handle.fallbackTimerId = globalThis.setInterval(onTick, lookaheadInterval) as unknown as number;
  };

  const nativeCtx = (audioContext as any)._nativeAudioContext || (audioContext as any)._nativeContext || (audioContext as any).rawContext || audioContext;
  const isSecure = typeof window !== 'undefined' ? (window.isSecureContext !== false) : true;

  if (!isSecure || typeof nativeCtx?.audioWorklet?.addModule !== 'function') {
    initFallback();
    return handle;
  }

  let workletPromise: Promise<boolean> | null = null;

  const startWorklet = (): Promise<boolean> => {
    if (handle.clockNode || handle.hasWorkletTicked) return Promise.resolve(true);
    if (workletPromise) return workletPromise;

    // @ts-ignore
    const baseUrl = import.meta.env.BASE_URL || '/';
    const cleanBase = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
    workletPromise = Promise.resolve(nativeCtx.audioWorklet.addModule(`${cleanBase}clock.worklet.js`))
      .then(() => {
        if (handle.clockNode) {
          try { handle.clockNode.port.onmessage = null; handle.clockNode.disconnect(); } catch (_) {}
          handle.clockNode = null;
        }
        const node = new AudioWorkletNode(nativeCtx, 'clock-processor');
        node.port.onmessage = () => {
          if (handle.fallbackTimerId !== null) {
            globalThis.clearInterval(handle.fallbackTimerId);
            handle.fallbackTimerId = null;
          }
          handle.hasWorkletTicked = true;
          onTick();
        };
        node.connect(nativeCtx.destination);
        handle.clockNode = node;
        return true;
      })
      .catch(() => {
        workletPromise = null;
        initFallback();
        return false;
      });
    return workletPromise;
  };

  handle.ensureWorkletReady = startWorklet;

  if (nativeCtx.state === 'running') {
    void startWorklet();
  } else {
    initFallback();
    const onStateChange = () => {
      if (nativeCtx.state === 'running') {
        nativeCtx.removeEventListener?.('statechange', onStateChange);
        if (!handle.clockNode && !handle.hasWorkletTicked) void startWorklet();
      }
    };
    nativeCtx.addEventListener?.('statechange', onStateChange);
  }

  return handle;
}
