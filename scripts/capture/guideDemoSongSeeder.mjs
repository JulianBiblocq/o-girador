/**
 * guideDemoSongSeeder.mjs — Pare-feu localhost strict, curseur SVG 1280x720 & morceau démo RAM hors-ligne.
 * Aucune écriture Cloud, aucun identifiant, 0 requête externe autorisée.
 */
import fs from 'fs';
import path from 'path';

export function createFirewallStats() {
  return {
    allowedLocal: 0,
    blockedExternal: 0,
    passedExternal: 0,
    blockedHosts: new Set(),
  };
}

export function buildDemoPresetPayload(repoRoot) {
  const raw = JSON.parse(fs.readFileSync(path.join(repoRoot, 'public', 'presets', '_convencao_2.json'), 'utf8'));
  const totalMeasures = raw.totalMeasures || 12;
  const existingSignals = Array.isArray(raw.metadata?.rhythmSignals) ? raw.metadata.rhythmSignals : [];
  const paradaSvgDataUri =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#f4ecd8"/><path d="M40 96 V48 a6 6 0 0 1 12 0 V42 a6 6 0 0 1 12 0 V45 a6 6 0 0 1 12 0 V54 a6 6 0 0 1 11 2 v26 c0 14-10 22-24 22 H50 c-10 0-18-6-22-16 l-7-16 a6 6 0 0 1 10-5 l9 12 Z" fill="none" stroke="#1a1a1a" stroke-width="5" stroke-linejoin="round"/><line x1="52" y1="48" x2="52" y2="72" stroke="#1a1a1a" stroke-width="3.5"/><line x1="64" y1="45" x2="64" y2="72" stroke="#1a1a1a" stroke-width="3.5"/><line x1="76" y1="52" x2="76" y2="74" stroke="#1a1a1a" stroke-width="3.5"/></svg>'
    );

  const demoSignals = [
    ...existingSignals.map((s, idx) => ({
      ...s,
      name: idx === 0 ? 'Appel Luanda' : idx === 1 ? 'Virada Convenção' : (s.name || `Signe ${idx + 1}`),
    })),
    { id: 'local_sig_parada', name: 'Signe Parada', image: paradaSvgDataUri, beatsCount: 4 },
  ];

  // Convertir les pistes de _convencao_2 (version 2 -> version 3) en préservant toute la structure native
  const baseTracks = JSON.parse(JSON.stringify(raw.tracks || []))
    .filter((t) => t.instrumentIdx !== 9) // retirer l'ancienne piste vocale vide v2
    .map((t) => {
      if (t.instrumentIdx === 8) t.instrumentIdx = 9; // Apito en v3 = index 9
      if ((t.instrumentIdx === 0 || t.instrumentIdx === 1 || t.isLinkFolder) && Array.isArray(t.patterns) && t.patterns.length > 0) {
        const p0 = t.patterns[0];
        const baseSteps = Array.isArray(p0.activeSteps) ? [...p0.activeSteps] : Array(16).fill(0);
        const v1 = [...baseSteps]; v1[0] = 'D'; v1[2] = 'E'; v1[14] = 'D'; v1[15] = 'E';
        const v2 = [...baseSteps]; v2[6] = 'A'; v2[12] = 'D'; v2[13] = 'd';
        p0.variations = [
          {
            id: `var_1avez_${t.id}`,
            name: 'Amorce de bloc',
            steps: v1,
            volumes: Array(16).fill(76),
            decays: Array(16).fill(10),
            playFirstTimeOnly: true,
            probability: 100,
          },
          {
            id: `var_pct_${t.id}`,
            name: 'Relance syncopée',
            steps: v2,
            volumes: Array(16).fill(72),
            decays: Array(16).fill(10),
            playFirstTimeOnly: false,
            probability: 35,
          },
        ];
        if (t.instrumentIdx === 1 && t.linkedToTrackId) {
          p0.activeSteps = Array(16).fill(0);
          p0.activeSteps[4] = 'D';
          p0.activeSteps[10] = 'A';
          p0.activeSteps[14] = 'E';
        }
      }
      return t;
    });

  // Ajouter un vrai Bus Toada (Puxador + Coro + Pre-Roll d'anacrouse + Grammaire v2)
  const toadaBusId = 990100;
  const puxId = 990101;
  const coroId = 990102;
  const puxPatId = 990201;
  const coroPatId = 990202;

  const preSteps = Array(16).fill(0);
  const preLyrics = Array(16).fill('');
  const preNotes = Array(16).fill('');
  preSteps[12] = 'P'; preLyrics[12] = 'Ô'; preNotes[12] = 'G4';
  preSteps[14] = 'P'; preLyrics[14] = 'LÁ'; preNotes[14] = 'A4';

  baseTracks.push(
    {
      id: toadaBusId,
      customName: 'Toada',
      instrumentIdx: 12,
      isBusFolder: true,
      isToadaBus: true,
      patterns: [],
      isMute: false,
      isSolo: false,
      isHidden: false,
      volumeVal: 78,
      reverbVal: 12,
      panVal: 0,
      selectedPatternId: 0,
    },
    {
      id: puxId,
      customName: 'Puxador',
      instrumentIdx: 10,
      busId: String(toadaBusId),
      patterns: [
        {
          id: puxPatId,
          name: 'Appel Puxador',
          steps: 16,
          timeSignature: '4/4',
          activeSteps: ['P', 0, 'P', 0, 'P', 0, '_', 0, '0', 0, 'P', 0, 'P', 0, '_', 0],
          lyrics: ['VA-', '', 'MOS', '', 'GI-', '', '_', '', '0', '', 'RAR', '', 'NA', '', '_', ''],
          notes: ['C5', '', 'B4', '', 'A4', '', 'G4', '', '', '', 'A4', '', 'G4', '', 'E4', ''],
          volumes: Array(16).fill(75),
          decays: Array(16).fill(10),
          preRollActiveSteps: preSteps,
          preRollLyrics: preLyrics,
          preRollNotes: preNotes,
          preRollVolumes: Array(16).fill(75),
          preRollDecays: Array(16).fill(10),
          measureAssignments: Array.from({ length: totalMeasures }, (_, m) => m % 2 === 0),
          variations: [],
        },
      ],
      isMute: false,
      isSolo: false,
      isHidden: false,
      volumeVal: 78,
      reverbVal: 14,
      panVal: -8,
      selectedPatternId: puxPatId,
    },
    {
      id: coroId,
      customName: 'Coro',
      instrumentIdx: 11,
      busId: String(toadaBusId),
      patterns: [
        {
          id: coroPatId,
          name: 'Réponse Coro',
          steps: 16,
          timeSignature: '4/4',
          activeSteps: ['C', 0, 'C', 0, '_', 0, '0', 0, 'C', 0, 'C', 0, '_', 0, 0, 0],
          lyrics: ['Ô', '', 'BA-', '', '_', '', '0', '', 'QUE', '', 'BO-', '', '_', '', '', ''],
          notes: ['E4', '', 'G4', '', 'A4', '', '', '', 'G4', '', 'E4', '', 'D4', '', '', ''],
          volumes: Array(16).fill(74),
          decays: Array(16).fill(10),
          measureAssignments: Array.from({ length: totalMeasures }, (_, m) => m % 2 === 1),
          variations: [],
        },
      ],
      isMute: false,
      isSolo: false,
      isHidden: false,
      volumeVal: 76,
      reverbVal: 18,
      panVal: 8,
      selectedPatternId: coroPatId,
    }
  );

  return JSON.stringify({
    ...raw,
    version: 3,
    bpm: 96,
    tracks: baseTracks,
    letras: '[M1•1] <u>V</u>a<u>m</u>os <u>g</u>irar na Roda\n[M2•1] Ô Baque Virado',
    metadata: {
      toada: 'Baque da Virada',
      nacao: 'Maracatu de Baque Virado',
      compositor: 'Atelier O Girador',
      ritmo: 'Luanda & Convenção',
      youtubeUrl: '',
      rhythmSignals: demoSignals,
    },
    songSections: [
      { id: 'sec_intro', name: 'Intro Luanda', startMeasure: 0, endMeasure: 1, color: '#74b9ff', repeatCount: 2, level: 0 },
      { id: 'sec_conv', name: 'Convenção', startMeasure: 2, endMeasure: 5, color: '#f19066', repeatCount: 1, level: 0 },
      { id: 'sec_baque', name: 'Baque Virado', startMeasure: 6, endMeasure: 9, color: '#55efc4', repeatCount: 2, level: 0 },
    ],
    songMarkers: [
      { id: 'mk_1', name: 'Entrée', measure: 0, color: '#74b9ff' },
      { id: 'mk_2', name: 'Appel Mestre', measure: 2, color: '#e08283' },
      { id: 'mk_3', name: 'Relance', measure: 6, color: '#55efc4' },
    ],
    measureTimeSigs: ['4/4', '4/4', '2/4', '4/4', '12/8', '4/4', '4/4', '4/4', '4/4', '4/4', '4/4', '4/4'],
    measureBpms: [96, 96, 106, 116, 102, 96, 96, 104, 110, 104, 96, 96],
    measureBpmTransitions: ['immediate', 'ramp', 'bezier', 'ramp', 'immediate', 'immediate', 'ramp', 'bezier', 'ramp', 'immediate', 'immediate', 'immediate'],
    measureVols: [85, 92, 100, 76, 88, 95, 85, 90, 100, 82, 74, 65],
    measureVolTransitions: ['ramp', 'bezier', 'ramp', 'bezier', 'immediate', 'ramp', 'ramp', 'bezier', 'ramp', 'ramp', 'bezier', 'immediate'],
  });
}

