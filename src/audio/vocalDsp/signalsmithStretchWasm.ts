/**
 * signalsmithStretchWasm.ts
 * Adaptateur studio `Signalsmith Stretch` (C++/WASM officiel v1.3.2, licence MIT) en Voie A :
 * - Pilote directement le binaire WASM embarqué (`64 Ko`) hors AudioWorklet, identique dans
 *   `vocalDsp.worker.ts`, le Bounce WAV hors-ligne (`offlineVocalElasticRenderer.ts`) et Vitest Node.
 * - Paramétrage vocal studio : `rate = 1.0`, `tonalityHz = 7000` (sifflantes/air préservés),
 *   `formantCompensation = true`, `formantBaseHz = 170` (évite la décroche du tracker `base = 0`
 *   de `signalsmith-stretch@1.3.2` sur voix baryton/nasales tout en préservant Puxador & Coro).
 * - Compensation exacte de latence (`inLat + outLat` + pré-padding `inLat`) garantissant
 *   `out.length === rawPcm.length` et `0.00 ms` de dérive sur `t1OffsetSec`.
 */

import { maybeYieldTimeSlice, nowPerfMs } from '../../utils/bounce/offlineProgressHelper';
import { throwIfBounceAborted } from '../../utils/bounceAbortController';

const SHORT_CIRCUIT_SEMITONES = 0.02;
const VOCAL_TONALITY_HZ = 7000;
const VOCAL_FORMANT_BASE_HZ = 170;
const STREAM_CHUNK_SAMPLES = 512;
const MAX_WASM_HEAP_BYTES = 2147483648;

interface SignalsmithWasmExports {
  e: WebAssembly.Memory;
  f: () => void; // __wasm_call_ctors
  h: (channels: number, bufferLength: number) => number; // _setBuffers
  k: () => number; // _inputLatency
  l: () => number; // _outputLatency
  m: () => void; // _reset
  n: (channels: number, sampleRate: number) => void; // _presetDefault
  r: (semitones: number, tonalityLimit: number) => void; // _setTransposeSemitones
  t: (formantSemitones: number, compensatePitch: number) => void; // _setFormantSemitones
  u: (baseFreqNormalized: number) => void; // _setFormantBase
  w: (inputSamples: number, outputSamples: number) => void; // _process
  y: (argc: number, argv: number) => number; // _main
}

interface SignalsmithWasmHandle {
  exports: SignalsmithWasmExports;
  memory: WebAssembly.Memory;
  configuredSr: number;
  inLat: number;
  outLat: number;
  inPtr: number;
  outPtr: number;
}

export interface SignalsmithVocalPitchOptions {
  isPolyphonic?: boolean;
  signal?: AbortSignal;
  yieldBudgetMs?: number;
}

let cachedHandle: SignalsmithWasmHandle | null = null;
let pendingInitPromise: Promise<SignalsmithWasmHandle> | null = null;

function decodeBase64ToBytes(base64: string): Uint8Array {
  const binaryStr = atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes;
}

async function loadSignalsmithWasmBytes(): Promise<Uint8Array> {
  try {
    const mod = await import('virtual:signalsmith-stretch-wasm-base64');
    if (typeof mod.default === 'string' && mod.default.length > 64) {
      return decodeBase64ToBytes(mod.default);
    }
  } catch {
    // Repli Node hors Vite (scripts tsx standalone)
  }

  const fsModuleName = 'node:fs';
  const pathModuleName = 'node:path';
  const fs = await import(/* @vite-ignore */ fsModuleName);
  const path = await import(/* @vite-ignore */ pathModuleName);
  const mjsPath = path.resolve(process.cwd(), 'node_modules/signalsmith-stretch/SignalsmithStretch.mjs');
  const source: string = fs.readFileSync(mjsPath, 'utf8');
  const match = source.match(/data:application\/octet-stream;base64,([A-Za-z0-9+/=]+)/);
  if (!match || !match[1]) {
    throw new Error('[signalsmithStretchWasm] Charge WASM base64 introuvable.');
  }
  return decodeBase64ToBytes(match[1]);
}

function fillRandomBytes(view: Uint8Array, seedRef: { value: number }): void {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const tmp = new Uint8Array(view.length);
    cryptoApi.getRandomValues(tmp);
    view.set(tmp);
    return;
  }
  for (let i = 0; i < view.length; i++) {
    seedRef.value = (Math.imul(seedRef.value, 1664525) + 1013904223) >>> 0;
    view[i] = (seedRef.value >>> 24) & 0xff;
  }
}

