import { lstatSync, readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

type Policy = 'goal-anchor' | 'completion-review' | 'blocker-review'

/**
 * Load optional, trusted profile text only. Never discover policies via the working directory.
 * @param name - fixed profile policy identifier.
 * @param warn - diagnostic sink without filenames or policy text.
 * @returns the policy, or an empty string for the built-in behavior.
 */
export function profilePolicy(name: Policy, warn: (message: string) => void): string {
  const home = process.env.DSH_HOME
  if (!home || !isAbsolute(home)) return ''
  const candidates = [['policies', name + '.md']]
  if (name === 'goal-anchor') candidates.push(['skills', 'goal-anchor', 'SKILL.md'])
  for (const parts of candidates) {
    try {
      let file = home
      for (const part of parts) {
        file = join(file, part)
        if (lstatSync(file).isSymbolicLink()) throw new Error('Indirect policy')
      }
      const stat = lstatSync(file)
      if (!stat.isFile() || stat.size > 40_000) throw new Error('Invalid policy file')
      let body = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file))
      if (parts[0] === 'skills') {
        const header = /^---\r?\nname: goal-anchor\r?\n(?:[^\n]*\n)*?---\r?\n/.exec(body)
        if (!header) throw new Error('Invalid skill header')
        body = body.slice(header[0].length)
      }
      body = body.trim()
      if (!body || body.includes('\0') || body.length > 8000) throw new Error('Invalid policy text')
      return body
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') continue
      warn('Ignoring invalid profile policy for ' + name)
    }
  }
  return ''
}
