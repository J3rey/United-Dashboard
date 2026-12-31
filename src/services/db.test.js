import { expect, it, vi } from 'vitest'
import { supabase } from '../lib/supabase.js'
import { fetchHabitLogs } from './db.js'

vi.mock('../lib/supabase.js', () => ({ supabase: { from: vi.fn() } }))

function serve(rows, cap, error = null) {
  supabase.from.mockImplementation(() => {
    const query = {
      select: () => query, eq: () => query, order: () => query,
      range: async (from, to) => ({ data: error ? null : rows.slice(from, Math.min(to + 1, from + cap)), error }),
      then: resolve => resolve({ data: error ? null : rows.slice(0, cap), error }),
    }
    return query
  })
}
const logs = Array.from({ length: 2500 }, (_, i) => ({ habit_id: i, week_start: '2026-12-28', day_index: 3 }))

it.each([1000, 400])('loads every tick when Supabase returns at most %i rows', async cap => {
  serve(logs, cap)
  const checks = await fetchHabitLogs('owner')
  expect(Object.keys(checks)).toHaveLength(2500)
  expect(checks['2499_2026-12-31']).toBe(true)
})

it('loads no ticks and reports a failed read', async () => {
  serve([], 1000)
  expect(await fetchHabitLogs('owner')).toEqual({})
  serve([], 1000, new Error('offline'))
  await expect(fetchHabitLogs('owner')).rejects.toThrow('offline')
})