async function instantiateSignalsmithHandle(): Promise<SignalsmithWasmHandle> {
  const bytes = await loadSignalsmithWasmBytes();
  let memory!: WebAssembly.Memory;
  const seedRef = { value: 0x51a7c321 };

  const growWasmMemory = (requestedSize: number): number => {
    const oldSize = memory.buffer.byteLength;
    const req = requestedSize >>> 0;
    if (req > MAX_WASM_HEAP_BYTES) return 0;
    for (let cutDown = 1; cutDown <= 4; cutDown *= 2) {
      let overGrown = oldSize * (1 + 0.5 / cutDown);
      overGrown = Math.min(overGrown, req + 100663296);
      const newSize = Math.min(MAX_WASM_HEAP_BYTES, Math.ceil(Math.max(req, overGrown) / 65536) * 65536);
      const pages = ((newSize - oldSize + 65535) / 65536) | 0;
      try {
        memory.grow(pages);
        return 1;
      } catch {
        // Réessaie avec une croissance plus faible
      }
    }
    return 0;
  };

  const imports: WebAssembly.Imports = {
    a: {
      a: (ptr: number, size: number) => {
        fillRandomBytes(new Uint8Array(memory.buffer, ptr, size), seedRef);
        return 0;
      },
      b: (requestedSize: number) => growWasmMemory(requestedSize),
      c: (dest: number, src: number, num: number) => {
        new Uint8Array(memory.buffer).copyWithin(dest, src, src + num);
      },
      d: () => {
        throw new Error('[signalsmithStretchWasm] WASM abort');
      },
    },
  };

  const wasmBytesCopy = new Uint8Array(bytes.byteLength);
  wasmBytesCopy.set(bytes);
  const { instance } = await WebAssembly.instantiate(wasmBytesCopy.buffer, imports);
  const exports = instance.exports as unknown as SignalsmithWasmExports;
  memory = exports.e;
  exports.f();
  exports.y(0, 0);

  return {
    exports,
    memory,
    configuredSr: 0,
    inLat: 0,
    outLat: 0,
    inPtr: 0,
    outPtr: 0,
  };
}

export function isSignalsmithStretchReady(): boolean {
  return cachedHandle !== null;
}

export async function preloadSignalsmithStretchWasm(): Promise<void> {
  if (cachedHandle) return;
  if (!pendingInitPromise) {
    pendingInitPromise = instantiateSignalsmithHandle()
      .then((handle) => {
        cachedHandle = handle;
        return handle;
      })
      .catch((err) => {
        pendingInitPromise = null;
        throw err;
      });
  }
  await pendingInitPromise;
}

function prepareSignalsmithRun(
  handle: SignalsmithWasmHandle,
  rawPcm: Float32Array,
  sampleRate: number,
  clampedSt: number
): { prePad: number; sliceOffset: number; totalFrames: number; out: Float32Array } {
  const nIn = rawPcm.length;
  const { exports } = handle;
  const safeSr = Math.max(8000, Math.round(sampleRate));
  if (handle.configuredSr !== safeSr) {
    exports.n(1, safeSr);
    const bufPtr = exports.h(1, STREAM_CHUNK_SAMPLES);
    handle.configuredSr = safeSr;
    handle.inLat = exports.k();
    handle.outLat = exports.l();
    handle.inPtr = bufPtr;
    handle.outPtr = bufPtr + STREAM_CHUNK_SAMPLES * 4;
  }

  exports.m();
  exports.r(clampedSt, VOCAL_TONALITY_HZ / safeSr);
  exports.t(0, 1);
  exports.u(VOCAL_FORMANT_BASE_HZ / safeSr);

  const prePad = handle.inLat;
  const sliceOffset = prePad + handle.inLat + handle.outLat;
  return { prePad, sliceOffset, totalFrames: sliceOffset + nIn, out: new Float32Array(nIn) };
}

function processSignalsmithChunk(
  handle: SignalsmithWasmHandle,
  rawPcm: Float32Array,
  out: Float32Array,
  pos: number,
  prePad: number,
  sliceOffset: number,
  totalFrames: number
): void {
  const nIn = rawPcm.length;
  const len = Math.min(STREAM_CHUNK_SAMPLES, totalFrames - pos);
  const memIn = new Float32Array(handle.memory.buffer, handle.inPtr, len);
  const rawStart = pos - prePad;
  if (rawStart >= nIn || rawStart + len <= 0) {
    memIn.fill(0);
  } else {
    const dstOffset = rawStart < 0 ? -rawStart : 0;
    const srcOffset = rawStart < 0 ? 0 : rawStart;
    const copyCount = Math.min(len - dstOffset, nIn - srcOffset);
    if (dstOffset > 0) memIn.fill(0, 0, dstOffset);
    memIn.set(rawPcm.subarray(srcOffset, srcOffset + copyCount), dstOffset);
    if (dstOffset + copyCount < len) memIn.fill(0, dstOffset + copyCount, len);
  }

  handle.exports.w(len, len);

  const outStart = pos - sliceOffset;
  if (outStart + len > 0 && outStart < nIn) {
    const memOut = new Float32Array(handle.memory.buffer, handle.outPtr, len);
    const srcOff = outStart < 0 ? -outStart : 0;
    const dstOff = outStart < 0 ? 0 : outStart;
    const count = Math.min(len - srcOff, nIn - dstOff);
    for (let i = 0; i < count; i++) {
      const s = memOut[srcOff + i];
      out[dstOff + i] = s < -1 ? -1 : s > 1 ? 1 : s;
    }
  }
}

