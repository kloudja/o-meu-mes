import { aid, rid, type State, type Month, type Line, type Event, type ReserveReferences } from './model';
import { sum, knownSum, fail } from './validation';

export const reversedIds=(m:Month)=>new Set(m.events.flatMap(e=>e.reverses?[e.reverses]:[]));
export function activeEvents(m:Month){
  const reversed=reversedIds(m);
  return m.events.filter(e=>!e.voided&&!e.reverses&&!reversed.has(e.id));
}
function ledgerEvents(m:Month){
  const reversed=reversedIds(m);
  // Unconverted fixtures can still contain old annulments without an inverse.
  return m.events.filter(e=>!e.voided||reversed.has(e.id));
}
export const realized=(m:Month,id:string)=>sum(ledgerEvents(m).filter(e=>e.lineId===id).map(e=>e.amount));
export const unassignedExpenseTotal=(m:Month)=>sum(activeEvents(m).map(e=>e.reserveShortfall?.unassigned??0));
export function completed(m:Month,id:string){
  const line=m.lines.find(l=>l.id===id);
  const events=activeEvents(m).filter(e=>e.lineId===id&&
    (line?.kind!=='expense'||e.line?.expenseModeRevision===line.expenseModeRevision));
  return events.some(e=>e.complete)||(
    line?.kind==='expense'&&!line.variable&&line.plan!==null&&
    events.some(e=>e.type==='execution')&&realized(m,id)>=line.plan
  );
}
export const pending=(m:Month,l:Line)=>completed(m,l.id)?0:l.plan==null?null:Math.max(0,sum([l.plan,-realized(m,l.id)]));
export const effects=(m:Month,source:string)=>sum(ledgerEvents(m).map(e=>e.deltas[source]??0));
export const balance=(m:Month,source:string)=>m.initials[source]==null?null:sum([m.initials[source]!,effects(m,source)]);
export const initialPlan=(m:Month,l:Line)=>{if(!m.snapshot)return null;const original=m.snapshot.lines.find(x=>x.id===l.id);return original?original.plan:0;};
export const plannedSource=(l:Line)=>l.kind==='expense'&&l.reserveId?rid(l.reserveId):aid(l.accountId);
export const planTotal=(m:Month,kind:Line['kind'])=>sum(m.lines.filter(l=>l.kind===kind).map(l=>l.plan??0));
export const obligations=(m:Month,source:string)=>knownSum(m.lines.filter(l=>l.kind!=='income'&&plannedSource(l)===source).map(l=>pending(m,l)));
export const budgetRemainders=(m:Month)=>m.lines.filter(l=>l.kind==='expense'&&l.variable).map(line=>{
  const spent=realized(m,line.id);
  return {line,spent,remaining:line.plan===null?null:sum([line.plan,-spent])};
});
export const budgetRemainder=(m:Month)=>knownSum(budgetRemainders(m).map(row=>row.remaining));
export function canDeleteAccount(s:State,id:string){
  if(s.usedAccounts?.includes(id))return false;
  const source=aid(id);
  const usesAccount=(entry:{accountId:string})=>entry.accountId===id;
  return !s.reserves.some(usesAccount)&&!s.base.some(usesAccount)&&!s.recurring.some(usesAccount)&&
    !Object.values(s.months).some(m=>m.initials[source]!=null||m.lines.some(usesAccount)||
      m.removedLines?.some(usesAccount)||m.snapshot?.lines.some(usesAccount)||m.occurrences.some(usesAccount)||
      m.events.some(e=>Object.hasOwn(e.deltas,source)||e.line?.accountId===id||e.reconciliation?.source===source));
}
export const occurrenceLineId=(id:string)=>`occ:${id}`;
export const linkableExpenses=(m:Month)=>m.lines.filter(l=>l.kind==='expense'&&!m.occurrences.some(o=>o.lineId===l.id));
export const savingPending=(m:Month,reserveId:string)=>knownSum(m.lines.filter(l=>l.kind==='saving'&&l.reserveId===reserveId).map(l=>pending(m,l)));
export const savingGoals=(m:Month,reserveId:string)=>m.lines.filter(l=>l.kind==='saving'&&l.reserveId===reserveId);
export const savingProgress=(m:Month,reserveId:string)=>{
  const goals=savingGoals(m,reserveId);
  return {target:goals.length?knownSum(goals.map(l=>l.plan)):null,
    saved:sum(goals.map(l=>realized(m,l.id))),remaining:goals.length?savingPending(m,reserveId):null};
};
export function freeSaving(m:Month,e:Event,reserveId:string){
  if(e.voided||e.reverses||reversedIds(m).has(e.id))return 0;
  const extra=e.saving?.reserveId===reserveId?e.saving.extra:e.type==='transfer'?Math.max(0,e.deltas[rid(reserveId)]??0):0;
  return extra?sum([extra,...activeEvents(m).filter(x=>x.savingParentId===e.id).map(x=>-x.amount)]):0;
}
export function previousPeriod(period:string){
  const [year,month]=period.split('-').map(Number);
  const preceding=month===1?`${String(year-1).padStart(4,'0')}-12`:`${period.slice(0,5)}${String(month-1).padStart(2,'0')}`;
  return preceding;
}
export function precedingMonth(s:State,period:string):Month|undefined{
  return s.months[previousPeriod(period)];
}
export function previousSavingBalance(s:State,m:Month,reserveId:string){
  const previous=precedingMonth(s,m.period);
  if(!previous){
    const prior=s.previousBalances;
    const amount=prior?.balances[rid(reserveId)];
    return prior?.period===previousPeriod(m.period)&&amount!=null?{period:prior.period,amount}:null;
  }
  const amount=balance(previous,rid(reserveId));
  return amount===null?null:{period:previous.period,amount};
}
export const defaultReserveInitial=(s:State,m:Month,reserveId:string)=>previousSavingBalance(s,m,reserveId)?.amount??0;
export function reserveUse(m:Month,reserveId:string){
  const source=rid(reserveId),events=activeEvents(m);
  const directSpent=sum(events.filter(e=>Object.hasOwn(e.deltas,source)&&(e.type==='execution'||e.type==='total')&&
    (e.line??m.lines.find(line=>line.id===e.lineId)??m.removedLines?.find(line=>line.id===e.lineId))?.kind==='expense').map(e=>-e.deltas[source]));
  const transferOut=-sum(events.filter(e=>e.type==='transfer'&&(e.deltas[source]??0)<0).map(e=>e.deltas[source]));
  const reimbursed=trackReimbursements(m).reserveReimbursed.get(source)??0;
  const spent=sum([directSpent,reimbursed]);
  return {spent,withdrawn:sum([directSpent,transferOut])};
}
export interface TrackedPaymentReason {
  id: string;
  line: Line;
  description?: string;
  amount: number;
}
export interface TrackedReimbursementRoute {
  source: string;
  destination: string;
  amount: number;
  reasons: TrackedPaymentReason[];
}
function offsetTrackedPayments(route:TrackedReimbursementRoute,amount:number){
  const covered=Math.min(route.amount,amount);
  route.amount-=covered;
  let remaining=covered;
  for(const reason of route.reasons){
    const part=Math.min(reason.amount,remaining);
    reason.amount-=part;
    remaining-=part;
    if(!remaining)break;
  }
  return covered;
}
export function trackReimbursements(m:Month){
  const events=activeEvents(m);
  const reductions=new Map<string,number>();
  for(const event of events){
    if(event.type!=='total'||event.amount>=0)continue;
    for(const [id,n] of Object.entries(event.allocations??{}))reductions.set(id,sum([reductions.get(id)??0,n]));
  }
  const linkedWithdrawals=new Set(events.flatMap(e=>e.transferLink?.withdrawalId?[e.transferLink.withdrawalId]:[]));
  const paidOutsidePlan=new Map<string,TrackedReimbursementRoute>();
  const reserveReimbursed=new Map<string,number>();
  const routeKey=(from:string,to:string)=>JSON.stringify([from,to]);
  for(const event of events){
    if(event.type==='transfer'){
      if(linkedWithdrawals.has(event.id))continue;
      if(event.transferLink?.withdrawalId){
        const from=event.transferLink.origin,to=event.transferLink.destination;
        const transferAmount=event.deltas[to]??0;
        if(to.startsWith('a:')&&transferAmount>0){
          const route=paidOutsidePlan.get(routeKey(from,to));
          if(route){
            const covered=offsetTrackedPayments(route,transferAmount);
            if(from.startsWith('r:')&&covered>0)reserveReimbursed.set(from,sum([reserveReimbursed.get(from)??0,covered]));
          }
        }
      }else{
        const from=Object.keys(event.deltas).find(key=>event.deltas[key]<0);
        const to=Object.keys(event.deltas).find(key=>event.deltas[key]>0);
        if(from&&to?.startsWith('a:')){
          const route=paidOutsidePlan.get(routeKey(from,to));
          if(route){
            const covered=offsetTrackedPayments(route,-event.deltas[from]);
            if(from.startsWith('r:')&&covered>0)reserveReimbursed.set(from,sum([reserveReimbursed.get(from)??0,covered]));
          }
        }
      }
    }else if(event.amount>0&&(event.type==='execution'||event.type==='total')){
      if(event.reserveShortfall)continue;
      const from=Object.keys(event.deltas).find(key=>key.startsWith('a:')&&event.deltas[key]<0);
      if(!from)continue;
      const line=event.line??m.lines.find(l=>l.id===event.lineId)??m.removedLines?.find(l=>l.id===event.lineId);
      if(line?.kind!=='expense')continue;
      const planned=line.reserveId?rid(line.reserveId):line.accountId?aid(line.accountId):'';
      if(!planned||planned===from)continue;
      let amount=sum([-event.deltas[from],-(reductions.get(event.id)??0)]);
      if(amount<=0)continue;
      if(planned.startsWith('a:')){
        const opposite=paidOutsidePlan.get(routeKey(from,planned));
        if(opposite)amount-=offsetTrackedPayments(opposite,amount);
      }
      if(amount>0){
        const key=routeKey(planned,from);
        const route=paidOutsidePlan.get(key)??{source:planned,destination:from,amount:0,reasons:[]};
        route.amount=sum([route.amount,amount]);
        route.reasons.push({id:event.id,line,description:event.description,amount});
        paidOutsidePlan.set(key,route);
      }
    }
  }
  return {
    routes:[...paidOutsidePlan.values()].filter(r=>r.amount>0).map(r=>({...r,reasons:r.reasons.filter(reason=>reason.amount>0)})),
    reserveReimbursed,
  };
}
export function sourceTotals(s:State,m:Month,source?:string){
  const keys=[...s.accounts.map(a=>aid(a.id)),...s.reserves.map(r=>rid(r.id))];
  return {reserved:sum(s.reserves.map(r=>balance(m,rid(r.id))??0)),wealth:sum(keys.map(k=>balance(m,k)??0)),
    incoming:sum(activeEvents(m).map(e=>Math.max(0,e.deltas[source??'']??0))),
    outgoing:sum(activeEvents(m).map(e=>Math.max(0,-(e.deltas[source??'']??0))))};
}
export function summary(s:State,m:Month) {
  const keys=s.accounts.filter(a=>!a.restricted&&(!a.archived||obligations(m,aid(a.id))!==0)).map(a=>aid(a.id));
  const available=sum(keys.map(k=>balance(m,k)??0));
  const expenses=knownSum(m.lines.filter(l=>l.kind==='expense').map(l=>pending(m,l)));
  const savings=knownSum(m.lines.filter(l=>l.kind==='saving'||l.kind==='investment').map(l=>pending(m,l)));
  const committed=knownSum(keys.map(k=>obligations(m,k)));
  const unassigned=m.lines.some(l=>l.kind!=='income'&&!l.reserveId&&!s.accounts.some(a=>a.id===l.accountId)&&pending(m,l)!==0);
  return {available,expenses,savings,free:committed==null||unassigned?null:sum([available,-committed]),incomplete:keys.some(k=>balance(m,k)==null)||expenses==null||savings==null||unassigned,leftover:budgetRemainder(m)};
}
export const totalUnallocated=(m:Month,e:Event)=>sum([e.amount,...activeEvents(m).map(x=>-(x.allocations?.[e.id]??0))]);
export function accumulatedTotal(m:Month,lineId:string,observed:number,source?:string,reference?:Event['totalObservation']){
  const purchasesBefore=reference?.purchasesBefore??sum(activeEvents(m).filter(e=>e.lineId===lineId&&(e.type==='execution'||e.type==='detail')).map(e=>e.purchaseAmount??e.amount));
  if(observed<purchasesBefore)fail('TOTAL_BELOW_PURCHASES','O total é inferior às compras conhecidas. Aumente o total ou corrija as compras no detalhe.');
  const realizedBefore=reference?.realizedBefore??realized(m,lineId);
  const adjustment=sum([observed,-realizedBefore]);
  const allocations:Record<string,number>={};
  if(source&&adjustment<0){
    let remaining=-adjustment;
    for(const e of activeEvents(m).filter(e=>e.lineId===lineId&&e.type==='total'&&e.amount>0&&e.deltas[source]===-e.amount).reverse()){
      const take=Math.min(remaining,totalUnallocated(m,e));
      if(take>0)allocations[e.id]=take;
      remaining-=take;
      if(!remaining)break;
    }
    if(remaining)fail('TOTAL_SOURCE','Esta origem não financiou ajuste suficiente para a redução. Escolha a origem do ajuste ou corrija os registos no detalhe.');
  }
  return {observation:{observed,realizedBefore,purchasesBefore},adjustment,allocations};
}
export const autoSavingLineId=(expenseId:string,reserveId?:string)=>
  reserveId?`auto-save:${expenseId}:${reserveId}`:`auto-save:${expenseId}`;
