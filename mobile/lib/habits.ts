import { dateString } from './format';
import type { ContentItem, Habit, Id } from './types';
const GYM=/^gym\b/i, PHYSICAL_EXERCISE=/physical exercise/i, POST_CONTENT=/post content/i;
const PROTECTED_ACCOUNT='jeremiayo@gmail.com';
export function isProtectedHabit(habit: Habit,email: string | undefined) {
 return email===PROTECTED_ACCOUNT && [GYM,PHYSICAL_EXERCISE,POST_CONTENT].some(name=>name.test(habit.name));
}
export function postedDates(content: ContentItem[]): ReadonlySet<string> {
 return new Set(content.filter(c=>c.status==='Posted' && c.postDate).map(c=>c.postDate));
}
export function weekDates(date: string, offset = 0) {
 const d = new Date(date+'T12:00:00'); d.setDate(d.getDate() - (d.getDay()+6)%7 + offset*7);
 return Array.from({length:7},(_,i) => { const day=new Date(d); day.setDate(d.getDate()+i); return dateString(day); });
}
export function checkedOn(id: Id,date: string,habits: Habit[],checks: Record<string,boolean>,posted: ReadonlySet<string>) {
 const habit=habits.find(h=>h.id===id), gym=habits.find(h=>GYM.test(h.name));
 return Boolean(checks[`${id}_${date}`] || (habit && POST_CONTENT.test(habit.name) && posted.has(date)) || (habit && PHYSICAL_EXERCISE.test(habit.name) && gym && checks[`${gym.id}_${date}`]));
}
export function habitDay(habit: Habit,date: string,habits: Habit[],checks: Record<string,boolean>,posted: ReadonlySet<string>) {
 const checked=Boolean(checks[`${habit.id}_${date}`]), inherited=!checked && checkedOn(habit.id,date,habits,checks,posted);
 const count=weekDates(date).filter(d=>checkedOn(habit.id,d,habits,checks,posted)).length;
 const goal=habit.daily?7:habit.goal, goalMet=!habit.daily && count>=goal;
 return {checked,inherited,count,goal,satisfied:checked||inherited||goalMet,state:checked||inherited?'checked' as const:'empty' as const};
}
export function satisfiedCounts(dates: string[],habits: Habit[],allHabits: Habit[],checks: Record<string,boolean>,posted: ReadonlySet<string>) {
 const gym=allHabits.find(h=>GYM.test(h.name)), weeks=new Map<string,{days:string[];counts:number[]}>();
 const info=habits.map(h=>{const known=allHabits.find(x=>x.id===h.id); return {h,inherits:Boolean(known && gym && PHYSICAL_EXERCISE.test(known.name)),posts:Boolean(known && POST_CONTENT.test(known.name))};});
 const on=(i: number,d: string)=>Boolean(checks[`${info[i].h.id}_${d}`] || (info[i].posts && posted.has(d)) || (info[i].inherits && checks[`${gym!.id}_${d}`]));
 return dates.map(date=>{
  const m=new Date(date+'T12:00:00'); m.setDate(m.getDate()-(m.getDay()+6)%7); const monday=dateString(m);
  let week=weeks.get(monday);
  if (!week) { const days=weekDates(monday); week={days,counts:info.map((_,i)=>days.filter(d=>on(i,d)).length)}; weeks.set(monday,week); }
  let n=0;
  for (let i=0;i<info.length;i++) { const h=info[i].h; if (on(i,date) || (!h.daily && week.counts[i]>=h.goal)) n++; }
  return n;
 });
}
