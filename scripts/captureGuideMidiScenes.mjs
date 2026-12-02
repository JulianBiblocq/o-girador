/**
 * captureGuideMidiScenes.mjs — Mise en scène hors-ligne avec port Web MIDI virtuel
 * pour les 4 fiches MIDI & Live REC (p2-5, p2-6, p4-5, p4-6) en Clair (-light) et Sombre (-dark).
 *
 * 100 % des animations filmées passent par le vrai useMidiController.ts :
 * - p4-5 (.webp) : A Oficina -> Contrôleurs MIDI, pastille verte active, Patchbay & Transports MCU.
 * - p2-5 (.webm) : Apprentissage MIDI -> clic D & e -> Note On -> Patchbay + salve de flashs GPU WAAPI.
 * - p4-6 (.webm) : Mixeur en lecture -> repli de Bus -> MCU Next/Bank -> Pitch Bend 14-bit & CC Pan 60 FPS.
 * - p2-6 (.webm) : Détail Instrument -> ARM -> Loop -> REC (R) -> Tour 1 (D) -> Tour 2 Overdub (e) -> Live Erase (Backspace).
 */
import { smoothMoveCursor } from './capture/captureCursorOverlay.mjs';

export const VIRTUAL_MIDI_INIT_SCRIPT = `
(() => {
  if (window.__OG_VIRTUAL_MIDI_INSTALLED__) return;
  window.__OG_VIRTUAL_MIDI_INSTALLED__ = true;

  const listeners = new Set();
  const virtualInput = {
    id: 'og-virtual-keylab-49',
    manufacturer: 'Arturia',
    name: 'Arturia KeyLab Essential 49',
    version: '1.0',
    type: 'input',
    state: 'connected',
    connection: 'open',
    onmidimessage: null,
    onstatechange: null,
    open: async () => virtualInput,
    close: async () => virtualInput,
    addEventListener(type, fn) {
      if (type === 'midimessage' && typeof fn === 'function') listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === 'midimessage') listeners.delete(fn);
    },
  };

  const inputsMap = new Map([['og-virtual-keylab-49', virtualInput]]);
  const outputsMap = new Map();
  const stateListeners = new Set();

  const virtualAccess = {
    inputs: inputsMap,
    outputs: outputsMap,
    sysexEnabled: false,
    onstatechange: null,
    addEventListener(type, fn) {
      if (type === 'statechange' && typeof fn === 'function') stateListeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === 'statechange') stateListeners.delete(fn);
    },
  };

  Object.defineProperty(navigator, 'requestMIDIAccess', {
    configurable: true,
    writable: true,
    value: async () => virtualAccess,
  });

  window.__emitGuideMidi = (bytes) => {
    const evt = {
      data: new Uint8Array(bytes),
      timeStamp: performance.now(),
      target: virtualInput,
      currentTarget: virtualInput,
    };
    if (typeof virtualInput.onmidimessage === 'function') {
      virtualInput.onmidimessage(evt);
    }
    listeners.forEach((fn) => {
      try { fn(evt); } catch (_) {}
    });
  };
})();
`;

async function clickCenter(page, cursor, locator, durationMs = 280, offsetX = 0, offsetY = 0) {
  const first = locator.first();
  await first.waitFor({ state: 'visible', timeout: 8000 });
  const box = await first.boundingBox();
  if (!box) throw new Error('Élément MIDI cible sans boundingBox');
  const tx = box.x + box.width / 2 + offsetX;
  const ty = box.y + box.height / 2 + offsetY;
  await smoothMoveCursor(page, cursor, tx, ty, durationMs);
  await page.mouse.click(tx, ty);
  return { x: tx, y: ty, box };
}

/**
 * p4-5 (image .webp) : A Oficina -> Contrôleurs MIDI déployé, pastille verte active,
 * Patchbay peuplé et section des commandes de transport visible.
 */
