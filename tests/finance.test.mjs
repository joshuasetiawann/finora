import test from 'node:test'
import assert from 'node:assert/strict'
import { demoState, emptyState, mutate, balance, summary, budgetSpent, budgetUsage, combinedBalance, converted, money, orderedTransactions, restoreBackup } from '../shared/finance.mjs'

test('expense create, edit, delete restores balances and budgets exactly', () => {
  const original = demoState(), account = original.accounts[0], budget = original.budgets[0]
  const opening = balance(original, account.id), spent = budgetSpent(original, budget)
  const input = { type: 'expense', accountId: account.id, categoryId: budget.categoryId, amount: 12.34, date: budget.start, description: 'Regression lunch' }
  let s = mutate(original, { type: 'transaction', payload: input }, 'check')
  assert.equal(balance(s, account.id), opening - 12.34)
  assert.equal(budgetSpent(s, budget), spent + 12.34)
  s = mutate(s, { type: 'transaction', payload: { ...input, id: 'check', amount: 10.01 } })
  assert.equal(balance(s, account.id), opening - 10.01)
  s = mutate(s, { type: 'delete', payload: { entity: 'transactions', id: 'check' } })
  assert.equal(balance(s, account.id), opening)
  assert.equal(budgetSpent(s, budget), spent)
  assert.equal(original.transactions.length, s.transactions.length)
})
test('cross-currency transfers update both balances and never affect cash flow or budgets', () => {
  const s = demoState(), b = s.budgets[0], before = summary(s, b.start, b.end)
  const next = mutate(s, { type: 'transaction', payload: { type: 'transfer', accountId: 'bank', destinationId: 'savings', amount: 320, receivedAmount: 10, date: b.start } })
  assert.equal(balance(next, 'bank'), balance(s, 'bank') - 320)
  assert.equal(balance(next, 'savings'), balance(s, 'savings') + 10)
  const after = summary(next, b.start, b.end)
  assert.equal(after.income, before.income); assert.equal(after.expense, before.expense)
  assert.equal(budgetSpent(next, b), budgetSpent(s, b))
  assert.throws(() => mutate(s, { type: 'transaction', payload: { type: 'transfer', accountId: 'bank', destinationId: 'bank', amount: 100, date: b.start } }), /different active/)
})
test('manual rate changes never rewrite historical conversions', () => {
  const s = demoState(), t = s.transactions[0], before = converted(t, 'USD')
  const next = mutate(s, { type: 'profile', payload: { rates: { USD: 99 } } })
  assert.equal(converted(next.transactions[0], 'USD'), before)
  assert.notEqual(next.profile.rates.USD, t.rates.USD)
})
test('validation rejects negative, nonfinite, wrong category, and invalid dates', () => {
  const s = demoState(), p = { type: 'expense', accountId: 'cash', categoryId: 'category-0', amount: 10, date: '2026-10-07' }
  for (const bad of [-1, 0, Infinity, NaN, '2']) assert.throws(() => mutate(s, { type: 'transaction', payload: { ...p, amount: bad } }))
  assert.throws(() => mutate(s, { type: 'transaction', payload: { ...p, categoryId: 'category-8' } }))
  assert.throws(() => mutate(s, { type: 'transaction', payload: { ...p, date: '2026-02-31' } }))
  assert.throws(() => mutate(s, { type: 'delete', payload: { entity: 'categories', id: 'category-0' } }), /in use/)
})
test('onboarding is one atomic mutation and starts without sample transactions', () => {
  const s = emptyState('Ayu')
  const next = mutate(s, { type: 'onboarding', payload: { name: 'My bank', currency: 'USD', initialBalance: 200, rates: { TWD: 1, USD: 32 } } })
  assert.equal(next.version, 1); assert.equal(next.transactions.length, 0)
  assert.equal(next.accounts.length, 1); assert.equal(next.profile.currency, 'USD')
  assert.equal(balance(next, next.accounts[0].id), 200)
  assert.throws(() => mutate(s, { type: 'onboarding', payload: { name: '', currency: 'USD', initialBalance: 200, rates: { USD: 32 } } }))
  assert.equal(s.accounts.length, 0); assert.equal(s.profile.onboarded, false)
})
test('archived accounts remain in balances but reject new transactions', () => {
  const s = demoState(), next = mutate(s, { type: 'archive', payload: { id: 'cash' } })
  assert.equal(balance(s, 'cash'), balance(next, 'cash'))
  assert.throws(() => mutate(next, { type: 'transaction', payload: { type: 'income', amount: 10, accountId: 'cash', categoryId: 'category-8', date: '2026-10-07' } }), /active account/)
})

test('Rupiah works without a rate and mixed totals report missing historical rates', () => {
  const date = '2026-10-07'
  let state = emptyState()
  state = mutate(state, { type: 'account', payload: { name: 'Taipei', type: 'cash', currency: 'TWD', initialBalance: 500 } }, 'twd')
  state = mutate(state, { type: 'account', payload: { name: 'Indonesia', type: 'cash', currency: 'IDR', initialBalance: 20000 } }, 'idr')
  state = mutate(state, { type: 'transaction', payload: { type: 'expense', amount: 50, date, accountId: 'twd', categoryId: 'category-0' } }, 'old')
  state = mutate(state, { type: 'transaction', payload: { type: 'expense', amount: 7500, date, accountId: 'idr', categoryId: 'category-0' } }, 'rupiah')
  state = mutate(state, { type: 'profile', payload: { currency: 'IDR' } })
  state = mutate(state, { type: 'budget', payload: { period: 'monthly', amount: 15000, currency: 'IDR', start: '2026-10-01', end: '2026-10-31' } })
  assert.equal(money(12500, 'IDR'), 'Rp 12.500')
  assert.deepEqual(combinedBalance(state), { amount: 12500, missingRates: 1 })
  assert.deepEqual(budgetUsage(state, state.budgets[0]), { spent: 7500, missingRates: 1 })
  assert.equal(summary(state, date, date).missingRates, 1)
  const next = mutate(state, { type: 'profile', payload: { rates: { IDR: 0.002 } } })
  assert.deepEqual(combinedBalance(next), { amount: 237500, missingRates: 0 })
  assert.equal(converted(next.transactions[0], 'IDR'), null)
  const restored = restoreBackup({ format: 'finora-v1', state }, state.version)
  assert.equal(restored.transactions[1].createdAt, state.transactions[1].createdAt)
  assert.equal(summary(restored, date, date).expense, 7500)
})

test('same-day ordering handles legacy records, persistence and mixed-currency amounts', () => {
  const date = '2026-10-07'
  const old = { id: 'z', date, amount: 60, currency: 'TWD', rates: { TWD: 1 } }
  const rows = [
    old,
    { ...old, id: 'a', amount: 50 },
    { ...old, id: 'b', amount: 100000, currency: 'IDR', rates: { TWD: 1, IDR: 0.002 }, createdAt: '2026-10-07T02:12:00.000Z' },
    { ...old, id: 'c', amount: 999999, currency: 'IDR', createdAt: '2026-10-07T03:00:00.000Z' },
  ]
  assert.deepEqual(orderedTransactions(rows).map(t => t.id), ['c', 'b', 'a', 'z'])
  assert.deepEqual(orderedTransactions(rows, 'oldest').map(t => t.id), ['z', 'a', 'b', 'c'])
  assert.deepEqual(orderedTransactions(rows, 'largest', 'TWD').map(t => t.id), ['b', 'z', 'a', 'c'])
  assert.deepEqual(rows.map(t => t.id), ['z', 'a', 'b', 'c'])
})
