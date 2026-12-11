/**
 * initialUrlPresetLoader.ts — Chargement initial depuis paramètres d'URL (`?file`, `?baque`, `?loadPreset`) ou hash (< 60 L).
 * Préserve strictement `?perf=1` lors du nettoyage de l'URL.
 */
import LZString from 'lz-string';

function stripConsumedUrlSource(deleteParam?: string, clearHash = false): void {
  try {
    const clean = new URL(window.location.href);
    if (deleteParam) clean.searchParams.delete(deleteParam);
    const nextHash = clearHash ? '' : clean.hash;
    const qs = clean.searchParams.toString();
    window.history.replaceState({}, document.title, clean.pathname + (qs ? `?${qs}` : '') + nextHash);
  } catch (_) {}
}

export async function tryLoadInitialPresetFromUrlOrHash(audio: any, _sequencer: any, cachedAutosave?: any): Promise<boolean> {
  const urlParams = new URLSearchParams(window.location.search);
  const fileUrl = urlParams.get('file');
  if (fileUrl) {
    try {
      const response = await fetch(fileUrl);
      if (response.ok) {
        await audio.applyPreset(await response.json(), { cloudPresetId: null, syncCloudPointer: true });
        stripConsumedUrlSource('file');
        return true;
      }
    } catch (err) {
      console.error('[O Girador] Échec du téléchargement du fichier distant:', err);
    }
  }

  const baqueParam = urlParams.get('baque');
  if (baqueParam) {
    const decompressed = LZString.decompressFromEncodedURIComponent(baqueParam);
    if (decompressed) {
      await audio.applyPreset(JSON.parse(decompressed), { cloudPresetId: null, syncCloudPointer: true });
      stripConsumedUrlSource('baque');
      return true;
    }
  }

  const loadPresetParam = urlParams.get('loadPreset') || urlParams.get('presetId');
  if (loadPresetParam && cachedAutosave?.hasUnsavedChanges && cachedAutosave?.metadata?.morceauId === loadPresetParam) {
    return false;
  }
  if (urlParams.has('trainingId') || urlParams.has('loadPreset') || urlParams.has('presetId') || urlParams.has('loadSection') || urlParams.has('editPatternId')) {
    return true;
  }

  const hash = window.location.hash;
  if (hash && hash.length > 1 && hash !== '#legal') {
    try {
      const decodedStr = decodeURIComponent(escape(window.atob(hash.substring(1))));
      await audio.applyPreset(JSON.parse(decodedStr), { cloudPresetId: null, syncCloudPointer: true });
      stripConsumedUrlSource(undefined, true);
      return true;
    } catch (_) {}
  }
  return false;
}
