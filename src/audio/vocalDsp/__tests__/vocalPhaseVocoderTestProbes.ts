/**
 * vocalPhaseVocoderTestProbes.ts
 * Sondes acoustiques autonomes (pic Goertzel, centroïde spectral FFT, lag d'attaque à l'échantillon près,
 * chevrotement 10..40 Hz sans repliement et stabilité d'enveloppe) pour `Passe T-A ter`.
 */

function fftForwardInPlace(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const step = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const ang = step * k;
        const wr = Math.cos(ang);
        const wi = Math.sin(ang);
        const i1 = i + k;
        const i2 = i1 + half;
        const tr = wr * re[i2] - wi * im[i2];
        const ti = wr * im[i2] + wi * re[i2];
        re[i2] = re[i1] - tr;
        im[i2] = im[i1] - ti;
        re[i1] += tr;
        im[i1] += ti;
      }
    }
  }
}

export function measureDftPeakFreqHz(
  pcm: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number,
  targetHz: number,
  spanHz = 14
): number {
  const s0 = Math.max(0, Math.round(startSec * sampleRate));
  const s1 = Math.min(pcm.length, Math.round(endSec * sampleRate));
  const n = s1 - s0;
  if (n < 16) return targetHz;

  const windowed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const win = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    windowed[i] = pcm[s0 + i] * win;
  }

  const evalGoertzelPower = (f: number): number => {
    const w = (2 * Math.PI * f) / sampleRate;
    const coeff = 2 * Math.cos(w);
    let q1 = 0;
    let q2 = 0;
    for (let i = 0; i < n; i++) {
      const q0 = coeff * q1 - q2 + windowed[i];
      q2 = q1;
      q1 = q0;
    }
    return q1 * q1 + q2 * q2 - coeff * q1 * q2;
  };

  let bestFreq = targetHz;
  let bestPow = -1;
  for (let f = targetHz - spanHz; f <= targetHz + spanHz; f += 0.5) {
    const p = evalGoertzelPower(f);
    if (p > bestPow) {
      bestPow = p;
      bestFreq = f;
    }
  }
  const coarsePeak = bestFreq;
  for (let f = coarsePeak - 0.6; f <= coarsePeak + 0.6; f += 0.05) {
    const p = evalGoertzelPower(f);
    if (p > bestPow) {
      bestPow = p;
      bestFreq = f;
    }
  }
  return bestFreq;
}

export function measureSpectralCentroidHz(
  pcm: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number,
  maxHz = 6000
): number {
  const fftSize = 4096;
  const s0 = Math.max(0, Math.round(startSec * sampleRate));
  const s1 = Math.min(pcm.length, Math.round(endSec * sampleRate));
  const re = new Float32Array(fftSize);
  const im = new Float32Array(fftSize);
  const binHz = sampleRate / fftSize;
  const kMax = Math.min(fftSize >> 1, Math.ceil(maxHz / binHz));
  let num = 0;
  let den = 0;
  for (let p = s0; p + fftSize <= s1; p += fftSize >> 1) {
    for (let i = 0; i < fftSize; i++) {
      const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
      re[i] = pcm[p + i] * w;
      im[i] = 0;
    }
    fftForwardInPlace(re, im);
    for (let k = 1; k <= kMax; k++) {
      const mag = Math.hypot(re[k], im[k]);
      num += k * binHz * mag;
      den += mag;
    }
  }
  return den > 0 ? num / den : 0;
}

/**
 * Mesure le décalage d'une attaque transitoire autour de `centerSec` (en ms) par corrélation
 * d'enveloppe RMS locale à l'échantillon près (`0.00 ms` si alignement parfait sur `t1OffsetSec`).
 */
