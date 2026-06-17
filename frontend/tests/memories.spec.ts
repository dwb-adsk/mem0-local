import { test, expect } from '@playwright/test'

// Mock API helper — intercepts all /api/* calls so tests run without Ollama/backend
async function mockApi(page: import('@playwright/test').Page, overrides: Record<string, unknown> = {}) {
  const defaults: Record<string, unknown> = {
    'GET /api/memories': { results: [] },
    'GET /api/entities': [],
    'GET /api/configure': {
      version: 'v1.1',
      llm: { provider: 'ollama', config: { model: 'qwen3:8b' } },
      embedder: { provider: 'ollama', config: { model: 'nomic-embed-text' } },
    },
    'POST /api/configure': { message: 'Configuration set successfully' },
    'POST /api/search': { results: [{ id: 'search-1', memory: 'test search result', score: 0.9, user_id: 'david', agent_id: null, run_id: null, hash: null, metadata: { model: 'sonnet' }, created_at: null, updated_at: null }] },
    ...overrides,
  }

  await page.route('**/api/**', async (route) => {
    const method = route.request().method()
    const url = new URL(route.request().url())
    const key = `${method} ${url.pathname.replace(/\/api\/memories\/[^/]+/, '/api/memories/:id')}`
    const keyWithQuery = `${method} ${url.pathname}${url.search ? '?' + url.search : ''}`

    const body = defaults[key] ?? defaults[keyWithQuery] ?? defaults[`${method} ${url.pathname}`]

    if (body !== undefined) {
      await route.fulfill({ json: body })
    } else if (url.pathname.startsWith('/api/memories/') && method === 'DELETE') {
      await route.fulfill({ status: 200, json: { message: 'Memory deleted' } })
    } else if (url.pathname.startsWith('/api/memories/') && method === 'PUT') {
      await route.fulfill({ status: 200, json: { message: 'Memory updated successfully!' } })
    } else {
      await route.continue()
    }
  })
}

test.describe('Add memory', () => {
  test('adds a memory with model tag and shows it in the list', async ({ page }) => {
    const unique = `playwright-test-${Date.now()}`

    // POST /api/memories returns the new memory; subsequent GET returns it too
    await mockApi(page, {
      'POST /api/memories': {
        results: [{ id: 'new-1', memory: unique, event: 'ADD', user_id: 'david', agent_id: null, run_id: null, hash: null, metadata: { model: 'opus' }, created_at: '2026-06-12T00:00:00Z', updated_at: null }],
      },
      'GET /api/memories': {
        results: [{ id: 'new-1', memory: unique, user_id: 'david', agent_id: null, run_id: null, hash: null, metadata: { model: 'opus' }, created_at: '2026-06-12T00:00:00Z', updated_at: null }],
      },
    })

    await page.goto('/')
    await page.getByRole('button', { name: 'add' }).click()
    await page.getByPlaceholder(/prefer TypeScript/).fill(unique)
    await page.locator('#model-select').selectOption('opus')
    await page.getByRole('button', { name: 'Add Memory' }).click()

    // Tab switches to memories after API responds
    await expect(page.getByRole('button', { name: 'memories' })).toHaveClass(/bg-purple-600/, { timeout: 5000 })

    // Memory text appears in the table
    await expect(page.locator('table').getByText(unique, { exact: false })).toBeVisible({ timeout: 5000 })

    // Opus badge is visible
    await expect(page.locator('table').getByText('opus')).toBeVisible()
  })

  test('model select has all options including All models', async ({ page }) => {
    await mockApi(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'add' }).click()

    const select = page.locator('#model-select')
    await expect(select).toBeVisible()
    for (const [value, label] of [['fable','Fable'],['opus','Opus'],['sonnet','Sonnet'],['haiku','Haiku'],['all','All models']]) {
      await expect(select.locator(`option[value="${value}"]`)).toHaveText(label)
    }
    // Selecting each option works
    await select.selectOption('all')
    await expect(select).toHaveValue('all')
  })
})

test.describe('Memory list', () => {
  test('loads and displays existing memories with model badges', async ({ page }) => {
    await mockApi(page, {
      'GET /api/memories': {
        results: [
          { id: 'mem-1', memory: 'I use dark mode', user_id: 'david', agent_id: null, run_id: null, hash: null, metadata: { model: 'sonnet' }, created_at: '2026-06-12T00:00:00Z', updated_at: null },
          { id: 'mem-2', memory: 'I prefer TypeScript', user_id: 'david', agent_id: null, run_id: null, hash: null, metadata: { model: 'haiku' }, created_at: '2026-06-12T00:00:00Z', updated_at: null },
        ],
      },
    })

    await page.goto('/')
    await expect(page.getByText('I use dark mode')).toBeVisible({ timeout: 5000 })
    await expect(page.getByText('I prefer TypeScript')).toBeVisible()
    await expect(page.getByText('sonnet').first()).toBeVisible()
    await expect(page.getByText('haiku').first()).toBeVisible()
  })

  test('delete button removes a memory from the list', async ({ page }) => {
    await mockApi(page, {
      'GET /api/memories': {
        results: [
          { id: 'mem-to-delete', memory: 'Memory to delete', user_id: 'david', agent_id: null, run_id: null, hash: null, metadata: {}, created_at: null, updated_at: null },
        ],
      },
    })

    await page.goto('/')
    await expect(page.getByText('Memory to delete')).toBeVisible({ timeout: 5000 })
    await page.getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByText('Memory to delete')).not.toBeVisible()
  })

  test('edit button updates a memory inline', async ({ page }) => {
    await mockApi(page, {
      'GET /api/memories': {
        results: [
          { id: 'mem-edit', memory: 'Original text', user_id: 'default', agent_id: null, run_id: null, hash: null, metadata: { model: 'sonnet' }, created_at: null, updated_at: null },
        ],
      },
    })

    await page.goto('/')
    await expect(page.getByText('Original text')).toBeVisible({ timeout: 5000 })

    // Enter edit mode
    await page.getByRole('button', { name: 'Edit' }).click()
    const textarea = page.locator('table textarea')
    await expect(textarea).toHaveValue('Original text')

    // Change the text and save
    await textarea.fill('Updated text')
    await page.getByRole('button', { name: 'Save' }).click()

    // The new text is shown, edit controls gone
    await expect(page.getByText('Updated text')).toBeVisible()
    await expect(page.locator('table textarea')).toHaveCount(0)
  })

  test('cancel discards an inline edit', async ({ page }) => {
    await mockApi(page, {
      'GET /api/memories': {
        results: [
          { id: 'mem-cancel', memory: 'Keep this', user_id: 'default', agent_id: null, run_id: null, hash: null, metadata: {}, created_at: null, updated_at: null },
        ],
      },
    })

    await page.goto('/')
    await expect(page.getByText('Keep this')).toBeVisible({ timeout: 5000 })
    await page.getByRole('button', { name: 'Edit' }).click()
    await page.locator('table textarea').fill('discarded change')
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByText('Keep this')).toBeVisible()
    await expect(page.getByText('discarded change')).not.toBeVisible()
  })
})

test.describe('Search', () => {
  test('returns results after debounce', async ({ page }) => {
    await mockApi(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'search' }).click()
    const input = page.getByPlaceholder('Search memories...')
    await input.fill('test')
    // Wait for debounce + response
    await expect(page.getByText('test search result')).toBeVisible({ timeout: 3000 })
  })
})
