import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { balance, budgetUsage, converted, currencyOptions, demoState, money, mutate, orderedTransactions, restoreBackup, round, summary, today } from '../shared/finance.mjs'
import type { Action, State, Transaction, User } from './types'

export const isNative = Capacitor.isNativePlatform()
const demoKey = 'finora-native-demo-v1'
const demoUser: User = { id: 'native-demo', email: null, demo: true }

function storedDemo(): State | null {
  const saved = localStorage.getItem(demoKey)
  if (!saved) return null
  try { return JSON.parse(saved) as State } catch { localStorage.removeItem(demoKey); return null }
}

export async function nativeRequest(path: string, payload?: unknown): Promise<{ state: State; user: User } | { ok: true }> {
  if (path === '/api/auth/demo') {
    const state = demoState() as State
    localStorage.setItem(demoKey, JSON.stringify(state))
    return { state, user: demoUser }
  }
  if (path === '/api/auth/logout') { localStorage.removeItem(demoKey); return { ok: true } }
  const state = storedDemo()
  if (!state) throw Object.assign(new Error('Sign in to continue.'), { status: 401 })
  if (path === '/api/state') return { state, user: demoUser }
  const input = payload as Action & { version: number; backup?: unknown }
  if (input.version !== state.version) throw Object.assign(new Error('Your data changed. Reload and try again.'), { status: 409 })
  const next = path === '/api/action' ? mutate(state, input) as State : path === '/api/import' ? restoreBackup(input.backup, state.version) as State : null
  if (!next) throw new Error('This action needs a Supabase account.')
  localStorage.setItem(demoKey, JSON.stringify(next))
  return { state: next, user: demoUser }
}

const amount = (value: number, currency: string) => currency === 'IDR' ? money(value, currency) : `${currency} ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(round(value))}`
const csvCell = (value: unknown) => '"' + String(value ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"'

function csv(state: State, start: string, end: string, currency: string) {
  const report = summary(state, start, end, currency)
  const rows = [['Date', 'Description', 'Type', 'Category', 'Account', 'Currency', 'Original amount', `Converted ${currency}`, 'Rate date'],
    ...orderedTransactions(report.transactions).map((t: Transaction) => [t.date, t.description, t.type, state.categories.find(c => c.id === t.categoryId)?.name || 'Transfer', state.accounts.find(a => a.id === t.accountId)?.name || '', t.currency, t.amount, converted(t, currency), t.rateDate])]
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')
}

async function pdf(state: State, start: string, end: string, currency: string, sections: string[]) {
  const { jsPDF } = await import('jspdf')
  const report = summary(state, start, end, currency)
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const width = doc.internal.pageSize.getWidth(), height = doc.internal.pageSize.getHeight(), left = 48, right = width - 48
  let y = 52, page = 1
  const newPage = (need = 32) => { if (y + need < height - 58) return; doc.addPage(); page++; y = 52 }
  const line = (label: string, value: string) => {
    newPage(45)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(28, 33, 30)
    const lines = doc.splitTextToSize(label, 310) as string[]
    doc.text(lines, left, y); doc.text(value, right, y, { align: 'right' }); y += Math.max(20, lines.length * 13 + 5)
  }
  const title = (label: string) => { newPage(55); y += 18; doc.setTextColor(49, 92, 76); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(label.toUpperCase(), left, y); y += 24 }
  doc.setFont('helvetica', 'bold'); doc.setTextColor(49, 92, 76); doc.setFontSize(24); doc.text('FINORA', left, y); y += 30
  doc.setTextColor(26, 30, 27); doc.setFontSize(17); doc.text('Personal Financial Report', left, y); y += 25
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(104, 110, 104)
  doc.text(`${start} to ${end}  |  Base currency: ${currency}`, left, y); y += 16
  doc.text(`Prepared for ${state.profile.name}  |  Generated ${today()}`, left, y); y += 26
  doc.text('Conversions use saved manual rates. Transfers are excluded from cash flow.', left, y)
  if (report.missingRates) { y += 16; doc.text(`Partial totals: ${report.missingRates} transactions are missing a saved rate to ${currency}.`, left, y) }
  if (sections.includes('summary')) { title('Summary'); line('Income', amount(report.income, currency)); line('Expenses', amount(report.expense, currency)); line('Net cash flow', amount(report.net, currency)) }
  if (sections.includes('charts')) { title('Spending by category'); for (const [id, n] of Object.entries(report.categories).sort((a, b) => b[1] - a[1])) line(state.categories.find(c => c.id === id)?.name || 'Other', amount(n, currency)); if (!report.expense) line(report.missingRates ? 'No expenses with available rates' : 'No expenses in this period', amount(0, currency)) }
  if (sections.includes('budget')) { title('Budget comparison'); for (const b of state.budgets.filter(b => b.start <= end && b.end >= start)) { const { spent, missingRates } = budgetUsage(state, b); line(`${state.categories.find(c => c.id === b.categoryId)?.name || 'Overall budget'} (${b.start} to ${b.end})`, missingRates ? 'Missing historical rates' : `${amount(spent, b.currency)} / ${amount(b.amount, b.currency)}`) } }
  if (sections.includes('accounts')) { title('Account balances - current'); for (const a of state.accounts) line(a.name + (a.archived ? ' (archived)' : ''), amount(balance(state, a.id), a.currency)) }
  if (sections.includes('transactions')) { title('Transactions'); for (const t of orderedTransactions(report.transactions) as Transaction[]) { const value = converted(t, currency); const estimate = value === null ? 'Rate unavailable' : `Approx. ${amount(value, currency)}`; line(`${t.date}  ${t.description}`, `${t.type === 'income' ? '+' : t.type === 'expense' ? '-' : ''}${amount(t.amount, t.currency)}`); newPage(18); doc.setFontSize(8); doc.setTextColor(104, 110, 104); doc.text(`${state.accounts.find(a => a.id === t.accountId)?.name || ''} | ${state.categories.find(c => c.id === t.categoryId)?.name || 'Transfer'}${t.currency !== currency ? ` | ${estimate}` : ''}`, left, y); y += 18 } }
  for (let i = 1; i <= page; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(104, 110, 104); doc.text('FINORA  |  Personal & confidential', left, height - 32); doc.text(`${i} / ${page}`, right, height - 32, { align: 'right' }) }
  return doc.output('datauristring').split(',')[1]
}

export async function nativeDownload(path: string, name: string, state: State) {
  const url = new URL(path, 'https://finora.local')
  const start = url.searchParams.get('start') || '2000-01-01', end = url.searchParams.get('end') || today(), currency = url.searchParams.get('currency') || state.profile.currency
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end || !currencyOptions(state.profile.rates).includes(currency)) throw new Error('Choose a valid report period and currency.')
  let data: string
  if (url.pathname.endsWith('/pdf')) data = await pdf(state, start, end, currency, (url.searchParams.get('sections') || 'summary,charts,budget,transactions,accounts').split(','))
  else {
    const content = url.pathname.endsWith('/csv') ? csv(state, start, end, currency) : JSON.stringify({ format: 'finora-v1', exportedAt: new Date().toISOString(), state }, null, 2)
    const bytes = new TextEncoder().encode(content)
    let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte)
    data = btoa(binary)
  }
  await Filesystem.writeFile({ path: name, data, directory: Directory.Cache })
  const { uri } = await Filesystem.getUri({ path: name, directory: Directory.Cache })
  await Share.share({ title: name, files: [uri], dialogTitle: 'Save or share Finora export' })
}
