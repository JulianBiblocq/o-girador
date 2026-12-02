/**
 * capture-guide-media.mjs — Studio Photo & Boucles 100 % Hors-Ligne pour les 27 Fiches du Mode d'Emploi.
 *
 * SÉCURITÉ CLOUD ABSOLUE :
 * - Contexte Chromium 100 % vierge et anonyme (storageState: undefined, zéro .env, zéro compte).
 * - Pare-feu réseau localhost strict installé AVANT tout page.goto() :
 *   seuls http(s)://localhost, http(s)://127.0.0.1, data: et blob: sont autorisés.
 *   100 % des requêtes externes sont avortées via route.abort('blockedbyclient').
 * - Manipulation exclusivement locale en mémoire RAM sur morceau de démonstration embarqué.
 *
 * Sortie : 54 médias dans public/guide/ (1280x720, -light & -dark) :
 *   (15 photos .webp + 12 boucles .webm ; --only=p4-7,p4-8,p5-5 ne régénère que les 6 nouveaux médias)
 * - 15 photos .webp (deviceScaleFactor: 2 -> Lanczos 1280x720, -q:v 80)
 * - 12 boucles muettes .webm VP9 de ~4,0 s (3,5–4,5 s, -an -c:v libvpx-vp9 -crf 32 -b:v 0, 30 fps)
 */
import fs from 'fs';
import os from 'os';
import net from 'net';
import path from 'path';
import { spawn, spawnSync, execFileSync } from 'child_process';
import { chromium } from '@playwright/test';
import { resolveFfmpegBinary } from './capture/srtAndFfmpegMuxer.mjs';
import { smoothMoveCursor } from './capture/captureCursorOverlay.mjs';
import {
  createFirewallStats,
  buildDemoPresetPayload,
  installStrictLocalhostFirewall,
  GUIDE_CURSOR_INIT_SCRIPT,
  buildThemeAndLangInitScript,
  polishDemoSongInRam,
} from './capture/guideDemoSongSeeder.mjs';
import {
  VIRTUAL_MIDI_INIT_SCRIPT,
  captureP4_5StaticMidiPanel,
  captureMidiAnimatedLoops,
} from './captureGuideMidiScenes.mjs';
import { captureSpatialAnimatedLoops } from './captureGuideSpatialScenes.mjs';

const REPO_ROOT = process.cwd();
const BASE_URL = 'http://127.0.0.1:5174';
const OUT_DIR = path.join(REPO_ROOT, 'public', 'guide');
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'og-guide-studio-'));

const LOOP_IDS = ['p1-1', 'p1-4', 'p2-1', 'p2-2', 'p2-5', 'p2-6', 'p3-1', 'p4-3', 'p4-6', 'p4-7', 'p4-8', 'p5-5'];
const IMAGE_IDS = [
  'p1-2', 'p1-3', 'p2-3', 'p2-4',
  'p3-2', 'p3-3', 'p3-4',
  'p4-1', 'p4-2', 'p4-4', 'p4-5',
  'p5-1', 'p5-2', 'p5-3', 'p5-4',
];
const ALL_IDS = [...LOOP_IDS, ...IMAGE_IDS].sort();

function parseOnlyFilter() {
  const arg = process.argv.find((a) => a.startsWith('--only='));
  if (!arg) return null;
  return new Set(arg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean));
}

function checkPortListening(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const sock = new net.Socket();
    sock.setTimeout(800);
    sock.once('connect', () => { sock.destroy(); resolve(true); });
    sock.once('error', () => { sock.destroy(); resolve(false); });
    sock.once('timeout', () => { sock.destroy(); resolve(false); });
    sock.connect(port, host);
  });
}

