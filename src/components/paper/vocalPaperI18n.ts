/**
 * Dictionnaire bilingue FR | PT-BR de l'Atelier Papier du Chant (Toada).
 */
const FR = {
  tabPrint: "1. Panier d'Impression (A4 Paysage N&B)",
  tabScan: '2. Photographier / Injecter dans Puxador & Coro',
  masterBpmPrefix: 'BPM maître Batuque :',
  toadaTitleLabel: 'Titre Toada :',
  opticalKeyBtn: 'Clé optique',
  addPhotosBtn: 'Ajouter photo(s)',
  opticalKeyPlaceholder: "Clé d'accès du service de lecture optique...",
  dropPhotosPrompt: 'Cliquez pour ajouter vos photos (Feuille Séquence + Feuilles Patterns P1..Pn)',
  pageLabel: 'Page',
  targetSummary: (bpm: number) => `Cible : Pistes 5. Puxador (idx 10) & 6. Coro (idx 11) • Percussions & BPM (${bpm}) intacts`,
  scanningBtn: 'Lecture optique...',
  scanAndInjectBtn: 'Lire et injecter dans le morceau',
  scanningStatus: 'Lecture optique des feuilles de chant en cours...',
  scanFailedFallback: 'Lecture optique impossible',
  injectedStatus: (count: number, bpm: number) => `${count} pattern(s) injectés dans 5. Puxador & 6. Coro (BPM Batuque ${bpm} préservé).`,
  previewBtn: 'Aperçu',
  previewHeader: 'Aperçu A4 Paysage',
  previewIframeTitle: 'Aperçu A4 Paysage',
  closeBtn: 'Fermer',
  footerFormatNote: 'Ouverture directe en A4 Paysage • 100 % N&B monochrome',
  printBatchBtn: (n: number) => `Imprimer le lot sélectionné (${n} feuille${n > 1 ? 's' : ''} A4 Paysage)`,
  numberingModes: {
    blank: 'Laisser [ P__ ] vierge (numérotation libre à la main)',
    continuous: 'Numéroter en continu sur tout le lot (P1..Pn)',
    per_sheet: 'Numéroter P1..P3 par feuille',
  },
  sheets: {
    sequence: {
      title: 'Feuille 1 — Séquence (Pux / Cor)',
      desc: 'Grille large M1..M32 A4 Paysage sur 2 lignes (Pux / Cor) pour attribuer P1..Pn, X (Pause) et Unisson.',
    },
    notes: {
      title: 'Feuille 2 — Patterns & Notes (Clavier + Syllabes)',
      desc: '3 systèmes A4 Paysage (8 temps libres) : Piano Roll A (en bas) -> G# (en haut), OCT (3/4/5) & SYLLABES ouverte.',
    },
    rhythm: {
      title: 'Feuille 3 — Paroles & Rythme seul',
      desc: '6 systèmes A4 Paysage (32 subdivisions) : bande TEMPS libre, bande RYTHME (5.5mm) + SYLLABES ouverte (11mm).',
    },
    instructions: {
      title: 'Feuille 4 — Guide & Instructions',
      desc: 'Mémo illustré A4 Paysage : grille 8 temps libres, tirets "-" intra-mots, élisions "E\'O" et traits (───).',
    },
  },
};

const PT: typeof FR = {
  tabPrint: '1. Cesta de Impressão (A4 Paisagem P&B)',
  tabScan: '2. Fotografar / Injetar em Puxador & Coro',
  masterBpmPrefix: 'BPM mestre Batuque:',
  toadaTitleLabel: 'Título da Toada:',
  opticalKeyBtn: 'Chave óptica',
  addPhotosBtn: 'Adicionar foto(s)',
  opticalKeyPlaceholder: 'Chave de acesso do serviço de leitura óptica...',
  dropPhotosPrompt: 'Clique para adicionar suas fotos (Folha Sequência + Folhas Padrões P1..Pn)',
  pageLabel: 'Página',
  targetSummary: (bpm) => `Destino: Faixas 5. Puxador (idx 10) & 6. Coro (idx 11) • Percussão & BPM (${bpm}) intactos`,
  scanningBtn: 'Leitura óptica...',
  scanAndInjectBtn: 'Ler e injetar na música',
  scanningStatus: 'Leitura óptica das folhas de canto em andamento...',
  scanFailedFallback: 'Leitura óptica indisponível',
  injectedStatus: (count, bpm) => `${count} padrão(ões) injetado(s) em 5. Puxador & 6. Coro (BPM Batuque ${bpm} preservado).`,
  previewBtn: 'Prévia',
  previewHeader: 'Prévia A4 Paisagem',
  previewIframeTitle: 'Prévia A4 Paisagem',
  closeBtn: 'Fechar',
  footerFormatNote: 'Abertura direta em A4 Paisagem • 100% P&B monocromático',
  printBatchBtn: (n) => `Imprimir lote selecionado (${n} folha${n > 1 ? 's' : ''} A4 Paisagem)`,
  numberingModes: {
    blank: 'Deixar [ P__ ] em branco (numeração livre à mão)',
    continuous: 'Numerar continuamente em todo o lote (P1..Pn)',
    per_sheet: 'Numerar P1..P3 por folha',
  },
  sheets: {
    sequence: {
      title: 'Folha 1 — Sequência (Pux / Cor)',
      desc: 'Grade ampla C1..C32 A4 Paisagem em 2 linhas (Pux / Cor) para atribuir P1..Pn, X (Pausa) e Uníssono.',
    },
    notes: {
      title: 'Folha 2 — Padrões & Notas (Teclado + Sílabas)',
      desc: '3 sistemas A4 Paisagem (8 tempos livres): Piano Roll A (embaixo) -> G# (em cima), OCT (3/4/5) & SÍLABAS aberta.',
    },
    rhythm: {
      title: 'Folha 3 — Letra & Ritmo apenas',
      desc: '6 sistemas A4 Paisagem (32 subdivisões): faixa TEMPOS livre, faixa RITMO (5.5mm) + SÍLABAS aberta (11mm).',
    },
    instructions: {
      title: 'Folha 4 — Guia & Instruções',
      desc: 'Guia ilustrado A4 Paisagem: grade 8 tempos livres, hífens "-" intra-palavras, elisões "E\'O" e traços (───).',
    },
  },
};

export type VocalPaperI18n = typeof FR;

export function getVocalPaperI18n(lang: 'fr' | 'pt'): VocalPaperI18n {
  return lang === 'pt' ? PT : FR;
}
