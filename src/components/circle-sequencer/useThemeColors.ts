import { useRef, useEffect } from 'react';
import { ThemeColors, VoiceThemeColors } from './circleSequencerTypes';

const FALLBACK_VOICE_THEME: VoiceThemeColors = {
  voicePuxador: 'rgb(194, 94, 56)',
  voiceCoro: 'rgb(42, 157, 143)',
  voicePuxadorRim: 'rgb(233, 204, 168)',
  voiceCoroRim: 'rgb(179, 220, 216)',
  voiceAnacrusisRim: 'rgb(244, 236, 216)',
  voiceInkOnFill: 'rgb(255, 255, 255)',
};

const FALLBACK_BASE_THEME = {
  themeBg: 'rgb(244, 236, 216)',
  themeText: 'rgb(26, 26, 26)',
  themeBorder: 'rgb(26, 26, 26)',
  themeWood: 'rgb(139, 42, 26)',
  skinBg: 'rgb(244, 236, 216)',
  skinInk: 'rgb(26, 26, 26)',
  skinBorder: 'rgb(26, 26, 26)',
  skinWood: 'rgb(139, 42, 26)',
};

let activeVoiceThemeSnapshot: VoiceThemeColors = FALLBACK_VOICE_THEME;

export function getActiveVoiceThemeColors(): VoiceThemeColors {
  return activeVoiceThemeSnapshot;
}

export function resolveVoiceThemeColors(theme?: Partial<VoiceThemeColors>): VoiceThemeColors {
  const base = activeVoiceThemeSnapshot;
  if (!theme) return base;
  return {
    voicePuxador: theme.voicePuxador || base.voicePuxador,
    voiceCoro: theme.voiceCoro || base.voiceCoro,
    voicePuxadorRim: theme.voicePuxadorRim || base.voicePuxadorRim,
    voiceCoroRim: theme.voiceCoroRim || base.voiceCoroRim,
    voiceAnacrusisRim: theme.voiceAnacrusisRim || base.voiceAnacrusisRim,
    voiceInkOnFill: theme.voiceInkOnFill || base.voiceInkOnFill,
  };
}

function readToken(style: CSSStyleDeclaration, tokenName: string, fallback: string): string {
  const val = style.getPropertyValue(tokenName).trim();
  return val || fallback;
}

export function useThemeColors(onThemeChange?: () => void): React.MutableRefObject<ThemeColors> {
  const onChangeRef = useRef(onThemeChange);
  onChangeRef.current = onThemeChange;

  const themeRef = useRef<ThemeColors>({
    ...FALLBACK_BASE_THEME,
    ...FALLBACK_VOICE_THEME,
    isDark: false,
  });

  useEffect(() => {
    const updateTheme = (notify: boolean) => {
      const doc = document.documentElement;
      const isDark = doc.classList.contains('dark') || doc.getAttribute('data-theme') === 'dark';
      const s = getComputedStyle(doc);
      const voiceColors: VoiceThemeColors = {
        voicePuxador: readToken(s, '--cordel-voice-puxador', FALLBACK_VOICE_THEME.voicePuxador),
        voiceCoro: readToken(s, '--cordel-voice-coro', FALLBACK_VOICE_THEME.voiceCoro),
        voicePuxadorRim: readToken(s, '--cordel-voice-puxador-rim', FALLBACK_VOICE_THEME.voicePuxadorRim),
        voiceCoroRim: readToken(s, '--cordel-voice-coro-rim', FALLBACK_VOICE_THEME.voiceCoroRim),
        voiceAnacrusisRim: readToken(s, '--cordel-voice-anacrusis-rim', FALLBACK_VOICE_THEME.voiceAnacrusisRim),
        voiceInkOnFill: readToken(s, '--cordel-voice-ink-on-fill', FALLBACK_VOICE_THEME.voiceInkOnFill),
      };
      activeVoiceThemeSnapshot = voiceColors;
      themeRef.current = {
        themeBg: readToken(s, '--cordel-bg', FALLBACK_BASE_THEME.themeBg),
        themeText: readToken(s, '--cordel-text', FALLBACK_BASE_THEME.themeText),
        themeBorder: readToken(s, '--cordel-border', FALLBACK_BASE_THEME.themeBorder),
        themeWood: readToken(s, '--cordel-wood', FALLBACK_BASE_THEME.themeWood),
        skinBg: readToken(s, '--roda-skin-bg', FALLBACK_BASE_THEME.skinBg),
        skinInk: readToken(s, '--roda-skin-ink', FALLBACK_BASE_THEME.skinInk),
        skinBorder: readToken(s, '--roda-skin-border', FALLBACK_BASE_THEME.skinBorder),
        skinWood: readToken(s, '--roda-skin-wood', FALLBACK_BASE_THEME.skinWood),
        ...voiceColors,
        isDark,
      };
      if (notify) onChangeRef.current?.();
    };
    updateTheme(false);

    const obs = new MutationObserver((muts) => {
      if (muts.some((m) => m.attributeName === 'data-theme' || m.attributeName === 'class')) {
        updateTheme(true);
      }
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    return () => obs.disconnect();
  }, []);

  return themeRef;
}
