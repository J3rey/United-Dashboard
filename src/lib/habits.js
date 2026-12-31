const GYM = /^gym\b/i
const PHYSICAL_EXERCISE = /physical exercise/i
const POST_CONTENT = /post content/i

const PROTECTED_ACCOUNT = 'jeremiayo@gmail.com'

export function isProtectedHabit(habit, user) {
  return user?.email === PROTECTED_ACCOUNT && [GYM, PHYSICAL_EXERCISE, POST_CONTENT].some(name => name.test(habit.name))
}

export function postedDates(content) {
  return new Set(content.filter(c => c.status === 'Posted' && c.postDate).map(c => c.postDate))
}

// Ticks that follow from something else: a gym day is physical exercise, a posted idea is posted content.
export function isAutoChecked(habitId, date, habits, checks, posted) {
  const habit = habits.find(h => h.id === habitId)
  if (!habit) return false
  if (POST_CONTENT.test(habit.name)) return posted.has(date)
  const gym = habits.find(h => GYM.test(h.name))
  return Boolean(gym && PHYSICAL_EXERCISE.test(habit.name) && checks[`${gym.id}_${date}`])
}

export function habitKind(habit) {
  if (habit.daily) return 'daily'
  return habit.type === 'limit' ? 'limit' : 'weekly'
}

function dayBefore(date) {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

// Days in a row up to `end`. Today can still be ticked, so an unticked today doesn't break the streak.
export function dayStreak(isOn, end, today) {
  let day = end === today && !isOn(end) ? dayBefore(end) : end
  let streak = 0
  while (isOn(day)) {
    streak++
    day = dayBefore(day)
  }
  return streak
}

export function limitStatus(count, max) {
  if (count < max) return { label: `${max - count} left`, level: 'under' }
  if (count === max) return { label: 'At limit', level: 'at' }
  return { label: `${count - max} over`, level: 'over' }
}