export async function captureP4_5StaticMidiPanel(page, cursor, ffmpegBin, theme, snapWebp) {
  await page.evaluate(async () => {
    const midiMod = await import('/src/stores/useMidiStore.ts');
    const dataMod = await import('/src/data.ts');
    const midi = midiMod.useMidiStore.getState();
    midi.clearMidiMappings();
    midi.setMidiLearnActive(false);
    const tracks = window.useSequencerStore.getState().tracks;
    const marc = tracks.find((t) => t.instrumentIdx === 0 && !t.isBusFolder && !t.isLinkFolder) || tracks[1];
    const cx = tracks.find((t) => t.instrumentIdx === 3 && !t.isBusFolder) || tracks[2];
    const gg = tracks.find((t) => t.instrumentIdx === 5 && !t.isBusFolder) || tracks[3];
    if (marc) {
      const mId = dataMod.instrumentsConfig[marc.instrumentIdx]?.id || 'marcante';
      midi.addMidiMapping(36, { trackId: String(marc.id), instrumentId: mId, symbol: 'D' });
      midi.addMidiMapping(38, { trackId: String(marc.id), instrumentId: mId, symbol: 'e' });
    }
    if (cx) {
      const cId = dataMod.instrumentsConfig[cx.instrumentIdx]?.id || 'caixa';
      midi.addMidiMapping(40, { trackId: String(cx.id), instrumentId: cId, symbol: 'D' });
    }
    if (gg) {
      const gId = dataMod.instrumentsConfig[gg.instrumentIdx]?.id || 'gongue';
      midi.addMidiMapping(42, { trackId: String(gg.id), instrumentId: gId, symbol: 'G' });
    }
    midi.addTransportMapping('play', { type: 'note', number: 94 });
    midi.addTransportMapping('stop', { type: 'note', number: 93 });
  });

  if (!(await page.locator('[data-testid="oficina-modal"]').isVisible().catch(() => false))) {
    await page.locator('[data-tour-id="header-oficina-btn"]').click();
    await page.locator('[data-testid="oficina-modal"]').waitFor({ state: 'visible', timeout: 8000 });
  }
  await page.locator('[data-testid="oficina-nav-midi"]').click();
  await page.locator('[data-testid="midi-manager-panel"]').waitFor({ state: 'visible', timeout: 8000 });
  await page.locator('[data-testid="midi-connection-status-dot"][data-connected="true"]').waitFor({ state: 'visible', timeout: 5000 });

  // Cadrer le panneau pour voir simultanément la pastille verte, le Patchbay et les commandes de transport
  await page.evaluate(() => {
    const scrollEl = document.querySelector('[data-testid="oficina-modal"] main > div.overflow-y-auto');
    if (scrollEl) scrollEl.scrollTop = 0;
  });
  await page.waitForTimeout(350);

  const learnPlayBtn = page.locator('[data-testid="midi-transport-learn-loop"]').first();
  let showCur = false;
  if (await learnPlayBtn.isVisible().catch(() => false)) {
    const b = await learnPlayBtn.boundingBox();
    if (b && b.y + b.height < 860) {
      await page.evaluate(() => window.__setGuideCursorVisible?.(true));
      await smoothMoveCursor(page, cursor, b.x + b.width / 2, b.y + b.height / 2, 180);
      showCur = true;
    }
  }

  await snapWebp(page, ffmpegBin, 'p4-5', theme, showCur);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(220);
}

/**
 * Enregistre les 3 boucles animées MIDI/REC (p2-5, p2-6, p4-6) si demandées dans wanted.
 */
