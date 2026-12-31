import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { today } from '../src/dates.js'
import { createSession, readOnlyFetch } from '../src/supabase.js'

const USER = 'user-1'
const expense = (id, date, cost, extra = {}) => ({
  id, date, cost, row_type: 'expense', cat: 'Food', detail: `item ${id}`, tx_type: 'normal', person: '', sort_order: id, ...extra,
})
const TABLES = {
  finance_transactions: [
    ...Array.from({ length: 1500 }, (_, i) => expense(i, '2026-01-10', 0.1)),
    { id: 2000, row_type: 'header', label: 'Bali', date: '2026-02-01', cost: null, sort_order: 0 },
    expense(2001, '2026-02-01', 20, { cat: 'Transport', tx_type: 'for', person: 'Alex' }),
    { id: 2002, row_type: 'end', label: 'Bali', header_id: 2000, date: '2026-02-01', cost: null, sort_order: 2002 },
    expense(2003, '2026-02-28', 5.55),
    expense(2004, '2026-03-01', 99),
    { id: 2005, row_type: 'header', label: 'Japan', date: '2026-04-01', cost: null, sort_order: 0 },
    expense(2006, '2026-04-02', 15),
  ],
  finance_income: [
    { id: 1, date: '2026-02-02', source: 'Job', amount: 100, is_salary: true },
    { id: 2, date: '2026-02-03', source: 'Gift', amount: 10, is_salary: false },
  ],
  finance_debts: [
    { id: 1, date: '2026-02-01', person: 'Alex', detail: 'Lunch', amount: 12.5, resolved: false, resolved_at: null },
    { id: 2, date: '2026-02-01', person: 'Sam', detail: 'Taxi', amount: 30, resolved: true, resolved_at: '2026-02-05' },
  ],
  habits: [
    { id: 1, name: 'Gym', is_daily: false, goal: 2, archived: false },
    { id: 2, name: 'Physical exercise', is_daily: false, goal: 3, archived: null },
    { id: 4, name: 'Post content', is_daily: true, goal: 7, archived: false },
    { id: 3, name: 'Old habit', is_daily: true, goal: 7, archived: true },
    { id: 5, name: 'Desserts', type: 'limit', is_daily: false, goal: 1, archived: false },
  ],
  habit_logs: [
    { habit_id: 1, week_start: '2026-12-14', day_index: 0 },
    { habit_id: 1, week_start: '2026-12-14', day_index: 6 },
    { habit_id: 2, week_start: '2026-12-14', day_index: 2 },
    { habit_id: 5, week_start: '2026-12-07', day_index: 0 },
    { habit_id: 5, week_start: '2026-12-14', day_index: 0 },
    { habit_id: 5, week_start: '2026-12-14', day_index: 1 },
  ],
  content_pillars: [{ id: 'p1', name: 'Startup' }],
  content_items: [
    { id: 'c1', idea: 'Launch day', pillar_id: 'p1', status: 'Scripted', script: 'Hello', post_date: '2026-12-25' },
    { id: 'c2', idea: 'Desk tour', pillar_id: null, status: 'Idea', post_date: null },
    { id: 'c3', idea: 'First reel', pillar_id: null, status: 'Posted', post_date: '2026-11-18' },
    { id: 'c4', idea: 'Edited reel', pillar_id: null, status: 'Edited', post_date: '2026-11-19' },
  ],
}

let backend, client
const requests = []

before(async () => {
  backend = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost')
    requests.push(`${req.method} ${url.pathname}`)
    res.setHeader('content-type', 'application/json')
    if (url.pathname === '/auth/v1/token') {
      return res.end(JSON.stringify({ access_token: 'token', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user: { id: USER } }))
    }
    assert.equal(url.searchParams.get('user_id'), `eq.${USER}`)
    assert.equal(req.headers.authorization, 'Bearer token')
    const start = Number(url.searchParams.get('offset') ?? 0)
    res.end(JSON.stringify(TABLES[url.pathname.split('/').pop()].slice(start, start + Number(url.searchParams.get('limit')))))
  })
  await new Promise(resolve => backend.listen(0, '127.0.0.1', resolve))
  client = new Client({ name: 'test', version: '1' })
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../src/index.js', import.meta.url))],
    env: {
      DASHBOARD_SUPABASE_URL: `http://127.0.0.1:${backend.address().port}`, DASHBOARD_SUPABASE_ANON_KEY: 'anon',
      DASHBOARD_EMAIL: 'me@example.com', DASHBOARD_PASSWORD: 'pw',
    },
  }))
})
after(async () => { await client?.close(); backend?.close() })

async function call(name, args = {}) {
  const result = await client.callTool({ name, arguments: args })
  if (result.isError) throw new Error(result.content[0].text)
  return JSON.parse(result.content[0].text)
}

test('offers exactly the read tools, each marked read only', async () => {
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map(t => t.name).sort(), [
    'finance_summary', 'get_content_idea', 'habit_progress', 'list_content', 'list_debts', 'list_expenses', 'list_income',
  ])
  assert.ok(tools.every(t => t.annotations.readOnlyHint))
})

test('finance_summary covers the range inclusively and skips event markers', async () => {
  assert.deepEqual(await call('finance_summary', { from: '2026-02-01', to: '2026-02-28' }), {
    from: '2026-02-01', to: '2026-02-28', currency: 'AUD', total_spent: 25.55, total_income: 110, salary_income: 100,
    net: 84.45, expense_count: 2, spent_by_category: { Transport: 20, Food: 5.55 },
  })
})

