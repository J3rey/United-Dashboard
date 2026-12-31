import { useState } from 'react'
import * as db from '../services/db.js'
import { dayStreak, habitKind, isAutoChecked, isProtectedHabit, limitStatus, postedDates } from '../lib/habits.js'

let _nextId = 400
const uid = () => _nextId++

function toDs(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function getWeekDates(offset) {
  const now = new Date(), day = now.getDay(), mon = new Date(now)
  mon.setDate(now.getDate() - ((day + 6) % 7) + offset * 7)
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(mon)
    d.setDate(mon.getDate() + i)
    return toDs(d)
  })
}

const CheckIcon = () => (
  <svg className="checkmark" viewBox="0 0 12 12">
    <polyline points="2,6 5,9 10,3" />
  </svg>
)

const FlameIcon = () => (
  <svg className="streak-flame" viewBox="0 0 24 24">
    <path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.500 2-4.500 0 2 1 3 2 3 2-2 1-6 2-9.500z" />
  </svg>
)

const LIMIT_BADGE = { under: 'completion-done', at: 'completion-partial', over: 'completion-over' }

export default function Habits({ state, setState, user, isDemo }) {
  const [habitType, setHabitType] = useState('weekly')
  const [nameInput, setNameInput] = useState('')
  const [goalInput, setGoalInput] = useState(3)
  const [archivedOpen, setArchivedOpen] = useState(false)

  const dates = getWeekDates(state.habitWeekOffset)
  const today = toDs(new Date())

  // Auto ticks show faint and can't be toggled by hand
  const posted = postedDates(state.content)
  const isAuto = (habitId, date) => isAutoChecked(habitId, date, state.habits, state.habitChecks, posted)
  const isChecked = (habitId, date) => !!state.habitChecks[`${habitId}_${date}`] || isAuto(habitId, date)

  const startLabel = new Date(dates[0] + 'T12:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
  const endLabel   = new Date(dates[6] + 'T12:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })

  function habitNav(dir) {
    setState(prev => ({ ...prev, habitWeekOffset: prev.habitWeekOffset + dir }))
  }

  function toggleHabit(habitId, date) {
    if (isAuto(habitId, date)) return
    const key = `${habitId}_${date}`
    const newChecked = !state.habitChecks[key]
    setState(prev => ({
      ...prev,
      habitChecks: { ...prev.habitChecks, [key]: newChecked },
    }))
    if (!isDemo) db.toggleHabitLog(user.id, habitId, date, newChecked).catch(console.error)
  }

  function setArchived(id, archived) {
    setState(prev => ({
      ...prev,
      habits: prev.habits.map(h => (h.id === id ? { ...h, archived } : h)),
    }))
    if (!isDemo) db.updateHabit(id, { archived }).catch(console.error)
  }

  function commitName(h, el) {
    const v = el.textContent.trim()
    if (!v || v === h.name) { el.textContent = h.name; return }
    setState(prev => ({
      ...prev,
      habits: prev.habits.map(x => (x.id === h.id ? { ...x, name: v } : x)),
    }))
    if (!isDemo) db.updateHabit(h.id, { name: v }).catch(console.error)
  }

  function commitGoal(h, el) {
    const goal = Math.min(7, Math.max(1, parseInt(el.textContent, 10) || h.goal))
    el.textContent = goal
    if (goal === h.goal) return
    setState(prev => ({
      ...prev,
      habits: prev.habits.map(x => (x.id === h.id ? { ...x, goal } : x)),
    }))
    if (!isDemo) db.updateHabit(h.id, { goal }).catch(console.error)
  }

  async function addHabit() {
    if (!nameInput.trim()) return
    const isDai = habitType === 'daily'
    const habit = { name: nameInput.trim(), type: habitType, goal: isDai ? 7 : Math.min(7, Math.max(1, goalInput)), daily: isDai }
    if (isDemo) {
      setState(prev => ({ ...prev, habits: [...prev.habits, { id: uid(), ...habit }] }))
    } else {
      const id = await db.insertHabit(user.id, habit, state.habits.length).catch(console.error)
      if (id) setState(prev => ({ ...prev, habits: [...prev.habits, { id, ...habit }] }))
    }
    setNameInput('')
  }

  function renderGoal(h, title) {
    return (
      <span
        suppressContentEditableWarning contentEditable
        style={{ cursor: 'text', outline: 'none' }}
        title={title}
        onKeyDown={ev => {
          if (ev.key === 'Enter')  { ev.preventDefault(); ev.currentTarget.blur(); return }
          if (ev.key === 'Escape') { ev.currentTarget.textContent = h.goal; ev.currentTarget.blur(); return }
          if (ev.ctrlKey || ev.metaKey) return
          if (/^(Arrow|Backspace|Delete|Tab|Home|End)/.test(ev.key)) return
          if (!/^[1-7]$/.test(ev.key)) { ev.preventDefault(); return }
          const selLen = window.getSelection()?.toString().length || 0
          if (ev.currentTarget.textContent.length - selLen >= 1) ev.preventDefault()
        }}
        onBlur={ev => commitGoal(h, ev.currentTarget)}
      >{h.goal}</span>
    )
  }

  function renderHabitRow(h) {
    const count = dates.filter(d => isChecked(h.id, d)).length
    const kind = habitKind(h)
    const limit = limitStatus(count, h.goal)
    const checkedClass = kind === 'daily' ? 'daily-checked' : kind === 'weekly' ? 'checked' : limit.level === 'over' ? 'limit-over' : 'limit-checked'

    let completion
    if (kind === 'weekly') {
      const cls = count >= h.goal ? 'completion-done' : count > 0 ? 'completion-partial' : 'completion-empty'
      completion = (
        <span className={'completion-badge ' + cls}>
          <span style={{ pointerEvents: 'none', userSelect: 'none' }}>{count}/</span>
          {renderGoal(h, 'Weekly target')}
        </span>
      )
    } else if (kind === 'daily') {
      const streak = dayStreak(d => isChecked(h.id, d), dates[6] < today ? dates[6] : today, today)
      completion = (
        <span className={'completion-badge ' + (streak ? 'completion-done' : 'completion-empty')}>
          {streak > 0 && <FlameIcon />}{streak} {streak === 1 ? 'day' : 'days'}
        </span>
      )
    } else {
      completion = <span className={'completion-badge ' + LIMIT_BADGE[limit.level]}>{limit.label}</span>
    }

    return (
      <div key={h.id} className="habit-row">
        <div className="habit-name">
          <span
            className="habit-name-text"
            suppressContentEditableWarning contentEditable
            style={{ cursor: 'text', outline: 'none' }}
            onKeyDown={ev => {
              if (ev.key === 'Enter')  { ev.preventDefault(); ev.currentTarget.blur() }
              if (ev.key === 'Escape') { ev.currentTarget.textContent = h.name; ev.currentTarget.blur() }
            }}
            onBlur={ev => commitName(h, ev.currentTarget)}
          >{h.name}</span>
          {!isProtectedHabit(h, user) && (
            <button
              className="del-btn"
              onClick={() => setArchived(h.id, true)}
              title="Archive"
              style={{ marginLeft: '6px', fontSize: '11px' }}
            >×</button>
          )}
        </div>
        {dates.map(d => {
          const auto = isAuto(h.id, d)
          const checked = isChecked(h.id, d)
          const locked = d > today && !checked
          const cls = 'cb' + (checked ? ' ' + checkedClass : '') + (auto ? ' auto-checked' : '') + (locked ? ' future' : '')
          return (
            <div key={d} className="habit-check">
              <div className={cls} onClick={() => !locked && toggleHabit(h.id, d)}>
                {checked && <CheckIcon />}
              </div>
            </div>
          )
        })}
        <div className="habit-completion">{completion}</div>
      </div>
    )
  }

  const live     = state.habits.filter(h => !h.archived)
  const archived = state.habits.filter(h => h.archived)
  const weekly = live.filter(h => habitKind(h) === 'weekly')
  const daily  = live.filter(h => habitKind(h) === 'daily')
  const limits = live.filter(h => habitKind(h) === 'limit')
  const habitsInDisplayOrder = [...weekly, ...daily, ...limits]

  return (
    <div className="panel">
      <div className="habit-layout">
        <div>
          <div className="habit-table-wrap">
            <div className="habit-hdr-row">
              <h2>Habit Tracker</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', color: 'var(--text2)' }}>
                <button
                  className="btn-ghost"
                  onClick={() => setState(prev => ({ ...prev, habitWeekOffset: 0 }))}
                  disabled={state.habitWeekOffset === 0}
                  aria-label="Jump to the current week"
                >Today</button>
                <button className="btn-ghost" onClick={() => habitNav(-1)} aria-label="Previous week">←</button>
                <span aria-live="polite" className="habit-week-range">{startLabel} — {endLabel}</span>
                <button className="btn-ghost" onClick={() => habitNav(1)} aria-label="Next week">→</button>
              </div>
            </div>

            {/* Header row */}
            <div className="habit-row" style={{ background: 'var(--surface2)', borderBottom: '1px solid var(--border)' }}>
              <div className="habit-name" style={{ fontSize: '10px', color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.4px', padding: '8px 16px' }}>Habit</div>
              {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => (
                <div key={d} className="habit-day-hdr">{d}</div>
              ))}
              <div className="habit-day-hdr">Progress</div>
            </div>

            {/* Weekly goals section */}
            {weekly.length > 0 && (
              <>
                <div className="habit-row" style={{ background: 'var(--surface2)' }}>
                  <div className="habit-section-label">Weekly Goals</div>
                </div>
                {weekly.map(h => renderHabitRow(h))}
              </>
            )}

            {/* Daily tracking section */}
            {daily.length > 0 && (
              <>
                <div className="habit-row" style={{ background: 'var(--surface2)' }}>
                  <div className="habit-section-label">Daily Tracking</div>
                </div>
                {daily.map(h => renderHabitRow(h))}
              </>
            )}

            {/* Weekly limits section */}
            {limits.length > 0 && (
              <>
                <div className="habit-row" style={{ background: 'var(--surface2)' }}>
                  <div className="habit-section-label">Weekly Limits</div>
                </div>
                {limits.map(h => renderHabitRow(h))}
              </>
            )}

            {/* Archived section */}
            {archived.length > 0 && (
              <>
                <div className="habit-row" style={{ background: 'var(--surface2)' }}>
                  <div
                    className="habit-section-label habit-section-toggle"
                    onClick={() => setArchivedOpen(v => !v)}
                  >
                    <span>Archived ({archived.length})</span>
                    <span className={'collapse-icon' + (archivedOpen ? ' open' : '')}>&#9650;</span>
                  </div>
                </div>
                {archivedOpen && archived.map(h => (
                  <div key={h.id} className="habit-row">
                    <div className="habit-name" style={{ color: 'var(--text3)' }}>{h.name}</div>
                    <div className="habit-archived-actions">
                      <button className="btn-ghost" onClick={() => setArchived(h.id, false)}>Restore</button>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>

        <div>
          {/* Weekly Overview */}
          <div className="side-card">
            <h3>Weekly Overview</h3>
            {habitsInDisplayOrder.map(h => {
              const count = dates.filter(d => isChecked(h.id, d)).length
              const pct = Math.round((count / h.goal) * 100)
              const kind = habitKind(h)
              const color = kind === 'daily' ? 'var(--blue)'
                : kind === 'limit' ? (count > h.goal ? 'var(--red)' : 'var(--amber)')
                : count >= h.goal ? 'var(--green)' : 'var(--accent)'
              return (
                <div key={h.id} className="progress-item">
                  <div className="progress-label">
                    <span style={{ fontSize: '12px' }}>{h.name}</span>
                    <span style={{ fontSize: '11px', color: 'var(--text3)' }}>{count}/{kind === 'limit' ? <>{renderGoal(h, 'Weekly max')} max</> : h.goal}</span>
                  </div>
                  <div className="progress-bar-wrap">
                    <div className="progress-bar" style={{ width: `${Math.min(pct, 100)}%`, background: color }} />
                  </div>
                </div>
              )
            })}
          </div>

          {/* Add Habit */}
          <div className="side-card">
            <h3>Add Habit</h3>
            <div className="form-row" style={{ marginBottom: '8px' }}>
              <label>Name</label>
              <input
                className="form-input"
                placeholder="e.g. Read 30 min"
                value={nameInput}
                onChange={e => setNameInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addHabit()}
                style={{ fontSize: '12px', padding: '5px 8px' }}
              />
            </div>
            <div style={{ marginBottom: '8px' }}>
              <label style={{ display: 'block', fontSize: '11px', color: 'var(--text3)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>Type</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                <button className={'goal-type-btn' + (habitType === 'weekly' ? ' active' : '')} onClick={() => setHabitType('weekly')}>Weekly goal</button>
                <button className={'goal-type-btn' + (habitType === 'daily'  ? ' active' : '')} onClick={() => setHabitType('daily')}>Daily track</button>
                <button className={'goal-type-btn' + (habitType === 'limit'  ? ' active' : '')} onClick={() => setHabitType('limit')}>Weekly limit</button>
              </div>
            </div>
            {habitType !== 'daily' && (
              <div style={{ marginBottom: '8px' }}>
                <label style={{ display: 'block', fontSize: '11px', color: 'var(--text3)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{habitType === 'limit' ? 'Max per week' : 'Times per week'}</label>
                <input
                  className="form-input"
                  type="number"
                  value={goalInput}
                  min={1} max={7}
                  onChange={e => setGoalInput(parseInt(e.target.value) || 1)}
                  style={{ fontSize: '12px', padding: '5px 8px', width: '60px' }}
                />
              </div>
            )}
            <button className="btn-primary" onClick={addHabit} style={{ fontSize: '12px', padding: '6px 16px', width: 'auto' }}>Add Habit</button>
          </div>
        </div>
      </div>
    </div>
  )
}
