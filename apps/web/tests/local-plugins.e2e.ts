import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import { createChatScrollFixture } from './chat-scroll-fixture.ts'
import { launchWebScaffold, seedSession, webSnapshotMode } from './scaffold.ts'
import { newEnglishPage, openSettings } from './support.ts'

it.skipIf(webSnapshotMode() === 'record')('uses the fork plugins in a temporary Web workspace', async () => {
  const scaffold = await launchWebScaffold({
    deepSeekMissingCredential: true,
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
  })
  try {
    const key = credentialRef('DSH_FORK_TEST_KEY')
    const model = 'deepseek-v4-flash'
    await scaffold.ctx.settings.update('llm-deepseek', {
      apiKeyEnv: key, baseURL: 'https://model.invalid', models: [{ id: model, contextWindow: 128_000 }],
    })
    await scaffold.ctx.credentials.set(key, 'fixture-only')
    await scaffold.ctx.settings.update('agent-default-model', { provider: 'deepseek-official', model })
    execFileSync('git', ['init', '--quiet'], { cwd: scaffold.workspaceCwd })
    await writeFile(join(scaffold.workspaceCwd, 'example.txt'), 'local change\n')
    const fixture = await createChatScrollFixture({ markerPrefix: 'FORK', title: 'Plugin test', turns: 8 })
    const sessionId = await seedSession(scaffold, fixture.log, 'fork-smoke', 'standard')
    const browser = await chromium.launch(process.env.LOCAL_CHROME ? { channel: 'chrome' } : {})
    try {
      const page = await newEnglishPage(browser)
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(scaffold.authenticatedUrl, { timeout: 60_000 })
      const search = page.getByRole('button', { name: 'Search sessions' })
      if (await search.getAttribute('aria-expanded') !== 'true') await search.click()
      await page.getByRole('textbox', { name: 'Search sessions', exact: true }).fill(fixture.markers.user(1))
      await page.getByRole('tree', { name: 'Search results' }).getByRole('treeitem').click()
      await page.getByText(fixture.markers.assistant(8), { exact: false }).last().waitFor()
      const standard = scaffold.ctx.agents.get(sessionId)
      if (!standard) throw new Error('The standard session did not open')
      expect(scaffold.ctx.tools.getAll(standard).map(tool => tool.name)).toEqual(
        expect.arrayContaining(['get_goal', 'goal_checkpoint', 'update_goal']),
      )
      const boot = await page.evaluate(() => JSON.stringify(Reflect.get(window, '__DSH_BOOT__')))
      for (const plugin of ['skill-manager', 'composer-context', 'session-timeline', 'context-dashboard', 'memory-protocol', 'failover-queue', 'sidebar-git']) {
        expect(boot.includes(`dsh-client-ui-${plugin}`), plugin).toBe(true)
      }
      const tab = (name: string) => page.getByRole('tab', { name, exact: true })
      await tab('Context').click()
      await page.getByText('Cumulative usage', { exact: true }).waitFor()
      await tab('Timeline').click()
      await page.getByText('Possible objective', { exact: true }).click()
      await page.getByText(/In Chat, send/).waitFor()
      await page.getByRole('button', { name: 'Edit objective' }).click()
      await page.getByRole('textbox', { name: 'Edit objective' }).fill('Example correction')
      await page.getByRole('button', { name: 'Send correction' }).waitFor()
      await page.getByRole('button', { name: 'Cancel', exact: true }).click()
      await page.getByRole('button', { name: /^Turn 1\b/ }).click()
      await expect.poll(() => tab('Chat').getAttribute('aria-selected')).toBe('true')
      await page.getByText(fixture.markers.assistant(1), { exact: false }).last().waitFor()
      const windowChip = page.getByRole('button', { name: /^Context window, current / })
      await expect.poll(() => windowChip.getAttribute('aria-label')).toContain('128K')
      await windowChip.click()
      await page.getByText('256K', { exact: true }).click()
      await page.getByRole('button', { name: 'Open right sidebar', exact: true }).click()
      await page.locator('[data-sidebar-right-guide-entry="git"]').click()
      await page.getByRole('button', { name: 'example.txt', exact: true }).waitFor()
      await expect.poll(() => scaffold.ctx.settings.describe().find(row => row.ns === 'llm-deepseek')?.value, { timeout: 15_000 })
        .toMatchObject({ models: [{ id: model, contextWindow: 256_000 }] })
      await expect.poll(() => windowChip.getAttribute('aria-label')).toContain('256K')
      await openSettings(page, 'en')
      await page.getByRole('button', { name: 'General', exact: true }).click()
      const anchor = page.getByRole('switch', { name: 'Goal anchoring' })
      await expect.poll(() => anchor.isChecked()).toBe(true)
      await anchor.click()
      await expect.poll(() => scaffold.ctx.settings.describe().find(row => row.ns === 'memory-protocol')?.value)
        .toMatchObject({ goalAnchor: false, enabled: false })
      await anchor.click()
      await expect.poll(() => anchor.isChecked()).toBe(true)
      const failover = page.getByRole('switch', { name: 'Model failover' })
      const recovery = page.getByRole('spinbutton', { name: 'Goal recovery limit in minutes' })
      await expect.poll(() => recovery.inputValue()).toBe('30')
      await expect.poll(() => failover.isChecked()).toBe(false)
      const reopen = page.getByRole('switch', { name: /Resume unexpired network waits/ })
      await expect.poll(() => reopen.isChecked()).toBe(false)
      await reopen.click()
      await expect.poll(() => scaffold.ctx.settings.describe().find(row => row.ns === 'failover-queue')?.value)
        .toMatchObject({ enabled: false, resumeWait: true, primaryRetries: 2, fallbackRetries: 1 })
      await expect.poll(() => recovery.isEnabled()).toBe(true)
      await recovery.fill('15')
      await recovery.press('Tab')
      await expect.poll(() => scaffold.ctx.settings.describe().find(row => row.ns === 'failover-queue')?.value)
        .toMatchObject({ recoveryMinutes: 15 })
      await failover.click()
      const queue = page.getByRole('textbox', { name: /Fallback routes/ })
      await queue.fill('backup/second')
      await queue.press('Tab')
      await expect.poll(() => scaffold.ctx.settings.describe().find(row => row.ns === 'failover-queue')?.value, { timeout: 15_000 })
        .toMatchObject({ enabled: true, queue: [{ provider: 'backup', model: 'second' }] })
      await expect.poll(() => queue.isEnabled()).toBe(true)
      expect(await queue.inputValue()).toBe('backup/second')
      await queue.fill('primary/main -> backup/main')
      await queue.press('Tab')
      await expect.poll(() => scaffold.ctx.settings.describe().find(row => row.ns === 'failover-queue')?.value)
        .toMatchObject({ queue: [{ provider: 'backup', model: 'main', source: 'primary/main' }] })
      const scan = page.waitForResponse(response => new URL(response.url()).pathname === '/_skill-manager/scan')
      await page.getByRole('button', { name: 'Skills', exact: true }).click()
      expect((await scan).status()).toBe(200)
      await page.getByRole('button', { name: 'New skill' }).waitFor()
      expect(errors).toEqual([])
    } finally {
      await browser.close()
    }
  } finally {
    await scaffold.close()
  }
}, 180_000)
