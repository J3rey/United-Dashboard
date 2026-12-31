import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { createDashboard } from './dashboard.js'
import { isDate, today } from './dates.js'
import { createSession } from './supabase.js'

const ENV = {
  url: 'DASHBOARD_SUPABASE_URL', anonKey: 'DASHBOARD_SUPABASE_ANON_KEY',
  email: 'DASHBOARD_EMAIL', password: 'DASHBOARD_PASSWORD',
}
// Hermes passes a variable it cannot find through as the literal text ${NAME}.
const missing = Object.values(ENV).filter(name => !process.env[name] || process.env[name] === `\${${name}}`)
if (missing.length) {
  // stdout belongs to the MCP protocol, so messages for people go to stderr.
  console.error(`united-dashboard-mcp: missing ${missing.join(', ')}`)
  process.exit(1)
}

const settings = Object.fromEntries(Object.entries(ENV).map(([key, name]) => [key, process.env[name]]))
const dashboard = createDashboard(createSession(settings))
const server = new McpServer({ name: 'united-dashboard', version: '1.0.0' })

const date = z.string().refine(isDate, 'Use a real date as YYYY-MM-DD')
const from = date.optional().describe('First day to include, YYYY-MM-DD')
const to = date.optional().describe('Last day to include, YYYY-MM-DD')
const limit = z.number().int().min(1).max(500).default(100).describe('Most rows to return, newest first. Totals always cover every match')

function tool(name, description, inputSchema, run) {
  server.registerTool(name, { description, inputSchema, annotations: { readOnlyHint: true } }, async input => ({
    content: [{ type: 'text', text: JSON.stringify(await run(input)) }],
  }))
}

tool('finance_summary',
  'Total spending, income, net and spending per category between two dates. Matches the totals in the dashboard.',
  { from: date.describe('First day, YYYY-MM-DD'), to: date.describe('Last day, YYYY-MM-DD') },
  dashboard.financeSummary)

tool('list_expenses',
  'Individual expenses. Every entry is the owner\'s own expense and counts in full. type is only a note: "normal" is just the owner, "paid" is a purchase shared with person, "for" was bought for person and not for the owner\'s own benefit. Never treat type as money owed; use list_debts for that. event is the trip or event it was logged under. An event that was never ended keeps collecting later expenses.',
  {
    from, to, limit,
    category: z.enum(['Transport', 'Food', 'Events', 'Misc', 'Clothes', 'Recurring', 'Gifts']).optional(),
    type: z.enum(['normal', 'paid', 'for']).optional(),
    person: z.string().optional().describe('Part of a person\'s name'),
    search: z.string().optional().describe('Text in the expense detail or event name'),
  },
  dashboard.listExpenses)

tool('list_income', 'Individual income entries.', { from, to, limit }, dashboard.listIncome)

tool('list_debts',
  'Money other people owe the owner.',
  {
    status: z.enum(['open', 'resolved', 'all']).default('open'),
    person: z.string().optional().describe('Part of a person\'s name'),
  },
  dashboard.listDebts)

tool('habit_progress',
  'Which days each active habit was done and whether its weekly goal was met. A "limit" habit is something to have at most that many days a week, so its goal is met at or under the number. Weeks run Monday to Sunday.',
  {
    date: date.optional().describe('Any day in the latest week to show, YYYY-MM-DD. Defaults to today'),
    weeks: z.number().int().min(1).max(26).default(1).describe('How many weeks to show, ending with that week'),
  },
  input => dashboard.habitProgress({ ...input, date: input.date ?? today() }))

tool('list_content',
  'Content ideas with status, pillar and planned post date. Date filters only match ideas that have a post date. Use get_content_idea for scripts.',
  {
    from, to,
    status: z.enum(['Idea', 'Scripted', 'Filmed', 'Edited', 'Posted']).optional(),
    pillar: z.string().optional().describe('Exact pillar name'),
    search: z.string().optional().describe('Text in the idea or notes'),
  },
  dashboard.listContent)

tool('get_content_idea',
  'One content idea in full, including its script, twist and reference.',
  { id: z.string().describe('The id from list_content') },
  dashboard.getContentIdea)

await server.connect(new StdioServerTransport())
