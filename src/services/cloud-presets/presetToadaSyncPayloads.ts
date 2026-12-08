/**
 * Constructeurs purs des payloads Firestore pour `/toada_packs/{toadaPackId}`
 * et `/documents/{toadaDocId}` lors de la propagation maître Sequenciador.
 * N'inclut jamais `patterns` ni `packTranspositionSemitones`.
 */

export interface ToadaSyncPayloadParams {
  presetId: string;
  officialBpm: number;
  transpositionSemitones: number;
  troupeKey?: string;
  now: number;
}

function mirrorKeys(
  prefix: string,
  bpmKey: string,
  troupeKeyField: string,
  params: ToadaSyncPayloadParams
): Record<string, any> {
  const out: Record<string, any> = {
    [`${prefix}.${bpmKey}`]: params.officialBpm,
    [`${prefix}.lienSequenceurId`]: params.presetId,
    [`${prefix}.transpositionSemitones`]: params.transpositionSemitones,
  };
  if (params.troupeKey) {
    out[`${prefix}.${troupeKeyField}`] = params.troupeKey;
  }
  return out;
}

export function buildToadaPackSyncPayload(
  packData: Record<string, any>,
  params: ToadaSyncPayloadParams
): Record<string, any> {
  const payload: Record<string, any> = {
    bpm: params.officialBpm,
    lienSequenceurId: params.presetId,
    transpositionSemitones: params.transpositionSemitones,
    updatedAt: params.now,
  };
  if (params.troupeKey) payload.troupeKey = params.troupeKey;

  if (packData.project && typeof packData.project === 'object') {
    Object.assign(payload, mirrorKeys('project', 'bpm', 'troupeKey', params));
  }
  if (packData.metadata && typeof packData.metadata === 'object') {
    Object.assign(payload, mirrorKeys('metadata', 'bpm', 'troupeKey', params));
  }
  if (packData.toadaMeta && typeof packData.toadaMeta === 'object') {
    Object.assign(payload, mirrorKeys('toadaMeta', 'bpmDefaut', 'tonaliteDefaut', params));
  }
  return payload;
}

export function buildOrganizadorDocSyncPayload(
  params: ToadaSyncPayloadParams
): Record<string, any> {
  const payload: Record<string, any> = {
    bpmDefaut: params.officialBpm,
    bpm: params.officialBpm,
    lienSequenceurId: params.presetId,
    updatedAt: params.now,
  };
  if (params.troupeKey) {
    payload.tonaliteDefaut = params.troupeKey;
    payload.transpositionSemitones = params.transpositionSemitones;
  }
  return payload;
}
