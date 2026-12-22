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