/**
 * Installe le coupe-circuit réseau obligatoire AVANT tout page.goto().
 * Liste blanche stricte : localhost, 127.0.0.1, data: et blob:.
 */
export async function installStrictLocalhostFirewall(context, stats, demoPresetJson) {
  await context.route('**/*', async (route) => {
    const rawUrl = route.request().url();
    try {
      const parsed = new URL(rawUrl);
      const isDataOrBlob = parsed.protocol === 'data:' || parsed.protocol === 'blob:';
      const isLocalHttp =
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');

      if (isLocalHttp && parsed.pathname === '/__guide_demo_preset__.json' && demoPresetJson) {
        stats.allowedLocal++;
        await route.fulfill({
          status: 200,
          contentType: 'application/json; charset=utf-8',
          body: demoPresetJson,
        });
        return;
      }

      if (isDataOrBlob || isLocalHttp) {
        stats.allowedLocal++;
        await route.continue();
        return;
      }

      stats.blockedExternal++;
      stats.blockedHosts.add(parsed.hostname || parsed.protocol);
    } catch {
      stats.blockedExternal++;
      stats.blockedHosts.add('malformed-url');
    }
    await route.abort('blockedbyclient');
  });

  context.on('response', (response) => {
    try {
      const parsed = new URL(response.url());
      const ok =
        parsed.protocol === 'data:' ||
        parsed.protocol === 'blob:' ||
        ((parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
          (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'));
      if (!ok) stats.passedExternal++;
    } catch {
      stats.passedExternal++;
    }
  });
}

export const GUIDE_CURSOR_INIT_SCRIPT = `
(() => {
  if (window.__OG_GUIDE_CURSOR_MOUNTED__) return;
  window.__OG_GUIDE_CURSOR_MOUNTED__ = true;

  function mountGuideCursor() {
    if (!document.body || document.getElementById('__og_capture_cursor__')) return;
    const style = document.createElement('style');
    style.textContent = \`
      * { cursor: none !important; }
      #__og_capture_cursor__ {
        position: fixed; left: 0; top: 0; width: 26px; height: 26px;
        pointer-events: none; z-index: 2147483647;
        transform: translate3d(640px, 360px, 0);
        will-change: transform, opacity;
        filter: drop-shadow(1.5px 2px 2px rgba(0,0,0,0.55));
      }
      .__og_click_ripple__ {
        position: fixed; left: 0; top: 0; width: 36px; height: 36px;
        margin-left: -18px; margin-top: -18px; border-radius: 9999px;
        border: 3px solid var(--cordel-accent);
        background: color-mix(in srgb, var(--cordel-accent) 24%, transparent);
        pointer-events: none; z-index: 2147483646;
        will-change: transform, opacity;
      }
    \`;
    document.head.appendChild(style);

    const cursor = document.createElement('div');
    cursor.id = '__og_capture_cursor__';
    cursor.innerHTML = \`
      <svg viewBox="0 0 28 28" width="26" height="26" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 2 L3 23 L9 17.5 L13.2 25.5 L16.8 23.8 L12.5 15.8 L20.5 15.8 Z"
              fill="var(--cordel-bg)" stroke="var(--cordel-text)" stroke-width="2.2" stroke-linejoin="round"/>
        <circle cx="5.5" cy="5.5" r="1.6" fill="var(--cordel-accent)"/>
      </svg>
    \`;
    document.body.appendChild(cursor);

    window.__setGuideCursorVisible = (visible) => {
      cursor.style.opacity = visible ? '1' : '0';
    };

    window.addEventListener('pointermove', (e) => {
      cursor.style.transform = \`translate3d(\${Math.round(e.clientX)}px, \${Math.round(e.clientY)}px, 0)\`;
    }, { passive: true, capture: true });

    window.addEventListener('pointerdown', (e) => {
      if (cursor.style.opacity === '0') return;
      const ripple = document.createElement('div');
      ripple.className = '__og_click_ripple__';
      ripple.style.transform = \`translate3d(\${Math.round(e.clientX)}px, \${Math.round(e.clientY)}px, 0) scale(0.35)\`;
      document.body.appendChild(ripple);
      const anim = ripple.animate(
        [
          { transform: \`translate3d(\${Math.round(e.clientX)}px, \${Math.round(e.clientY)}px, 0) scale(0.35)\`, opacity: 0.95 },
          { transform: \`translate3d(\${Math.round(e.clientX)}px, \${Math.round(e.clientY)}px, 0) scale(1.65)\`, opacity: 0 },
        ],
        { duration: 380, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
      );
      anim.onfinish = () => ripple.remove();
    }, { passive: true, capture: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountGuideCursor, { once: true });
  } else {
    mountGuideCursor();
  }
})();
`;

export function buildThemeAndLangInitScript(theme) {
  return `
    try {
      localStorage.setItem('o-girador-theme', '${theme}');
      localStorage.setItem('o_girador_lang', 'fr');
      localStorage.setItem('ogirador_has_seen_welcome', 'true');
      localStorage.setItem('ogirador_bt_profiles_v1', JSON.stringify({ hasCompletedOnboarding: true, activeProfileId: 'speaker', bluetoothVisualOffsetMs: 0 }));
      localStorage.setItem('o_girador_offline_drafts_v1', JSON.stringify([
        { id: 'draft_demo_1', name: 'Baque da Virada (Chantier)', presetData: { bpm: 96, totalMeasures: 12, isDraft: true }, savedAt: 1764580000000 }
      ]));
      document.documentElement.setAttribute('data-theme', '${theme}');
      document.documentElement.classList.toggle('dark', '${theme}' === 'dark');
    } catch (_) {}
  `;
}

/**
 * Polissage RAM après audio.applyPreset : Bus Compressors actifs & Phase [ Ø ] via actions Zustand officielles.
 */
export async function polishDemoSongInRam(page, theme) {
  await page.evaluate(async (targetTheme) => {
    document.documentElement.setAttribute('data-theme', targetTheme);
    document.documentElement.classList.toggle('dark', targetTheme === 'dark');
    localStorage.setItem('o-girador-theme', targetTheme);

    const store = window.useSequencerStore;
    if (!store) throw new Error('window.useSequencerStore introuvable');
    const st = store.getState();
    st.setLang('fr');
    st.setIsPracticeMode(false);

    // 1. Activer les compresseurs de Bus parallèles (pour jauge GR active dans p4-3)
    for (const t of store.getState().tracks) {
      if (t.isBusFolder && t.instrumentIdx !== 12 && !t.busCompressor?.enabled) {
        store.getState().toggleBusCompressor(t.id);
        store.getState().updateBusCompressor(
          t.id,
          { thresholdDb: -32, ratio: 6, attackMs: 5, releaseMs: 110, mixPct: 72, makeupDb: 3 },
          { skipUndo: true }
        );
      }
    }

    // 2. Activer [ Ø ] (inversion de polarité) sur le Meião
    const meiao = store.getState().tracks.find((t) => t.instrumentIdx === 1);
    if (meiao && !meiao.phaseInverted) {
      store.getState().toggleTrackPhaseInvert(meiao.id);
    }
  }, theme);
}
