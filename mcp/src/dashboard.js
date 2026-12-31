import { addDays, mondayOf } from './dates.js'

const money = n => Math.round(n * 100) / 100
const total = (rows, field) => money(rows.reduce((sum, row) => sum + Number(row[field]), 0))
const within = (date, from, to) => (!from || (date && date >= from)) && (!to || (date && date <= to))
const contains = (text, part) => !part || (text ?? '').toLowerCase().includes(part.toLowerCase())
const same = (a, b) => !b || (a ?? '').toLowerCase() === b.toLowerCase()
const TRANSACTION_ORDER = ['date', 'sort_order', 'id']

// Events are stored as a header row and an end row around the expenses that belong to them.
function toExpenses(rows) {
  const expenses = []
  let event = null
  for (const row of rows) {
    if (row.row_type === 'header') event = row
    else if (row.row_type === 'end') { if (event?.id === row.header_id) event = null }
    else expenses.push({
      id: row.id, date: row.date, category: row.cat, detail: row.detail, cost: Number(row.cost),
      type: row.tx_type, person: row.person || null, event: event?.label ?? null,
    })
  }
  return expenses
}

function newestFirst(rows, limit) {
  return { matching: rows.length, returned: Math.min(rows.length, limit), rows: rows.toReversed().slice(0, limit) }
}

export function createDashboard(readAll) {
  const expenses = async () => toExpenses(await readAll('finance_transactions', TRANSACTION_ORDER))
  const income = async () => (await readAll('finance_income', ['date', 'id'])).map(r => ({
    id: r.id, date: r.date, source: r.source, amount: Number(r.amount), is_salary: r.is_salary,
  }))

  async function content() {
    const [pillars, items] = await Promise.all([
      readAll('content_pillars', ['sort_order', 'id']),
      readAll('content_items', ['sort_order', 'id']),
    ])
    const names = new Map(pillars.map(p => [p.id, p.name]))
    return items.map(r => ({
      id: r.id, idea: r.idea, pillar: names.get(r.pillar_id) ?? null, status: r.status,
      post_date: r.post_date || null, notes: r.notes || null, reference_url: r.ref_url || null,
      twist: r.twist || null, original_script: r.orig_script || null, script: r.script || null,
    }))
  }

  return {
    async financeSummary({ from, to }) {
      const [allExpenses, allIncome] = await Promise.all([expenses(), income()])
      const spent = allExpenses.filter(e => within(e.date, from, to))
      const earned = allIncome.filter(i => within(i.date, from, to))
      const byCategory = {}
      for (const e of spent) byCategory[e.category] = money((byCategory[e.category] ?? 0) + e.cost)
      const totalSpent = total(spent, 'cost')
      const totalIncome = total(earned, 'amount')
      return {
        from, to, currency: 'AUD', total_spent: totalSpent, total_income: totalIncome,
        salary_income: total(earned.filter(i => i.is_salary), 'amount'),
        net: money(totalIncome - totalSpent), expense_count: spent.length, spent_by_category: byCategory,
      }
    },

    async listExpenses({ from, to, category, type, person, search, limit }) {
      const matches = (await expenses()).filter(e =>
        within(e.date, from, to) && same(e.category, category) && same(e.type, type) && contains(e.person, person)
        && (contains(e.detail, search) || contains(e.event, search)))
      const { rows, ...counts } = newestFirst(matches, limit)
      return { currency: 'AUD', ...counts, total_cost: total(matches, 'cost'), expenses: rows }
    },

    async listIncome({ from, to, limit }) {
      const matches = (await income()).filter(i => within(i.date, from, to))
      const { rows, ...counts } = newestFirst(matches, limit)
      return { currency: 'AUD', ...counts, total_amount: total(matches, 'amount'), income: rows }
    },

    async listDebts({ status, person }) {
      const all = (await readAll('finance_debts', ['date', 'id'])).filter(d => contains(d.person, person))
      const debts = all
        .filter(d => status === 'all' || d.resolved === (status === 'resolved'))
        .map(d => ({
          id: d.id, date: d.date, person: d.person, detail: d.detail, amount: Number(d.amount),
          resolved: d.resolved, resolved_on: d.resolved_at,
        }))
      return { currency: 'AUD', still_owed_to_you: total(all.filter(d => !d.resolved), 'amount'), debts }
    },

    async habitProgress({ date, weeks }) {
      const lastMonday = mondayOf(date)
      const firstMonday = addDays(lastMonday, -7 * (weeks - 1))
      const [habits, logs, items] = await Promise.all([
        readAll('habits', ['sort_order', 'id']),
        readAll('habit_logs', ['habit_id', 'week_start', 'day_index'],
          query => query.gte('week_start', firstMonday).lte('week_start', lastMonday)),
        readAll('content_items', ['sort_order', 'id']),
      ])
      const checked = new Set(logs.map(l => `${l.habit_id}_${addDays(l.week_start, l.day_index)}`))
      // Same rules as the app: a gym day counts as physical exercise, a posted idea as posted content.
      const posted = new Set(items.filter(c => c.status === 'Posted').map(c => c.post_date))
      const gym = habits.find(h => /^gym\b/i.test(h.name))
      const isDone = (habit, day) => checked.has(`${habit.id}_${day}`)
        || (/post content/i.test(habit.name) && posted.has(day))
        || Boolean(gym && /physical exercise/i.test(habit.name) && checked.has(`${gym.id}_${day}`))
      const mondays = Array.from({ length: weeks }, (_, i) => addDays(firstMonday, 7 * i))
      return {
        habits: habits.filter(h => !h.archived).map(h => {
          const goal = h.is_daily ? 7 : h.goal
          const isLimit = !h.is_daily && h.type === 'limit'
          return {
            id: h.id, name: h.name, type: h.is_daily ? 'daily' : isLimit ? 'limit' : 'weekly', goal_days_per_week: goal,
            weeks: mondays.map(monday => {
              const done = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter(day => isDone(h, day))
              return { week_starting: monday, days_done: done.length, goal_met: isLimit ? done.length <= goal : done.length >= goal, dates_done: done }
            }),
          }
        }),
      }
    },

    async listContent({ status, pillar, from, to, search }) {
      const items = (await content()).filter(c =>
        same(c.status, status) && same(c.pillar, pillar) && within(c.post_date, from, to)
        && (contains(c.idea, search) || contains(c.notes, search)))
      return {
        matching: items.length,
        ideas: items.map(({ original_script, script, twist, ...c }) => ({ ...c, has_script: Boolean(script) })),
      }
    },

    async getContentIdea({ id }) {
      const item = (await content()).find(c => String(c.id) === id)
      if (!item) throw new Error(`No content idea with id ${id}`)
      return item
    },
  }
}
