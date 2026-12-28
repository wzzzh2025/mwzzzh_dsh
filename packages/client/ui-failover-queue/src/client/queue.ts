/** Settings editor for first-slash provider/model identifiers. */
import type { FailoverQueueEntry as QueueEntry } from './types.ts'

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
