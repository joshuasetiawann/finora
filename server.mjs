import http from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { mkdirSync, existsSync, createReadStream } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { createClient } from '@supabase/supabase-js'
import { dirname, join, resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { emptyState, demoState, mutate, restoreBackup, summary, converted, orderedTransactions, currencyOptions, today } from './shared/finance.mjs'
import { reportPdf } from './server/pdf.mjs'

const root = dirname(fileURLToPath(import.meta.url))
if (existsSync(join(root, '.env.local'))) loadEnvFile(join(root, '.env.local'))
const dbPath = process.env.FINORA_DB || join(root, 'data', 'finora.sqlite')
mkdirSync(dirname(dbPath), { recursive: true })
const db = new DatabaseSync(dbPath)
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE, password TEXT, recovery TEXT, demo INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);`)
const hash = value => createHash('sha256').update(value).digest('hex')
const passwordHash = password => { const salt = randomBytes(16).toString('hex'); return salt + ':' + scryptSync(password, salt, 64).toString('hex') }
const passwordMatches = (password, stored) => { const [salt, key] = (stored || '').split(':'); return !!key && timingSafeEqual(Buffer.from(key, 'hex'), scryptSync(password, salt, 64)) }
const port = Number(process.env.PORT || 4173)
const production = process.argv.includes('--production')
const limits = new Map()
function send(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)) }
function session(req) { const token = /(?:^|; )finora_session=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1]; return token ? db.prepare('SELECT u.* FROM users u JOIN sessions s ON u.id=s.user_id WHERE s.token=? AND s.expires>?').get(hash(token), Date.now()) : null }
function createSession(res, userId) {
  const token = randomBytes(32).toString('hex')
  db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now())
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(token), userId, Date.now() + 7 * 86400000)
  res.setHeader('Set-Cookie', `finora_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${process.env.FINORA_SECURE_COOKIE === 'true' ? '; Secure' : ''}`)
}
function result(user) { return { state: JSON.parse(user.data), user: { id: user.id, email: user.email, demo: !!user.demo } } }
async function cloudSession(req) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1]
  const url = process.env.VITE_SUPABASE_URL, key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!token || !url || !key) throw Object.assign(new Error('Supabase authentication is unavailable.'), { status: 401 })
  const client = createClient(url, key, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } })
  const { data: auth, error: authError } = await client.auth.getUser(token)
  if (authError || !auth.user) throw Object.assign(new Error('Please sign in again.'), { status: 401 })
  const { data: row, error } = await client.from('finora_workspaces').select('data').eq('user_id', auth.user.id).maybeSingle()
  if (error) throw new Error('Unable to load your Supabase workspace.')
  if (!row) throw Object.assign(new Error('Finora workspace not found.'), { status: 404 })
  return { id: auth.user.id, email: auth.user.email, demo: 0, data: JSON.stringify(row.data) }
}
async function body(req) {
  let size = 0; const chunks = []
  for await (const chunk of req) { size += chunk.length; if (size > 2 * 1024 * 1024) throw new Error('Request is too large.'); chunks.push(chunk) }
  try { return JSON.parse(Buffer.concat(chunks).toString() || '{}') } catch { throw new Error('Invalid request data.') }
}
const credentials = p => {
  if (typeof p.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email) || p.email.length > 254) throw new Error('Enter a valid email address.')
  if (typeof p.password !== 'string' || p.password.length < 10 || p.password.length > 128) throw new Error('Use a password between 10 and 128 characters.')
}
async function api(req, res, url) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.method !== 'GET') {
    if (req.headers.origin && req.headers.origin !== (process.env.FINORA_ORIGIN || `http://${req.headers.host}`)) return send(res, 403, { error: 'Request origin is not allowed.' })
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON required.' })
  }
  const path = url.pathname
  try {
    if (path.startsWith('/api/auth/') && req.method === 'POST') {
      const key = req.socket.remoteAddress, now = Date.now()
      for (const [ip, item] of limits) if (item.until < now) limits.delete(ip)
      const bucket = limits.get(key) || { count: 0, until: now + 60000 }; bucket.count++; limits.set(key, bucket)
      if (bucket.count > 30) return send(res, 429, { error: 'Too many attempts. Please try again in a minute.' })
      const p = await body(req)
      if (path === '/api/auth/demo') {
        const id = randomUUID(), s = demoState()
        db.prepare('INSERT INTO users(id,email,demo,data) VALUES(?,?,1,?)').run(id, null, JSON.stringify(s)); createSession(res, id)
        return send(res, 200, result(db.prepare('SELECT * FROM users WHERE id=?').get(id)))
      }
      if (path === '/api/auth/logout') { const token = /finora_session=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1]; if (token) db.prepare('DELETE FROM sessions WHERE token=?').run(hash(token)); res.setHeader('Set-Cookie', 'finora_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return send(res, 200, { ok: true }) }
      credentials(p)
      const email = p.email.trim().toLowerCase()
      if (path === '/api/auth/register') {
        if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > 80) throw new Error('Enter your name.')
        if (db.prepare('SELECT id FROM users WHERE email=?').get(email)) throw new Error('This email is already registered. Sign in instead.')
        const id = randomUUID(), recovery = randomBytes(24).toString('hex'), s = emptyState(p.name.trim())
        db.prepare('INSERT INTO users(id,email,password,recovery,data) VALUES(?,?,?,?,?)').run(id, email, passwordHash(p.password), hash(recovery), JSON.stringify(s)); createSession(res, id)
        return send(res, 201, { ...result(db.prepare('SELECT * FROM users WHERE id=?').get(id)), recovery })
      }
      const user = db.prepare('SELECT * FROM users WHERE email=?').get(email)
      if (path === '/api/auth/reset') {
        if (!user || typeof p.recovery !== 'string' || hash(p.recovery.trim()) !== user.recovery) throw new Error('Email or recovery code is incorrect.')
        const recovery = randomBytes(24).toString('hex')
        db.exec('BEGIN IMMEDIATE')
        try { db.prepare('UPDATE users SET password=?,recovery=? WHERE id=?').run(passwordHash(p.password), hash(recovery), user.id); db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e }
        createSession(res, user.id); return send(res, 200, { ...result(user), recovery })
      }
      if (path === '/api/auth/login') {
        if (!user || !passwordMatches(p.password, user.password)) return send(res, 401, { error: 'Email or password is incorrect.' })
        createSession(res, user.id); return send(res, 200, result(user))
      }
      return send(res, 404, { error: 'Endpoint not found.' })
    }
    const user = req.headers.authorization ? await cloudSession(req) : session(req)
    if (!user) return send(res, 401, { error: 'Please sign in to continue.' })
    if (req.headers.authorization && !['/api/export/pdf', '/api/export/csv', '/api/export/json'].includes(path)) return send(res, 404, { error: 'Endpoint not found.' })
    if (path === '/api/state' && req.method === 'GET') return send(res, 200, result(user))
    if (path === '/api/action' && req.method === 'POST') {
      const p = await body(req)
      db.exec('BEGIN IMMEDIATE')
      try {
        const current = JSON.parse(db.prepare('SELECT data FROM users WHERE id=?').get(user.id).data)
        if (p.version !== current.version) { db.exec('ROLLBACK'); return send(res, 409, { error: 'Your data changed in another tab. Reloaded the latest version; please try again.' }) }
        const next = mutate(current, p)
        db.prepare('UPDATE users SET data=? WHERE id=?').run(JSON.stringify(next), user.id)
        db.exec('COMMIT'); return send(res, 200, { state: next, user: result(user).user })
      } catch (e) { db.exec('ROLLBACK'); throw e }
    }
    if (path === '/api/export/json' && req.method === 'GET') { res.setHeader('Content-Disposition', 'attachment; filename="finora-backup.json"'); return send(res, 200, { format: 'finora-v1', exportedAt: new Date().toISOString(), state: JSON.parse(user.data) }) }
    if (path === '/api/import' && req.method === 'POST') {
      const p = await body(req)
      const current = JSON.parse(user.data)
      if (p.version !== current.version) return send(res, 409, { error: 'Your data changed. Refresh and try again.' })
      const restored = restoreBackup(p.backup, current.version)
      const changed = db.prepare('UPDATE users SET data=? WHERE id=? AND data=?').run(JSON.stringify(restored), user.id, user.data)
      if (!changed.changes) return send(res, 409, { error: 'Your data changed. Refresh and try again.' })
      return send(res, 200, { state: restored, user: result(user).user })
    }
    if (path === '/api/delete-account' && req.method === 'POST') {
      const p = await body(req)
      if (user.demo || !passwordMatches(p.password || '', user.password)) throw new Error('Enter your current password to delete your account.')
      db.prepare('DELETE FROM users WHERE id=?').run(user.id)
      res.setHeader('Set-Cookie', 'finora_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return send(res, 200, { ok: true })
    }
    if (['/api/export/pdf', '/api/export/csv'].includes(path) && req.method === 'GET') {
      const s = JSON.parse(user.data), start = url.searchParams.get('start') || '2000-01-01', end = url.searchParams.get('end') || today(), currency = url.searchParams.get('currency') || s.profile.currency
      if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end || !currencyOptions(s.profile.rates).includes(currency)) throw new Error('Choose a valid report period and currency.')
      const report = summary(s, start, end, currency)
      if (path.endsWith('pdf')) {
        const sections = (url.searchParams.get('sections') || 'summary,charts,budget,transactions,accounts').split(',')
        const pdf = await reportPdf(s, report, { start, end, currency, sections })
        res.writeHead(200, { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store', 'Content-Disposition': `${url.searchParams.get('preview') ? 'inline' : 'attachment'}; filename="finora-report-${start}.pdf"` }); return res.end(pdf)
      }
      const safe = value => '"' + String(value ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"'
      const lines = [['Date', 'Description', 'Type', 'Category', 'Account', 'Currency', 'Original amount', `Converted ${currency}`, 'Rate date'], ...orderedTransactions(report.transactions).map(t => [t.date, t.description, t.type, s.categories.find(c => c.id === t.categoryId)?.name || 'Transfer', s.accounts.find(a => a.id === t.accountId)?.name, t.currency, t.amount, converted(t, currency), t.rateDate])]
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Disposition': 'attachment; filename="finora-transactions.csv"' }); return res.end('\uFEFF' + lines.map(row => row.map(safe).join(',')).join('\r\n'))
    }
    return send(res, 404, { error: 'Endpoint not found.' })
  } catch (e) { return send(res, e.status || 400, { error: e.message?.startsWith('SQLITE') ? 'Unable to save. Please try again.' : e.message || 'Something went wrong.' }) }
}
const vite = production ? null : await (await import('vite')).createServer({ root, server: { middlewareMode: true }, appType: 'spa' })
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  if (url.pathname.startsWith('/api/')) return api(req, res, url)
  if (vite) return vite.middlewares(req, res)
  const dist = join(root, 'dist'), target = resolve(dist, '.' + decodeURIComponent(url.pathname))
  if (!target.startsWith(dist + sep) && target !== dist) { res.writeHead(403); return res.end() }
  const file = existsSync(target) && extname(target) ? target : join(dist, 'index.html')
  if (!existsSync(file)) { res.writeHead(503); return res.end('Run npm run build first.') }
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' }
  res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream'); createReadStream(file).pipe(res)
})
server.listen(port, '127.0.0.1', () => console.log(`Finora is ready at http://localhost:${port}`))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => { db.close(); process.exit() }))
