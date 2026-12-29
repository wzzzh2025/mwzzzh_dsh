import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { profilePolicy } from '../src/profile-policy.ts'

let home: string
const warn = vi.fn()

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'profile-policy-'))
  vi.stubEnv('DSH_HOME', home)
  mkdirSync(join(home, 'policies'))
  mkdirSync(join(home, 'skills', 'goal-anchor'), { recursive: true })
  warn.mockClear()
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

it('uses an explicit profile, with a legacy skill as the fallback', () => {
  expect(profilePolicy('goal-anchor', warn)).toBe('')
  const skill = join(home, 'skills', 'goal-anchor', 'SKILL.md')
  writeFileSync(skill, '---\r\nname: goal-anchor\r\ndescription: test\r\n---\r\nlegacy')
  expect(profilePolicy('goal-anchor', warn)).toBe('legacy')
  writeFileSync(join(home, 'policies', 'goal-anchor.md'), ' current ')
  expect(profilePolicy('goal-anchor', warn)).toBe('current')
  expect(warn).not.toHaveBeenCalled()
})

it('rejects incomplete headers and invalid text without logging the body', () => {
  writeFileSync(join(home, 'skills', 'goal-anchor', 'SKILL.md'), '---\nname: goal-anchor\nsensitive')
  writeFileSync(join(home, 'policies', 'goal-anchor.md'), 'sensitive'.repeat(1000))
  expect(profilePolicy('goal-anchor', warn)).toBe('')
  expect(warn).toHaveBeenCalledTimes(2)
  expect(JSON.stringify(warn.mock.calls)).not.toContain('sensitive')
})

it('keeps completion and blocker criteria separate and ignores relative homes', () => {
  writeFileSync(join(home, 'policies', 'completion-review.md'), 'one')
  writeFileSync(join(home, 'policies', 'blocker-review.md'), 'two')
  expect(profilePolicy('completion-review', warn)).toBe('one')
  expect(profilePolicy('blocker-review', warn)).toBe('two')
  vi.stubEnv('DSH_HOME', '.')
  expect(profilePolicy('completion-review', warn)).toBe('')
  expect(warn).not.toHaveBeenCalled()
})
