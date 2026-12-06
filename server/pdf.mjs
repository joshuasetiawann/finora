import PDFDocument from 'pdfkit'
import { balance, budgetUsage, converted, money as displayMoney, orderedTransactions, round } from '../shared/finance.mjs'

export function reportPdf(state, report, options) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true, info: { Title: 'Finora Personal Financial Report', Author: 'Finora' } })
    const chunks = []; doc.on('data', chunk => chunks.push(chunk)); doc.on('error', reject); doc.on('end', () => resolve(Buffer.concat(chunks)))
    const green = '#315C4C', gray = '#6B6B67', { currency, start, end, sections } = options
    const money = (n, c = currency) => n === null ? 'Rate unavailable' : c === 'IDR' ? displayMoney(n, c) : `${c} ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(round(n))}`
    const space = (height = 50) => { if (doc.y + height > 765) doc.addPage() }
    const title = name => { space(70); doc.moveDown(1); doc.font('Helvetica-Bold').fontSize(12).fillColor(green).text(name.toUpperCase()); doc.moveDown(.6) }
    const row = (label, value) => { space(36); const y = doc.y; doc.font('Helvetica').fontSize(10).fillColor('#171717').text(label, 48, y, { width: 325 }); const next = doc.y; doc.text(value, 365, y, { width: 182, align: 'right' }); doc.y = Math.max(next, doc.y) + 10; doc.x = 48 }
    doc.font('Helvetica-Bold').fontSize(24).fillColor(green).text('FINORA')
    doc.moveDown(.5).fontSize(18).fillColor('#171717').text('Personal Financial Report')
    doc.moveDown(.5).font('Helvetica').fontSize(10).fillColor(gray).text(`${start} to ${end}  |  Base currency: ${currency}`)
    doc.text(`Prepared for ${state.profile.name}  |  Generated ${new Date().toISOString().slice(0, 10)}`)
    doc.moveDown().fontSize(9).text('Converted values use saved manual exchange rates. Transfers are excluded from income and expenses.')
    if (report.missingRates) doc.text(`Partial totals: ${report.missingRates} transactions are missing a saved rate to ${currency}.`)
    if (sections.includes('summary')) { title('Summary'); row('Income', money(report.income)); row('Expenses', money(report.expense)); row('Net cash flow', money(report.net)) }
    if (sections.includes('charts')) {
      title('Spending by category')
      for (const [id, n] of Object.entries(report.categories).sort((a, b) => b[1] - a[1])) {
        space(60); row(state.categories.find(c => c.id === id)?.name || 'Other', money(n))
        doc.rect(48, doc.y, 499, 5).fill('#F2F2EF'); doc.rect(48, doc.y, 499 * n / (report.expense || 1), 5).fill(green); doc.y += 18
      }
      if (!report.expense) row(report.missingRates ? 'No expenses with available rates' : 'No expenses in this period', money(0))
    }
    if (sections.includes('budget')) { title('Budget comparison'); for (const b of state.budgets.filter(b => b.start <= end && b.end >= start)) { const { spent, missingRates } = budgetUsage(state, b); row(`${state.categories.find(c => c.id === b.categoryId)?.name || 'Overall budget'} (${b.start} to ${b.end})`, missingRates ? 'Missing historical rates' : `${money(spent, b.currency)} / ${money(b.amount, b.currency)}`) } }
    if (sections.includes('accounts')) { title('Account balances · current'); for (const a of state.accounts) row(a.name + (a.archived ? ' (archived)' : ''), money(balance(state, a.id), a.currency)) }
    if (sections.includes('transactions')) {
      title('Transactions')
      for (const t of orderedTransactions(report.transactions)) {
        space(70)
        row(`${t.date}  ${t.description}`, `${t.type === 'income' ? '+' : t.type === 'expense' ? '-' : 'Transfer '} ${money(t.amount, t.currency)}`)
        const value = converted(t, currency)
        const estimate = value === null ? 'Rate unavailable' : `Approx. ${money(value)} (rate date ${t.rateDate})`
        doc.fontSize(8).fillColor(gray).text(`${state.accounts.find(a => a.id === t.accountId)?.name || ''} | ${state.categories.find(c => c.id === t.categoryId)?.name || 'Transfer'}${t.currency !== currency ? ` | ${estimate}` : ''}`, 48, doc.y - 6, { width: 499 })
        doc.moveDown(.6)
      }
    }
    const range = doc.bufferedPageRange()
    for (let i = 0; i < range.count; i++) { doc.switchToPage(i); doc.fontSize(8).fillColor(gray).text(`FINORA  |  Personal & confidential`, 48, 795, { lineBreak: false }); doc.text(`${i + 1} / ${range.count}`, 490, 795, { lineBreak: false }) }
    doc.end()
  })
}
