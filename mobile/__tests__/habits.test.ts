import { toggleHabitLog, fetchHabitLogs } from '../lib/db';
import { dayStreak, habitDay, isProtectedHabit, limitStatus, postedDates, satisfiedCounts, weekDates } from '../lib/habits';
import { dateString } from '../lib/format';
import { blankContent } from '../lib/content';
import { supabase } from '../lib/supabase';
jest.mock('../lib/supabase', () => ({ supabase: { from: jest.fn() } }));
function serveLogs(rows: {habit_id:number;week_start:string;day_index:number}[],cap: number) {
 const query = { select:()=>query, eq:()=>query, order:()=>query,
  range:async (from:number,to:number)=>({data:rows.slice(from,Math.min(to+1,from+cap)),error:null}),
  then:(resolve:(result:unknown)=>void)=>resolve({data:rows.slice(0,cap),error:null}) };
 jest.mocked(supabase.from).mockReturnValue(query as never);
}
test.each([1000,400])('loads every tick when Supabase returns at most %i rows', async cap => {
 serveLogs(Array.from({length:2500},(_,i)=>({habit_id:i,week_start:'2026-12-28',day_index:3})),cap);
 const checks=await fetchHabitLogs('owner');
 expect(Object.keys(checks)).toHaveLength(2500);
 expect(checks['2499_2026-12-31']).toBe(true);
});
test.each([['2026-09-08','2026-09-07',1],['2027-01-01','2026-12-28',4],['2026-03-01','2026-02-23',6]])('writes selected %s using Monday and day index', async (date, monday, index) => {
 const upsert = jest.fn().mockResolvedValue({ error: null }); jest.mocked(supabase.from).mockReturnValue({ upsert } as never);
 await toggleHabitLog('owner',42,date,true);
 expect(upsert).toHaveBeenCalledWith({ user_id:'owner',habit_id:42,week_start:monday,day_index:index,checked:true },{ onConflict:'habit_id,week_start,day_index' });
 serveLogs([{habit_id:42,week_start:monday,day_index:index}],1000);
 expect(await fetchHabitLogs('owner')).toEqual({[`42_${date}`]:true});
});
test('weekly goal satisfaction does not manufacture a real check', () => {
 const habit = {id:1,name:'Read',type:'weekly' as const,daily:false,goal:2};
 expect(habitDay(habit,'2026-09-12',[habit],{'1_2026-09-07':true,'1_2026-09-08':true},new Set())).toMatchObject({ checked:false, satisfied:true, state:'empty', count:2 });
 expect(weekDates('2027-01-01')[0]).toBe('2026-12-28');
});
test('satisfiedCounts matches habitDay over weeks, gym inheritance and week boundaries', () => {
 let seed=7; const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
 const all = [
  {id:1,name:'Gym',type:'weekly' as const,daily:false,goal:3}, {id:2,name:'Physical exercise',type:'weekly' as const,daily:false,goal:2},
  {id:3,name:'Read',type:'daily' as const,daily:true,goal:7}, {id:4,name:'Write',type:'weekly' as const,daily:false,goal:4}, {id:6,name:'Post content',type:'daily' as const,daily:true,goal:7}, {id:5,name:'Floss',type:'daily' as const,daily:true,goal:7},
 ];
 const dates = Array.from({length:12*7+3},(_,i)=>{const d=new Date('2026-08-01T12:00:00'); d.setDate(d.getDate()+i); return dateString(d);});
 const checks: Record<string,boolean> = {};
 for (const h of all) for (const d of dates) if (rnd()<0.35) checks[`${h.id}_${d}`]=true;
 const posted=new Set(dates.filter(()=>rnd()<0.2));
 for (const habits of [all, all.filter(h=>h.id!==1), all.slice(1,4), []]) {
  expect(satisfiedCounts(dates,habits,all,checks,posted)).toEqual(dates.map(d=>habits.filter(h=>habitDay(h,d,all,checks,posted).satisfied).length));
 }
 expect(satisfiedCounts(dates,all.slice(1),all.slice(1),checks,posted)).toEqual(dates.map(d=>all.slice(1).filter(h=>habitDay(h,d,all.slice(1),checks,posted).satisfied).length));
});
test('a posted idea ticks Post content on its post date only', () => {
 const habit={id:1,name:'Post content',type:'daily' as const,daily:true,goal:7}, idea={id:1,idea:'Reel',notes:'',pillarId:null,...blankContent};
 const posted=postedDates([{...idea,status:'Posted',postDate:'2026-12-22'},{...idea,status:'Edited',postDate:'2026-12-23'},{...idea,status:'Posted',postDate:''}]);
 expect([...posted]).toEqual(['2026-12-22']);
 expect(habitDay(habit,'2026-12-22',[habit],{},posted)).toMatchObject({checked:false,inherited:true,state:'checked',count:1});
 expect(habitDay(habit,'2026-12-23',[habit],{},posted)).toMatchObject({inherited:false,state:'empty'});
});
test('protects Gym, Physical exercise and Post content for one account only', () => {
 const named=(name:string)=>({id:1,name,type:'daily' as const,daily:true,goal:7}), names=['Gym x3','Physical exercise','Post content','Read'];
 expect(names.filter(n=>isProtectedHabit(named(n),'jeremiayo@gmail.com'))).toEqual(['Gym x3','Physical exercise','Post content']);
 expect(names.filter(n=>isProtectedHabit(named(n),'someone@example.com'))).toEqual([]);
 expect(names.filter(n=>isProtectedHabit(named(n),undefined))).toEqual([]);
});
test('streak survives an unticked today, resets on a missed day and shows past days as they stood', () => {
 const streak=(days:string[],end:string)=>dayStreak(d=>days.includes(d),end,'2026-12-31'), run=['2026-12-27','2026-12-28','2026-12-29','2026-12-30'];
 expect(streak(run,'2026-12-31')).toBe(4);
 expect(streak([...run,'2026-12-31'],'2026-12-31')).toBe(5);
 expect(streak(['2026-12-28','2026-12-29'],'2026-12-31')).toBe(0);
 expect(streak(run,'2026-12-28')).toBe(2);
 expect(streak(['2026-12-27'],'2026-12-28')).toBe(0);
});
test('reaching a weekly limit is not a completed goal', () => {
 const habit={id:1,name:'Desserts',type:'limit' as const,daily:false,goal:2}, checks={'1_2026-12-28':true,'1_2026-12-29':true};
 expect(habitDay(habit,'2026-12-31',[habit],checks,new Set())).toMatchObject({count:2,goal:2,satisfied:false});
 expect(satisfiedCounts(['2026-12-31'],[habit],[habit],checks,new Set())).toEqual([0]);
 expect([1,2,3].map(n=>limitStatus(n,2))).toEqual([{label:'1 left',level:'under'},{label:'At limit',level:'at'},{label:'1 over',level:'over'}]);
});
