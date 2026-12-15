/**
 * Helpers génériques d'étanchéité SaaS Multi-Tenant pour Sequenciador.
 * Normalisation et variantes multi-casse applicables à toute association sans aucun nom codé en dur.
 */

export function normalizeGroupId(groupId?: string | null): string | null {
  const clean = typeof groupId === 'string' ? groupId.trim().toLowerCase() : '';
  return clean.length > 0 ? clean : null;
}

export function buildGroupIdCaseVariants(groupId?: string | null): string[] {
  const raw = typeof groupId === 'string' ? groupId.trim() : '';
  if (!raw) return [];
  const lower = raw.toLowerCase();
  const capitalized = lower.charAt(0).toUpperCase() + lower.slice(1);
  const upper = raw.toUpperCase();
  return Array.from(new Set([raw, lower, capitalized, upper]));
}

export function areGroupIdsEquivalent(a?: string | null, b?: string | null): boolean {
  const normA = normalizeGroupId(a);
  const normB = normalizeGroupId(b);
  return Boolean(normA && normB && normA === normB);
}
