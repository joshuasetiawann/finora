export const CURRENCIES = ['TWD', 'IDR', 'USD', 'EUR', 'JPY', 'GBP', 'SGD', 'KRW', 'AUD', 'CNY']
// Illustrative manual rates, never presented as live market data. TWD per unit.
export const DEMO_RATES = { TWD: 1, IDR: 0.002, USD: 32, EUR: 35, JPY: 0.22, GBP: 42, SGD: 24, KRW: 0.024, AUD: 21, CNY: 4.5 }
export const round = n => Math.round((n + Number.EPSILON) * 100) / 100
export function money(n, currency = 'TWD') {
  const symbols = { TWD: 'NT$', IDR: 'Rp', USD: 'US$', EUR: '€', JPY: '¥', GBP: '£', SGD: 'S$', KRW: '₩', AUD: 'A$', CNY: 'CN¥' }
  return `${symbols[currency] || currency} ${new Intl.NumberFormat(currency === 'IDR' ? 'id-ID' : 'en-US', { maximumFractionDigits: 2 }).format(n)}`
}
export const currencyOptions = rates => [...new Set(['IDR', 'TWD', ...Object.keys(rates)])]
export const currencyLabel = code => ({ IDR: 'Rupiah (IDR)', TWD: 'Dolar Taiwan (TWD)' })[code] || code
export const formatDate = (date, full = false) => new Date(date + 'T12:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: full ? 'long' : 'short', ...(full ? { year: 'numeric' } : {}) })
export function today(timezone = 'Asia/Taipei') {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}
export function monthRange(month) {
  const [y, m] = month.split('-').map(Number)
  return [month + '-01', month + '-' + new Date(Date.UTC(y, m, 0)).getUTCDate()]
}
export function convertAmount(value, from, to, rates) {
  if (from === to) return value
  if (!rates[from] || !rates[to]) return null
  return round(value * rates[from] / rates[to])
}
export const converted = (t, currency) => convertAmount(t.amount, t.currency, currency, t.rates)
export function orderedTransactions(rows, sort = 'newest', currency = 'TWD') {
  const direction = sort === 'oldest' ? 1 : -1
  return rows.map((row, index) => ({ row, index, value: sort === 'largest' ? converted(row, currency) : null }))
    .sort((a, b) => {
      if (sort === 'largest') {
        const byAmount = (b.value ?? -1) - (a.value ?? -1)
        if (byAmount) return byAmount
      }
      return direction * (a.row.date.localeCompare(b.row.date)
        || (a.row.createdAt || '').localeCompare(b.row.createdAt || '') || a.index - b.index)
    })
    .map(({ row }) => row)
}
export function balance(state, accountId) {
  const a = state.accounts.find(a => a.id === accountId)
  if (!a) return 0
  // Sum integer cents so deleting/editing a transaction exactly restores its balance.
  let cents = Math.round(a.initialBalance * 100)
  for (const t of state.transactions) {
    if (t.accountId === accountId) cents += Math.round(t.amount * 100) * (t.type === 'income' ? 1 : -1)
    if (t.type === 'transfer' && t.destinationId === accountId) cents += Math.round(t.receivedAmount * 100)
  }
  return cents / 100
}
export function combinedBalance(state) {
  let amount = 0, missingRates = 0
  for (const account of state.accounts) {
    const value = balance(state, account.id)
    if (!value) continue
    const convertedValue = convertAmount(value, account.currency, state.profile.currency, state.profile.rates)
    if (convertedValue === null) missingRates++
    else amount += convertedValue
  }
  return { amount: round(amount), missingRates }
}
export function summary(state, start, end, currency = state.profile.currency) {
  const transactions = state.transactions.filter(t => t.date >= start && t.date <= end)
  let income = 0, expense = 0, missingRates = 0
  const categories = {}
  for (const t of transactions) {
    if (t.type === 'transfer') continue
    const value = converted(t, currency)
    if (value === null) { missingRates++; continue }
    const n = Math.round(value * 100)
    if (t.type === 'income') income += n
    else { expense += n; categories[t.categoryId] = (categories[t.categoryId] || 0) + n }
  }
  return { income: income / 100, expense: expense / 100, net: (income - expense) / 100, categories: Object.fromEntries(Object.entries(categories).map(([k, v]) => [k, v / 100])), transactions, missingRates }
}
export function budgetUsage(state, budget) {
  let spent = 0, missingRates = 0
  for (const t of state.transactions) {
    if (t.type !== 'expense' || (budget.categoryId && t.categoryId !== budget.categoryId) || t.date < budget.start || t.date > budget.end) continue
    const value = converted(t, budget.currency)
    if (value === null) missingRates++
    else spent += value
  }
  return { spent: round(spent), missingRates }
}
export const budgetSpent = (state, budget) => budgetUsage(state, budget).spent
export function emptyState(name = 'Joshua', currency = 'TWD') {
  return { version: 0, profile: { name, currency, timezone: 'Asia/Taipei', theme: 'light', onboarded: false, rates: { TWD: 1 }, rateDate: today() }, accounts: [], transactions: [], budgets: [], categories: ['Food & drinks', 'Transportation', 'Shopping', 'Bills & utilities', 'Entertainment', 'Education', 'Health', 'Other', 'Salary', 'Allowance', 'Freelance', 'Gift', 'Refund', 'Other income'].map((name, i) => ({ id: `category-${i}`, name, type: i < 8 ? 'expense' : 'income', icon: ['food', 'transport', 'shopping', 'bills', 'entertainment', 'education', 'health', 'other', 'income'][Math.min(i, 8)], parentId: '' })) }
}
export function demoState() {
  const s = emptyState()
  s.profile.onboarded = true
  s.profile.rates = { ...DEMO_RATES }
  s.accounts = [{ id: 'cash', name: 'Everyday cash', type: 'cash', currency: 'TWD', initialBalance: 3500, archived: false }, { id: 'bank', name: 'CTBC Bank', type: 'bank', currency: 'TWD', initialBalance: 21000, archived: false }, { id: 'wallet', name: 'LINE Pay', type: 'e_wallet', currency: 'TWD', initialBalance: 1200, archived: false }, { id: 'savings', name: 'Rainy day fund', type: 'savings', currency: 'USD', initialBalance: 450, archived: false }]
  const month = today().slice(0, 7), day = Number(today().slice(-2))
  const rows = [['Monthly salary', 25000, 8, 'bank', 1], ['Apartment rent', 8000, 3, 'bank', 1], ['Weekly groceries', 1240, 0, 'bank', 2], ['Coffee at Louisa', 95, 0, 'cash', 3], ['Uniqlo essentials', 1620, 2, 'bank', 4], ['MRT top-up', 500, 1, 'cash', 4], ['Internet subscription', 699, 3, 'bank', 5], ['Dinner with friends', 680, 0, 'cash', 5], ['Weekend movie', 320, 4, 'wallet', 6], ['Freelance design', 3500, 10, 'bank', 6], ['Lunch at the noodle shop', 150, 0, 'cash', 7], ['Morning coffee', 85, 0, 'wallet', 7]]
  s.transactions = rows.map(([description, amount, cat, accountId, d], i) => ({ id: `demo-${i}`, description, amount, categoryId: `category-${cat}`, accountId, date: `${month}-${String(Math.min(d, day)).padStart(2, '0')}`, type: Number(cat) >= 8 ? 'income' : 'expense', currency: 'TWD', notes: '', destinationId: '', receivedAmount: 0, rates: { ...DEMO_RATES }, rateDate: today() }))
  const [start, end] = monthRange(month)
  s.budgets = [{ id: 'food-budget', categoryId: 'category-0', amount: 5000 }, { id: 'transport-budget', categoryId: 'category-1', amount: 1800 }, { id: 'shopping-budget', categoryId: 'category-2', amount: 2000 }].map(b => ({ ...b, currency: 'TWD', start, end, period: 'monthly' }))
  return s
}
function requireThat(value, message) { if (!value) throw new Error(message) }
function validDate(value) { return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value }
function amount(value, signed = false) { requireThat(typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 999999999999 && (signed || value >= 0.01) && Math.abs(value * 100 - Math.round(value * 100)) < 0.02, 'Enter a valid amount with at most two decimal places.'); return round(value) }
function text(value, max = 255) { requireThat(typeof value === 'string' && value.trim().length > 0 && value.length <= max, `Enter text between 1 and ${max} characters.`); return value.trim() }
function currency(value, rates) { requireThat(typeof value === 'string' && /^[A-Z]{3}$/.test(value) && (value === 'IDR' || rates[value] > 0), 'Tambahkan kurs mata uang ini di Pengaturan terlebih dahulu.'); return value }
export function mutate(current, action, id = crypto.randomUUID()) {
  const s = structuredClone(current), p = action.payload || {}
  const upsert = (key, item) => { const index = s[key].findIndex(x => x.id === item.id); if (index < 0) s[key].push(item); else s[key][index] = item }
  if (action.type === 'profile') {
    const rates = { ...s.profile.rates }
    if (p.rates) for (const [code, rate] of Object.entries(p.rates)) { requireThat(/^[A-Z]{3}$/.test(code) && typeof rate === 'number' && rate > 0 && rate <= 1000000, 'Exchange rates must be positive numbers.'); rates[code] = rate }
    rates.TWD = 1
    const zone = p.timezone || s.profile.timezone
    try { today(zone) } catch { throw new Error('Choose a valid timezone.') }
    requireThat(['light', 'dark', 'system'].includes(p.theme || s.profile.theme), 'Invalid theme.')
    const base = currency(p.currency || s.profile.currency, rates)
    s.profile = { ...s.profile, name: text(p.name || s.profile.name, 80), currency: base, timezone: zone, theme: p.theme || s.profile.theme, rates, rateDate: p.rates ? today(zone) : s.profile.rateDate, onboarded: p.onboarded === true || s.profile.onboarded }
  } else if (action.type === 'onboarding') {
    requireThat(!s.profile.onboarded, 'Onboarding is already complete.')
    const prepared = mutate(s, { type: 'profile', payload: { currency: p.currency, rates: p.rates } })
    const ready = mutate(prepared, { type: 'account', payload: { name: p.name, type: 'cash', currency: p.currency, initialBalance: p.initialBalance } }, id)
    ready.profile.onboarded = true
    ready.version = current.version + 1
    return ready
  } else if (action.type === 'account') {
    const old = s.accounts.find(a => a.id === p.id)
    const c = currency(p.currency, s.profile.rates)
    requireThat(!old || old.currency === c || !s.transactions.some(t => t.accountId === old.id || t.destinationId === old.id), 'An account with transactions cannot change currency.')
    requireThat(['cash', 'bank', 'e_wallet', 'credit_card', 'savings', 'other'].includes(p.type), 'Choose an account type.')
    upsert('accounts', { id: old?.id || id, name: text(p.name, 80), type: p.type, currency: c, initialBalance: amount(p.initialBalance, true), archived: old?.archived || false })
  } else if (action.type === 'archive') {
    const a = s.accounts.find(a => a.id === p.id); requireThat(a, 'Account not found.'); a.archived = !a.archived
  } else if (action.type === 'category') {
    requireThat(['expense', 'income'].includes(p.type), 'Choose a category type.')
    const old = s.categories.find(c => c.id === p.id)
    requireThat(!old || old.type === p.type || !s.transactions.some(t => t.categoryId === old.id) && !s.budgets.some(b => b.categoryId === old.id) && !s.categories.some(c => c.parentId === old.id), 'A category in use cannot change type.')
    requireThat(!p.parentId || s.categories.some(c => c.id === p.parentId && c.type === p.type && !c.parentId && c.id !== p.id), 'Choose a top-level parent of the same type.')
    upsert('categories', { id: old?.id || id, name: text(p.name, 50), type: p.type, icon: text(p.icon || 'other', 30), parentId: p.parentId || '' })
  } else if (action.type === 'transaction') {
    const old = s.transactions.find(t => t.id === p.id), a = s.accounts.find(a => a.id === p.accountId)
    requireThat(a && (!a.archived || old?.accountId === a.id), 'Choose an active account.')
    requireThat(['expense', 'income', 'transfer'].includes(p.type), 'Choose a transaction type.')
    requireThat(validDate(p.date), 'Choose a valid date.')
    requireThat(!p.notes || typeof p.notes === 'string' && p.notes.length <= 5000, 'Notes must be under 5,000 characters.')
    const n = amount(p.amount), dest = s.accounts.find(a => a.id === p.destinationId)
    if (p.type === 'transfer') requireThat(dest && !dest.archived && dest.id !== a.id, 'Choose a different active destination account.')
    else requireThat(s.categories.some(c => c.id === p.categoryId && c.type === p.type), 'Choose a category matching the transaction type.')
    const rates = old && old.currency === a.currency && !p.refreshRate ? old.rates : { ...s.profile.rates }
    const received = p.type === 'transfer' ? dest.currency === a.currency ? n : amount(p.receivedAmount) : 0
    upsert('transactions', { id: old?.id || id, ...(old ? { createdAt: old.createdAt } : { createdAt: new Date().toISOString() }), description: text(p.description || (p.type === 'transfer' ? 'Transfer akun' : s.categories.find(c => c.id === p.categoryId).name)), amount: n, type: p.type, currency: a.currency, accountId: a.id, categoryId: p.type === 'transfer' ? '' : p.categoryId, date: p.date, notes: p.notes || '', destinationId: p.type === 'transfer' ? dest.id : '', receivedAmount: received, rates, rateDate: old && old.currency === a.currency && !p.refreshRate ? old.rateDate : s.profile.rateDate })
  } else if (action.type === 'budget') {
    requireThat(validDate(p.start) && validDate(p.end) && p.start <= p.end, 'Choose a valid budget date range.')
    requireThat(!p.categoryId || s.categories.some(c => c.id === p.categoryId && c.type === 'expense'), 'Choose an expense category.')
    requireThat(['weekly', 'monthly', 'yearly', 'custom'].includes(p.period), 'Choose a budget period.')
    upsert('budgets', { id: s.budgets.find(b => b.id === p.id)?.id || id, categoryId: p.categoryId || '', amount: amount(p.amount), currency: currency(p.currency, s.profile.rates), start: p.start, end: p.end, period: p.period })
  } else if (action.type === 'delete') {
    requireThat(['transactions', 'budgets', 'categories'].includes(p.entity), 'Invalid record type.')
    requireThat(s[p.entity].some(x => x.id === p.id), 'Record not found.')
    if (p.entity === 'categories') requireThat(!s.transactions.some(t => t.categoryId === p.id) && !s.budgets.some(b => b.categoryId === p.id) && !s.categories.some(c => c.parentId === p.id), 'This category is in use. Reassign its transactions, budgets, and subcategories first.')
    s[p.entity] = s[p.entity].filter(x => x.id !== p.id)
  } else throw new Error('Unknown action.')
  s.version++
  return s
}

export function restoreBackup(backup, version) {
  const imported = backup?.state
  requireThat(backup?.format === 'finora-v1' && imported && ['accounts', 'transactions', 'categories', 'budgets'].every(k => Array.isArray(imported[k]) && imported[k].length <= 10000), 'Choose a valid Finora backup file.')
  let restored = emptyState()
  restored = mutate(restored, { type: 'profile', payload: imported.profile })
  restored.categories = []
  const mappings = {}
  for (const c of [...imported.categories].sort((a, b) => Number(!!a.parentId) - Number(!!b.parentId))) {
    const id = crypto.randomUUID(); mappings[c.id] = id
    restored = mutate(restored, { type: 'category', payload: { ...c, id: undefined, parentId: mappings[c.parentId] || '' } }, id)
  }
  for (const a of imported.accounts) {
    const id = crypto.randomUUID(); mappings[a.id] = id
    restored = mutate(restored, { type: 'account', payload: { ...a, id: undefined } }, id)
  }
  for (const t of imported.transactions) {
    restored = mutate(restored, { type: 'transaction', payload: { ...t, id: undefined, accountId: mappings[t.accountId], categoryId: mappings[t.categoryId], destinationId: mappings[t.destinationId] } })
    requireThat(t.rates && Object.entries(t.rates).every(([k, v]) => /^[A-Z]{3}$/.test(k) && typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 1000000) && t.rates.TWD === 1 && (t.currency === 'IDR' || t.rates[t.currency]), 'Backup contains invalid historical exchange rates.')
    const last = restored.transactions.at(-1)
    last.rates = t.rates
    last.rateDate = t.rateDate
    if (typeof t.createdAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(t.createdAt) && Number.isFinite(Date.parse(t.createdAt))) last.createdAt = t.createdAt
    else delete last.createdAt
  }
  for (const a of imported.accounts) if (a.archived) restored = mutate(restored, { type: 'archive', payload: { id: mappings[a.id] } })
  for (const b of imported.budgets) restored = mutate(restored, { type: 'budget', payload: { ...b, id: undefined, categoryId: mappings[b.categoryId] || '' } })
  restored.version = version + 1
  return restored
}