async function ensureLocalViteServer() {
  if (await checkPortListening(5174)) {
    console.log('[STUDIO] Serveur Vite déjà actif sur 127.0.0.1:5174');
    return null;
  }
  console.log('[STUDIO] Démarrage temporaire de Vite sur 127.0.0.1:5174...');
  const viteBin = path.join(REPO_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [viteBin, '--port=5174', '--host=127.0.0.1'], {
    cwd: REPO_ROOT,
    env: {
      PATH: process.env.PATH,
      SYSTEMROOT: process.env.SYSTEMROOT,
      DISABLE_HMR: 'true',
    },
    stdio: 'ignore',
  });

  for (let i = 0; i < 50; i++) {
    if (await checkPortListening(5174)) {
      console.log('[STUDIO] Vite prêt sur 127.0.0.1:5174');
      return child;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  child.kill();
  throw new Error('Impossible de démarrer Vite sur le port 5174.');
}

function encodeWebp1280(ffmpegBin, pngPath, outWebpPath) {
  fs.mkdirSync(path.dirname(outWebpPath), { recursive: true });
  execFileSync(
    ffmpegBin,
    [
      '-y',
      '-i', pngPath,
      '-vf', 'scale=1280:720:flags=lanczos',
      '-c:v', 'libwebp',
      '-q:v', '80',
      outWebpPath,
    ],
    { stdio: 'pipe' }
  );
}

function encodeWebmFromFrameDir(ffmpegBin, framesTmpDir, fps, outWebmPath) {
  fs.mkdirSync(path.dirname(outWebmPath), { recursive: true });
  execFileSync(
    ffmpegBin,
    [
      '-y',
      '-framerate', String(fps),
      '-i', path.join(framesTmpDir, 'frame_%04d.jpg'),
      '-an',
      '-r', String(fps),
      '-vf', 'scale=1280:720:flags=lanczos',
      '-c:v', 'libvpx-vp9',
      '-crf', '32',
      '-b:v', '0',
      '-pix_fmt', 'yuv420p',
      outWebmPath,
    ],
    { stdio: 'pipe' }
  );
}

function probeMediaInfo(ffmpegBin, mediaPath) {
  const res = spawnSync(
    ffmpegBin,
    ['-v', 'info', '-i', mediaPath, '-vf', 'showinfo', '-frames:v', '5', '-f', 'null', '-'],
    { encoding: 'utf8' }
  );
  return { ok: res.status === 0, stderr: String(res.stderr || '') };
}

async function clickCenter(page, cursor, locator, durationMs = 360, offsetX = 0, offsetY = 0) {
  const first = locator.first();
  await first.waitFor({ state: 'visible', timeout: 8000 });
  const box = await first.boundingBox();
  if (!box) throw new Error('Élément cible sans boundingBox');
  const tx = box.x + box.width / 2 + offsetX;
  const ty = box.y + box.height / 2 + offsetY;
  await smoothMoveCursor(page, cursor, tx, ty, durationMs);
  await page.mouse.click(tx, ty);
  return { x: tx, y: ty, box };
}

async function bootCleanDemoPage(browser, netStats, demoPresetJson, theme, opts = {}) {
  const { deviceScaleFactor = 1 } = opts;
  const contextOptions = {
    storageState: undefined,
    viewport: { width: 1600, height: 900 },
    deviceScaleFactor,
    colorScheme: theme,
    locale: 'fr-FR',
  };

  const context = await browser.newContext(contextOptions);
  // COUPE-CIRCUIT RÉSEAU OBLIGATOIRE AVANT TOUTE NAVIGATION
  await installStrictLocalhostFirewall(context, netStats, demoPresetJson);
  await context.addInitScript(VIRTUAL_MIDI_INIT_SCRIPT);
  await context.addInitScript(buildThemeAndLangInitScript(theme));
  await context.addInitScript(GUIDE_CURSOR_INIT_SCRIPT);

  const page = await context.newPage();
  const cursor = { x: 800, y: 450 };

  await page.goto(`${BASE_URL}/?view=roda&file=/__guide_demo_preset__.json`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-tour-id="roda-canvas"]').waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(700);
  await polishDemoSongInRam(page, theme);
  await page.waitForTimeout(350);

  return { context, page, cursor };
}

async function snapWebp(page, ffmpegBin, cardId, theme, showCursor = false) {
  await page.evaluate((vis) => window.__setGuideCursorVisible?.(vis), showCursor);
  await page.waitForTimeout(180);
  const pngPath = path.join(TMP_DIR, `${cardId}-${theme}.png`);
  const outWebp = path.join(OUT_DIR, `${cardId}-${theme}.webp`);
  await page.screenshot({ path: pngPath, type: 'png' });
  encodeWebp1280(ffmpegBin, pngPath, outWebp);
  fs.unlinkSync(pngPath);
  console.log(`  [WEBP] ${cardId}-${theme}.webp (${(fs.statSync(outWebp).size / 1024).toFixed(1)} Ko)`);
}

async function captureStaticImagesForTheme(browser, ffmpegBin, netStats, demoPresetJson, theme, onlySet) {
  const wanted = IMAGE_IDS.filter((id) => !onlySet || onlySet.has(id));
  if (wanted.length === 0) return;

  console.log(`\n=== Photos statiques .webp (${theme.toUpperCase()}) : ${wanted.length} fiches ===`);
  const { context, page, cursor } = await bootCleanDemoPage(browser, netStats, demoPresetJson, theme, {
    deviceScaleFactor: 2,
  });

  try {
    // p1-2 : Grille PISTES linéaire avec mesure M et M+1
    if (wanted.includes('p1-2')) {
      await page.locator('[data-tour-id="header-tab-pistes"]').click();
      await page.locator('[data-tour-id="pistas-grid"]').waitFor({ state: 'visible', timeout: 8000 });
      await page.waitForTimeout(450);
      await snapWebp(page, ffmpegBin, 'p1-2', theme, false);
    }

    // p1-3 : Mode Focus actif sur un pupitre + Solo/Mute + Gaucher
    if (wanted.includes('p1-3')) {
      await page.locator('[data-tour-id="header-tab-roda"]').click();
      await page.locator('[data-tour-id="roda-canvas"]').waitFor({ state: 'visible', timeout: 8000 });
      await page.evaluate(() => {
        const s = window.useSequencerStore.getState();
        s.setIsPracticeMode(true);
        s.setIsLeftHanded(true);
        const caixa = s.tracks.find((t) => t.instrumentIdx === 3 && !t.isBusFolder) || s.tracks.find((t) => !t.isBusFolder);
        const mineiro = s.tracks.find((t) => t.instrumentIdx === 7);
        const gongue = s.tracks.find((t) => t.instrumentIdx === 5);
        if (caixa) {
          if (!s.isFocusActive) s.toggleFocusMode(caixa.id);
          else s.setFocusTrackId(caixa.id);
          s.setActiveAoVivoTrackId(caixa.id);
        }
        if (mineiro && !mineiro.isMute) s.handleRodaTrackMuteToggle(mineiro.id);
        if (gongue && !gongue.isSolo) s.handleRodaTrackSoloToggle(gongue.id);
      });
      await page.waitForTimeout(550);
      await snapWebp(page, ffmpegBin, 'p1-3', theme, false);
      // Reset propre
      await page.evaluate(() => {
        const s = window.useSequencerStore.getState();
        if (s.isFocusActive) s.toggleFocusMode();
        s.setActiveAoVivoTrackId(null);
        s.setIsLeftHanded(false);
        s.setIsPracticeMode(false);
        for (const t of s.tracks) {
          if (t.isSolo) s.handleRodaTrackSoloToggle(t.id);
          if (t.isMute) s.handleRodaTrackMuteToggle(t.id);
        }
      });
      await page.waitForTimeout(300);
    }

    // p3-4 : Menu ouvert du bouton 2 ÉCRANS dans l'en-tête Studio
    if (wanted.includes('p3-4')) {
      await page.locator('[data-tour-id="header-tab-roda"]').click();
      await page.evaluate(() => window.__setGuideCursorVisible?.(true));
      await clickCenter(page, cursor, page.locator('[data-tour-id="header-dual-screen"]'), 220);
      await page.waitForTimeout(350);
      await snapWebp(page, ffmpegBin, 'p3-4', theme, true);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
    }

    // p2-3 : Inspecteur de frappe Volume/Decay + panneau MIDI
    if (wanted.includes('p2-3')) {
      await page.evaluate(() => {
        const s = window.useSequencerStore.getState();
        const marcante = s.tracks.find((t) => t.instrumentIdx === 0 && !t.isBusFolder) || s.tracks[1];
        if (marcante) s.setEditingTrackId(marcante.id);
      });
      await page.locator('[data-tour-id="editor-inspector"]').waitFor({ state: 'visible', timeout: 8000 });
      const firstHitStep = page.locator('[data-tour-id="editor-step-grid"] .step-cell').first();
      if (await firstHitStep.count()) await firstHitStep.click();
      await page.evaluate(() => {
        const insp = document.querySelector('[data-tour-id="editor-inspector"] > div') || document.querySelector('[data-tour-id="editor-inspector"]');
        if (insp) insp.scrollTop = 280;
      });
      await page.waitForTimeout(450);
      await snapWebp(page, ffmpegBin, 'p2-3', theme, false);
      await page.evaluate(() => window.useSequencerStore.getState().setEditingTrackId(null));
      await page.waitForTimeout(250);
    }

    // p2-4 : Variations % / 1ª VEZ & opacité différentielle Maître/Esclave
    if (wanted.includes('p2-4')) {
      await page.evaluate(() => {
        const s = window.useSequencerStore.getState();
        const meiaoSlave = s.tracks.find((t) => t.instrumentIdx === 1 && t.linkedToTrackId) || s.tracks.find((t) => t.instrumentIdx === 0 && !t.isBusFolder);
        if (meiaoSlave) s.setEditingTrackId(meiaoSlave.id);
      });
      await page.locator('[data-tour-id="editor-modal"]').waitFor({ state: 'visible', timeout: 8000 });
      await page.waitForTimeout(500);
      await snapWebp(page, ffmpegBin, 'p2-4', theme, false);
      await page.evaluate(() => window.useSequencerStore.getState().setEditingTrackId(null));
      await page.waitForTimeout(250);
    }

    // p3-3 : Bus Toada Puxador/Coro avec paroles et pré-roll d'anacrouse
    if (wanted.includes('p3-3')) {
      await page.evaluate(() => {
        window.useSequencerStore.getState().setEditingTrackId(990100);
      });
      await page.locator('[data-voice-editor="true"]').waitFor({ state: 'visible', timeout: 8000 });
      await page.waitForTimeout(500);
      await snapWebp(page, ffmpegBin, 'p3-3', theme, false);
      await page.evaluate(() => window.useSequencerStore.getState().setEditingTrackId(null));
      await page.waitForTimeout(250);
    }

    // p3-2 : Signatures métriques & courbes d'automation Tempo/Volume sur la Timeline
    if (wanted.includes('p3-2')) {
      await page.locator('[data-tour-id="header-tab-timeline"]').click();
      await page.locator('.timeline-sequencer-container').waitFor({ state: 'visible', timeout: 10000 });
      await page.waitForTimeout(450);
      await page.evaluate(() => {
        const expandBtns = Array.from(document.querySelectorAll('.timeline-sticky-header button[title="Développer"], .timeline-sticky-header button[title="Expandir"]'));
        expandBtns.forEach((b) => b.click());
      });
      await page.waitForTimeout(550);
      await snapWebp(page, ffmpegBin, 'p3-2', theme, false);
      await page.locator('[data-tour-id="header-tab-roda"]').click();
      await page.waitForTimeout(300);
    }

    // p4-1 : A Oficina -> Banc de Lutherie 48 kHz avec accordage Hz/demi-tons
    if (wanted.includes('p4-1')) {
      await page.locator('[data-tour-id="header-oficina-btn"]').click();
      await page.locator('[data-testid="oficina-modal"]').waitFor({ state: 'visible', timeout: 8000 });
      await page.locator('[data-testid="oficina-nav-lutherie"]').click();
      await page.waitForTimeout(350);
      await page.evaluate(() => {
        const scrollMain = document.querySelector('[data-testid="oficina-modal"] main > div.overflow-y-auto');
        if (scrollMain) scrollMain.scrollTop = 260;
      });
      await page.waitForTimeout(350);
      await snapWebp(page, ffmpegBin, 'p4-1', theme, false);
    }

    // p4-2 : A Oficina -> Éditeur de Balanço 16 pas
    if (wanted.includes('p4-2')) {
      if (!(await page.locator('[data-testid="oficina-modal"]').isVisible())) {
        await page.locator('[data-tour-id="header-oficina-btn"]').click();
        await page.locator('[data-testid="oficina-modal"]').waitFor({ state: 'visible', timeout: 8000 });
      }
      await page.locator('[data-testid="oficina-nav-groove"]').click();
      await page.waitForTimeout(450);
      await snapWebp(page, ffmpegBin, 'p4-2', theme, false);
    }

    // p4-4 : A Oficina -> Onglet Audio / Calibration Bluetooth & Mode Éco
    if (wanted.includes('p4-4')) {
      if (!(await page.locator('[data-testid="oficina-modal"]').isVisible())) {
        await page.locator('[data-tour-id="header-oficina-btn"]').click();
        await page.locator('[data-testid="oficina-modal"]').waitFor({ state: 'visible', timeout: 8000 });
      }
      await page.locator('[data-testid="oficina-nav-performance"]').click();
      await page.waitForTimeout(300);
      await page.evaluate(async () => {
        const btMod = await import('/src/utils/bluetoothLatencyStore.ts');
        btMod.useBluetoothLatencyStore.getState().openModal('visual');
      });
      await page.waitForTimeout(450);
      await snapWebp(page, ffmpegBin, 'p4-4', theme, false);
      await page.evaluate(async () => {
        const btMod = await import('/src/utils/bluetoothLatencyStore.ts');
        btMod.useBluetoothLatencyStore.getState().closeModal();
      });
      await page.waitForTimeout(200);
    }

    // p5-1 : La Presse -> Aperçu Partition / Planche de Mini-Rodas A4
    if (wanted.includes('p5-1')) {
      if (!(await page.locator('[data-testid="oficina-modal"]').isVisible())) {
        await page.locator('[data-tour-id="header-oficina-btn"]').click();
        await page.locator('[data-testid="oficina-modal"]').waitFor({ state: 'visible', timeout: 8000 });
      }
      await page.locator('[data-testid="oficina-nav-prensa"]').click();
      await page.locator('[data-testid="prensa-mode-roda-sheet-btn"]').click();
      await page.waitForTimeout(750);
      await snapWebp(page, ffmpegBin, 'p5-1', theme, false);
    }

    // p5-3 : Signaux -> Galerie des Signes du Mestre / Labo Photo Cordel
    if (wanted.includes('p5-3')) {
      if (!(await page.locator('[data-testid="oficina-modal"]').isVisible())) {
        await page.locator('[data-tour-id="header-oficina-btn"]').click();
        await page.locator('[data-testid="oficina-modal"]').waitFor({ state: 'visible', timeout: 8000 });
      }
      await page.locator('[data-testid="oficina-nav-sinais"]').click();
      await page.waitForTimeout(350);
      const galBtn = page.getByRole('button', { name: /Galerie & Lots|Galeria & Lotes/i });
      if (await galBtn.isVisible().catch(() => false)) {
        await galBtn.click();
        await page.waitForTimeout(500);
      }
      await snapWebp(page, ffmpegBin, 'p5-3', theme, false);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
    }

    // Fermer A Oficina si ouverte
    if (await page.locator('[data-testid="oficina-modal"]').isVisible().catch(() => false)) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
    }

    // p5-2 : Atelier Papier -> Modale Fiches vierges A4 & Scan optique
    if (wanted.includes('p5-2')) {
      await page.evaluate(() => {
        window.dispatchEvent(new CustomEvent('open-paper-workshop', { detail: { tab: 'sheets' } }));
      });
      await page.waitForTimeout(600);
      await snapWebp(page, ffmpegBin, 'p5-2', theme, false);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
    }

    // p5-4 : Modale Sauvegarde Cloud / Vitrine / Brouillon & Export WAV
    if (wanted.includes('p5-4')) {
      await page.evaluate(() => window.__setGuideCursorVisible?.(true));
      await clickCenter(page, cursor, page.locator('[data-tour-id="header-menu-btn"]'), 220);
      await page.waitForTimeout(300);
      const draftAccordion = page.getByText(/Brouillons Hors-Ligne|Rascunhos Offline/i).first();
      if (await draftAccordion.isVisible().catch(() => false)) {
        await draftAccordion.click();
        await page.waitForTimeout(250);
      }
      const saveBtn = page.getByRole('button', { name: /Sauvegarder le morceau|Salvar música/i }).first();
      if (await saveBtn.isVisible().catch(() => false)) {
        const sb = await saveBtn.boundingBox();
        if (sb) await smoothMoveCursor(page, cursor, sb.x + sb.width * 0.72, sb.y + sb.height / 2, 260);
      }
      await page.waitForTimeout(300);
      await snapWebp(page, ffmpegBin, 'p5-4', theme, true);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
    }

    // p4-5 : A Oficina -> Contrôleurs MIDI (pastille verte active, Patchbay & Transports MCU)
    if (wanted.includes('p4-5')) {
      await captureP4_5StaticMidiPanel(page, cursor, ffmpegBin, theme, snapWebp);
    }
  } finally {
    await context.close();
  }
}

async function recordSingleLoop(browser, ffmpegBin, netStats, demoPresetJson, cardId, theme, setupFn, actionFn, durationMs = 4300) {
  const framesTmpDir = fs.mkdtempSync(path.join(TMP_DIR, `vid-${cardId}-${theme}-`));
  const { context, page, cursor } = await bootCleanDemoPage(
    browser,
    netStats,
    demoPresetJson,
    theme,
    { deviceScaleFactor: 1 }
  );

  const fps = 30;
  const totalOutFrames = Math.round((durationMs / 1000) * fps);
  const captured = [];

  try {
    await page.evaluate(() => window.__setGuideCursorVisible?.(true));
    await setupFn(page, cursor);
    await page.waitForTimeout(250);

    const cdp = await context.newCDPSession(page);
    const startMs = performance.now();

    const firstShot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    captured.push({ relMs: 0, buf: Buffer.from(firstShot.data, 'base64') });

    cdp.on('Page.screencastFrame', (evt) => {
      const relMs = Math.max(0, performance.now() - startMs);
      captured.push({ relMs, buf: Buffer.from(evt.data, 'base64') });
      cdp.send('Page.screencastFrameAck', { sessionId: evt.sessionId }).catch(() => {});
    });

    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 92,
      maxWidth: 1280,
      maxHeight: 720,
      everyNthFrame: 1,
    });

    await actionFn(page, cursor);

    const elapsedMs = performance.now() - startMs;
    if (elapsedMs < durationMs) {
      await page.waitForTimeout(Math.round(durationMs - elapsedMs));
    }

    await cdp.send('Page.stopScreencast').catch(() => {});
    await cdp.detach().catch(() => {});
  } finally {
    await context.close();
  }

  let srcIdx = 0;
  for (let k = 0; k < totalOutFrames; k++) {
    const targetMs = (k / fps) * 1000;
    while (srcIdx + 1 < captured.length && captured[srcIdx + 1].relMs <= targetMs) {
      srcIdx++;
    }
    const framePath = path.join(framesTmpDir, `frame_${String(k).padStart(4, '0')}.jpg`);
    fs.writeFileSync(framePath, captured[srcIdx].buf);
  }

  const outWebm = path.join(OUT_DIR, `${cardId}-${theme}.webm`);
  encodeWebmFromFrameDir(ffmpegBin, framesTmpDir, fps, outWebm);
  fs.rmSync(framesTmpDir, { recursive: true, force: true });
  console.log(`  [WEBM] ${cardId}-${theme}.webm (${(fs.statSync(outWebm).size / 1024).toFixed(1)} Ko · ${captured.length} trames -> ${(durationMs / 1000).toFixed(1)}s @ 30fps)`);
}

