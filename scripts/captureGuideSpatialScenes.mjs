/**
 * captureGuideSpatialScenes.mjs — Mises en scène hors-ligne des 3 fiches p4-7, p4-8 et p5-5 (Clair & Sombre, boucles .webm ~4,2 s).
 * - p4-7 : Mini-Mixeur de Pupitre unifié (badge [ ×N ] -> [ Centrer (C) ] -> glisser d'un pion sur le cône 140° embarqué).
 * - p4-8 : « La Place » 140° globale depuis le Master (glisser en angle et en distance, lecture PAN / dB en miroir de la Console).
 * - p5-5 : MENU > Créer une roda -> fenêtre Nouveau Morceau (4 portes d'entrée) -> Assistant du Mestre -> Formation Express.
 * Toutes les scènes tournent sur le morceau de démonstration en RAM, derrière le pare-feu localhost strict du studio.
 */
import { smoothMoveCursor } from './capture/captureCursorOverlay.mjs';

async function clickCenter(page, cursor, locator, durationMs = 320) {
  const first = locator.first();
  await first.waitFor({ state: 'visible', timeout: 8000 });
  await first.scrollIntoViewIfNeeded().catch(() => {});
  const box = await first.boundingBox();
  if (!box) throw new Error('Élément cible sans boundingBox');
  const tx = box.x + box.width / 2, ty = box.y + box.height / 2;
  await smoothMoveCursor(page, cursor, tx, ty, durationMs);
  await page.mouse.click(tx, ty);
  return { x: tx, y: ty, box };
}

async function dragLocator(page, cursor, locator, dx, dy, durationMs = 620) {
  const box = await locator.first().boundingBox();
  if (!box) return;
  const sx = box.x + box.width / 2, sy = box.y + box.height / 2;
  await smoothMoveCursor(page, cursor, sx, sy, 300);
  await page.mouse.down();
  await smoothMoveCursor(page, cursor, sx + dx, sy + dy, durationMs);
  await page.mouse.up();
}

/** Escouade démo : Caixa ×3 décalée à gauche (axe G45) pour que la Bascule Globale et l'écart soient lisibles. */
async function seedCaixaSquad(page) {
  return page.evaluate(() => {
    const s = window.useSequencerStore.getState();
    const cx = s.tracks.find((t) => t.instrumentIdx === 3 && !t.isBusFolder && !t.isLinkFolder);
    if (!cx) throw new Error('Piste Caixa introuvable pour les scènes spatiales');
    s.setTrackSectionPlayers(cx.id, [
      { id: 'cx_p1', x: 36, y: 62, panVal: -28, volumeVal: 75, detuneCents: -0.6 },
      { id: 'cx_p2', x: 50, y: 50, panVal: 0, volumeVal: 70, detuneCents: 0.4 },
      { id: 'cx_p3', x: 64, y: 62, panVal: 28, volumeVal: 72, detuneCents: 1.1 },
    ]);
    s.setTrackPan(cx.id, -45);
    return cx.id;
  });
}

export async function captureSpatialAnimatedLoops(wanted, browser, ffmpegBin, netStats, demoPresetJson, theme, recordSingleLoop) {
  // 1. p4-7 : Mini-Mixeur de Pupitre unifié
  if (wanted.includes('p4-7')) {
    let trackId = 0;
    await recordSingleLoop(
      browser, ffmpegBin, netStats, demoPresetJson, 'p4-7', theme,
      async (page, cursor) => {
        trackId = await seedCaixaSquad(page);
        await page.locator('[data-tour-id="header-tab-mixer"]').click();
        await page.waitForTimeout(550);
        await smoothMoveCursor(page, cursor, 520, 420, 100);
      },
      async (page, cursor) => {
        await clickCenter(page, cursor, page.locator(`[data-testid="section-squad-badge-${trackId}"]`), 420);
        await page.locator('[data-testid="section-squad-mini-mixer-modal"]').waitFor({ state: 'visible', timeout: 8000 });
        await page.locator('[data-testid="section-stage-pion-2"]').waitFor({ state: 'visible', timeout: 5000 });
        await page.waitForTimeout(700);
        await clickCenter(page, cursor, page.locator('[data-testid="section-global-pan-center"]'), 420);
        await page.waitForTimeout(600);
        await dragLocator(page, cursor, page.locator('[data-testid="section-stage-pion-3"]'), 54, -38, 700);
        await page.waitForTimeout(900);
      },
      6600
    );
  }

  // 2. p4-8 : « La Place » 140° globale en miroir de la Console
  if (wanted.includes('p4-8')) {
    await recordSingleLoop(
      browser, ffmpegBin, netStats, demoPresetJson, 'p4-8', theme,
      async (page, cursor) => {
        await seedCaixaSquad(page);
        await page.locator('[data-tour-id="header-tab-mixer"]').click();
        await page.waitForTimeout(550);
        await smoothMoveCursor(page, cursor, 1180, 420, 100);
      },
      async (page, cursor) => {
        await clickCenter(page, cursor, page.locator('[data-testid="open-global-la-place-btn"]'), 420);
        await page.locator('[data-testid="global-stage-place-modal"]').waitFor({ state: 'visible', timeout: 8000 });
        await page.waitForTimeout(700);
        const pawns = page.locator('[data-testid^="global-stage-pawn-"]');
        await dragLocator(page, cursor, pawns.nth(1), -90, 60, 760);
        await page.waitForTimeout(350);
        await dragLocator(page, cursor, pawns.nth(0), 120, -70, 760);
        await page.waitForTimeout(900);
      },
      6600
    );
  }

  // 3. p5-5 : Nouveau Morceau -> Assistant du Mestre -> Formation Express
  if (wanted.includes('p5-5')) {
    await recordSingleLoop(
      browser, ffmpegBin, netStats, demoPresetJson, 'p5-5', theme,
      async (page, cursor) => {
        await smoothMoveCursor(page, cursor, 760, 300, 100);
      },
      async (page, cursor) => {
        await clickCenter(page, cursor, page.locator('[data-tour-id="header-menu-btn"]'), 360);
        await page.waitForTimeout(350);
        await clickCenter(page, cursor, page.getByRole('button', { name: /Créer une roda/i }), 380);
        await page.getByText(/Nouveau Morceau/i).first().waitFor({ state: 'visible', timeout: 8000 });
        await page.waitForTimeout(600);
        const cards = page.locator('button', { hasText: /Roda vide|Assistant du Mestre|gabarit|Importer Partition/i });
        const n = Math.min(await cards.count(), 4);
        for (let i = 0; i < n; i++) {
          const b = await cards.nth(i).boundingBox();
          if (b) await smoothMoveCursor(page, cursor, b.x + b.width / 2, b.y + b.height / 2, 160);
        }
        await clickCenter(page, cursor, page.getByRole('button', { name: /Assistant du Mestre/i }), 380);
        await page.getByText(/L'Assistant du Mestre/i).first().waitFor({ state: 'visible', timeout: 8000 });
        await page.waitForTimeout(250);
        const formation = page.getByRole('button', { name: /Roda compacte|Batuque classique/i }).first();
        if (await formation.isVisible().catch(() => false)) await clickCenter(page, cursor, formation, 380);
        await page.waitForTimeout(1700);
      },
      11000
    );
  }
}