function runPitchShiftOnHandle(
  handle: SignalsmithWasmHandle,
  rawPcm: Float32Array,
  sampleRate: number,
  deltaSemitones: number,
  _options: SignalsmithVocalPitchOptions
): Float32Array {
  if (rawPcm.length === 0 || sampleRate <= 0) return new Float32Array(0);
  const clampedSt = Math.max(-12, Math.min(12, Number.isFinite(deltaSemitones) ? deltaSemitones : 0));
  if (Math.abs(clampedSt) < SHORT_CIRCUIT_SEMITONES) return new Float32Array(rawPcm);
  const prep = prepareSignalsmithRun(handle, rawPcm, sampleRate, clampedSt);
  for (let pos = 0; pos < prep.totalFrames; pos += STREAM_CHUNK_SAMPLES) {
    processSignalsmithChunk(handle, rawPcm, prep.out, pos, prep.prePad, prep.sliceOffset, prep.totalFrames);
  }
  return prep.out;
}

async function runPitchShiftOnHandleAsync(
  handle: SignalsmithWasmHandle,
  rawPcm: Float32Array,
  sampleRate: number,
  clampedSt: number,
  options: SignalsmithVocalPitchOptions
): Promise<Float32Array> {
  const prep = prepareSignalsmithRun(handle, rawPcm, sampleRate, clampedSt);
  const sliceRef = { value: nowPerfMs() };
  const budgetMs = options.yieldBudgetMs ?? 25;
  let blockIdx = 0;
  for (let pos = 0; pos < prep.totalFrames; pos += STREAM_CHUNK_SAMPLES) {
    processSignalsmithChunk(handle, rawPcm, prep.out, pos, prep.prePad, prep.sliceOffset, prep.totalFrames);
    if ((++blockIdx & 7) === 0) {
      await maybeYieldTimeSlice(sliceRef, budgetMs, options.signal);
    }
  }
  return prep.out;
}

/**
 * Transpose un signal vocal mono via `Signalsmith Stretch` WASM (asynchrone avec yields anti-gel).
 */
export async function pitchShiftVocalWithSignalsmithAsync(
  rawPcm: Float32Array,
  sampleRate: number,
  deltaSemitones: number,
  options: SignalsmithVocalPitchOptions = {}
): Promise<Float32Array> {
  throwIfBounceAborted(options.signal);
  const clampedSt = Math.max(-12, Math.min(12, Number.isFinite(deltaSemitones) ? deltaSemitones : 0));
  if (rawPcm.length === 0 || sampleRate <= 0) return new Float32Array(0);
  if (Math.abs(clampedSt) < SHORT_CIRCUIT_SEMITONES) {
    return new Float32Array(rawPcm);
  }
  await preloadSignalsmithStretchWasm();
  throwIfBounceAborted(options.signal);
  return runPitchShiftOnHandleAsync(cachedHandle!, rawPcm, sampleRate, clampedSt, options);
}

/**
 * Version synchrone zéro-latence une fois `preloadSignalsmithStretchWasm()` résolu (retourne `null` sinon).
 */
export function pitchShiftVocalWithSignalsmithSync(
  rawPcm: Float32Array,
  sampleRate: number,
  deltaSemitones: number,
  options: SignalsmithVocalPitchOptions = {}
): Float32Array | null {
  const clampedSt = Math.max(-12, Math.min(12, Number.isFinite(deltaSemitones) ? deltaSemitones : 0));
  if (rawPcm.length === 0 || sampleRate <= 0) return new Float32Array(0);
  if (Math.abs(clampedSt) < SHORT_CIRCUIT_SEMITONES) {
    return new Float32Array(rawPcm);
  }
  if (!cachedHandle) return null;
  return runPitchShiftOnHandle(cachedHandle, rawPcm, sampleRate, clampedSt, options);
}
