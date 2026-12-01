import React from 'react';
import { Check, Plus } from 'lucide-react';
import { Language } from '../../types';
import { CORDEL_MARKER_SECTION_PALETTE, DEFAULT_SECTION_COLOR } from '../../constants/cordelPalette';
import { getContrastTextColor, resolveColorToHex } from '../../utils/contrastHelpers';

interface CordelColorPalettePickerProps {
  value: string;
  onChange: (hexColor: string) => void;
  lang: Language;
  compact?: boolean;
}

export const CordelColorPalettePicker: React.FC<CordelColorPalettePickerProps> = ({
  value,
  onChange,
  lang,
  compact = false,
}) => {
  const normalizedValue = resolveColorToHex(value) || DEFAULT_SECTION_COLOR;
  const isPresetMatch = CORDEL_MARKER_SECTION_PALETTE.some(
    (s) => s.hex.toLowerCase() === normalizedValue
  );
  const isCustomActive = !isPresetMatch;
  const customContrast = getContrastTextColor(normalizedValue);

  const sizeClass = compact ? 'w-5 h-5' : 'w-7 h-7';
  const iconSize = compact ? 11 : 14;

  return (
    <div className={`flex flex-wrap ${compact ? 'gap-1.5' : 'gap-2'}`}>
      {CORDEL_MARKER_SECTION_PALETTE.map((swatch) => {
        const isActive = swatch.hex.toLowerCase() === normalizedValue;
        const tickColor = getContrastTextColor(swatch.hex);
        const label = lang === 'fr' ? swatch.labelFr : swatch.labelPt;

        return (
          <button
            key={swatch.hex}
            type="button"
            onClick={() => onChange(swatch.hex)}
            aria-label={label}
            aria-pressed={isActive}
            title={label}
            style={{ backgroundColor: swatch.hex, color: tickColor }}
            className={`${sizeClass} rounded-none flex items-center justify-center cursor-pointer transition-transform ${
              isActive
                ? 'border-2 border-[var(--cordel-ink-dark)] ring-2 ring-[var(--cordel-text)] scale-110 z-10 shadow-[1.5px_1.5px_0px_var(--cordel-ink-dark)]'
                : 'border border-[var(--cordel-ink-dark)]/60 hover:scale-105 opacity-95 hover:opacity-100'
            }`}
          >
            {isActive && <Check size={iconSize} strokeWidth={3} className="shrink-0 pointer-events-none" />}
          </button>
        );
      })}

      <label
        title={lang === 'fr' ? 'Couleur personnalisée' : 'Cor personalizada'}
        style={
          isCustomActive
            ? { backgroundColor: normalizedValue, color: customContrast }
            : undefined
        }
        className={`${sizeClass} rounded-none flex items-center justify-center cursor-pointer transition-transform ${
          isCustomActive
            ? 'border-2 border-[var(--cordel-ink-dark)] ring-2 ring-[var(--cordel-text)] scale-110 z-10 shadow-[1.5px_1.5px_0px_var(--cordel-ink-dark)]'
            : 'border-2 border-dashed border-[var(--cordel-border-strong)] bg-[var(--cordel-bg)] text-[var(--cordel-text)] hover:bg-[var(--cordel-text)] hover:text-[var(--cordel-bg)]'
        }`}
      >
        <input
          type="color"
          value={normalizedValue}
          onChange={(e) => onChange(e.target.value)}
          className="sr-only"
          aria-label={lang === 'fr' ? 'Choisir une teinte libre' : 'Escolher cor livre'}
        />
        {isCustomActive ? (
          <Check size={iconSize} strokeWidth={3} className="shrink-0 pointer-events-none" />
        ) : (
          <Plus size={compact ? 10 : 13} strokeWidth={2.5} className="shrink-0 pointer-events-none" />
        )}
      </label>
    </div>
  );
};
