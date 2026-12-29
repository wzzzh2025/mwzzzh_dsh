/** Ordered, explicitly authorized provider/model routes. */
export interface QueueEntry {
  provider: string
  model: string
  /** Exact primary provider/model. Omission keeps the original global rule. */
  source?: string
}

/** Failures for which the request can move to a different route. */
export const FAILOVER_CODES: readonly string[] = ['RATE_LIMIT', 'SERVER', 'TIMEOUT', 'TRANSPORT']

/** Test a normalized provider error.
 * @param code - adapter failure code.
 * @returns whether a transient failure occurred.
 */
export function isFailoverCode(code: string): boolean {
  return FAILOVER_CODES.includes(code)
}

/** Trim route names without widening an invalid group into a global rule.
 * @param raw - saved routes.
 * @returns valid rules in user order.
 */
export function parseQueue(raw: readonly QueueEntry[]): QueueEntry[] {
  return raw.flatMap(({ provider, model, source }) => {
    const route = { provider: provider.trim(), model: model.trim() }
    if (!route.provider || !route.model) return []
    if (source === undefined) return [route]
    const key = source.trim()
    return valid(key) ? [{ ...route, source: key }] : []
  })
}

function valid(value: string): boolean {
  const slash = value.indexOf('/')
  return slash > 0 && slash < value.length - 1 && !/\s|->/.test(value)
}

/** Parse global destinations and explicit source -> destination groups.
 * @param text - one rule per line, with optional model path segments.
 * @returns syntactically valid routes.
 */
export function parseQueueText(text: string): QueueEntry[] {
  const entries: QueueEntry[] = []
  for (const line of text.split('\n')) {
    const parts = line.split('->').map(value => value.trim())
    const dest = parts.at(-1)
    if (parts.length > 2 || !dest || !valid(dest)) continue
    const source = parts.length === 2 ? parts[0] : undefined
    if (source !== undefined && !valid(source)) continue
    const slash = dest.indexOf('/')
    entries.push({
      provider: dest.slice(0, slash), model: dest.slice(slash + 1),
      ...source === undefined ? {} : { source },
    })
  }
  return entries
}

/** Render a line per saved rule.
 * @param queue - saved routes.
 * @returns editable text.
 */
export function formatQueueText(queue: readonly QueueEntry[]): string {
  return queue.map(entry => (entry.source ? entry.source + ' -> ' : '') + entry.provider + '/' + entry.model).join('\n')
}

/** Name the route without including credentials or request content.
 * @param route - model selection.
 * @returns exact provider and model.
 */
export function key(route: QueueEntry): string {
  return route.provider + '/' + route.model
}

/** Select only explicit destinations, preferring the same model.
 * @param primary - user's source selection.
 * @param queue - saved routes.
 * @param sameOnly - forbid changing model IDs.
 * @returns deduplicated routes, with the primary first.
 */
export function routesFor(primary: QueueEntry, queue: readonly QueueEntry[], sameOnly: boolean): QueueEntry[] {
  const seen = new Set([key(primary)])
  const rules = parseQueue(queue)
  const group = rules.filter(row => row.source === key(primary))
  const candidates = group.length ? group : rules.filter(row => row.source === undefined)
  const routes = [{ provider: primary.provider, model: primary.model }]
  for (const { provider, model } of candidates) {
    const route = { provider, model }
    if (seen.has(key(route)) || (sameOnly && model !== primary.model)) continue
    seen.add(key(route))
    routes.push(route)
  }
  return routes.sort((a, b) => Number(a.model !== primary.model) - Number(b.model !== primary.model))
}
