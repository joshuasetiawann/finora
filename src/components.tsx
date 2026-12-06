import { useEffect, useRef, useId, type ReactNode } from 'react'
import { Utensils, Bus, ShoppingBag, ReceiptText, Film, GraduationCap, HeartPulse, MoreHorizontal, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, X, Landmark, Wallet, CreditCard, PiggyBank, Smartphone, Plus } from 'lucide-react'
import { money, converted, budgetUsage, formatDate } from '../shared/finance.mjs'
import type { State, Transaction, Budget } from './types'
export function CategoryIcon({ name, size = 18 }: { name?: string; size?: number }) {
  const Icon = ({ food: Utensils, transport: Bus, shopping: ShoppingBag, bills: ReceiptText, entertainment: Film, education: GraduationCap, health: HeartPulse, income: ArrowDownLeft, transfer: ArrowLeftRight, cash: Wallet, bank: Landmark, savings: PiggyBank, credit_card: CreditCard, e_wallet: Smartphone } as Record<string, typeof Wallet>)[name || ''] || MoreHorizontal
  return <Icon size={size} strokeWidth={1.7} />
}
export function Dialog({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), titleId = useId()
  useEffect(() => { const previous = document.activeElement as HTMLElement; ref.current?.showModal(); ref.current?.querySelector<HTMLInputElement>('input:not([type=checkbox])')?.focus(); return () => { previous?.focus() } }, [])
  return <dialog ref={ref} className={wide ? 'wide' : ''} onCancel={onClose} onClick={e => { if (e.target === ref.current) { const box = ref.current.getBoundingClientRect(); if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) onClose() } }} aria-labelledby={titleId}><div className="dialog-header"><h2 id={titleId}>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={20} /></button></div>{children}</dialog>
}
export function Empty({ title, text, action, onAction }: { title: string; text: string; action?: string; onAction?: () => void }) {
  return <div className="empty"><div className="empty-icon"><ReceiptText size={24} /></div><h3>{title}</h3><p>{text}</p>{action && <button className="button primary" onClick={onAction}><Plus size={16} />{action}</button>}</div>
}
export function Transactions({ state, rows, onEdit, compact = false, groupByDate = true }: { state: State; rows: Transaction[]; onEdit: (t: Transaction) => void; compact?: boolean; groupByDate?: boolean }) {
  const groups: { date: string; rows: Transaction[] }[] = []
  for (const row of rows) {
    if (!groups.length || (groupByDate && groups.at(-1)?.date !== row.date)) groups.push({ date: row.date, rows: [] })
    groups.at(-1)!.rows.push(row)
  }
  return <div className="table-scroll"><table className={compact ? 'transactions compact' : 'transactions'}>
    <thead><tr><th scope="col">Transaksi</th><th scope="col">Kategori</th><th scope="col">Akun</th><th scope="col">Tanggal</th><th scope="col" className="align-right">Nominal</th></tr></thead>
    {groups.map(group => <tbody key={group.date}>
      {groupByDate && <tr className="transaction-day"><th scope="rowgroup" colSpan={5}><time dateTime={group.date}>{formatDate(group.date, true)}</time></th></tr>}
      {group.rows.map(t => {
        const category = state.categories.find(c => c.id === t.categoryId)
        const account = state.accounts.find(a => a.id === t.accountId)
        const value = converted(t, state.profile.currency)
        return <tr key={t.id}>
          <td><button className="transaction-name" onClick={() => onEdit(t)}>
            <span className={`category-icon ${t.type}`}><CategoryIcon name={t.type === 'transfer' ? 'transfer' : category?.icon} /></span>
            <span><strong>{t.description}</strong><small className="mobile-meta">{category?.name || 'Transfer'} · {account?.name}{!groupByDate && <> · <time dateTime={t.date}>{formatDate(t.date)}</time></>}</small></span>
          </button></td>
          <td><span className="tag">{category?.name || 'Transfer'}</span></td>
          <td className="muted">{account?.name}</td>
          <td className="muted date-cell"><time dateTime={t.date}>{formatDate(t.date)}</time></td>
          <td className={`align-right number ${t.type}`}><span>{t.type === 'income' ? '+' : t.type === 'expense' ? '−' : '↔'} {money(t.amount, t.currency)}</span>
            {t.currency !== state.profile.currency && <small>{value === null ? 'Kurs belum tersedia' : `≈ ${money(value, state.profile.currency)}`}</small>}
          </td>
        </tr>
      })}
    </tbody>)}
  </table></div>
}
export function BudgetRow({ state, budget, onEdit }: { state: State; budget: Budget; onEdit?: () => void }) {
  const { spent, missingRates } = budgetUsage(state, budget)
  const percent = spent / budget.amount * 100
  const status = percent >= 100 ? 'exceeded' : percent >= 75 ? 'warning' : 'safe'
  return <button className="budget-row" onClick={onEdit}>
    <div className="row-between"><span className="row"><CategoryIcon name={state.categories.find(c => c.id === budget.categoryId)?.icon} /><strong>{state.categories.find(c => c.id === budget.categoryId)?.name || 'Semua kategori'}</strong></span><span className={`budget-status ${missingRates ? 'warning' : status}`}>{missingRates ? 'Kurs kurang' : percent >= 100 ? 'Lewat batas' : percent >= 75 ? 'Hampir habis' : 'Sesuai anggaran'}</span></div>
    <div className="budget-amount"><span className="number">{money(spent, budget.currency)} <span className="muted">/ {money(budget.amount, budget.currency)}</span></span>{!missingRates && <span className="muted">{Math.round(percent)}%</span>}</div>
    {!missingRates && <div className={`progress-track ${status}`}><span style={{ width: `${Math.min(100, percent)}%` }} /></div>}
    <small className="muted">{missingRates ? `Pengeluaran tercatat sebagian. ${missingRates} transaksi belum punya kurs ${budget.currency}.` : `${spent > budget.amount ? 'Lebih ' : 'Sisa '}${money(Math.abs(budget.amount - spent), budget.currency)}`}</small>
  </button>
}
export function SpendingChart({ state, start, end }: { state: State; start: string; end: string }) {
  const buckets = Array.from({ length: 7 }, () => ({ expense: 0, income: 0, label: '' }))
  const from = Date.parse(start), days = Math.max(1, Math.floor((Date.parse(end) - from) / 86400000) + 1)
  for (let i = 0; i < 7; i++) buckets[i].label = new Date(from + Math.floor(i * days / 7) * 86400000).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' })
  for (const t of state.transactions.filter(t => t.date >= start && t.date <= end && t.type !== 'transfer')) {
    const index = Math.min(6, Math.floor(((Date.parse(t.date) - from) / 86400000) / days * 7))
    const amount = converted(t, state.profile.currency)
    if (amount !== null) buckets[index][t.type === 'income' ? 'income' : 'expense'] += amount
  }
  const max = Math.max(10, ...buckets.flatMap(b => [b.income, b.expense])) * 1.15
  const axisValue = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 })
  return <div className="chart-wrap"><svg viewBox="0 0 680 230" role="img" aria-label={`Pemasukan dan pengeluaran dari ${start} sampai ${end}.`}>{[0, 1, 2, 3].map(i => <g key={i}><line x1="46" x2="666" y1={20 + i * 55} y2={20 + i * 55} stroke="var(--border)" strokeDasharray="3 5" /><text x="0" y={24 + i * 55} fill="var(--muted)" fontSize="12">{axisValue.format(max * (3 - i) / 3)}</text></g>)}{buckets.map((b, i) => <g key={i}><rect x={66 + i * 87} y={185 - b.income / max * 165} width="20" height={Math.max(0, b.income / max * 165)} rx="3" fill="#315C4C"><title>{b.label} · Pemasukan: {money(b.income, state.profile.currency)}</title></rect><rect x={91 + i * 87} y={185 - b.expense / max * 165} width="20" height={Math.max(0, b.expense / max * 165)} rx="3" fill="#BFCFC4"><title>{b.label} · Pengeluaran: {money(b.expense, state.profile.currency)}</title></rect><text x={87 + i * 87} y="217" fill="var(--muted)" fontSize="12" textAnchor="middle">{b.label}</text></g>)}</svg></div>
}
export function Breakdown({ state, categories, total }: { state: State; categories: Record<string, number>; total: number }) {
  const sorted = Object.entries(categories).sort((a, b) => b[1] - a[1]), top = sorted.slice(0, 4)
  if (sorted.length > 4) top.push(['other', sorted.slice(4).reduce((s, x) => s + x[1], 0)])
  const colors = ['#315C4C', '#789784', '#A9BCAA', '#C9CDBD', '#E1E1D9']
  return <div className="breakdown"><div className="donut"><svg viewBox="0 0 180 180" role="img" aria-label={`Pengeluaran per kategori. Total ${money(total, state.profile.currency)}.`}><circle cx="90" cy="90" r="68" fill="none" stroke="var(--subtle)" strokeWidth="20" />{top.map(([id, n], i) => { const percent = n / total * 100, current = top.slice(0, i).reduce((sum, row) => sum + row[1] / total * 100, 0); return <circle key={id} cx="90" cy="90" r="68" fill="none" stroke={colors[i]} strokeWidth="20" pathLength="100" strokeDasharray={`${Math.max(0, percent - 1)} ${100 - Math.max(0, percent - 1)}`} strokeDashoffset={-current} transform="rotate(-90 90 90)" /> })}</svg><div><small>Pengeluaran</small><strong>{money(total, state.profile.currency)}</strong></div></div><div className="donut-legend">{top.length ? top.map(([id, n], i) => <div key={id}><span><i style={{ background: colors[i] }} />{state.categories.find(c => c.id === id)?.name || 'Lainnya'}</span><strong>{Math.round(n / total * 100)}%</strong></div>) : <p className="muted">Belum ada pengeluaran yang bisa ditampilkan.</p>}</div></div>
}
export const DirectionIcon = ({ type }: { type: string }) => type === 'income' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />
