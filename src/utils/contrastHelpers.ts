/**
 * Utilitaires centraux de luminance perçue et contraste automatique Noir / Blanc Crème Cordel.
 */

const LEGACY_CORDEL_VAR_HEX: Record<string, string> = {
  '--cordel-wood': '#8b2a1a',
  '--cordel-accent': '#b94a2c',
  '--cordel-accent-readable': '#d96846',
  '--cordel-gold': '#d4af37',
  '--cordel-status-danger': '#c94a38',
  '--cordel-status-success': '#2f9e66',
  '--reverb-color': '#2a5c8a',
  '--disto-color': '#c25e1a',
  '--cordel-parchment-bg': '#f4ecd8',
  '--cordel-paper-surface': '#f4ecd8',
  '--cordel-on-accent': '#f4ecd8',
  '--cordel-ink-dark': '#1a1a1a',
  '--cordel-paper-ink': '#1a1a1a',
  '--cordel-teal': '#0f766e',
  '--cordel-border': '#57534e',
};

export function resolveColorToHex(rawColor?: string): string | null {
  if (!rawColor) return null;
  const trimmed = rawColor.trim();
  if (!trimmed || trimmed === 'transparent') return null;

  if (trimmed.startsWith('var(')) {
    for (const [token, hex] of Object.entries(LEGACY_CORDEL_VAR_HEX)) {
      if (trimmed.includes(token)) return hex;
    }
    return null;
  }

  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    const toHex = (n: string) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0');
    return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }

  const clean = trimmed.replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{8}$/.test(clean)) {
    return `#${clean.slice(0, 6).toLowerCase()}`;
  }
  return null;
}

export function getPerceivedLuminance(hexColor?: string): number | null {
  const normalized = resolveColorToHex(hexColor);
  if (!normalized) return null;
  const hex = normalized.slice(1);
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Retourne '#1a1a1a' (encre noire) sur teinte claire (luminance > 150)
 * ou '#f4ecd8' (parchemin clair) sur teinte sombre.
 */
export function getContrastTextColor(hexColor?: string): '#1a1a1a' | '#f4ecd8' {
  const lum = getPerceivedLuminance(hexColor);
  if (lum === null) return '#f4ecd8';
  return lum > 150 ? '#1a1a1a' : '#f4ecd8';
}

export function isDarkContrastText(textColor?: string): boolean {
  return (
    textColor === '#1a1a1a' ||
    textColor === 'var(--cordel-ink-dark)' ||
    textColor === 'var(--cordel-paper-ink)'
  );
}
