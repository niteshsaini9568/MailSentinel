import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, access } from 'node:fs/promises'
import path from 'node:path'

const root = process.cwd()
const rendered = name => readFile(path.join(root, '.next/server/app', `${name}.html`), 'utf8')

test('landing navigation points to existing sections and application routes', async () => {
  const html = await rendered('index')
  assert.match(html, /The Future of/)
  assert.match(html, /Your Inbox Starts Here/)
  for (const id of ['features', 'how-it-works', 'faq']) assert.ok(html.includes(`id="${id}"`))
  for (const route of ['/login', '/demo', '/dashboard']) assert.ok(html.includes(`href="${route}"`))
  assert.match(html, /aria-label="Main navigation"/)
  assert.match(html, /aria-expanded="false"/)
  assert.doesNotMatch(html, /Trusted by 500|thousands of businesses|Hayden Bleasel|SaasCN/)
})

test('reference fonts and image are self-hosted and present in the build', async () => {
  const html = await rendered('index')
  const fonts = [...html.matchAll(/href="([^\"]+\.woff2)"/g)].map(match => match[1])
  assert.ok(new Set(fonts).size >= 2)
  for (const font of fonts) {
    assert.ok(font.startsWith('/_next/static/media/'))
    await access(path.join(root, '.next', font.replace('/_next/', '')))
  }
  await access(path.join(root, 'public/images/gradient-noise-purple-azure-light.png'))
  assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com|Poppins/)
})

test('FAQ uses native disclosures and preserves the assessment/privacy limits', async () => {
  const html = await rendered('index')
  assert.equal((html.match(/<details name="faq">/g) || []).length, 5)
  assert.equal((html.match(/<summary>/g) || []).length, 5)
  assert.match(html, /not a safety guarantee/)
  assert.match(html, /bounded email text/)
  assert.match(html, /does not block those actions/)
})

test('login, auth error and synthetic demo retain clear controls and disclosures', async () => {
  const login = await rendered('login')
  const auth = await rendered('auth-error')
  const demo = await rendered('demo')
  assert.match(login, /Continue with Google/)
  assert.match(login, /PhishTrace is off by default/)
  assert.match(auth, /href="\/login"/)
  assert.match(demo, /maxlength="12000"/i)
  assert.match(demo, /Use synthetic text only/)
  assert.match(demo, /Nothing is saved or sent as email/)
})
