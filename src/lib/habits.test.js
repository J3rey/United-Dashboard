import { describe, it, expect } from 'vitest'
import { isAutoChecked, isProtectedHabit, postedDates } from './habits.js'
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