export async function captureMidiAnimatedLoops(
  wanted,
  browser,
  ffmpegBin,
  netStats,
  demoPresetJson,
  theme,
  recordSingleLoop
) {
  // 1. p2-5 (~4.2 s) : A Oficina -> Contrôleurs MIDI -> Apprentissage MIDI -> D & e -> Patchbay + flashs GPU WAAPI
  if (wanted.includes('p2-5')) {
    await recordSingleLoop(
      browser, ffmpegBin, netStats, demoPresetJson, 'p2-5', theme,
      async (page, cursor) => {
        // Déverrouiller l'AudioEngine et lancer la Roda en arrière-plan
        await page.locator('[data-tour-id="transport-play-btn"]').click();
        await page.waitForTimeout(300);

        await page.evaluate(async () => {
          const midiMod = await import('/src/stores/useMidiStore.ts');
          const midi = midiMod.useMidiStore.getState();
          midi.clearMidiMappings();
          midi.setMidiLearnActive(false);
          midi.setWaitingForMidiStroke(null);
        });

        await page.locator('[data-tour-id="header-oficina-btn"]').click();
        await page.locator('[data-testid="oficina-modal"]').waitFor({ state: 'visible', timeout: 8000 });
        await page.locator('[data-testid="oficina-nav-midi"]').click();
        await page.locator('[data-testid="midi-manager-panel"]').waitFor({ state: 'visible', timeout: 8000 });
        await smoothMoveCursor(page, cursor, 920, 220, 100);
      },
      async (page, cursor) => {
        // 0.0 s – 1.2 s : clic sur Apprentissage MIDI puis sur la frappe D de la 1re Alfaia
        await clickCenter(page, cursor, page.locator('[data-testid="midi-learn-toggle-btn"]'), 340);
        await page.waitForTimeout(140);

        const strokeD = page.locator('[data-testid="midi-manager-panel"] button[data-midi-target$="-D"]').first();
        await clickCenter(page, cursor, strokeD, 360);
        await page.waitForTimeout(180);

        // 1.2 s – 2.5 s : Note On 36 -> ligne Patchbay + clic sur e -> Note On 38 -> 2e ligne Patchbay
        await page.evaluate(() => {
          window.__emitGuideMidi([0x90, 36, 110]);
          setTimeout(() => window.__emitGuideMidi([0x80, 36, 0]), 60);
        });
        await page.waitForTimeout(300);

        const strokeE = page.locator('[data-testid="midi-manager-panel"] button[data-midi-target$="-e"]').first();
        await clickCenter(page, cursor, strokeE, 300);
        await page.waitForTimeout(180);

        await page.evaluate(() => {
          window.__emitGuideMidi([0x90, 38, 100]);
          setTimeout(() => window.__emitGuideMidi([0x80, 38, 0]), 60);
        });
        await page.waitForTimeout(260);

        // 2.5 s – 4.2 s : désactivation d'Apprentissage MIDI puis salve rythmique déclenchant les flashs GPU
        await clickCenter(page, cursor, page.locator('[data-testid="midi-learn-toggle-btn"]'), 300);
        await page.waitForTimeout(120);

        const patternBurst = [
          [36, 118], [38, 92], [36, 115], [36, 120], [38, 95], [36, 118],
        ];
        for (const [note, vel] of patternBurst) {
          await page.evaluate(([n, v]) => {
            window.__emitGuideMidi([0x90, n, v]);
            setTimeout(() => window.__emitGuideMidi([0x80, n, 0]), 70);
          }, [note, vel]);
          await page.waitForTimeout(215);
        }
      },
      4200
    );
  }

  // 2. p4-6 (~4.2 s) : Mixeur -> repli d'un Bus -> MCU Next/Bank -> Pitch Bend 14-bit & CC Pan 60 FPS
  if (wanted.includes('p4-6')) {
    await recordSingleLoop(
      browser, ffmpegBin, netStats, demoPresetJson, 'p4-6', theme,
      async (page, cursor) => {
        await page.locator('[data-tour-id="header-tab-mixer"]').click();
        await page.waitForTimeout(450);
        await page.evaluate(() => {
          window.useSequencerStore.getState().setMixerBankOffset(0);
        });
        // Lecture active pour animer VU-mètres et jauges GR
        await page.locator('[data-tour-id="transport-play-btn"]').click();
        await page.waitForTimeout(550);
        await smoothMoveCursor(page, cursor, 420, 180, 100);
      },
      async (page, cursor) => {
        // 0.0 s – 1.15 s : repli du Bus Caixas (BUS 07) au curseur -> numéros fixes préservés + report immédiat des 8 cartouches terracotta
        const caixasStamp = page.locator('[data-track-id="1783433866362"] .xilo-wood-stamp').first();
        if (await caixasStamp.isVisible().catch(() => false)) {
          await clickCenter(page, cursor, caixasStamp, 460);
        }
        await page.waitForTimeout(550);

        // 1.15 s – 2.40 s : navigation de banques MCU (espacée > 300 ms pour passer l'anti-rebond 250 ms)
        // Note 49 = Part 1 / Next (+1), puis Note 49 (+1), puis Note 47 = Bank (+8), puis Note 46 = Bank (-8) pour cadrer la banque au centre
        await page.evaluate(() => {
          window.__emitGuideMidi([0x90, 49, 127]);
          setTimeout(() => window.__emitGuideMidi([0x80, 49, 0]), 50);
        });
        await page.waitForTimeout(330);

        await page.evaluate(() => {
          window.__emitGuideMidi([0x90, 47, 127]);
          setTimeout(() => window.__emitGuideMidi([0x80, 47, 0]), 50);
        });
        await page.waitForTimeout(420);

        await page.evaluate(() => {
          window.__emitGuideMidi([0x90, 46, 127]);
          setTimeout(() => window.__emitGuideMidi([0x80, 46, 0]), 50);
        });
        await page.waitForTimeout(340);

        // 2.40 s – 4.20 s : interpolation fluide 60 FPS de Pitch Bend MCU (0xE0..0xE5) + CC Pan relatifs (CC 16..19)
        await page.evaluate(() => {
          return new Promise((resolve) => {
            const start = performance.now();
            const total = 1650;
            let frameIdx = 0;
            function step(now) {
              const t = Math.min(1, (now - start) / total);
              const phase = t * Math.PI * 2;
              for (let ch = 0; ch < 6; ch++) {
                const wave = 0.72 + 0.22 * Math.sin(phase + ch * 0.85);
                const val14 = Math.max(0, Math.min(16383, Math.round(wave * 16383)));
                const lsb = val14 & 0x7f;
                const msb = (val14 >> 7) & 0x7f;
                window.__emitGuideMidi([0xe0 + ch, lsb, msb]);
              }
              if (frameIdx % 2 === 0) {
                for (let k = 0; k < 4; k++) {
                  const dir = Math.cos(phase + k * 1.1) >= 0 ? 1 : 65;
                  window.__emitGuideMidi([0xb0, 16 + k, dir]);
                }
              }
              frameIdx++;
              if (t < 1) requestAnimationFrame(step);
              else resolve(true);
            }
            requestAnimationFrame(step);
          });
        });
      },
      4200
    );
  }

  // 3. p2-6 (~4.5 s) : InstrumentDetailEditor -> ARM -> Loop -> REC (R) -> Tour 1 (D) -> Tour 2 Overdub (e) -> Live Erase (Backspace)
  if (wanted.includes('p2-6')) {
    await recordSingleLoop(
      browser, ffmpegBin, netStats, demoPresetJson, 'p2-6', theme,
      async (page, cursor) => {
        // Déverrouiller réellement Web Audio + window.Tone.Context par geste utilisateur préalable
        await page.locator('[data-tour-id="transport-play-btn"]').click();
        await page.waitForTimeout(240);
        await page.evaluate(async () => {
          if (window.Tone?.start) {
            try { await window.Tone.start(); } catch (_) {}
          }
          const rawCtx = window.Tone?.getContext?.()?.rawContext;
          if (rawCtx && rawCtx.state !== 'running' && typeof rawCtx.resume === 'function') {
            try { await rawCtx.resume(); } catch (_) {}
          }
          window.__emitGuideMidi([0x90, 93, 127]);
          setTimeout(() => window.__emitGuideMidi([0x80, 93, 0]), 40);
        });
        await page.waitForTimeout(220);

        // Préparer Caixa avec motif vierge 16 pas à 148 BPM (~1.62 s / tour) et assignations MIDI 36 -> D, 38 -> e
        await page.evaluate(async () => {
          const s = window.useSequencerStore.getState();
          s.setBpm?.(148);
          if (Array.isArray(s.measureBpms)) {
            s.setMeasureBpms?.(s.measureBpms.map(() => 148));
          }
          if (window.Tone?.Transport) window.Tone.Transport.bpm.value = 148;

          const caixa = s.tracks.find((t) => t.instrumentIdx === 3 && !t.isBusFolder) || s.tracks[1];
          if (!caixa) throw new Error('Piste Caixa introuvable pour p2-6');
          const firstPat = caixa.patterns?.[0];
          if (!firstPat) throw new Error('Motif Caixa introuvable pour p2-6');
          for (const p of caixa.patterns) {
            const len = p.steps || 16;
            for (let i = 0; i < len; i++) {
              s.updatePatternStep(caixa.id, p.id, i, 0);
            }
          }
          s.setSelectedPatternId?.(caixa.id, firstPat.id);

          const midiMod = await import('/src/stores/useMidiStore.ts');
          const dataMod = await import('/src/data.ts');
          const cxInstId = dataMod.instrumentsConfig[caixa.instrumentIdx]?.id || 'caixa';
          const midi = midiMod.useMidiStore.getState();
          midi.clearMidiMappings();
          midi.setMidiLearnActive(false);
          midi.addMidiMapping(36, { trackId: String(caixa.id), instrumentId: cxInstId, symbol: 'D' });
          midi.addMidiMapping(38, { trackId: String(caixa.id), instrumentId: cxInstId, symbol: 'e' });

          s.setEditingTrackId(caixa.id);
        });

        await page.locator('[data-tour-id="editor-step-grid"]').waitFor({ state: 'visible', timeout: 8000 });
        await smoothMoveCursor(page, cursor, 480, 210, 100);
      },
      async (page, cursor) => {
        // 0.0 s – 0.95 s : clic ARM sur la carte du motif -> Loop du motif -> REC (R)
        const armBtn = page.locator('[data-pattern-card] button:has-text("ARM")').first();
        await clickCenter(page, cursor, armBtn, 220);
        await page.waitForTimeout(70);

        const soloLoopBtn = page.locator('[data-pattern-card] button[title*="solo"]').first();
        await clickCenter(page, cursor, soloLoopBtn, 190);

        // Vérifier que l'horloge audio/visuelle (getLastAudibleTick) avance réellement avant le Tour 1
        await page.evaluate(async () => {
          const { getLastAudibleTick } = await import('/src/audio/visualTickBuffer.ts');
          const deadline = performance.now() + 900;
          let initialRatio = getLastAudibleTick()?.ratio ?? -1;
          while (performance.now() < deadline) {
            const cur = getLastAudibleTick();
            if (cur && cur.ratio !== undefined && cur.ratio !== initialRatio) {
              if (initialRatio < 0) initialRatio = cur.ratio;
              else break;
            }
            await new Promise((r) => setTimeout(r, 20));
          }
        });

        const recBtn = page.locator('[data-testid="instrument-detail-editor-modal"] button:has-text("REC (R)")').first();
        await clickCenter(page, cursor, recBtn, 200);

        // S'assurer qu'aucun champ texte n'a le focus (pour le Live Erase final)
        await page.evaluate(() => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        });

        // 1.0 s – 3.85 s : Tour 1 (D sur pas 0, 4, 8, 12, 14) puis Tour 2 Overdub (e sur pas 2, 6, 10, 13, 15) calés sur la tête de lecture réelle !
        const recSummary = await page.evaluate(async () => {
          const { getLastAudibleTick } = await import('/src/audio/visualTickBuffer.ts');

          const runQuantizedPass = (targetSteps, midiNote, vel, maxWaitMs) =>
            new Promise((resolve) => {
              const fired = new Set();
              const tStart = performance.now();
              function poll() {
                const tick = getLastAudibleTick();
                if (tick && tick.maxTicks > 0) {
                  const ratio = tick.ratio ?? tick.step / tick.maxTicks;
                  const step = Math.min(15, Math.max(0, Math.floor(ratio * 16)));
                  if (targetSteps.includes(step) && !fired.has(step)) {
                    fired.add(step);
                    window.__emitGuideMidi([0x90, midiNote, vel]);
                    setTimeout(() => window.__emitGuideMidi([0x80, midiNote, 0]), 45);
                  }
                }
                if (fired.size >= targetSteps.length || performance.now() - tStart >= maxWaitMs) {
                  resolve(fired.size);
                  return;
                }
                requestAnimationFrame(poll);
              }
              requestAnimationFrame(poll);
            });

          const pass1Hits = await runQuantizedPass([0, 4, 8, 12, 14], 36, 116, 1620);
          await new Promise((r) => setTimeout(r, 90));
          const pass2Hits = await runQuantizedPass([2, 6, 10, 13, 15], 38, 96, 1520);

          const st = window.useSequencerStore.getState();
          const tr = st.tracks.find((x) => x.id === st.armedTrackId);
          const ptn = tr?.patterns?.find((p) => p.id === st.armedPatternId);
          return { pass1Hits, pass2Hits, stepsBeforeErase: [...(ptn?.activeSteps || [])] };
        });

        // 3.85 s – 4.50 s : maintien de Backspace (Live Erase) nettoyant les pas traversés en fin de boucle
        await page.evaluate(() => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        });
        await page.keyboard.down('Backspace');
        await page.waitForTimeout(520);
        await page.keyboard.up('Backspace');

        const afterErase = await page.evaluate(() => {
          const st = window.useSequencerStore.getState();
          const tr = st.tracks.find((x) => x.id === st.armedTrackId);
          const ptn = tr?.patterns?.find((p) => p.id === st.armedPatternId);
          return [...(ptn?.activeSteps || [])];
        });

        const nonZeroBefore = recSummary.stepsBeforeErase.filter((x) => x !== 0).length;
        const nonZeroAfter = afterErase.filter((x) => x !== 0).length;
        console.log(`    [p2-6 ${theme}] Tour1=${recSummary.pass1Hits} D, Tour2=${recSummary.pass2Hits} e | Actifs avant Live Erase=${nonZeroBefore} -> après=${nonZeroAfter}`);
      },
      4500
    );
  }
}