test('totals include rows past the first 1000', async () => {
  const result = await call('list_expenses', { from: '2026-01-01', to: '2026-01-31', limit: 5 })
  assert.equal(result.matching, 1500)
  assert.equal(result.returned, 5)
  assert.equal(result.total_cost, 150)
})

test('list_expenses filters and names the event', async () => {
  const { expenses } = await call('list_expenses', { search: 'bali' })
  assert.deepEqual(expenses, [{
    id: 2001, date: '2026-02-01', category: 'Transport', detail: 'item 2001', cost: 20, type: 'for', person: 'Alex', event: 'Bali',
  }])
  assert.equal((await call('list_expenses', { from: '2026-02-28', to: '2026-03-31' })).expenses.at(-1).event, null)
})

test('an event that is still running keeps its expenses', async () => {
  const { total_cost, expenses } = await call('list_expenses', { search: 'japan' })
  assert.equal(total_cost, 15)
  assert.equal(expenses[0].event, 'Japan')
})

test('list_debts shows open debts by default', async () => {
  const open = await call('list_debts')
  assert.deepEqual(open.debts.map(d => d.person), ['Alex'])
  assert.equal(open.still_owed_to_you, 12.5)
  assert.equal((await call('list_debts', { status: 'all' })).debts.length, 2)
  assert.equal((await call('list_debts', { status: 'resolved' })).still_owed_to_you, 12.5)
})

test('habit_progress maps week days to dates and counts gym as exercise', async () => {
  const { habits } = await call('habit_progress', { date: '2026-12-20' })
  assert.deepEqual(habits.map(h => h.name), ['Gym', 'Physical exercise', 'Post content', 'Desserts'])
  assert.deepEqual(habits[0].weeks, [{ week_starting: '2026-12-14', days_done: 2, goal_met: true, dates_done: ['2026-12-14', '2026-12-20'] }])
  assert.deepEqual(habits[1].weeks[0].dates_done, ['2026-12-14', '2026-12-16', '2026-12-20'])
})

test('habit_progress meets a weekly limit by staying at or under it', async () => {
  const { habits } = await call('habit_progress', { date: '2026-12-20', weeks: 2 })
  const desserts = habits.find(h => h.name === 'Desserts')
  assert.equal(desserts.type, 'limit')
  assert.deepEqual(desserts.weeks.map(w => [w.days_done, w.goal_met]), [[1, true], [2, false]])
})

test('habit_progress counts a posted idea as posted content', async () => {
  const { habits } = await call('habit_progress', { date: '2026-11-18' })
  assert.deepEqual(habits.find(h => h.name === 'Post content').weeks[0].dates_done, ['2026-11-18'])
})

test('content list hides the script and get_content_idea returns it', async () => {
  const { ideas } = await call('list_content', { from: '2026-12-01' })
  assert.deepEqual(ideas.map(i => [i.id, i.pillar, i.has_script, 'script' in i]), [['c1', 'Startup', true, false]])
  assert.equal((await call('get_content_idea', { id: 'c1' })).script, 'Hello')
  await assert.rejects(call('get_content_idea', { id: 'nope' }), /No content idea/)
})

test('rejects impossible dates', async () => {
  await assert.rejects(call('finance_summary', { from: '2026-02-30', to: '2026-03-01' }), /real date/)
})

test('only ever signs in and reads', () => {
  assert.ok(requests.length > 1)
  assert.deepEqual([...new Set(requests.filter(r => !r.startsWith('GET ')))], ['POST /auth/v1/token'])
})

test('blocks every write before it leaves the process', async () => {
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
    await assert.rejects(readOnlyFetch('http://127.0.0.1:1/rest/v1/habits', { method }), /read only/)
  }
})

test('names variables that are missing or that Hermes could not fill in', () => {
  const { status, stderr } = spawnSync(process.execPath, [fileURLToPath(new URL('../src/index.js', import.meta.url))], {
    env: { DASHBOARD_SUPABASE_URL: 'http://127.0.0.1:1', DASHBOARD_SUPABASE_ANON_KEY: 'anon', DASHBOARD_EMAIL: '${DASHBOARD_EMAIL}' },
    encoding: 'utf8',
  })
  assert.equal(status, 1)
  assert.match(stderr, /missing DASHBOARD_EMAIL, DASHBOARD_PASSWORD/)
})

test('tells a wrong login apart from an unreachable dashboard', async () => {
  for (const [status, expected] of [[400, /sign-in failed: Invalid login/], [503, /Could not reach/]]) {
    const auth = createServer((_, res) => res.writeHead(status, { 'content-type': 'application/json' }).end('{"msg":"Invalid login credentials"}'))
    await new Promise(resolve => auth.listen(0, '127.0.0.1', resolve))
    const readAll = createSession({ url: `http://127.0.0.1:${auth.address().port}`, anonKey: 'anon', email: 'me@example.com', password: 'pw' })
    await assert.rejects(readAll('habits', ['id']), expected)
    auth.close()
  }
})

test('refuses redirects', async () => {
  const redirector = createServer((_, res) => res.writeHead(307, { location: '/elsewhere' }).end())
  await new Promise(resolve => redirector.listen(0, '127.0.0.1', resolve))
  await assert.rejects(readOnlyFetch(`http://127.0.0.1:${redirector.address().port}/auth/v1/token`, { method: 'POST', body: '{}' }))
  redirector.close()
})

test('today follows Melbourne, not UTC', () => {
  assert.equal(today(new Date('2026-12-20T14:00:00Z')), '2026-12-21')
})
