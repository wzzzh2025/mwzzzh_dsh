/** Fields this row writes on the Host `memory-protocol` namespace. */
export interface MemoryProtocolSettings {
  /** Contribute the protocol section. Omitted follows the Host default (`true`). */
  enabled?: boolean
  goalAnchor?: boolean
  anchorFull?: boolean
  anchorRestore?: boolean
  anchorFrequent?: boolean
  anchorExplore?: boolean

}
