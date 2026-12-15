// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const mockState = vi.hoisted(() => ({
  currentUser: null as { uid: string; groupId?: string } | null,
  setDoc: vi.fn(async () => {}),
}));

vi.mock('../../firebase/config', () => ({
  auth: {
    get currentUser() {
      return mockState.currentUser;
    },
  },
  db: {},
  storage: {},
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})),
  doc: vi.fn((_db, col, id) => ({ col, id })),
  setDoc: (...args: any[]) => mockState.setDoc(...args),
  deleteDoc: vi.fn(async () => {}),
  getDocs: vi.fn(async () => ({ forEach: () => {} })),
  query: vi.fn(() => ({})),
  where: vi.fn(() => ({})),
  orderBy: vi.fn(() => ({})),
  limit: vi.fn(() => ({})),
}));

vi.mock('../../cloudLibrary', () => ({
  savePresetToCloud: vi.fn(async () => 'preset-id'),
}));

import { buildStorageUploadMetadata } from '../../services/storageUploadMetadata';
import { buildPaperProcessedSyncPayload } from '../paper/paperProcessedTracker';
import { savePaperScanDraft } from '../paper/paperScanCloudStorage';
import { isMestreOrAdminProfile } from '../presetPermissions';
import { isSuperAdminProfile } from '../userPreferencesStorage';
import {
  buildTenantGroupQueryVariants,
  isTenantScopedDocAuthorized,
  resolveEffectiveStartupGroupId,
} from '../../services/cloud-common/cloudTenantAuthGuard';
import { isPresetAuthorized } from '../../services/cloud-presets/presetAuthorization';
import { resolveSaveModalContext } from '../../hooks/save-preset/resolveSaveModalContext';

describe('Palier C1 — Métadonnées Storage v1.2, paperScanDrafts, Multi-Tenant & Manifest UTF-8', () => {
  const storageMap = new Map<string, string>();

  beforeEach(() => {
    vi.clearAllMocks();
    storageMap.clear();
    mockState.currentUser = null;
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => { storageMap.set(k, v); },
        removeItem: (k: string) => { storageMap.delete(k); },
      },
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal('localStorage', (globalThis as any).window.localStorage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('injecte customMetadata { ownerId, groupId } sur les exports Storage et /paperScanDrafts', async () => {
    mockState.currentUser = { uid: 'uid-mestre-sol', groupId: 'batucada-sol' };

    const meta = buildStorageUploadMetadata('audio/wav');
    expect(meta).toEqual({
      contentType: 'audio/wav',
      customMetadata: {
        ownerId: 'uid-mestre-sol',
        groupId: 'batucada-sol',
      },
    });

    const processedPayload = buildPaperProcessedSyncPayload('uid-mestre-sol', true);
    expect(processedPayload).toMatchObject({
      isProcessed: true,
      ownerId: 'uid-mestre-sol',
      authorUid: 'uid-mestre-sol',
      uid: 'uid-mestre-sol',
      groupId: 'batucada-sol',
    });

    await savePaperScanDraft({
      id: 'draft-c1-1',
      title: 'Baque Sol',
      updatedAt: 1,
      deviceType: 'desktop',
      isDraft: true,
      docType: 'paper_scan_draft',
      payloadJson: '{}',
    });
    expect(mockState.setDoc).toHaveBeenCalledWith(
      { col: 'paperScanDrafts', id: 'draft-c1-1' },
      expect.objectContaining({
        ownerId: 'uid-mestre-sol',
        authorUid: 'uid-mestre-sol',
        uid: 'uid-mestre-sol',
        groupId: 'batucada-sol',
      }),
      { merge: true }
    );
  });

  it('supprime tout privilège UID fondateur et tout repli samambaia pour batucada-sol ou visiteur', () => {
    const legacyUid = ['iA0SweEHyOPzAPGIDVZdeKAV', '2mk1'].join('');
    expect(isMestreOrAdminProfile({ uid: legacyUid, role: 'membre' })).toBe(false);
    expect(isSuperAdminProfile({ uid: legacyUid, role: 'membre', email: null, displayName: null, photoURL: null, createdAt: 1 })).toBe(false);
    expect(isMestreOrAdminProfile({ uid: 'sys-uid', role: 'membre', isSystemAdmin: true })).toBe(true);

    expect(resolveEffectiveStartupGroupId(null)).toBeNull();
    expect(buildTenantGroupQueryVariants(null).variants).toEqual([]);

    const ctxAnon = resolveSaveModalContext(null, null, false);
    expect(ctxAnon.rawGroupId).toBe('');
    expect(ctxAnon.groupDisplayName).toBe('Cloud');

    const ctxSol = resolveSaveModalContext(
      { uid: 'uid-sol-1', role: 'mestre', groupId: 'batucada-sol', groupName: 'Batucada Sol' },
      { uid: 'uid-sol-1' },
      true
    );
    expect(ctxSol.effectiveGroupId).toBe('batucada-sol');
    expect(ctxSol.groupDisplayName).toBe('Batucada Sol');

    const foreignDoc = { ownerId: 'uid-other', groupId: 'Samambaia', visibility: 'mestre_group' };
    expect(
      isTenantScopedDocAuthorized({
        data: foreignDoc,
        userUid: 'uid-sol-1',
        userRole: 'mestre',
        myGroupMestreId: 'uid-sol-1',
        groupId: 'batucada-sol',
      })
    ).toBe(false);
    expect(isPresetAuthorized(foreignDoc as any, 'uid-sol-1', 'mestre', 'uid-sol-1', 'batucada-sol')).toBe(false);
  });

  it('garantit la rétrocompatibilité insensible à la casse pour un membre réel de Samambaia', () => {
    const querySam = buildTenantGroupQueryVariants('Samambaia');
    expect(querySam.variants).toEqual(expect.arrayContaining(['Samambaia', 'samambaia', 'SAMAMBAIA']));

    const lowerDoc = { ownerId: 'uid-mestre-1', groupId: 'samambaia', visibility: 'mestre_group' };
    expect(
      isTenantScopedDocAuthorized({
        data: lowerDoc,
        userUid: 'uid-eleve-1',
        userRole: 'eleve',
        myGroupMestreId: 'uid-mestre-1',
        groupId: 'Samambaia',
      })
    ).toBe(true);
    expect(isPresetAuthorized(lowerDoc as any, 'uid-eleve-1', 'eleve', 'uid-mestre-1', 'Samambaia')).toBe(true);
  });

  it('valide un manifest.json UTF-8 propre (0 Ã), padr\u00f5es r\u00edtmicos et share_target.action "/"', () => {
    const manifestPath = path.resolve(process.cwd(), 'public/manifest.json');
    const raw = fs.readFileSync(manifestPath, 'utf8');
    expect(raw.includes('\u00c3')).toBe(false);
    expect(raw).toContain('padr\u00f5es r\u00edtmicos');

    const parsed = JSON.parse(raw);
    expect(parsed.share_target?.action).toBe('/');
    expect(String(parsed.description).toLowerCase()).toContain('percussões brasileiras');
  });
});