export function measureTransientEnvelopeLagMs(
  refPcm: Float32Array,
  testPcm: Float32Array,
  sampleRate: number,
  centerSec: number,
  windowHalfSec = 0.014,
  maxLagMs = 6
): number {
  const center = Math.round(centerSec * sampleRate);
  const half = Math.round(windowHalfSec * sampleRate);
  const maxLag = Math.round((maxLagMs / 1000) * sampleRate);
  const smooth = Math.max(4, Math.round(0.001 * sampleRate));

  const envAt = (buf: Float32Array, idx: number): number => {
    let sq = 0;
    for (let k = -smooth; k <= smooth; k++) {
      const p = idx + k;
      if (p >= 0 && p < buf.length) {
        const v = buf[p];
        sq += v * v;
      }
    }
    return Math.sqrt(sq / (2 * smooth + 1));
  };

  const refEnv = new Float32Array(2 * half + 1);
  for (let i = -half; i <= half; i++) {
    refEnv[i + half] = envAt(refPcm, center + i);
  }
  const testEnv = new Float32Array(2 * (half + maxLag) + 1);
  for (let i = -(half + maxLag); i <= half + maxLag; i++) {
    testEnv[i + half + maxLag] = envAt(testPcm, center + i);
  }

  let bestLag = 0;
  let bestCorr = -Infinity;
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < refEnv.length; i++) {
      sum += refEnv[i] * testEnv[i + maxLag + lag];
    }
    if (sum > bestCorr) {
      bestCorr = sum;
      bestLag = lag;
    }
  }
  return (bestLag / sampleRate) * 1000;
}

/** Mesure la modulation d'amplitude parasite (chevrotement crête-à-creux en dB) dans `[loHz..hiHz]`. */
export function measureEnvelopeFlutterDb(
  pcm: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number,
  loHz = 10,
  hiHz = 40
): number {
  const winLen = Math.round(0.025 * sampleRate);
  const stepLen = Math.round(0.005 * sampleRate);
  const win = new Float32Array(winLen);
  let winSum = 0;
  for (let k = 0; k < winLen; k++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * k) / Math.max(1, winLen - 1)));
    win[k] = w;
    winSum += w;
  }

  const s0 = Math.max(0, Math.round(startSec * sampleRate));
  const s1 = Math.min(pcm.length - winLen, Math.round(endSec * sampleRate));
  const env: number[] = [];
  for (let p = s0; p <= s1; p += stepLen) {
    let sq = 0;
    for (let k = 0; k < winLen; k++) {
      const v = pcm[p + k];
      sq += v * v * win[k];
    }
    env.push(Math.sqrt(sq / Math.max(1e-6, winSum)));
  }
  const m = env.length;
  if (m < 12) return 0;
  let mean = 0;
  for (let i = 0; i < m; i++) mean += env[i];
  mean /= m;
  if (mean < 1e-6) return 0;

  const fsEnv = sampleRate / stepLen;
  let maxAmp = 0;
  for (let f = loHz; f <= hiHz; f += 0.5) {
    let re = 0;
    let im = 0;
    const w = (2 * Math.PI * f) / fsEnv;
    for (let i = 0; i < m; i++) {
      const v = env[i] - mean;
      re += v * Math.cos(w * i);
      im -= v * Math.sin(w * i);
    }
    const amp = (2 * Math.hypot(re, im)) / m;
    if (amp > maxAmp) maxAmp = amp;
  }
  return 20 * Math.log10((mean + maxAmp) / Math.max(1e-6, mean - maxAmp));
}

export function measureEnvelopeStability(
  pcm: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number,
  winMs = 45
): number {
  const win = Math.round((winMs / 1000) * sampleRate);
  const s0 = Math.round(startSec * sampleRate);
  const s1 = Math.min(pcm.length - win, Math.round(endSec * sampleRate));
  let minRms = Infinity;
  let maxRms = 0;
  for (let p = s0; p <= s1; p += win) {
    let sumSq = 0;
    for (let k = 0; k < win; k++) sumSq += pcm[p + k] * pcm[p + k];
    const rms = Math.sqrt(sumSq / win);
    if (rms < minRms) minRms = rms;
    if (rms > maxRms) maxRms = rms;
  }
  return maxRms > 1e-6 ? minRms / maxRms : 0;
}
