export type ProposalKind = 'new-trip' | 'itinerary' | 'day-revision' | 'saved-plan'
type StoredProposal = { id: string; kind: ProposalKind; tripId?: string; dayId?: string }
const prefix = 'travelmind-proposal:'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function rememberProposal(userId: string, proposal: StoredProposal) {
  if (!uuid.test(proposal.id)) return
  try { sessionStorage.setItem(`${prefix}${userId}:${proposal.kind}`, JSON.stringify(proposal)); window.dispatchEvent(new Event('travelmind-proposal-change')) } catch { /* Storage may be disabled. */ }
}

export function forgetProposal(userId: string, kind: ProposalKind, id?: string) {
  if (id && storedProposal(userId, kind)?.id !== id) return
  try { sessionStorage.removeItem(`${prefix}${userId}:${kind}`); window.dispatchEvent(new Event('travelmind-proposal-change')) } catch { /* Storage may be disabled. */ }
}

export function storedProposal(userId: string, kind: ProposalKind): StoredProposal | null {
  try {
    const raw = sessionStorage.getItem(`${prefix}${userId}:${kind}`)
    if (!raw) return null
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null || !('id' in value) || !('kind' in value) ||
      typeof value.id !== 'string' || !uuid.test(value.id) || value.kind !== kind) return null
    return value as StoredProposal
  } catch { return null }
}
