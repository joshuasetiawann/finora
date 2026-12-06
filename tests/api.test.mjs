import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const tmp = mkdtempSync(join(tmpdir(), 'finora-test-'))
const port = 19000 + Math.floor(Math.random() * 1000), base = `http://127.0.0.1:${port}`
let server, cookieA, cookieB, userState
async function call(path, data, cookie) {
  const r = await fetch(base + path, { method: data === undefined ? 'GET' : 'POST', headers: { ...(data === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) }, body: data === undefined ? undefined : JSON.stringify(data) })
  const payload = r.headers.get('content-type')?.includes('json') ? await r.json() : await r.arrayBuffer()
  return { r, payload }
}
before(async () => {
  server = spawn(process.execPath, ['server.mjs', '--production'], { cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, FINORA_DB: join(tmp, 'test.sqlite'), PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  await new Promise((resolve, reject) => { const timeout = setTimeout(() => reject(new Error('Server startup timeout')), 15000); server.once('exit', code => { clearTimeout(timeout); reject(new Error(`Server exited ${code}`)) }); server.stdout.on('data', chunk => { if (chunk.toString().includes('Finora is ready')) { clearTimeout(timeout); resolve() } }); server.stderr.on('data', chunk => { if (chunk.toString().includes('Error')) console.error(chunk.toString()) }) })
})
after(async () => { const exited = new Promise(resolve => server.once('exit', resolve)); server.kill(); await exited; rmSync(tmp, { recursive: true, force: true }) })
test('authentication, isolation, version conflicts, backup, PDF, and recovery', async () => {
  assert.equal((await call('/api/state')).r.status, 401)
  const a = await call('/api/auth/register', { name: 'Test user', email: 'a@example.test', password: 'test-pass-1234' })
  assert.equal(a.r.status, 201); cookieA = a.r.headers.get('set-cookie').split(';')[0]; userState = a.payload.state
  assert.match(a.r.headers.get('set-cookie'), /HttpOnly/); assert.match(a.r.headers.get('set-cookie'), /SameSite=Strict/)
  const recovery = a.payload.recovery
  const b = await call('/api/auth/register', { name: 'Other user', email: 'b@example.test', password: 'test-pass-5678' })
  cookieB = b.r.headers.get('set-cookie').split(';')[0]
  const action = { version: userState.version, type: 'onboarding', payload: { name: 'Private cash', currency: 'TWD', initialBalance: 1000, rates: { TWD: 1 } } }
  const updated = await call('/api/action', action, cookieA); assert.equal(updated.r.status, 200); userState = updated.payload.state
  assert.equal((await call('/api/state', undefined, cookieB)).payload.state.accounts.length, 0)
  assert.equal((await call('/api/action', action, cookieA)).r.status, 409)
  const tx = await call('/api/action', { version: userState.version, type: 'transaction', payload: { amount: 15.5, description: 'Integration lunch', accountId: userState.accounts[0].id, categoryId: 'category-0', type: 'expense', date: '2026-10-07' } }, cookieA)
  assert.equal(tx.r.status, 200); userState = tx.payload.state
  const stolen = await call('/api/action', { version: 0, type: 'transaction', payload: { amount: 10, accountId: userState.accounts[0].id, categoryId: 'category-0', type: 'expense', date: '2026-10-07' } }, cookieB)
  assert.equal(stolen.r.status, 400)
  const pdf = await call('/api/export/pdf?start=2026-10-01&end=2026-10-31', undefined, cookieA)
  assert.equal(pdf.r.status, 200); assert.equal(Buffer.from(pdf.payload).subarray(0, 4).toString(), '%PDF')
  const backup = await call('/api/export/json', undefined, cookieA)
  assert.equal(backup.payload.state.transactions[0].description, 'Integration lunch')
  const restored = await call('/api/import', { version: userState.version, backup: backup.payload }, cookieA)
  assert.equal(restored.r.status, 200); assert.equal(restored.payload.state.transactions.length, 1)
  const reset = await call('/api/auth/reset', { email: 'a@example.test', password: 'replacement-1234', recovery })
  assert.equal(reset.r.status, 200); assert.notEqual(reset.payload.recovery, recovery)
  assert.equal((await call('/api/state', undefined, cookieA)).r.status, 401)
  assert.equal((await call('/api/auth/login', { email: 'a@example.test', password: 'test-pass-1234' })).r.status, 401)
  assert.equal((await call('/api/auth/login', { email: 'a@example.test', password: 'replacement-1234' })).r.status, 200)
  const csrf = await fetch(base + '/api/action', { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json', Cookie: cookieB }, body: '{}' })
  assert.equal(csrf.status, 403)
})
