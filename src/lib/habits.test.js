import { describe, it, expect } from 'vitest'
import { dayStreak, habitKind, isAutoChecked, isProtectedHabit, limitStatus, postedDates } from './habits.js'
import { withPostDate } from './contentFields.js'

const habits = [
  { id: 1, name: 'Gym x3' }, { id: 2, name: 'Physical exercise' }, { id: 3, name: 'Post content' }, { id: 4, name: 'Read' },
]
const content = [
  { status: 'Posted', postDate: '2026-12-22' }, { status: 'Edited', postDate: '2026-12-23' }, { status: 'Posted', postDate: '' },
]

describe('isAutoChecked', () => {
  const auto = (id, date, checks = {}) => isAutoChecked(id, date, habits, checks, postedDates(content))
  it('ticks Post content only on days with a posted idea', () => {
    expect(auto(3, '2026-12-22')).toBe(true)
    expect(auto(3, '2026-12-23')).toBe(false)
    expect(auto(3, '')).toBe(false)
    expect(auto(4, '2026-12-22')).toBe(false)
  })
  it('still ticks Physical exercise from Gym', () => {
    expect(auto(2, '2026-12-22', { '1_2026-12-22': true })).toBe(true)
    expect(auto(2, '2026-12-22')).toBe(false)
  })
})

it('protects the three habits for one account only', () => {
  const names = email => habits.filter(h => isProtectedHabit(h, email && { email })).map(h => h.name)
  expect(names('jeremiayo@gmail.com')).toEqual(['Gym x3', 'Physical exercise', 'Post content'])
  expect(names('someone@example.com')).toEqual([])
  expect(names(null)).toEqual([])
})

describe('withPostDate', () => {
  const idea = { status: 'Edited', postDate: '' }
  it('dates an undated idea when it becomes Posted', () => {
    expect(withPostDate(idea, { status: 'Posted' }, '2026-12-22')).toEqual({ status: 'Posted', postDate: '2026-12-22' })
  })
  it('leaves scheduled, already posted and unrelated changes alone', () => {
    expect(withPostDate({ ...idea, postDate: '2026-12-20' }, { status: 'Posted' }, '2026-12-22')).toEqual({ status: 'Posted' })
    expect(withPostDate({ ...idea, status: 'Posted' }, { status: 'Posted' }, '2026-12-22')).toEqual({ status: 'Posted' })
    expect(withPostDate(idea, { notes: 'x' }, '2026-12-22')).toEqual({ notes: 'x' })
  })
})

describe('dayStreak', () => {
  const streak = (days, end, today = '2026-12-31') => dayStreak(d => days.includes(d), end, today)
  it('counts back across weeks and leaves an unticked today alone', () => {
    const days = ['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30']
    expect(streak(days, '2026-12-31')).toBe(5)
    expect(streak([...days, '2026-12-31'], '2026-12-31')).toBe(6)
  })
  it('resets after a missed past day', () => {
    expect(streak(['2026-12-28', '2026-12-29'], '2026-12-31')).toBe(0)
    expect(streak(['2026-12-28', '2026-12-30'], '2026-12-31')).toBe(1)
  })
  it('shows a past week as it stood, and crosses a year', () => {
    expect(streak(['2026-12-19', '2026-12-20', '2026-12-30'], '2026-12-20')).toBe(2)
    expect(streak(['2026-12-19'], '2026-12-20')).toBe(0)
    expect(streak(['2026-12-31', '2027-01-01'], '2027-01-01', '2027-01-01')).toBe(2)
  })
})

it('tells the three kinds of habit apart', () => {
  expect(habitKind({ type: 'daily', daily: true })).toBe('daily')
  expect(habitKind({ type: 'weekly', daily: false })).toBe('weekly')
  expect(habitKind({ type: 'limit', daily: false })).toBe('limit')
})

it('says how much of a weekly limit is left', () => {
  expect([0, 1, 2, 3].map(n => limitStatus(n, 2))).toEqual([
    { label: '2 left', level: 'under' }, { label: '1 left', level: 'under' }, { label: 'At limit', level: 'at' }, { label: '1 over', level: 'over' },
  ])
})