async function captureAnimatedLoopsForTheme(browser, ffmpegBin, netStats, demoPresetJson, theme, onlySet) {
  const wanted = LOOP_IDS.filter((id) => !onlySet || onlySet.has(id));
  if (wanted.length === 0) return;

  console.log(`\n=== Boucles animées .webm (${theme.toUpperCase()}) : ${wanted.length} fiches ===`);

  // 1. p1-1 : Roda 360° en lecture fluide + baguettes Ao Vivo + clic sur un pas ouvrant le Popover pédagogique
  if (wanted.includes('p1-1')) {
    await recordSingleLoop(
      browser, ffmpegBin, netStats, demoPresetJson, 'p1-1', theme,
      async (page, cursor) => {
        await page.evaluate(() => {
          const s = window.useSequencerStore.getState();
          const marcante = s.tracks.find((t) => t.instrumentIdx === 0 && !t.isBusFolder) || s.tracks[1];
          if (marcante) s.setActiveAoVivoTrackId(marcante.id);
        });
        await smoothMoveCursor(page, cursor, 840, 260, 120);
        await page.locator('[data-tour-id="transport-play-btn"]').click();
        await page.waitForTimeout(400);
      },
      async (page, cursor) => {
        await page.waitForTimeout(1350);
        // Cliquer un pas sur l'anneau supérieur de la Roda (12h) pour ouvrir le Popover pédagogique
        const canvas = page.locator('[data-tour-id="roda-canvas"]').first();
        const box = await canvas.boundingBox();
        if (box) {
          const tx = box.x + box.width / 2;
          const ty = box.y + box.height * 0.16;
          await smoothMoveCursor(page, cursor, tx, ty, 520);
          await page.mouse.click(tx, ty);
          await page.waitForTimeout(400);
          if (!(await page.locator('[data-tour-id="pedagogy-popover"]').isVisible().catch(() => false))) {
            const ty2 = box.y + box.height * 0.22;
            await smoothMoveCursor(page, cursor, tx, ty2, 220);
            await page.mouse.click(tx, ty2);
          }
        }
        await page.waitForTimeout(1400);
      }
    );
  }

  // 2. p1-4 : Modale / bandeau Speed Trainer & Tocar Junto montrant les paliers de progression BPM
  if (wanted.includes('p1-4')) {
    await recordSingleLoop(
      browser, ffmpegBin, netStats, demoPresetJson, 'p1-4', theme,
      async (page, cursor) => {
        await page.evaluate(() => {
          const s = window.useSequencerStore.getState();
          const caixa = s.tracks.find((t) => t.instrumentIdx === 3 && !t.isBusFolder) || s.tracks[1];
          if (caixa) {
            s.setTocarJuntoTrack(caixa.id);
            s.setTocarJuntoIsMuted(true);
            s.setActiveAoVivoTrackId(caixa.id);
          }
          s.setActiveTrainingSession?.({
            id: 'demo_stage',
            title: 'Endurance Baque Virado',
            stageIndex: 2,
            startBpm: 88,
            targetBpm: 108,
            consolidationLaps: 4,
          });
        });
        await smoothMoveCursor(page, cursor, 320, 640, 120);
      },
      async (page, cursor) => {
        await clickCenter(page, cursor, page.locator('[data-tour-id="transport-speed-trainer"]'), 480);
        await page.waitForTimeout(450);
        const stepPlus4 = page.getByRole('button', { name: /\+4/i }).first();
        if (await stepPlus4.isVisible().catch(() => false)) {
          await clickCenter(page, cursor, stepPlus4, 480);
        }
        await page.waitForTimeout(350);
        const stepPlus2 = page.getByRole('button', { name: /\+2/i }).first();
        if (await stepPlus2.isVisible().catch(() => false)) {
          await clickCenter(page, cursor, stepPlus2, 420);
        }
        const launchBtn = page.getByRole('button', { name: /Lancer|Iniciar|Démarrer/i }).first();
        if (await launchBtn.isVisible().catch(() => false)) {
          const box = await launchBtn.boundingBox();
          if (box) await smoothMoveCursor(page, cursor, box.x + box.width / 2, box.y + box.height / 2, 500);
        }
        await page.waitForTimeout(1100);
      }
    );
  }

  // 3. p2-1 : InstrumentDetailEditor — peinture glissée de pas, gomme et scission d'un sous-pas Rá avec l'outil Ciseau
  if (wanted.includes('p2-1')) {
    await recordSingleLoop(
      browser, ffmpegBin, netStats, demoPresetJson, 'p2-1', theme,
      async (page, cursor) => {
        await page.evaluate(() => {
          const s = window.useSequencerStore.getState();
          const caixa = s.tracks.find((t) => t.instrumentIdx === 3 && !t.isBusFolder) || s.tracks[1];
          if (caixa) {
            const patId = caixa.selectedPatternId || caixa.patterns?.[0]?.id;
            if (patId !== undefined) {
              s.handleTrackStepValueChange?.(caixa.id, patId, 4, 0);
              s.handleTrackStepValueChange?.(caixa.id, patId, 5, 0);
              s.handleTrackStepValueChange?.(caixa.id, patId, 6, 0);
            }
            s.setEditingTrackId(caixa.id);
          }
        });
        await page.locator('[data-tour-id="editor-step-grid"]').waitFor({ state: 'visible', timeout: 8000 });
        await smoothMoveCursor(page, cursor, 420, 250, 100);
      },
      async (page, cursor) => {
        const cells = page.locator('[data-tour-id="editor-step-grid"] .step-cell');
        const c4 = await cells.nth(4).boundingBox();
        const c6 = await cells.nth(6).boundingBox();
        if (c4 && c6) {
          // 1) Peinture glissée sur les pas 5, 6, 7
          const y = c4.y + c4.height / 2;
          await smoothMoveCursor(page, cursor, c4.x + c4.width / 2, y, 130);
          await page.mouse.down();
          await smoothMoveCursor(page, cursor, c6.x + c6.width / 2, y, 220);
          await page.mouse.up();
        }
        await page.waitForTimeout(90);

        // 2) Gomme sur le pas 7
        const gommeBtn = page.getByRole('button', { name: /Gomme|Borracha/i }).first();
        if (await gommeBtn.isVisible().catch(() => false)) {
          await clickCenter(page, cursor, gommeBtn, 140);
          if (c6) {
            await smoothMoveCursor(page, cursor, c6.x + c6.width / 2, c6.y + c6.height / 2, 140);
            await page.mouse.click(c6.x + c6.width / 2, c6.y + c6.height / 2);
          }
        }
        await page.waitForTimeout(90);

        // 3) Outil Ciseau sur le pas 5 -> scission en sous-pas Rá [a, b]
        const scissorBtn = page.getByRole('button', { name: /Ciseau|Tesoura/i }).first();
        if (await scissorBtn.isVisible().catch(() => false)) {
          await clickCenter(page, cursor, scissorBtn, 140);
          if (c4) {
            await smoothMoveCursor(page, cursor, c4.x + c4.width / 2, c4.y + c4.height / 2, 140);
            await page.mouse.click(c4.x + c4.width / 2, c4.y + c4.height / 2);
          }
        }
        await page.waitForTimeout(900);
      }
    );
  }

  // 4. p2-2 : InstrumentDetailEditor — sélection d'une plage de pas en surbrillance puis duplication sur les temps suivants
  if (wanted.includes('p2-2')) {
    await recordSingleLoop(
      browser, ffmpegBin, netStats, demoPresetJson, 'p2-2', theme,
      async (page, cursor) => {
        await page.evaluate(() => {
          const s = window.useSequencerStore.getState();
          const mineiro = s.tracks.find((t) => t.instrumentIdx === 7 && !t.isBusFolder) || s.tracks[1];
          if (mineiro) {
            const patId = mineiro.selectedPatternId || mineiro.patterns?.[0]?.id;
            if (patId !== undefined) {
              const demoRow = ['P', 't', 'p', 't', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
              demoRow.forEach((val, idx) => s.handleTrackStepValueChange?.(mineiro.id, patId, idx, val));
            }
            s.setEditingTrackId(mineiro.id);
          }
        });
        await page.locator('[data-tour-id="editor-step-grid"]').waitFor({ state: 'visible', timeout: 8000 });
        await smoothMoveCursor(page, cursor, 520, 620, 100);
      },
      async (page, cursor) => {
        // 1) Activer le mode Sélection de plage
        await clickCenter(page, cursor, page.locator('[data-testid="dock-toggle-multiselect-btn"]'), 360);
        await page.waitForTimeout(180);

        // 2) Glisser sur les pas 1..4 (premier temps)
        const cells = page.locator('[data-tour-id="editor-step-grid"] .step-cell');
        const c0 = await cells.nth(0).boundingBox();
        const c3 = await cells.nth(3).boundingBox();
        if (c0 && c3) {
          const y = c0.y + c0.height / 2;
          await smoothMoveCursor(page, cursor, c0.x + c0.width / 2, y, 380);
          await page.mouse.down();
          await smoothMoveCursor(page, cursor, c3.x + c3.width / 2, y, 520);
          await page.mouse.up();
        }
        await page.waitForTimeout(260);

        // 3) Cliquer 2 fois sur [+ Dupliquer] pour remplir les temps 2 et 3
        const dupBtn = page.locator('[data-testid="stroke-dock-selection-bar"] button').nth(1);
        if (await dupBtn.isVisible().catch(() => false)) {
          await clickCenter(page, cursor, dupBtn, 420);
          await page.waitForTimeout(350);
          await page.mouse.click(cursor.x, cursor.y);
        }
        await page.waitForTimeout(950);
      }
    );
  }

  // 5. p3-1 : Conducteur Timeline — sections colorées et manipulation/aperçu d'une section globale (Insérer | Écraser)
  if (wanted.includes('p3-1')) {
    await recordSingleLoop(
      browser, ffmpegBin, netStats, demoPresetJson, 'p3-1', theme,
      async (page, cursor) => {
        await page.locator('[data-tour-id="header-tab-timeline"]').click();
        await page.locator('.timeline-sequencer-container').waitFor({ state: 'visible', timeout: 10000 });
        await page.waitForTimeout(500);
        await smoothMoveCursor(page, cursor, 360, 190, 100);
      },
      async (page, cursor) => {
        await page.waitForTimeout(300);
        // Tirer la poignée droite [data-testid="section-resize-right-sec_intro"] sur les mesures occupées suivantes
        const grip = page.locator('[data-testid="section-resize-right-sec_intro"]').first();
        const gBox = await grip.boundingBox().catch(() => null);
        if (gBox) {
          const startX = gBox.x + gBox.width / 2;
          const startY = gBox.y + gBox.height / 2;
          await smoothMoveCursor(page, cursor, startX, startY, 360);
          await page.mouse.down();
          await smoothMoveCursor(page, cursor, startX + 340, startY, 560);
          await page.mouse.up();
          await page.waitForTimeout(280);
        }

        // Survoler les boutons [ Écraser ] et [ Insérer (Décaler la suite) ] dans la modale de conflit
        const insertBtn = page.locator('[data-testid="section-conflict-insert-btn"]');
        const overwriteBtn = page.locator('[data-testid="section-conflict-overwrite-btn"]');
        if (await overwriteBtn.isVisible().catch(() => false)) {
          const ob = await overwriteBtn.boundingBox();
          if (ob) await smoothMoveCursor(page, cursor, ob.x + ob.width / 2, ob.y + ob.height / 2, 360);
          await page.waitForTimeout(300);
          const ib = await insertBtn.boundingBox();
          if (ib) await smoothMoveCursor(page, cursor, ib.x + ib.width / 2, ib.y + ib.height / 2, 360);
        }
        await page.waitForTimeout(1100);
      }
    );
  }

  // 6. p4-3 : Console Mixeur en lecture — faders des Bus avec VU-mètres animés, bouton [ Ø ] et jauge ambrée GR du compresseur de bus active
  if (wanted.includes('p4-3')) {
    await recordSingleLoop(
      browser, ffmpegBin, netStats, demoPresetJson, 'p4-3', theme,
      async (page, cursor) => {
        await page.locator('[data-tour-id="header-tab-mixer"]').click();
        await page.waitForTimeout(550);
        // Lancer la lecture pour animer les VU-mètres et la jauge ambrée GR du compresseur de Bus
        await page.locator('[data-tour-id="transport-play-btn"]').click();
        await page.waitForTimeout(600);
        await smoothMoveCursor(page, cursor, 260, 360, 100);
      },
      async (page, cursor) => {
        await page.waitForTimeout(900);
        // Survoler la jauge COMP / GR du premier Bus
        const compBtn = page.locator('button[aria-label*="Compresseur"], button[title*="COMP"]').first();
        if (await compBtn.isVisible().catch(() => false)) {
          const cb = await compBtn.boundingBox();
          if (cb) await smoothMoveCursor(page, cursor, cb.x + 28, cb.y + cb.height / 2, 520);
        }
        await page.waitForTimeout(800);
        // Cliquer un bouton d'inversion de phase [ Ø ] sur une tranche voisine
        const phaseBtn = page.locator('button[title*="phase"], button[title*="polarit"], button:has-text("Ø")').first();
        if (await phaseBtn.isVisible().catch(() => false)) {
          await clickCenter(page, cursor, phaseBtn, 520);
        }
        await page.waitForTimeout(1200);
      }
    );
  }

  // 7–9. Scènes MIDI & Live REC (p2-5, p2-6, p4-6)
  await captureMidiAnimatedLoops(wanted, browser, ffmpegBin, netStats, demoPresetJson, theme, recordSingleLoop);

  // 10–12. Scènes spatiales (p4-7 Mini-Mixeur unifié, p4-8 La Place 140°, p5-5 Nouveau Morceau)
  await captureSpatialAnimatedLoops(wanted, browser, ffmpegBin, netStats, demoPresetJson, theme, recordSingleLoop);
}

function verifyGeneratedFilesAndPrintTable(ffmpegBin, onlySet = null) {
  const rows = [];
  const errors = [];
  const targetIds = onlySet ? ALL_IDS.filter((id) => onlySet.has(id)) : ALL_IDS;

  for (const id of targetIds) {
    const isLoop = LOOP_IDS.includes(id);
    const ext = isLoop ? 'webm' : 'webp';
    for (const theme of ['light', 'dark']) {
      const filename = `${id}-${theme}.${ext}`;
      const fullPath = path.join(OUT_DIR, filename);
      if (!fs.existsSync(fullPath)) {
        errors.push(`Fichier manquant : ${filename}`);
        continue;
      }
      const sizeBytes = fs.statSync(fullPath).size;
      const sizeKb = +(sizeBytes / 1024).toFixed(1);
      if (sizeBytes <= 8 * 1024) {
        errors.push(`Fichier trop léger (<= 8 Ko, risque d'image vide/noire) : ${filename} (${sizeKb} Ko)`);
      }

      const info = probeMediaInfo(ffmpegBin, fullPath);
      const meanMatches = [...info.stderr.matchAll(/mean:\[(\d+)\s+(\d+)\s+(\d+)/g)];
      const stdevMatches = [...info.stderr.matchAll(/stdev:\[([\d.]+)\s+([\d.]+)\s+([\d.]+)/g)];
      if (meanMatches.length === 0) {
        errors.push(`Décodage FFmpeg invalide pour ${filename}`);
      } else {
        const m = meanMatches[Math.floor(meanMatches.length / 2)];
        const s = stdevMatches[Math.floor(stdevMatches.length / 2)];
        const lumaMean = Number(m[1]);
        const lumaStdev = s ? Number(s[1]) : 10;
        if (lumaMean < 5 || lumaStdev < 2) {
          errors.push(`Média suspect (uniforme ou noir, mean=${lumaMean}, stdev=${lumaStdev}) : ${filename}`);
        }
      }

      rows.push({ id, kind: isLoop ? 'loop (.webm)' : 'image (.webp)', theme, filename, sizeKb });
    }
  }

  console.log('\n┌────────┬───────────────┬─────────┬──────────────────────┬────────────┐');
  console.log('│ Fiche  │ Type          │ Thème   │ Fichier              │ Taille     │');
  console.log('├────────┼───────────────┼─────────┼──────────────────────┼────────────┤');
  for (const r of rows) {
    console.log(
      `│ ${r.id.padEnd(6)} │ ${r.kind.padEnd(13)} │ ${r.theme.padEnd(7)} │ ${r.filename.padEnd(20)} │ ${String(r.sizeKb + ' Ko').padStart(10)} │`
    );
  }
  console.log('└────────┴───────────────┴─────────┴──────────────────────┴────────────┘');
  const totalKb = rows.reduce((acc, r) => acc + r.sizeKb, 0);
  console.log(`Total des ${rows.length} médias dans public/guide/ : ${(totalKb / 1024).toFixed(2)} Mo (${totalKb.toFixed(1)} Ko)`);

  if (errors.length > 0) {
    throw new Error('Contrôle qualité visuel en échec :\n  - ' + errors.join('\n  - '));
  }
}

function resolveLocalChromiumExecutable() {
  try {
    const defaultExe = chromium.executablePath();
    if (defaultExe && fs.existsSync(defaultExe)) return defaultExe;
  } catch {}

  const pwRoot = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'ms-playwright');
  if (fs.existsSync(pwRoot)) {
    const dirs = fs.readdirSync(pwRoot).filter((d) => d.startsWith('chromium-')).sort().reverse();
    for (const d of dirs) {
      for (const sub of ['chrome-win64', 'chrome-win']) {
        const candidate = path.join(pwRoot, d, sub, 'chrome.exe');
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }

  const sysChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  if (fs.existsSync(sysChrome)) return sysChrome;
  return undefined;
}

async function main() {
  const onlySet = parseOnlyFilter();
  const ffmpegBin = resolveFfmpegBinary();
  const demoPresetJson = buildDemoPresetPayload(REPO_ROOT);
  const netStats = createFirewallStats();
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const spawnedVite = await ensureLocalViteServer();
  let browser = null;

  try {
    const executablePath = resolveLocalChromiumExecutable();
    browser = await chromium.launch({
      executablePath,
      headless: process.env.HEADED !== '1',
      args: [
        '--autoplay-policy=no-user-gesture-required',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
      ],
    });

    for (const theme of ['light', 'dark']) {
      await captureStaticImagesForTheme(browser, ffmpegBin, netStats, demoPresetJson, theme, onlySet);
      await captureAnimatedLoopsForTheme(browser, ffmpegBin, netStats, demoPresetJson, theme, onlySet);
    }

    console.log('\n=== BILAN PARE-FEU RÉSEAU LOCALHOST STRICT ===');
    console.log(`  Requêtes locales autorisées (localhost/127.0.0.1/data:/blob:) : ${netStats.allowedLocal}`);
    console.log(`  Requêtes externes bloquées (blockedbyclient)                  : ${netStats.blockedExternal}`);
    console.log(`  Hôtes externes bloqués                                        : ${[...netStats.blockedHosts].join(', ') || 'aucun'}`);
    console.log(`  Requêtes externes passées                                     : ${netStats.passedExternal}`);

    if (netStats.passedExternal !== 0) {
      throw new Error(`ALERTE SÉCURITÉ : ${netStats.passedExternal} requête(s) externe(s) non bloquée(s) !`);
    }

    verifyGeneratedFilesAndPrintTable(ffmpegBin, onlySet);
  } finally {
    if (browser) await browser.close();
    if (spawnedVite) {
      spawnedVite.kill();
    }
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('\n❌ [capture-guide-media] Échec :', err);
  process.exit(1);
});