export interface ExpenseReserveAllocation {
  expenseId:string;
  expenseName:string;
  expensePending:number;
  availableBefore:number;
  covered:number;
  extraNeeded:number;
}
export function reserveExpenseFinancing(s:State,m:Month,reserveId:string){
  const current=balance(m,rid(reserveId));
  const expenses=m.lines
    .map((line,index)=>({line,index,pendingAmount:pending(m,line)}))
    .filter((item):item is {line:Line;index:number;pendingAmount:number}=>
      item.line.kind==='expense'&&item.line.reserveId===reserveId&&item.pendingAmount!==null&&item.pendingAmount>0);
  expenses.sort((a,b)=>{
    if(a.line.dueDate&&b.line.dueDate)return a.line.dueDate<b.line.dueDate?-1:a.line.dueDate>b.line.dueDate?1:a.index-b.index;
    if(a.line.dueDate||b.line.dueDate)return a.line.dueDate?-1:1;
    return a.index-b.index;
  });
  const manualPending=sum(
    m.lines
      .filter(l=>l.kind==='saving'&&l.reserveId===reserveId&&!l.sourceExpenseId)
      .map(l=>pending(m,l)??0),
  );
  if(current===null){
    return {known:false as const,current:null,manualPending,totalExpenses:sum(expenses.map(e=>e.pendingAmount)),totalCovered:0,totalExtra:0,items:[] as ExpenseReserveAllocation[],byExpense:new Map<string,ExpenseReserveAllocation>()};
  }
  let pool=Math.max(0,sum([current,manualPending]));
  const items:ExpenseReserveAllocation[]=[];
  const byExpense=new Map<string,ExpenseReserveAllocation>();
  for(const {line,pendingAmount} of expenses){
    const availableBefore=pool;
    const covered=Math.min(pendingAmount,pool);
    const extraNeeded=sum([pendingAmount,-covered]);
    pool=sum([pool,-covered]);
    const item={expenseId:line.id,expenseName:line.name,expensePending:pendingAmount,availableBefore,covered,extraNeeded};
    items.push(item);
    byExpense.set(line.id,item);
  }
  return {
    known:true as const,
    current,
    manualPending,
    totalExpenses:sum(items.map(i=>i.expensePending)),
    totalCovered:sum(items.map(i=>i.covered)),
    totalExtra:sum(items.map(i=>i.extraNeeded)),
    items,
    byExpense,
  };
}
export function previewExpenseReserveFinancing(
  s:State,
  m:Month,
  draft:{id:string;name:string;plan:number|null;reserveId:string;dueDate?:string},
){
  const existing=m.lines.find(l=>l.id===draft.id);
  const simulatedLine:Line={
    id:draft.id,
    name:draft.name||'Despesa',
    kind:'expense',
    plan:draft.plan,
    accountId:existing?.accountId??s.reserves.find(r=>r.id===draft.reserveId)?.accountId??'',
    categoryId:existing?.categoryId??'',
    reserveId:draft.reserveId,
    variable:existing?.variable,
    dueDate:draft.dueDate,
    expenseModeRevision:existing?.expenseModeRevision,
  };
  const simulatedMonth:Month={
    ...m,
    lines:existing
      ?m.lines.map(l=>l.id===draft.id?simulatedLine:l)
      :[...m.lines,simulatedLine],
  };
  const report=reserveExpenseFinancing(s,simulatedMonth,draft.reserveId);
  return {report,allocation:report.byExpense.get(draft.id)};
}
export function reserveReferences(s:State,id:string):ReserveReferences {
  if(s.reserveStats?.[id])return s.reserveStats[id];
  const source=rid(id);
  const months=new Set<string>();
  let lines=0,events=0,occurrences=0,snapshots=0,initials=0;
  const baseLines=s.base.filter(l=>l.reserveId===id).length;
  const recurring=s.recurring.filter(r=>r.reserveId===id).length;
  for(const m of Object.values(s.months)){
    let touched=false;
    if(m.initials[source]!=null){initials++;touched=true;}
    const mLines=m.lines.filter(l=>l.reserveId===id).length+(m.removedLines?.filter(l=>l.reserveId===id).length??0);
    if(mLines){lines+=mLines;touched=true;}
    const mOcc=m.occurrences.filter(o=>o.reserveId===id).length;
    if(mOcc){occurrences+=mOcc;touched=true;}
    const mSnap=m.snapshot&&m.snapshot.lines.some(l=>l.reserveId===id)?1:0;
    if(mSnap){snapshots++;touched=true;}
    const mEvents=m.events.filter(e=>Object.hasOwn(e.deltas,source)||e.saving?.reserveId===id||e.line?.reserveId===id||e.reconciliation?.source===source).length;
    if(mEvents){events+=mEvents;touched=true;}
    if(touched)months.add(m.period);
  }
  return {months:[...months].sort(),lines,events,occurrences,snapshots,initials,baseLines,recurring};
}
export function canDeleteReserve(s:State,id:string){
  const refs=reserveReferences(s,id);
  return !refs.lines&&!refs.events&&!refs.occurrences&&!refs.snapshots&&!refs.initials&&!refs.baseLines&&!refs.recurring;
}
