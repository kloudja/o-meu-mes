'use client';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { DuplicateConfirmationRequired, type usePersistentStore } from '@/modules/finance/client/usePersistentStore';
import { newRequestId } from '@/modules/finance/client/requestId';
import type { Event, Month, State } from '@/modules/finance/domain/model';
import { DomainError } from '../domain/validation';
import { accumulatedTotal, activeEvents, balance, canDeleteAccount, canDeleteReserve, completed, defaultReserveInitial, effects, freeSaving, previewExpenseReserveFinancing, previousSavingBalance, reserveReferences, reserveUse, savingGoals, savingPending, savingProgress, totalUnallocated, initialPlan, linkableExpenses, obligations, pending, plannedSource, planTotal, realized, unassignedExpenseTotal } from '../domain/projections';
import { type Action, type FinancialAction } from '../domain/actions';
import type { DuplicateNotice } from '../contracts/command';
import { aid, rid, type Account, type Line, type Kind, type Recurring, type Reserve } from '@/modules/finance/domain/model';
import { calendarDate, dateLabel, inputMoney, money, monthLabel, parseMoney } from '@/modules/finance/domain/money';
import { Dialog } from '../../../shared/ui/Dialog';
import { Choice, Select } from '../../../shared/ui/Select';
import { Icon } from '../../../shared/ui/Icon';
import { InitialBalances } from './InitialBalances';
import { AccountFunding } from './AccountFunding';
import { DateField } from './DateField';
import { MonthField } from './MonthField';
import { RecurringPayments } from './RecurringPayments';
import type { FinanceModal as Modal, FinanceMemory } from '../client/draft';
import { previousPeriod } from '../domain/projections';
import { dueDate as recurringDueDate, missingMonthDefinitions } from '../domain/months';
import { MoneyInput } from './MoneyInput';
import { MovementList } from './MovementList';
import { ActiveMovementFilters, defaultMovementView, MovementFilters } from './MovementFilters';
import { SearchField } from '../../../shared/ui/SearchField';
import { compareNames, matchesText } from '@/shared/i18n/text';
import { validPeriod, validDate, validName, sum } from '@/modules/finance/domain/validation';
import { accountFunding, reserveFunding } from '@/modules/finance/domain/funding';

import { navigation, type Screen, screenDescriptions, baseKinds, kindLabel, monthKindLabel, monthKindTotal, createLabel, noAccounts } from '../i18n/pt-PT';
import { accountColor, accountColorPalette, isLongAmount, isReadableAccountColor } from './amount-display';
import { PaymentFeedback } from './PaymentFeedback';
import { MonthOverview } from './MonthOverview';
import { MovementHistory, HistoryDisclosure } from './MovementHistory';
import { DuplicateReview, OutdatedNotice } from './MovementNotices';
import { WorkspaceNavigation } from './WorkspaceNavigation';
import { Tabs } from '../../../shared/ui/Tabs';
import { EmptySearch } from '../../../shared/ui/EmptySearch';
import { StatusMessage, ErrorMessage } from '../../../shared/ui/Messages';

const totalEffect=(adjustment:number)=>adjustment===0?'Sem alteração ao saldo':adjustment>0
  ?`Débito adicional de ${money(adjustment)}`:`Crédito de ${money(-adjustment)}`;
type PaymentReceipt={period:string;lineId:string;eventId:string};
type RemainderSaving={reserve:Reserve;amount:number;source:string;date:string;lineId:string};
type Store=ReturnType<typeof usePersistentStore>&{state:State};
export function FinanceWorkspace({store,space,memory,readOnly,shared,sharing,spaceControls,notices}:{store:Store;space:string;memory:FinanceMemory;readOnly:boolean;shared:boolean;sharing:React.ReactNode;spaceControls?:React.ReactNode;notices?:React.ReactNode}){
  const {state:s,dispatch,busy,uncertain}=store;
  const restored=!readOnly&&memory.draft?.space===space && memory.draft.period===s.selected?memory.draft:undefined;
  const [ready,setReady]=useState(false);
  useEffect(()=>setReady(true),[]);
  const [screen,setScreen]=useState<Screen>(memory.screen??'month'),[tab,setTab]=useState<Kind>('expense');
  const [expandedMetric,setExpandedMetric]=useState<'balance'|'expenses'|'savings'|null>(null);
  const [planView,setPlanView]=useState(defaultMovementView);
  const pendingOnly=planView.status==='pending';
  const [modal,setModal]=useState<Modal|null>(restored?.modal??null),[values,setValues]=useState<Record<string,string>>(restored?.values??{}),[error,setError]=useState(''),[initialErrorSource,setInitialErrorSource]=useState(''),[globalError,setGlobalError]=useState(''),[notice,setNotice]=useState(''),[search,setSearch]=useState('');
  useLayoutEffect(()=>{
    memory.space=space;memory.period=s.selected;memory.screen=screen;
    memory.draft=modal&&modal.kind!=='accountHistory'&&!busy&&!uncertain?{space,period:s.selected,modal,values}:undefined;
  },[space,memory,s.selected,screen,modal,values,busy,uncertain]);
  const [errorCode,setErrorCode]=useState('');
  const [errorAttempt,setErrorAttempt]=useState(0);
  const [confirmRemoveLine,setConfirmRemoveLine]=useState(false);
  const confirmRemoveRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(confirmRemoveLine)confirmRemoveRef.current?.scrollIntoView({block:'nearest'});},[confirmRemoveLine]);
  const [catalogSearch,setCatalogSearch]=useState('');
  const [receipt,setReceipt]=useState<(PaymentReceipt&{expiresAt:number})|null>(null);
  const pendingReceipt=useRef<PaymentReceipt|null>(null);
  const pendingRemainderSaving=useRef<RemainderSaving|null>(null);
  const pendingSavingFocus=useRef<string|null>(null);
  const showReceipt=(confirmation:PaymentReceipt)=>setReceipt({...confirmation,expiresAt:Date.now()+10000});
  const shownReceipt=useRef<typeof receipt>(null);
  const [conflict,setConflict]=useState(false);
  const writeBlocked=readOnly||busy||uncertain||conflict||!store.inboxReady;
  const [duplicate,setDuplicate]=useState<{notice:DuplicateNotice;action:Action;text:string;revision?:number}|null>(null);
  const [menu,setMenu]=useState(false);
  const menuButton=useRef<HTMLButtonElement>(null);
  const menuPanel=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(menu)menuPanel.current?.querySelector('button')?.focus();},[menu]);
  function closeMenu(){setMenu(false);menuButton.current?.focus();}
  async function reloadAfterConflict(){
    if(!await store.refresh?.())return;
    setConflict(false);setModal(null);setError('');setErrorCode('');setGlobalError('');
    notify('Dados recarregados. Abra a edição para voltar a preencher.');
  }
  function reportConflict(e:unknown){
    if(!(e instanceof DomainError)||e.code!=='CONFLICT')return false;
    setConflict(true);setGlobalError('Os dados mudaram desde que abriu esta edição. Recarregue para voltar a editar.');
    return true;
  }
  useEffect(()=>{
    if(!error||busy)return;
    const message=document.getElementById('form-error');
    const field=message?.closest('dialog')?.querySelector<HTMLElement>('[aria-invalid="true"][aria-describedby~="form-error"]');
    field?.focus({preventScroll:true});
    (field??message)?.scrollIntoView({block:'center'});
  },[error,errorAttempt,busy]);
  useEffect(()=>{if(globalError)document.getElementById('workspace-error')?.scrollIntoView({block:'center'});},[globalError]);
  const m=s.months[s.selected];
  const missingDefs=missingMonthDefinitions(s,m);
  const syncMonthPlan=()=>safe(
    {type:'syncMonthPlan'},
    `${missingDefs.total} ${missingDefs.total===1?'definição carregada':'definições carregadas'} no plano de ${monthLabel(m.period)}.`,
  );
  const hasInvestment=m.lines.some(l=>l.kind==='investment');
  const reserveWarnings=screen==='savings'?reserveFunding(s,m):[];
  const funding=screen==='accounts'?accountFunding(s,m):null;
  const reserveWarningText=(row:typeof reserveWarnings[number])=>{
    const {reserve,current,required,missing}=row;
    if(missing===null)return `Por apurar. ${current===null?'Saldo inicial por indicar. ':''}${required===null?'Valor por indicar no plano.':''}`;
    const planned=savingPending(m,reserve.id);
    const base=`Faltam ${money(missing)} para cobrir as despesas previstas.`;
    return planned&&planned>0?`${base} (${money(planned)} em reforços planeados no mês.)`:base;
  };
  const monthKinds:Kind[]=['expense','income','saving'];
  if(hasInvestment||tab==='investment')monthKinds.push('investment');
  const modelKinds=s.base.some(l=>l.kind==='investment')?[...baseKinds,'investment' as const]:baseKinds;
  const [fundingOpen,showFunding]=useState(memory.funding?.space===space&&memory.funding.period===s.selected);
  function setFundingOpen(open:boolean){if(!open)memory.funding=undefined;showFunding(open);}
  const selectedLine=modal?.id&&['line','detail','payment'].includes(modal.kind)?(modal.target==='base'?s.base:m.lines).find(l=>l.id===modal.id):undefined;
  const nameOf=(id:string)=>s.accounts.find(a=>a.id===id)?.name??'Conta por indicar';
  const reserveLabel=(r:Reserve)=>{
    const duplicates=s.reserves.filter(x=>x.accountId===r.accountId&&x.name===r.name);
    if(duplicates.length<2)return r.name;
    // Catalog insertion order is preserved in SQLite. The selection itself always uses the ID.
    return `${r.name} · Poupança ${duplicates.findIndex(x=>x.id===r.id)+1} de ${duplicates.length}`;
  };
  const sources=[...s.accounts.filter(a=>!a.archived||(modal&&(aid(a.id)===values.source||aid(a.id)===values.destination||(modal.kind==='payment'&&(selectedLine?.accountId===a.id||m.events.some(e=>e.lineId===selectedLine?.id&&Object.hasOwn(e.deltas,aid(a.id)))))))).map(a=>({id:aid(a.id),name:a.name})),...s.reserves.map(r=>({id:rid(r.id),name:`Poupança · ${reserveLabel(r)} (${nameOf(r.accountId)})`}))];
  const accounts=s.accounts.filter(a=>!a.archived);
  const value=(key:string)=>values[key]??'';
  const reminder=modal?.kind==='link'?m.occurrences.find(o=>o.id===modal.id):undefined;
  const linkOptions=reminder?linkableExpenses(m):[];
  const linkTarget=linkOptions.find(l=>l.id===value('lineId'));
  const selectedReminder=m.occurrences.find(o=>o.lineId===selectedLine?.id&&o.lineId!==undefined);
  useLayoutEffect(()=>{
    if(!receipt||receipt===shownReceipt.current||modal||busy||receipt.period!==m.period)return;
    const detail=document.getElementById(`detail-${receipt.lineId}`);
    if(!detail)return;
    shownReceipt.current=receipt;
    if(menu||menuButton.current===document.activeElement||menuPanel.current?.contains(document.activeElement))return;
    const confirmation=document.getElementById(`receipt-${receipt.lineId}`);
    if(!detail.closest('.movement')?.querySelector('[data-pay]'))detail.focus({preventScroll:true});
    confirmation?.scrollIntoView({block:'nearest'});
  },[receipt,modal,busy,m.period,menu]);
  useLayoutEffect(()=>{
    if(modal||busy||uncertain||!pendingSavingFocus.current)return;
    const detail=document.getElementById(`detail-${pendingSavingFocus.current}`);
    const fallback=document.getElementById(screen==='plan'?'tab-saving':'planned-savings-title');
    pendingSavingFocus.current=null;
    (detail??fallback)?.focus({preventScroll:true});
  },[modal,busy,uncertain,screen]);
  const set=(key:string,v:string)=>{setValues(x=>({...x,[key]:v}));setError('');setErrorCode('');setInitialErrorSource('');};
  const sourceName=(id:string)=>sources.find(a=>a.id===id)?.name??(id.startsWith('a:')?nameOf(id.slice(2)):'Origem por indicar');
  const receiptText=(event:Month['events'][number])=>{
    const source=Object.keys(event.deltas)[0];
    const result=event.totalObservation?`Total gasto de ${money(event.totalObservation.observed)} · ${totalEffect(event.amount)}`
      :`${money(event.amount)} pagos${event.description?` · ${event.description}`:''}`;
    const funding=event.reserveShortfall?[
      ...Object.entries(event.deltas).map(([id,delta])=>`${money(-delta)} de ${sourceName(id)}`),
      ...(event.reserveShortfall.unassigned?[`${money(event.reserveShortfall.unassigned)} por atribuir`]:[]),
    ].join(' · '):sourceName(source);
    return `Gravação confirmada · ${result} · ${dateLabel(event.date)} · ${funding}`;
  };
  const recentPayment=receipt?.period===m.period?activeEvents(m).find(event=>event.id===receipt.eventId):undefined;
  const reserveForm=s.reserves.find(r=>r.id===(modal?.reserveId??value('reserve')));
  const savingBank=reserveForm?aid(reserveForm.accountId):'';
  const savingSource=reserveForm?rid(reserveForm.id):'';
  const savingsInitial=modal?.source?.startsWith('r:')===true;
  const suggestedBalance=modal?.kind==='initial'&&savingsInitial?previousSavingBalance(s,m,modal.source!.slice(2)):null;
  const immediate=modal?.kind==='line'&&!modal.target&&!modal.id&&value('when')==='done'&&['expense','income'].includes(value('kind'));
  const effectiveSource=value('kind')==='expense'&&value('reserve')?rid(value('reserve')):value('account')?aid(value('account')):'';
  const goals=reserveForm?savingGoals(m,reserveForm.id):[];
  const enteredAmount=(()=>{try{return parseMoney(value('amount'));}catch{return null;}})();
  const correction=modal?.kind==='correct'?m.events.find(e=>e.id===modal.eventId):undefined;
  const transferSource=modal?.kind==='transfer'||(modal?.kind==='correct'&&correction?.type==='transfer')?value('source'):'';
  const transferDestination=modal?.kind==='transfer'||(modal?.kind==='correct'&&correction?.type==='transfer')?value('destination'):'';
  const transferReserve=transferSource.startsWith('r:')?s.reserves.find(r=>rid(r.id)===transferSource):undefined;
  const transferViaBank=transferReserve&&transferDestination.startsWith('a:')&&transferDestination!==aid(transferReserve.accountId)
    ?aid(transferReserve.accountId):'';
  const finishMovement=value('complete')==='true';
  const expenseRemainder=modal?.kind==='payment'&&selectedLine?.kind==='expense'&&selectedLine.plan!==null&&
    !selectedLine.variable&&finishMovement&&enteredAmount!==null
    ?Math.max(0,(pending(m,selectedLine)??0)-enteredAmount):0;
  const remainderReserves=s.reserves.filter(reserve=>accounts.some(account=>account.id===reserve.accountId&&!account.restricted));
  const openGoals=goals.filter(l=>(pending(m,l)??0)>0);
  const goalForSaving=openGoals.find(l=>l.id===value('goalId'));
  const savingFromPlan=modal?.kind==='save'&&!!modal.id;
  const finishSaving=savingFromPlan&&finishMovement;
  const savingWithoutTransfer=finishSaving&&enteredAmount===0;
  const goalRemaining=goalForSaving?pending(m,goalForSaving):null;
  const freeReinforcements=reserveForm?activeEvents(m).filter(e=>freeSaving(m,e,reserveForm.id)>0):[];
  const associationOptions=goalForSaving?freeReinforcements.filter(e=>!activeEvents(m).some(x=>x.savingParentId===e.id&&x.lineId===goalForSaving.id)):[];
  const chooseId=(key:string,options:{id:string}[],code:string,message:string)=>{
    const id=value(key);
    if(!options.some(option=>option.id===id))throw new DomainError(code,message);
    return id;
  };
  const sourceId=(field='source')=>chooseId(field,sources,field==='source'?'SOURCE':'DESTINATION',field==='source'?'Escolha a origem do dinheiro na lista.':'Escolha o destino na lista.');
  const accountId=()=>chooseId('account',s.accounts,'ACCOUNT','Escolha uma conta da lista.');
  const categoryId=()=>chooseId('category',s.categories,'CATEGORY','Escolha uma categoria da lista.');
  const editingReserve=modal?.kind==='reserve'&&modal.id?s.reserves.find(r=>r.id===modal.id):undefined;
  const reserveBankMigration=modal?.kind==='reserve'&&editingReserve&&value('account')&&value('account')!==editingReserve.accountId
    ?{
      reserve:editingReserve,
      newAccountId:value('account'),
      refs:reserveReferences(s,editingReserve.id),
      needsCurrentInitial:m.initials[aid(value('account'))]==null&&m.events.some(ev=>
        !ev.voided&&((ev.type==='saving'&&ev.saving?.reserveId===editingReserve.id)||
          (ev.type==='execution'&&ev.line?.kind==='saving'&&ev.line.reserveId===editingReserve.id)||
          (ev.type==='transfer'&&Object.hasOwn(ev.deltas,rid(editingReserve.id))&&Object.hasOwn(ev.deltas,aid(editingReserve.accountId))))),
    }:null;
  const operationSources=modal?.kind==='payment'
    ?[value('source'),...(selectedLine?.kind==='saving'&&selectedLine.reserveId?[rid(selectedLine.reserveId)]:[])]
    :modal?.kind==='transfer'||(modal?.kind==='correct'&&correction?.type==='transfer')?[value('source'),...(transferViaBank?[transferViaBank]:[]),value('destination')]
    :modal?.kind==='save'&&!savingWithoutTransfer?[value('source'),savingBank,savingSource]
    :reserveBankMigration?.needsCurrentInitial?[aid(reserveBankMigration.newAccountId)]
    :immediate?[effectiveSource]:[];
  const expenseSource=immediate&&value('kind')==='expense'?effectiveSource:
    (modal?.kind==='payment'&&selectedLine?.kind==='expense'&&!['total','detail'].includes(value('mode'))||
      correction?.type==='execution'&&correction.line?.kind==='expense')?value('source'):'';
  const fromReserve=expenseSource.startsWith('r:');
  const reserveAfterSource=fromReserve&&m.initials[expenseSource]==null?expenseSource:'';
  const expenseAmount=immediate&&value('variable')==='true'
    ?(()=>{try{return parseMoney(value('actual'));}catch{return null;}})():enteredAmount;
  const reserveBalance=fromReserve?balance(m,expenseSource):null;
  const available=reserveBalance===null?null:sum([reserveBalance,-(correction?.deltas[expenseSource]??0)]);
  const shortage=available!==null&&expenseAmount!==null&&expenseAmount>available?expenseAmount-available:0;
  const shortfallKey=`shortfall:${expenseSource}`;
  const shortfallChoice=shortage?value(shortfallKey):'';
  const secondSource=shortfallChoice&&shortfallChoice!=='unassigned'?shortfallChoice:'';
  const missingBalances=[...new Set([...operationSources,secondSource])].filter(id=>!!id&&id!==reserveAfterSource&&m.initials[id]==null).map(id=>({
    id,name:sourceName(id),required:id===secondSource,suggestion:id.startsWith('r:')?previousSavingBalance(s,m,id.slice(2)):null
  }));
  function collectInitials(){
    return Object.fromEntries(missingBalances.filter(source=>source.required||!source.id.startsWith('r:')||value(`initial:${source.id}`).trim()).map(source=>{
      try{return [source.id,parseMoney(value(`initial:${source.id}`))];}
      catch{setInitialErrorSource(source.id);throw new DomainError('INITIAL_VALUE',`Indique um saldo inicial válido para ${source.name}. Se começou vazio, indique 0,00 €.`);}
    }));
  }
  function collectShortfall(){
    if(!shortage||available===null)return undefined;
    if(!shortfallChoice)throw new DomainError('SHORTFALL','Escolha outra origem ou prossiga com a parcela por atribuir.');
    return {available,secondSource:secondSource||null};
  }
  function collectReserveAfter(){
    const input=value(`reserveAfter:${reserveAfterSource}`);
    if(!reserveAfterSource||!input.trim())return undefined;
    try{return parseMoney(input);}
    catch(e){throw new DomainError('RESERVE_BALANCE',(e as Error).message);}
  }
  const dateDefault=()=>calendarDate().startsWith(s.selected)?calendarDate():`${s.selected}-01`;
  const notify=(text:string)=>{setNotice(text);setGlobalError('');};
  async function run(action:Action,text:string,requestId?:string,revision?:number,token?:string){
    try{const result=await dispatch(action,requestId,revision,token);notify(text);return result;}
    catch(e){
      if(e instanceof DuplicateConfirmationRequired)setDuplicate({notice:e.notice,action,text,revision});
      throw e;
    }
  }
  async function confirmDuplicate(){
    if(!duplicate||busy||uncertain)return;
    const requestId=newRequestId();
    try{
      const result=await run(duplicate.action,duplicate.text,requestId,duplicate.revision,duplicate.notice.token);
      const action=duplicate.action;
      if(action.type==='execute'&&m.lines.some(l=>l.id===action.lineId&&l.kind==='expense'))
        showReceipt({period:m.period,lineId:action.lineId,eventId:result.resultId??requestId});
      setDuplicate(null);close();
    }catch(e){
      if(e instanceof DuplicateConfirmationRequired)return;
      setDuplicate(null);
      if(modal)formFailure(e);
      else if(!reportConflict(e))setGlobalError((e as Error).message);
    }
  }
  function dismissDuplicate(){
    if(busy)return;
    setDuplicate(null);
    if(modal)setModal({...modal,requestId:newRequestId()});
  }
  function openCorrection(entry:Event){
    const deltas=Object.entries(entry.deltas);
    const funding=entry.saving?.transferId ? m.events.find(e=>e.id===entry.saving!.transferId) : undefined;
    const linkedTransfer=entry.type==='transfer'&&entry.transferLink?.withdrawalId?entry.transferLink:undefined;
    const source=linkedTransfer?.origin??entry.reserveShortfall?.source??entry.reconciliation?.source
      ??(funding?Object.entries(funding.deltas):[]).find(([,n])=>n<0)?.[0]
      ??deltas.find(([,n])=>n<0)?.[0]
      ??deltas[0]?.[0]??'';
    const destination=linkedTransfer?.destination??deltas.find(([,n])=>n>0)?.[0]??'';
    const amount=linkedTransfer?(entry.deltas[linkedTransfer.destination]??0):entry.totalObservation?.observed??entry.reconciliation?.observed??entry.purchaseAmount??
      (entry.type==='transfer'?(deltas.find(([,n])=>n>0)?.[1]??0):entry.amount+(entry.saving?.extra??0));
    setValues({source,date:entry.date,amount:inputMoney(amount),note:entry.note,description:entry.description??'',
      destination,complete:String(!!entry.complete),
      [`shortfall:${source}`]:entry.reserveShortfall?(deltas.find(([id])=>id!==source)?.[0]??'unassigned'):''});
    setError('');setErrorCode('');
    setModal({kind:'correct',eventId:entry.id,requestId:newRequestId(),revision:store.revision,
      ...(modal?.kind==='accountHistory'?{source:modal.source,returnTo:modal.returnTo}:{})});
  }
  function open(kind:string,options:Partial<Omit<Modal,'kind'|'requestId'|'revision'>>&{kind?:Kind}={}){
    if(readOnly&&kind!=='detail')return;
    if(busy||uncertain||conflict||(!readOnly&&!store.inboxReady))return;
    const l=options.id?(options.target==='base'?s.base:m.lines).find(x=>x.id===options.id):undefined;
    let v:Record<string,string>={date:dateDefault(),amount:'',name:'',account:accounts[0]?.id??'',category:'',kind:options.kind??tab,source:sources[0]?.id??'',destination:sources[1]?.id??'',complete:'false',mode:'purchase',period:s.selected,reserve:''};
    if(kind==='month'){
      const [year,month]=s.selected.split('-').map(Number);
      if(month<12)v.period=s.selected.slice(0,5)+String(month+1).padStart(2,'0');
      else if(year<9999)v.period=String(year+1).padStart(4,'0')+'-01';
    }
    if(l){
      const existingAuto=!options.target?m.lines.find(x=>x.kind==='saving'&&x.sourceExpenseId===l.id&&x.reserveId===l.reserveId&&!completed(m,x.id)):undefined;
      v={...v,name:l.name,amount:kind==='payment'&&l.variable?'':inputMoney(kind==='payment'?pending(m,l):l.plan),account:l.accountId,category:l.categoryId,kind:l.kind,source:l.accountId?plannedSource(l):'',reserve:l.reserveId??'',variable:l.variable?'true':'false',dueDate:l.dueDate??'',reserveFundingAccountId:existingAuto?.accountId??l.accountId};
    }
    if(options.source){
      const suggestion=kind==='initial'&&options.source.startsWith('r:')?previousSavingBalance(s,m,options.source.slice(2)):null;
      v={...v,source:options.source,amount:inputMoney(balance(m,options.source)??suggestion?.amount)};
      if(kind==='reconcile'&&options.source.startsWith('r:'))v.note='Conferência do total acumulado da poupança';
    }
    if(options.otherBank)v.source='';
    if(kind==='goal'||kind==='save'||kind==='associateSaving'){
      const reserve=s.reserves.find(r=>r.id===options.reserveId);
      if(reserve){
        const reserveGoals=savingGoals(m,reserve.id);
        const goal=kind==='goal'?(l??(reserveGoals.length===1?reserveGoals[0]:undefined)):
          (l&&(pending(m,l)??0)>0?l:reserveGoals.find(line=>(pending(m,line)??0)>0));
        v={...v,reserve:reserve.id,goalId:goal?.id??'',source:aid(goal?.accountId||reserve.accountId),account:goal?.accountId||reserve.accountId,category:goal?.categoryId??'',dueDate:goal?.dueDate??'',
          amount:inputMoney(kind==='goal'?goal?.plan:kind==='save'&&goal?pending(m,goal):null),
          savingMode:goal?'goal':'extra'};
      }
    }
    if(kind==='recurring')v.kind='expense';
    if(kind==='recurring'&&options.id){const r=s.recurring.find(r=>r.id===options.id)!;v={...v,...r,amount:inputMoney(r.amount),account:r.accountId,reserve:r.reserveId??'',active:r.active?'true':'false',reminderDays:String(r.reminderDays??30)};}
    if(kind==='recurring'&&!options.id)v={...v,date:calendarDate(),account:'',frequency:'monthly',active:'true',reminderDays:'30'};
    if(kind==='account'){
      const account=s.accounts.find(a=>a.id===options.id);
      const usedColors=new Set(s.accounts.map(a=>accountColor(a.color).toLowerCase()));
      const palette=accountColorPalette.map(item=>item.hex);
      const resolvedExisting=account?accountColor(account.color):'';
      const color=resolvedExisting&&isReadableAccountColor(resolvedExisting)?resolvedExisting:palette.find(c=>!usedColors.has(c))??palette[s.accounts.length%palette.length];
      v={...v,name:account?.name??'',restricted:account?.restricted?'true':'false',color};
    }
    if(kind==='category'&&options.id)v.name=s.categories.find(c=>c.id===options.id)!.name;
    if(kind==='reserve'){
      const reserve=s.reserves.find(r=>r.id===options.id);
      v={...v,name:reserve?.name??'',account:reserve?.accountId??(accounts.find(a=>!a.restricted)?.id??'')};
    }
    setValues(v);setError('');setErrorCode('');setInitialErrorSource('');setConfirmRemoveLine(false);setModal({...options,kind,requestId:newRequestId(),revision:store.revision});
  }
  function close(){
    if(busy)return;
    setConfirmRemoveLine(false);
    setModal(modal?.kind==='correct'&&modal.source
      ?{kind:'accountHistory',source:modal.source,returnTo:modal.returnTo,requestId:newRequestId()}
      :null);
    setError('');setErrorCode('');setInitialErrorSource('');
  }
  function showRemainderSaving(){
    const next=pendingRemainderSaving.current;
    pendingRemainderSaving.current=null;
    if(!next)return false;
    const source=accounts.some(account=>aid(account.id)===next.source&&!account.restricted)?next.source:'';
    setValues({reserve:next.reserve.id,amount:inputMoney(next.amount),source,date:next.date,savingMode:'extra'});
    setError('');setErrorCode('');setInitialErrorSource('');
    setModal({kind:'save',reserveId:next.reserve.id,fromExpenseRemainder:true,returnTo:`detail-${next.lineId}`,requestId:newRequestId(),revision:store.getRevision?.()});
    return true;
  }
  function quickExecution(l:Line){
    const amount=pending(m,l);
    const source=plannedSource(l);
    if(l.variable||!amount||!l.accountId||m.initials[source]==null)return null;
    return {amount,source};
  }
  async function full(l:Line){
    if(writeBlocked)return;
    const execution=quickExecution(l);
    if(!execution){
      open('payment',{id:l.id,returnTo:`pay-${l.id}`});
      setValues(v=>({...v,complete:'true'}));
      return;
    }
    const {amount,source}=execution;
    if(l.kind==='expense'&&source.startsWith('r:')&&(balance(m,source)??0)<amount){
      open('payment',{id:l.id,returnTo:`pay-${l.id}`});
      setValues(v=>({...v,complete:'true'}));
      return;
    }
    const requestId=newRequestId();
    const confirmation=l.kind==='expense'?{period:m.period,lineId:l.id,eventId:requestId}:null;
    pendingReceipt.current=confirmation;
    try{
      const result=await run({type:'execute',lineId:l.id,amount,date:dateDefault(),source,complete:true,remaining:true},
        confirmation?'':`${l.name}: ${money(amount)} ${l.kind==='income'?'recebidos':l.kind==='saving'?'reservados':'investidos'}. Gravação local confirmada.`,
        requestId,store.revision);
      if(confirmation)showReceipt({...confirmation,eventId:result.resultId??confirmation.eventId});
      pendingReceipt.current=null;
    }catch(e){
      if(e instanceof DomainError)pendingReceipt.current=null;
      if(!(e instanceof DuplicateConfirmationRequired)&&!reportConflict(e)){open('payment',{id:l.id,returnTo:`pay-${l.id}`});formFailure(e);}
    }
  }
  async function submit(e:FormEvent){e.preventDefault();if(!modal||writeBlocked)return;try{
    const amount=()=>{try{return parseMoney(value('amount'));}catch(e){throw new DomainError('AMOUNT',(e as Error).message);}};
    const dueDate=()=>{
      const date=value('dueDate');
      if(!date)return undefined;
      try{validDate(date,m.period);}catch(e){throw new DomainError('DUE_DATE',(e as Error).message);}
      return date;
    };
    const id=modal.id??modal.requestId;
    const form=new FormData(e.currentTarget as HTMLFormElement);
    let action:Action|undefined;
    let feedback='Gravação local confirmada. Os valores já refletem a ação.';
    switch(modal.kind){
      case 'month':{
        const period=value('period');
        validPeriod(period);
        action={type:'month',period};
        feedback='Mês criado com o Modelo Base, os pagamentos recorrentes devidos e os saldos conhecidos do mês anterior.';
        if(store.periods.includes(period))feedback='Mês reaberto com os dados guardados.';
        break;
      }
      case 'deleteMonth':{
        action={type:'deleteMonth',period:m.period};
        feedback=`Mês ${monthLabel(m.period)} eliminado. Os restantes meses e definições mantêm-se.`;
        break;
      }
      case 'deleteRecurring':{
        action={type:'deleteRecurring',id};
        feedback='Pagamento recorrente eliminado.';
        break;
      }
      case 'initial':action={type:'initial',source:modal.source!,amount:savingsInitial&&!value('amount').trim()?defaultReserveInitial(s,m,modal.source!.slice(2)):amount()};break;
      case 'reconcile':action={type:'reconcile',source:modal.source!,amount:amount(),date:value('date'),note:value('note')};break;
      case 'correct':{
        if(!correction)throw new DomainError('EVENT','Registo indisponível.');
        const details={amount:amount(),date:value('date'),source:value('source')};
        const complete=value('complete')==='true';
        let replacement:FinancialAction;
        if(correction.type==='transfer'){const initials=collectInitials();replacement={...details,type:'transfer',destination:value('destination'),...(Object.keys(initials).length?{initials}:{})};}
        else if(correction.type==='adjustment')replacement={...details,type:'reconcile',note:value('note')};
        else if(correction.type==='saving')replacement={...details,type:'save',
          reserveId:correction.saving?.reserveId??correction.line!.reserveId!,lineId:correction.lineId,complete};
        else replacement={...details,type:'execute',lineId:correction.lineId!,complete,total:correction.type==='total',
          shortfall:collectShortfall(),initials:collectInitials(),reserveAfter:collectReserveAfter(),
          description:value('description').trim(),includedInTotal:Object.keys(correction.allocations??{})[0]&&
            correction.type==='detail'?Object.keys(correction.allocations!)[0]:undefined};
        action={type:'correct',id:correction.id,replacement};
        feedback='Correção registada. O histórico conserva o original, a compensação e a substituição.';
        break;
      }
      case 'payment':{
        const mode=value('mode'),description=value('description').trim();
        const cents=amount();
        validDate(value('date'),m.period);
        if(mode==='detail'&&!value('totalId'))throw new DomainError('DETAIL','Escolha o ajuste que já inclui esta compra.');
        action={type:'execute',lineId:modal.id!,amount:cents,date:value('date'),source:sourceId(),complete:mode!=='detail'&&finishMovement,total:mode==='total',description,shortfall:collectShortfall(),initials:collectInitials(),includedInTotal:mode==='detail'?value('totalId'):undefined,reserveAfter:collectReserveAfter()};
        if(mode==='detail')feedback='Compra identificada no total existente. O gasto e o saldo mantêm-se.';
        else if(selectedLine?.kind==='expense'&&mode!=='total'&&description)feedback=`Compra «${description}» de ${money(cents)} registada em ${selectedLine.name}. Gravação local confirmada.`;
        break;
      }
      case 'line':{
        if(modal.target==='base'&&modal.id&&!selectedLine)throw new DomainError('HISTORY','Esta definição foi removida. Cancele para voltar ao Modelo Base.');
        const kind=value('kind') as Kind,variable=value('variable')==='true'&&kind==='expense';
        const reserve=value('reserve'),name=value('name').trim();
        validName(name);
        if(kind==='saving'&&!reserve)throw new DomainError('RESERVE','Escolha uma poupança para o reforço.');
        const account=accountId();
        const cents=value('amount')?amount():null;
        const category=kind==='income'&&!modal.target?(selectedLine?.categoryId??''):value('category')?categoryId():'';
        let execution:Extract<Action,{type:'line'}>['execution'];
        if(immediate){
          let actual:number;
          try{actual=parseMoney(variable?value('actual'):value('amount'));}
          catch(e){throw new DomainError(variable?'ACTUAL':'AMOUNT',(e as Error).message);}
          if(!actual)throw new DomainError(variable?'ACTUAL':'AMOUNT','Indique um montante superior a zero.');
          validDate(value('date'),m.period);
          execution={amount:actual,date:value('date'),source:effectiveSource,shortfall:collectShortfall(),initials:collectInitials(),description:variable?value('description').trim():undefined,reserveAfter:collectReserveAfter()};
        }
        action={type:'line',target:modal.target,reserveFundingAccountId:!modal.target&&kind==='expense'&&reserve?(value('reserveFundingAccountId')||undefined):undefined,line:{id,name,kind,plan:cents,accountId:account,categoryId:category,reserveId:kind==='saving'||kind==='expense'?reserve||undefined:undefined,variable,dueDate:modal.target?undefined:dueDate()},execution};
        if(modal.target==='base')feedback=modal.id
          ?'Modelo Base atualizado para os próximos meses.'
          :`Adicionado ao Modelo Base e ao plano de ${monthLabel(m.period)}.`;
        else if(execution&&kind==='income')feedback=`${name} · ${money(execution.amount)} recebidos em ${dateLabel(execution.date)} · ${sourceName(execution.source)}. Gravação local confirmada.`;
        else if(!modal.target&&kind==='expense'&&reserve&&reservePreview?.allocation){
          feedback=reservePreview.allocation.extraNeeded>0
            ?`Despesa guardada. Reforço automático de ${money(reservePreview.allocation.extraNeeded)} previsto para ${reserveLabel(reserveForm!)}.`
            :`Despesa guardada. Coberta por ${reserveLabel(reserveForm!)} sem impacto adicional nas contas à ordem.`;
        }
        break;
      }
      case 'goal':{
        if(!reserveForm)throw new DomainError('RESERVE','Escolha a poupança.');
        if(modal.optionalGoal&&!value('amount').trim())break;
        const goal=goals.find(l=>l.id===value('goalId'));
        if(goals.length&&!goal)throw new DomainError('GOAL','Escolha o compromisso que pretende editar.');
        action={type:'line',line:{...(goal??{id,name:reserveForm.name,kind:'saving',reserveId:reserveForm.id}),plan:amount(),accountId:accountId(),categoryId:value('category')?categoryId():'',dueDate:dueDate()}};
        feedback=`Objetivo do mês de ${money(action.line.plan)} para ${reserveForm.name}. Gravação local confirmada.`;
        break;
      }
      case 'save':{
        if(!reserveForm)throw new DomainError('RESERVE','Escolha a poupança.');
        const forGoal=savingFromPlan||value('savingMode')==='goal';
        if(forGoal&&!goalForSaving)throw new DomainError('GOAL','Escolha um objetivo com montante por poupar.');
        const cents=amount();
        if(savingFromPlan&&!finishSaving&&goalRemaining!==null&&cents>goalRemaining){
          throw new DomainError('AMOUNT',`Faltam ${money(goalRemaining)} para o objetivo. Para concluir pelo valor indicado, assinale a opção abaixo. Para um reforço extra, abra a poupança.`);
        }
        action={type:'save',reserveId:reserveForm.id,lineId:forGoal?goalForSaving?.id:undefined,
          amount:cents,date:value('date'),source:savingWithoutTransfer?'':sourceId(),initials:collectInitials(),complete:finishSaving||undefined};
        feedback=finishSaving?`Objetivo do mês concluído para ${reserveForm.name}. Gravação local confirmada.`:
          `${money(cents)} para ${reserveForm.name}. Gravação local confirmada.`;
        break;
      }
      case 'associateSaving':{
        if(!goalForSaving)throw new DomainError('GOAL','Escolha o objetivo.');
        if(!associationOptions.some(e=>e.id===value('savingEvent')))throw new DomainError('SAVING_EVENT','Escolha o reforço a associar.');
        action={type:'associateSaving',lineId:goalForSaving.id,eventId:value('savingEvent'),amount:amount()};
        feedback='Reforço associado ao objetivo. Os saldos mantêm-se.';
        break;
      }
      case 'transfer':validDate(value('date'),m.period);action={type:'transfer',source:sourceId(),destination:sourceId('destination'),amount:amount(),date:value('date'),initials:collectInitials()};break;
      case 'link':
        action={type:'occurrence',id:modal.id!,mode:'link',lineId:value('lineId')};
        feedback='Lembrete associado à despesa existente. Plano e saldos preservados.';
        break;
      case 'recurring':{validName(value('name'));const definition:Recurring={id,name:value('name').trim(),date:value('date'),frequency:value('frequency') as Recurring['frequency'],active:value('active')==='true',amount:value('amount')?amount():null,accountId:value('account')||form.get('account')?accountId():'',reserveId:value('reserve')||undefined};const reminderText=value('reminderText').trim();
        if(reminderText){
          if(!/^\d+$/.test(value('reminderDays')))throw new DomainError('REMINDER','Indique a antecedência em dias inteiros.');
          definition.reminderText=reminderText;
          definition.reminderDays=Number(value('reminderDays'));
        }
        const oldRecurring=modal.id?s.recurring.find(x=>x.id===modal.id):undefined;
        const entersCurrentMonth=definition.active
          &&(!oldRecurring||!oldRecurring.active||!recurringDueDate(oldRecurring,m.period))
          &&!!recurringDueDate(definition,m.period)
          &&!m.occurrences.some(o=>o.id===`${definition.id}:${m.period}`);
        action={type:'recurring',definition};
        feedback=entersCurrentMonth
          ?`Pagamento recorrente guardado e adicionado ao plano de ${monthLabel(m.period)}.`
          :'Definição do pagamento recorrente guardada.';
        break;
      }
      case 'account':{
        const name=value('name').trim();
        validName(name);
        if(s.accounts.some(a=>a.id!==id&&a.name.trim().toLocaleLowerCase('pt-PT')===name.toLocaleLowerCase('pt-PT')))throw new DomainError('NAME','Já existe uma conta com esse nome.');
        const color=value('color');
        if(!isReadableAccountColor(color))throw new DomainError('COLOR','Escolha uma cor de identificação legível.');
        const account=s.accounts.find(a=>a.id===id);
        action={type:'account',account:{...account,id,name,color,restricted:value('restricted')==='true'}};
        break;
      }
      case 'deleteAccount':action={type:'deleteAccount',id};feedback='Conta eliminada.';break;
      case 'reserve':{
        const initials=reserveBankMigration?.needsCurrentInitial?collectInitials():undefined;
        action={type:'reserve',reserve:{id,name:value('name').trim(),accountId:accountId()},...(initials?{initials}:{})};
        if(modal.id){
          feedback=reserveBankMigration
            ?`Poupança «${action.reserve.name}» atualizada para ${nameOf(action.reserve.accountId)} com propagação aos registos.`
            :`Poupança «${action.reserve.name}» atualizada.`;
        }
        break;
      }
      case 'deleteReserve':action={type:'deleteReserve',id};feedback='Poupança eliminada.';break;
      case 'category':{const name=value('name').trim();validName(name);if(s.categories.some(c=>c.id!==id&&c.name.trim().toLocaleLowerCase('pt-PT')===name.toLocaleLowerCase('pt-PT')))throw new DomainError('NAME','Já existe uma categoria com esse nome.');action={type:'category',category:{...s.categories.find(c=>c.id===id),id,name}};break;}
    }
    if(action){
      const executionLine=action.type==='line'&&action.line.kind==='expense'&&action.execution?action.line.id:null;
      const confirmation=executionLine?{period:m.period,lineId:executionLine,eventId:modal.requestId}:action.type==='execute'&&selectedLine?.kind==='expense'&&!action.includedInTotal&&
        (!action.total||action.complete||action.amount!==realized(m,action.lineId))
        ?{period:m.period,lineId:action.lineId,eventId:modal.requestId}:null;
      pendingReceipt.current=confirmation;
      const savingDestination=expenseRemainder>0&&!shortage?remainderReserves.find(reserve=>reserve.id===value('remainderReserve')):undefined;
      pendingRemainderSaving.current=action.type==='execute'&&savingDestination
        ?{reserve:savingDestination,amount:expenseRemainder,source:action.source,date:dateDefault(),lineId:action.lineId}:null;
      const result=await run(action,confirmation?'':feedback,modal.requestId,modal.revision);
      if(confirmation)showReceipt({...confirmation,eventId:result.resultId??confirmation.eventId});
      pendingReceipt.current=null;
      if(showRemainderSaving())return;
      if(action.type==='reserve'&&!modal.id){
        setValues(v=>({...v,reserve:action.reserve.id,goalId:'',amount:'',account:action.reserve.accountId,category:'',dueDate:''}));
        setModal({kind:'goal',reserveId:action.reserve.id,optionalGoal:true,requestId:newRequestId(),revision:store.getRevision?.()});
        return;
      }
      if(action.type==='deleteAccount')requestAnimationFrame(()=>document.getElementById('bank-accounts-title')?.focus());
      if(action.type==='deleteReserve')requestAnimationFrame(()=>document.querySelector<HTMLElement>('.savings-toolbar button, .savings-toolbar input')?.focus());
      if(action.type==='deleteMonth'){
        memory.draft=undefined;
        if(memory.funding?.period===action.period)memory.funding=undefined;
        setScreen('month');
        window.scrollTo({top:0});
      }
      if(savingFromPlan&&modal.id)focusSavingDetail(modal.id);
    }
    if(modal.kind==='month'&&screen==='base'){setScreen('month');setTab('expense');window.scrollTo({top:0});}
    close();
  }catch(e){if(e instanceof DomainError){pendingReceipt.current=null;pendingRemainderSaving.current=null;}formFailure(e);}}
  function formFailure(e:unknown){
    if(e instanceof DuplicateConfirmationRequired)return;
    if(reportConflict(e))return;
    if(e instanceof DomainError)setModal(open=>open?{...open,requestId:newRequestId()}:null);
    setError((e as Error).message);
    setErrorAttempt(n=>n+1);
    setErrorCode(e instanceof DomainError?e.code:'');
  }
  function focusSavingDetail(lineId:string){
    // Restore focus only after the dialog is removed and the controls are enabled.
    pendingSavingFocus.current=lineId;
  }
  async function safe(action:Action,text:string){if(writeBlocked)return;try{await run(action,text,undefined,modal?.revision??store.revision);}catch(e){if(reportConflict(e))return;if(modal){formFailure(e);}else setGlobalError((e as Error).message);}}
  async function retryPending(){try{
    const {committed,resultId}=await store.retry();setModal(null);setError('');
    if(!committed){pendingReceipt.current=null;pendingRemainderSaving.current=null;notify('Tentativa encerrada sem efeito. Pode iniciar um novo registo.');return;}
    if(savingFromPlan&&modal?.id)focusSavingDetail(modal.id);
    if(pendingReceipt.current){showReceipt({...pendingReceipt.current,eventId:resultId??pendingReceipt.current.eventId});pendingReceipt.current=null;notify('');}
    else notify('Gravação local confirmada sem duplicar efeitos.');
    showRemainderSaving();
  }catch(e){if(e instanceof DomainError)pendingRemainderSaving.current=null;if(!reportConflict(e)){setError((e as Error).message);setGlobalError((e as Error).message);}}}
  function navigate(next:Screen,target?:string,block:ScrollLogicalPosition='start'){
    setFundingOpen(false);setExpandedMetric(null);setPlanView(defaultMovementView);setScreen(next);setSearch('');setCatalogSearch('');setNotice('');
    if(!conflict)setGlobalError('');
    window.scrollTo({top:0});
    if(target)requestAnimationFrame(()=>{
      const element=document.getElementById(target);
      element?.focus({preventScroll:true});
      element?.scrollIntoView({block});
    });
  }
  function showPendingPlan(kind:Kind){
    navigate('plan',`tab-${kind}`);
    setTab(kind);setPlanView({...defaultMovementView,status:'pending'});
  }
  function toggleAccount(account:Account){
    return safe({type:'account',account:{...account,archived:!account.archived}},
      account.archived?'Conta reativada.':'Conta desativada. Os registos guardados continuam disponíveis.');
  }
  const accountBadge=(id:string)=><span className="account-badge"><i aria-hidden="true" style={{background:accountColor(s.accounts.find(a=>a.id===id)?.color??'#aaa')}}/>{nameOf(id)}</span>;
  function renderCatalog(type:'account'|'category'){
    const isAccount=type==='account';
    const label=isAccount?'contas':'categorias';
    const items=isAccount?s.accounts:s.categories;
    const visible=items.filter(item=>matchesText(item.name,catalogSearch)).sort((a,b)=>compareNames(a.name,b.name));
    const disabled=writeBlocked;
    return <section className={isAccount?'panel':'panel categories-catalog'} aria-label={`Catálogo de ${label}`}>
      {isAccount&&<div className="section-top"><h2>Contas</h2><button type="button" className="text-button" disabled={disabled} onClick={()=>open(type)}><Icon name="plus" size={16}/>Adicionar</button></div>}
      <SearchField key={type} className="catalog-search" label={`Pesquisar ${label}`} placeholder="Pesquisar…" value={catalogSearch} onChange={setCatalogSearch}/>
      {!items.length?<div className="empty">Ainda sem {label}</div>:!visible.length?<EmptySearch headingLevel={isAccount?3:2} onClear={()=>setCatalogSearch('')}/>:<ul className="catalog-list" role="list" aria-label={`Lista de ${label}`}>{visible.map(item=>
        <li className="catalog-row" key={item.id}>
          <span>{isAccount?accountBadge(item.id):item.name}{item.archived&&<small> · {isAccount?'Desativada':'Arquivada'}</small>}</span>
          <div>
            <button type="button" className="text-button" aria-label={`Editar ${item.name}`} disabled={disabled} onClick={()=>open(type,{id:item.id})}>Editar</button>
            <button type="button" className="text-button muted" aria-label={`${item.archived?'Reativar':isAccount?'Desativar':'Arquivar'} ${item.name}`} disabled={disabled} onClick={()=>isAccount
              ?toggleAccount(s.accounts.find(account=>account.id===item.id)!)
              :safe({type:'category',category:{...item,archived:!item.archived}},item.archived?'Categoria reativada.':'Categoria arquivada. Referências preservadas.')}
            >{item.archived?'Reativar':isAccount?'Desativar':'Arquivar'}</button>
          </div>
        </li>
      )}</ul>}
    </section>;
  }
  const canRegisterLine=(l:Line)=>l.kind==='saving'?(pending(m,l)??0)>0:!completed(m,l.id);
  const status=(l:Line)=>completed(m,l.id)?(l.kind==='expense'?'Concluída':'Concluído'):
    l.plan!=null&&realized(m,l.id)>l.plan?'Excesso':realized(m,l.id)>0&&pending(m,l)!==0?'Parcial':l.plan==null?'Valor por indicar':l.plan===0?'Previsto a zero':pending(m,l)===0?(l.kind==='saving'?'Objetivo atingido':l.variable?'Orçamento atingido':'Valor previsto atingido'):'Por realizar';
  const tabLines=m.lines.filter(l=>l.kind===tab);
  const plannedCount=tabLines.filter(l=>l.plan!==null).length;
  const initialLineIds=m.snapshot&&new Set(m.snapshot.lines.map(line=>line.id));
  const addedAfterInitial=(line:Line)=>!!initialLineIds&&!initialLineIds.has(line.id);
  const currentView=initialLineIds?planView:{...planView,afterSnapshot:false};
  const hasLineFilters=currentView.status!=='all'||!!currentView.account||!!currentView.category||currentView.afterSnapshot;
  const visibleLines=tabLines.filter(line=>{
    if(currentView.account&&line.accountId!==currentView.account)return false;
    if(currentView.category&&line.categoryId!==currentView.category)return false;
    if(currentView.afterSnapshot&&!addedAfterInitial(line))return false;
    if(currentView.status==='pending')return pending(m,line)!==0;
    if(currentView.status==='done')return completed(m,line.id)||line.plan!==0&&pending(m,line)===0;
    if(currentView.status==='unplanned')return line.plan===null;
    return true;
  });
  const filtered=visibleLines.filter(l=>[l.name,nameOf(l.accountId),s.categories.find(c=>c.id===l.categoryId)?.name??''].some(text=>matchesText(text,search)));
  const visibleReserves=screen==='savings'?s.reserves.filter(reserve=>[reserve.name,nameOf(reserve.accountId)].some(text=>matchesText(text,search)))
    .sort((a,b)=>compareNames(a.name,b.name)):[];
  const filterAccounts=[...s.accounts].sort((a,b)=>compareNames(a.name,b.name));
  const filterCategories=[...s.categories].sort((a,b)=>compareNames(a.name,b.name));
  const principal=s.accounts.filter(a=>!a.restricted).map(a=>aid(a.id));
  const reserves=s.reserves.map(r=>rid(r.id));
  const catalogTotals=[
    {label:'Contas à ordem',keys:principal,unit:'contas',tone:'principal',icon:'accounts'},
    {label:'Poupanças',keys:reserves,unit:'poupanças',tone:'savings',icon:'savings'},
    {label:'Total em contas e poupanças',keys:[...principal,...reserves],unit:'saldos conhecidos',tone:'total',icon:'base'},
  ];

  const movementDate=(l:Line)=>l.dueDate??m.occurrences.find(o=>o.lineId===l.id)?.date??activeEvents(m)
    .filter(e=>e.lineId===l.id&&e.type!=='detail').map(e=>e.date).sort()[0];
  function lineList(lines:Line[],baseKind?:Kind){
    const EmptyHeading=baseKind||screen==='savings'?'h3':'h2';
    return <MovementList key={baseKind??(screen==='plan'?tab:'savings')} lines={lines} month={m} base={!!baseKind}
    headingLevel={screen==='plan'?2:3}
    view={screen==='plan'?{value:currentView,onChange:setPlanView}:undefined}
    bankOf={line=>s.accounts.find(a=>a.id===line.accountId)?.name} categoryOf={line=>s.categories.find(c=>c.id===line.categoryId)?.name} dateOf={movementDate}
    empty={<div className="empty"><EmptyHeading>{baseKind?'Sem definições deste tipo':'Ainda sem movimentos'}</EmptyHeading><p>{baseKind?'Adicione uma definição para incluir nos novos meses.':'Adicione uma linha ao plano deste mês.'}</p>{baseKind&&<button type="button" className="button small" disabled={writeBlocked} onClick={()=>open('line',{target:'base',kind:baseKind})}>{({income:'Adicionar receita',expense:'Adicionar despesa',saving:'Adicionar reforço',investment:'Adicionar investimento'})[baseKind]}</button>}</div>}
    renderRow={l=>{
      const recent=!baseKind&&receipt?.period===m.period&&receipt.lineId===l.id?receipt.eventId:undefined;
       const payment=recent?recentPayment:undefined;
       const saving=l.kind==='saving'&&!baseKind;
       const excess=!baseKind&&l.plan!==null?Math.max(0,realized(m,l.id)-l.plan):0;
      const wideAmounts=!baseKind&&[l.plan,realized(m,l.id),pending(m,l)].some(isLongAmount);
       const date=baseKind?undefined:movementDate(l);
       const reserve=l.reserveId?s.reserves.find(r=>r.id===l.reserveId):undefined;
       const reserveSpent=saving&&reserve?reserveUse(m,reserve.id).spent:0;
       const paymentSource=!baseKind&&l.kind==='expense'&&quickExecution(l)?.source;
       const paymentLabel=paymentSource?`Pagar com ${reserve?reserveLabel(reserve):sourceName(paymentSource)}`:'Pagar';
       return <article className={`movement${baseKind?' base-row':''}${wideAmounts?' wide-amounts':''}`} key={l.id} data-testid={`line-${l.id}`}>
       <div className="movement-name"><button type="button" className="name-button" disabled={(readOnly&&!!baseKind)||busy||uncertain||conflict||(!baseKind?false:!store.inboxReady)} onClick={()=>open(baseKind?'line':'detail',{id:l.id,target:baseKind?'base':undefined})}>{l.name}</button><div>{accountBadge(l.accountId)}{reserve&&l.kind==='expense'&&<span className="tiny"> · {sourceName(rid(reserve.id))}</span>}{reserve&&l.kind==='saving'&&reserve.accountId!==l.accountId&&<span className="tiny"> → {nameOf(reserve.accountId)}</span>}{!baseKind&&l.kind==='saving'&&l.sourceExpenseId&&<span className="tiny"> · Reforço automático</span>}{date&&<time className="tiny" dateTime={date}> · {dateLabel(date)}</time>}</div>{!baseKind&&<span className={`status ${completed(m,l.id)?'done':realized(m,l.id)>0?'partial':''}`}>{status(l)}{excess>0&&status(l)!=='Excesso'?` · Excesso de ${money(excess)}`:excess>0?` de ${money(excess)}`:''}{addedAfterInitial(l)?' · Adicionado depois do plano inicial':m.snapshot&&initialPlan(m,l)!==l.plan?' · Plano alterado':''}</span>}{reserveSpent>0&&<span className="reserve-used">Usado da poupança · {money(reserveSpent)}</span>}</div>
       <div className="amount"><small>{baseKind?'Previsto':'Plano atual'}</small>{money(l.plan)}</div>
       {!baseKind&&<><div className="amount realized"><small>Realizado</small>{money(realized(m,l.id))}</div><div className="amount"><small>Falta</small>{money(pending(m,l))}</div></>}
       <div className="line-actions">{baseKind?<button type="button" className="button small" disabled={writeBlocked} onClick={()=>open('line',{id:l.id,target:'base'})}>Editar</button>:<>
         {canRegisterLine(l)&&<button type="button" id={`pay-${l.id}`} data-pay className="button small primary-soft" disabled={writeBlocked} onClick={()=>saving?open('save',{id:l.id,reserveId:l.reserveId,returnTo:`detail-${l.id}`}):l.variable?open('payment',{id:l.id}):full(l)}>{l.variable?'Registar':l.kind==='income'?'Receber':saving?'Poupar':l.kind==='investment'?'Investir':paymentLabel}</button>}
         <button type="button" id={`detail-${l.id}`} className="icon-button detail-action" aria-label={`Detalhe de ${l.name}`} disabled={busy||uncertain||conflict} onClick={()=>open('detail',{id:l.id})}><span>Detalhe</span><Icon name="arrow" size={17}/></button>
       </>}</div>
       {payment&&receipt&&<PaymentFeedback key={payment.id} lineId={l.id} text={receiptText(payment)} expiresAt={receipt.expiresAt} onView={()=>open('detail',{id:l.id,eventId:payment.id,returnTo:`detail-${l.id}`})}/>}
    </article>;}}/>;}

  const hasMountedInitialError=!!initialErrorSource&&missingBalances.some(source=>source.id===initialErrorSource);
  const reserveCodes=immediate&&value('reserve')?['RESERVE','FUNDS','SOURCE','RESTRICTED','INITIAL']:['RESERVE'];
  const accountCodes=immediate&&!value('reserve')?['ACCOUNT','FUNDS','SOURCE','RESTRICTED','INITIAL']:['ACCOUNT'];
  const mountedFieldCodes=(()=>{
    if(!modal||modal.kind==='detail'||modal.kind==='accountHistory')return new Set<string>();
    const codes=new Set<string>();
    const add=(...items:string[])=>{for(const item of items)codes.add(item);};
    switch(modal.kind){
      case 'month':add('PERIOD');break;
      case 'initial':add('AMOUNT','MONEY_LIMIT','TOTAL_BELOW_PURCHASES');break;
      case 'reconcile':add('AMOUNT','MONEY_LIMIT','TOTAL_BELOW_PURCHASES','DATE','NOTE');break;
      case 'correct':
        if(correction){
          add('AMOUNT','MONEY_LIMIT','TOTAL_BELOW_PURCHASES','DATE');
          if(correction.type==='adjustment')add('NOTE');
          if(reserveAfterSource)add('RESERVE_BALANCE');
          if(shortage>0)add('SHORTFALL');
          if(hasMountedInitialError)add('INITIAL_VALUE');
        }
        break;
      case 'payment':
        if(selectedLine){
          add('AMOUNT','MONEY_LIMIT','TOTAL_BELOW_PURCHASES','DATE','SOURCE','TOTAL_SOURCE','FUNDS','RESTRICTED');
          if(value('mode')==='detail')add('DETAIL');
          if(reserveAfterSource)add('RESERVE_BALANCE');
          if(shortage>0)add('SHORTFALL');
          if(hasMountedInitialError)add('INITIAL_VALUE');
        }
        break;
      case 'line':
        add('NAME','AMOUNT','MONEY_LIMIT','TOTAL_BELOW_PURCHASES',...accountCodes);
        if(immediate&&value('variable')==='true')add('ACTUAL');
        if(immediate)add('DATE');
        else if(!modal.target)add('DUE_DATE');
        if(value('kind')!=='income'||modal.target)add('CATEGORY');
        if(value('kind')==='saving'||value('kind')==='expense')add(...reserveCodes);
        if(reserveAfterSource)add('RESERVE_BALANCE');
        if(shortage>0)add('SHORTFALL');
        if(hasMountedInitialError)add('INITIAL_VALUE');
        break;
      case 'goal':
        if(!modal.reserveId)add('RESERVE');
        if(reserveForm){
          add('AMOUNT','MONEY_LIMIT','TOTAL_BELOW_PURCHASES','ACCOUNT','CATEGORY','DUE_DATE');
          if(goals.length>1)add('GOAL');
        }
        break;
      case 'save':
        if(reserveForm){
          add('AMOUNT','MONEY_LIMIT','TOTAL_BELOW_PURCHASES','DATE');
          if(!savingWithoutTransfer)add('SOURCE','TOTAL_SOURCE','FUNDS','RESTRICTED');
          if(value('savingMode')==='goal'&&!savingFromPlan&&openGoals.length>1)add('GOAL');
          if(hasMountedInitialError)add('INITIAL_VALUE');
        }
        break;
      case 'associateSaving':
        if(reserveForm)add('GOAL','SAVING_EVENT','AMOUNT','MONEY_LIMIT','TOTAL_BELOW_PURCHASES');
        break;
      case 'transfer':
        add('SOURCE','TOTAL_SOURCE','FUNDS','RESTRICTED','DESTINATION','AMOUNT','MONEY_LIMIT','TOTAL_BELOW_PURCHASES','DATE');
        if(hasMountedInitialError)add('INITIAL_VALUE');
        break;
      case 'recurring':
        add('NAME','DATE','AMOUNT','MONEY_LIMIT','TOTAL_BELOW_PURCHASES','ACCOUNT','RESERVE');
        if(value('reminderText').trim())add('REMINDER');
        break;
      case 'reserve':
        add('NAME','ACCOUNT');
        if(hasMountedInitialError)add('INITIAL_VALUE');
        break;
      case 'account':
      case 'category':
        add('NAME');
        if(modal.kind==='account')add('COLOR');
        break;
    }
    return codes;
  })();
  const fieldCode=mountedFieldCodes.has(errorCode)?errorCode:'';
  const invalidField=(...codes:string[])=>!!fieldCode&&codes.includes(fieldCode);
  const fieldError=(...codes:string[])=>invalidField(...codes)&&<span id="form-error" role="alert" className="inline-error">{error}</span>;
  const setPlanAccount=(id:string)=>{
    const reserve=s.reserves.find(r=>r.id===value('reserve'));
    if(id&&reserve&&id!==reserve.accountId&&value('kind')!=='saving')set('reserve','');
    set('account',id);
  };
  const reserveOptions=s.reserves.filter(r=>modal?.kind==='line'&&value('kind')==='expense'
    ?r.accountId===value('account')
    :accounts.some(a=>a.id===r.accountId&&!a.restricted)||r.id===value('reserve'));
  const reserveChoices=s.reserves.map(r=>({id:r.id,name:`${reserveLabel(r)} · ${nameOf(r.accountId)}`}));
  const eligibleReserveChoices=reserveChoices.filter(option=>reserveOptions.some(r=>r.id===option.id));
  const reserveSelect=<Choice label={value('kind')==='saving'?'Poupança de destino':'Poupança usada para pagar (opcional)'} name="reserve"
    options={eligibleReserveChoices} clearLabel={value('kind')!=='saving'?'Sem poupança':undefined}
    emptyLabel={s.reserves.length&&modal?.kind==='line'&&value('kind')==='expense'?'Sem poupanças nesta conta':'Sem poupanças disponíveis'}
    value={value('reserve')} invalid={invalidField(...reserveCodes)} describedBy={invalidField(...reserveCodes)?'form-error':undefined} error={fieldError(...reserveCodes)} onChange={id=>{
    const reserve=s.reserves.find(r=>r.id===id);
    set('reserve',id);
    if(reserve&&value('kind')!=='saving'){
      set('account',reserve.accountId);
      set('reserveFundingAccountId',reserve.accountId);
    }
  }} required={value('kind')==='saving'}/>;
  const reservePreview=modal?.kind==='line'&&!modal.target&&value('kind')==='expense'&&value('reserve')&&!immediate
    ?previewExpenseReserveFinancing(s,m,{
      id:modal.id??modal.requestId,
      name:value('name').trim(),
      plan:enteredAmount,
      reserveId:value('reserve'),
      dueDate:value('dueDate')||undefined,
    }):null;
  const focusAmount=((modal?.kind==='payment'||modal?.fromExpenseRemainder&&!!value('source'))&&missingBalances.length===0)||modal?.kind==='initial'||modal?.kind==='reconcile'||modal?.kind==='goal'&&!!reserveForm;
  const amountField=(label='Montante (€)',required=true,hint?:string)=><label>{label}<MoneyInput autoFocus={focusAmount} data-initial-focus={focusAmount||undefined} name="amount" aria-label={label} value={value('amount')} onValue={v=>set('amount',v)} placeholder={required?'0,00':'Por indicar'} required={required} aria-invalid={invalidField('AMOUNT','MONEY_LIMIT','TOTAL_BELOW_PURCHASES')} aria-describedby={invalidField('AMOUNT','MONEY_LIMIT','TOTAL_BELOW_PURCHASES')?'form-error':hint?'amount-hint':undefined}/>{hint&&<small id="amount-hint">{hint}</small>}{fieldError('AMOUNT','MONEY_LIMIT','TOTAL_BELOW_PURCHASES')}{!error&&totalPreviewError?.code==='TOTAL_BELOW_PURCHASES'&&<span className="inline-error">{totalPreviewError.message}</span>}</label>;
  const completionField=<label className="checkbox"><input type="checkbox" checked={finishMovement} onChange={e=>set('complete',e.target.checked?'true':'false')}/>Concluir por este valor, mesmo que diferente do previsto</label>;
  const dateField=<DateField label={modal?.kind==='recurring'?'Data de referência':'Data'} value={value('date')}
    period={modal?.kind==='recurring'?undefined:s.selected} onChange={date=>set('date',date)}
    invalid={invalidField('DATE')} describedBy={invalidField('DATE')?'form-error':undefined} error={fieldError('DATE')}/>;
  const sourceField=(label='Origem',field='source',options=sources)=>{
    const codes=field==='destination'?['DESTINATION']:['SOURCE','TOTAL_SOURCE','FUNDS','RESTRICTED'];
    return <Choice label={label} name={field} options={options} emptyLabel={modal?.otherBank?'Sem outros bancos disponíveis':noAccounts} value={value(field)} onChange={v=>set(field,v)} required invalid={invalidField(...codes)} describedBy={invalidField(...codes)?'form-error':undefined} error={fieldError(...codes)}/>;
  };
  const accountLabel=modal?.kind==='recurring'?'Conta (opcional)':modal?.kind==='reserve'?'Banco onde está a poupança':modal?.kind==='goal'?'Banco de onde sai o reforço':
    modal?.kind==='line'?value('kind')==='income'?'Banco onde recebe o dinheiro':'Banco de onde sai o dinheiro':'Conta';
  const accountField=<Choice label={accountLabel} name="account" options={s.accounts.filter(a=>(!a.archived||a.id===value('account')||a.id===editingReserve?.accountId)&&(!(modal?.kind==='goal'||modal?.kind==='reserve'||value('kind')==='saving')||!a.restricted))} emptyLabel={noAccounts} clearLabel={modal?.kind==='recurring'?'Sem conta':undefined} value={value('account')} onChange={setPlanAccount} required={modal?.kind!=='recurring'} invalid={invalidField(...accountCodes)} describedBy={invalidField(...accountCodes)?'form-error':undefined} error={fieldError(...accountCodes)}/>;
  const plannedDateField=<DateField label="Data prevista (opcional)" value={value('dueDate')} period={s.selected}
    optional onChange={date=>set('dueDate',date)} invalid={invalidField('DUE_DATE')}
    describedBy={invalidField('DUE_DATE')?'form-error':undefined} error={fieldError('DUE_DATE')}/>;
  const categoryField=<Choice label="Categoria" name="category" options={s.categories.filter(c=>!c.archived||c.id===value('category'))} emptyLabel="Sem categorias disponíveis" clearLabel="Sem categoria" value={value('category')} onChange={v=>set('category',v)} invalid={invalidField('CATEGORY')} describedBy={invalidField('CATEGORY')?'form-error':undefined} error={fieldError('CATEGORY')}/>;
  const reserveAfterField=reserveAfterSource&&<label>Quanto ficou na poupança após a despesa? (€)
    <MoneyInput value={value(`reserveAfter:${reserveAfterSource}`)} onValue={v=>set(`reserveAfter:${reserveAfterSource}`,v)} placeholder="Opcional"
      aria-invalid={invalidField('RESERVE_BALANCE')} aria-describedby={invalidField('RESERVE_BALANCE')?'form-error':'reserve-after-hint'}/>
    <small id="reserve-after-hint">Indique o total que ficou em {sourceName(reserveAfterSource)} depois de pagar. Em branco, o cálculo parte de {money(defaultReserveInitial(s,m,reserveAfterSource.slice(2)))} antes desta despesa.</small>
    {fieldError('RESERVE_BALANCE')}
  </label>;
  const eligibleSecondOrigin=(bank:Account|undefined,source:string)=>bank&&!bank.restricted&&
    (!bank.archived||Object.hasOwn(correction?.deltas??{},source));
  const secondBanks=s.accounts.filter(a=>eligibleSecondOrigin(a,aid(a.id)));
  const secondReserves=s.reserves.filter(r=>rid(r.id)!==expenseSource&&
    eligibleSecondOrigin(s.accounts.find(a=>a.id===r.accountId),rid(r.id)));
  const paymentShortfall=shortage>0&&<div className="preview payment-shortfall" role="group" aria-label="Repartição da despesa">
    <p><strong>{money(expenseAmount)}</strong> de despesa · <strong>{money(available)}</strong> disponíveis em {sourceName(expenseSource)} · <strong>{money(shortage)}</strong> em falta.</p>
    <Choice label="Segunda origem" name="secondSource" value={shortfallChoice} required
      options={[
        ...secondReserves.map(r=>({id:rid(r.id),name:sourceName(rid(r.id))})),
        ...secondBanks.map(a=>({id:aid(a.id),name:a.name})),
        {id:'unassigned',name:'Prosseguir sem segunda origem'},
      ]}
      emptyLabel="Sem segundas origens disponíveis" onChange={id=>set(shortfallKey,id)}
      invalid={invalidField('SHORTFALL')} describedBy={invalidField('SHORTFALL')?'form-error':undefined} error={fieldError('SHORTFALL')}/>
    {shortfallChoice==='unassigned'&&<p>{money(shortage)} ficam por atribuir no histórico. A primeira poupança fica a {money(0)}.</p>}
    <InitialBalances sources={missingBalances.filter(source=>source.id===secondSource)} values={values}
      errorSource={initialErrorSource} error={error} onChange={(source,value)=>set(`initial:${source}`,value)}/>
  </div>;
  const unassignedExpenses=unassignedExpenseTotal(m);
  const nameField=<label>Nome<input data-initial-focus aria-label="Nome" value={value('name')} onChange={e=>set('name',e.target.value)} aria-invalid={invalidField('NAME')} aria-describedby={invalidField('NAME')?'form-error':undefined} required/>{fieldError('NAME')}</label>;
  let totalPreview:ReturnType<typeof accumulatedTotal>|undefined;
  let totalPreviewError:DomainError|undefined;
  let proposedTotal:number|undefined;
  if(selectedLine&&modal?.kind==='payment'&&value('mode')==='total'){
    try{
      proposedTotal=parseMoney(value('amount'));
      totalPreview=accumulatedTotal(m,selectedLine.id,proposedTotal,value('source')||undefined);
    }catch(e){if(e instanceof DomainError)totalPreviewError=e;}
  }
  const totalPreviewBox=selectedLine&&<div className="preview total-preview">
    <dl className="kv-list"><div><dt>Gasto já registado</dt><dd>{money(realized(m,selectedLine.id))}</dd></div>
      <div><dt>Novo total</dt><dd>{money(proposedTotal)}</dd></div>
      <div><dt>Ajuste ao gasto</dt><dd>{totalPreview?`${totalPreview.adjustment>0?'+':''}${money(totalPreview.adjustment)}`:'Por apurar'}</dd></div>
    </dl>
    {totalPreview&&value('source')&&<p>{totalEffect(totalPreview.adjustment)} · {sourceName(value('source'))}</p>}
    {totalPreviewError?.code==='TOTAL_SOURCE'&&!error&&<p className="inline-error">{totalPreviewError.message}</p>}
  </div>;
  const bankAvailable=value('source')?balance(m,value('source')):null;
  const observedBalance=modal?.source?balance(m,modal.source):null;
  const savingAmount=finishSaving?enteredAmount??0:value('savingMode')==='goal'?Math.min(enteredAmount??0,goalRemaining??0):0;
  const extraAmount=enteredAmount===null?null:enteredAmount-savingAmount;
  const separateBank=!!value('source')&&value('source')!==savingBank;
  const selectableBanks=accounts.filter(a=>!a.restricted).map(a=>({id:aid(a.id),name:a.name}));
  const expensePaymentSources=modal?.otherBank?selectableBanks.filter(a=>a.id!==aid(selectedLine?.accountId??'')):
    selectedLine?.kind==='expense'?sources:sources.filter(a=>a.id.startsWith('a:'));
  const goalOptionLabel=(line:Line,index:number)=>`Compromisso ${index+1} · ${line.name} · ${money(line.plan)} · faltam ${money(pending(m,line))}`;
  const goalSelect=(options:Line[],onChange:(id:string)=>void)=><label>Compromisso do mês<Select
    options={options.map((l,index)=>({id:l.id,name:goalOptionLabel(l,index)}))}
    emptyLabel="Sem compromissos disponíveis" placeholder="Escolha o compromisso" value={value('goalId')}
    onChange={e=>onChange(e.target.value)} aria-invalid={invalidField('GOAL')} aria-describedby={invalidField('GOAL')?'form-error':undefined}/>
    {fieldError('GOAL')}</label>;
  const titles:Record<string,string>={
    month:'Criar ou abrir mês',
    deleteMonth:`Apagar ${monthLabel(m.period)}`,
    initial:savingsInitial?'Introduzir Total Acumulado da Poupança':'Introduzir saldo inicial',
    reconcile:savingsInitial?'Atualizar montante total poupado':'Atualizar montante',
    payment:modal?.otherBank?'Registar pagamento por outro banco':selectedLine?.variable?'Registar gasto':selectedLine?.kind==='income'?'Registar recebimento':selectedLine?.kind==='investment'?'Registar investimento':'Pagamento parcial ou diferente',
    line:modal?.target?(modal.id?'Editar definição do Modelo Base':'Nova definição do Modelo Base'):modal?.id?'Editar movimento':createLabel[value('kind') as Kind],
    goal:goals.length?'Editar objetivo do mês':modal?.reserveId?'Quanto quer poupar este mês?':'Adicionar poupança ao mês',
    save:'Poupar',associateSaving:'Associar reforço já registado',
    detail:selectedLine?.name??'Detalhe',transfer:'Transferência própria',link:'Associar a movimento existente',
    accountHistory:modal?.source?`Movimentos de ${sourceName(modal.source)}`:'Movimentos da conta',
    correct:'Corrigir registo',
    recurring:modal?.id?'Editar pagamento recorrente':'Novo pagamento recorrente',
    deleteRecurring:'Eliminar pagamento recorrente',
    account:modal?.id?'Editar conta':'Adicionar conta',
    deleteAccount:'Eliminar conta',
    category:modal?.id?'Editar categoria':'Adicionar categoria',reserve:modal?.id?'Editar poupança':'Criar poupança',deleteReserve:'Eliminar poupança'
  };

  const openReminders=m.occurrences.filter(o=>o.state==='open').length;
  const dialogNotices = (
    <>
      {store.outdated&&<OutdatedNotice refresh={()=>void store.refresh()}/>}
      {conflict&&<div className="callout" role="alert"><p>Os dados mudaram desde que abriu esta edição.</p><button type="button" className="button" onClick={reloadAfterConflict}>Recarregar para voltar a editar</button></div>}
      {busy&&<StatusMessage className="callout">A confirmar gravação local…</StatusMessage>}
      {uncertain&&<div className="callout" role={error?'status':'alert'}><p>Resposta por confirmar. Consulte o resultado antes de iniciar outro registo.</p><button type="button" className="button" disabled={busy} onClick={retryPending}>Verificar confirmação</button></div>}
    </>
  );
  return <div className="app-shell" data-ready={ready} aria-busy={busy||(!readOnly&&!store.inboxReady&&!store.inboxError)}>
    <header className="topbar">
      <div className="topbar-start">
        <div className="mobile-navigation" onKeyDown={e=>{if(e.key==='Escape'&&menu){e.preventDefault();closeMenu();}}} onBlur={e=>{if(menu&&!e.currentTarget.contains(e.relatedTarget))setMenu(false);}}>
          <button type="button" ref={menuButton} className="button small" aria-expanded={menu} aria-controls="mobile-menu" onClick={()=>menu?closeMenu():setMenu(true)}>Menu</button>
          <div id="mobile-menu" ref={menuPanel} hidden={!menu}><WorkspaceNavigation screen={screen} openReminders={openReminders} label="Navegação principal móvel" onNavigate={next=>{navigate(next);closeMenu();}}/></div>
        </div>
        <div className="topbar-brand"><img src="/icon.svg" width="28" height="28" alt=""/><span>O meu mês</span></div>
        <span className="topbar-context">{shared?'Espaço partilhado':'Espaço privado'}{readOnly?' · Leitor':''} <span className="muted">/ {navigation.find(n=>n.id===screen)?.label}</span></span>
      </div>
      <div className="topbar-controls">
        <div className="month-controls"><label className="sr-only" htmlFor="month-select">Mês selecionado</label><select id="month-select" className="select" value={s.selected} onChange={e=>store.selectPeriod(e.target.value)} aria-label="Mês selecionado">{store.periods.map(p=><option key={p} value={p}>{monthLabel(p)}</option>)}</select><button type="button" className="button small" disabled={writeBlocked} onClick={()=>open('month')}><Icon name="plus" size={16}/>Novo mês</button></div>
        {spaceControls}
      </div>
      <strong className="mobile-screen-title" aria-hidden="true">{navigation.find(n=>n.id===screen)?.label}</strong>
    </header>
    {notices}
    <div className="app-body">
    <aside className="sidebar" aria-label="Secções do espaço"><WorkspaceNavigation screen={screen} openReminders={openReminders} onNavigate={navigate}/></aside>
    <div className="workspace">
    <main id="main" tabIndex={-1}>
      <p className="sr-only" role="status" aria-atomic="true">{recentPayment&&`${recentPayment.line?.name??m.lines.find(line=>line.id===recentPayment.lineId)?.name??''} · ${receiptText(recentPayment)}`}</p>
      {store.outdated&&!modal&&!duplicate?<OutdatedNotice refresh={()=>void store.refresh()}/>:store.error&&!store.outdated&&<ErrorMessage>{store.error}</ErrorMessage>}
      {!readOnly&&!store.inboxReady&&store.inboxError&&!busy&&<div className="callout" role="alert"><p>{store.inboxError}</p><button type="button" className="button" onClick={()=>void store.checkInbox()}>Tentar novamente</button></div>}
      {busy&&<StatusMessage className="callout">A confirmar gravação local…</StatusMessage>}
      {uncertain&&<div className="callout" role="alert"><p>{store.pendingPeriod?`Confirmação por verificar · ${monthLabel(store.pendingPeriod)}.`:'Confirmação por verificar.'}</p><button type="button" className="button" disabled={busy} onClick={retryPending}>Verificar confirmação</button></div>}
      {globalError&&<div id="workspace-error" className="form-error" role="alert"><p>{globalError}</p>{conflict&&<button type="button" className="button" onClick={reloadAfterConflict}>Recarregar para voltar a editar</button>}</div>}
      {notice&&<div className="toast" role="status"><Icon name="check" size={18}/><span>{notice}</span><button type="button" aria-label="Fechar mensagem" className="icon-button" onClick={()=>setNotice('')}><Icon name="close" size={16}/></button></div>}
      <div className="page-heading">
        <div><span className="eyebrow">{monthLabel(s.selected)}</span><h1>{navigation.find(n=>n.id===screen)?.label}</h1>
          {screen!=='month'&&<p>{screenDescriptions[screen]}</p>}
        </div>
        {screen==='month'?<div className="section-links month-quick-links" role="group" aria-label="Atalhos do mês">
          <button type="button" className="text-button" onClick={()=>navigate('plan')}>Ver plano e movimentos</button>
          <button type="button" className="text-button" onClick={()=>navigate('recurring')}>Rever lembretes <span>{m.occurrences.filter(o=>o.state==='open').length} por rever</span></button>
          <a href="#budget-title">Ver sobras do mês</a>
        </div>:screen==='accounts'?<div className="account-actions">
          <button type="button" className="button" disabled={writeBlocked} onClick={()=>open('transfer')}><Icon name="transfer" size={17}/>Transferir entre contas</button>
          <button type="button" className="button primary" disabled={writeBlocked} onClick={()=>open('account')}><Icon name="plus" size={17}/>Adicionar conta</button>
        </div>:screen==='categories'?<button type="button" className="button primary" disabled={writeBlocked} onClick={()=>open('category')}><Icon name="plus" size={17}/>Adicionar categoria</button>
        :screen==='base'?<button type="button" className="button primary" disabled={writeBlocked} onClick={()=>open('line',{target:'base'})}><Icon name="plus" size={17}/>Adicionar ao modelo</button>:null}
      </div>
      {screen==='month'&&unassignedExpenses>0&&<p className="warning">{money(unassignedExpenses)} em despesas por atribuir a uma origem. Consulte ou corrija os registos em Plano e movimentos.</p>}
      {screen === 'month' && <MonthOverview state={s} month={m} disabled={writeBlocked}
        expandedMetric={expandedMetric} setExpandedMetric={setExpandedMetric}
        sourceName={sourceName} reserveLabel={reserve=>`${reserveLabel(reserve)} · ${nameOf(reserve.accountId)}`} reserveWarningText={reserveWarningText}
        navigate={navigate} showPendingPlan={showPendingPlan}
        onSnapshot={()=>safe({type:'snapshot',date:calendarDate()},'Plano inicial guardado localmente.')}
        missingCount={missingDefs.total} onSyncPlan={()=>void syncMonthPlan()}
        readOnly={readOnly} onDeleteMonth={()=>open('deleteMonth',{returnTo:'delete-month-button'})}/>}
      {screen==='plan'&&<>
        {missingDefs.total>0&&!readOnly&&<div className="callout sync-callout" role="status">
          <p>{missingDefs.total===1?'Existe':'Existem'} <strong>{missingDefs.total}</strong> {missingDefs.total===1?'definição do Modelo Base ou pagamento recorrente ainda ausente':'definições do Modelo Base ou pagamentos recorrentes ainda ausentes'} em {monthLabel(m.period)}.</p>
          <button type="button" className="button small primary-soft" disabled={writeBlocked} onClick={()=>void syncMonthPlan()}>Carregar definições em falta</button>
        </div>}
        <section className="panel plan-movements">
          <Tabs label="Tipos de movimento" panelId="movement-panel" className={monthKinds.length>3?'tabs tabs-with-investment':'tabs'}
            options={monthKinds.map(k=>({id:k,label:monthKindLabel[k],count:m.lines.filter(l=>l.kind===k).length}))}
            selected={tab} onSelect={kind=>{setTab(kind);setSearch('');}}/>
          <div className="plan-total">
            <span>{monthKindTotal[tab]} <small>Plano atual do mês</small></span>
            <div><strong>{tabLines.length&&!plannedCount?'Por apurar':money(planTotal(m,tab))}</strong>
              {tab==='expense'&&tabLines.some(l=>l.reserveId)&&<small>Contas à ordem: {money(sum(tabLines.filter(l=>!l.reserveId).map(l=>l.plan??0)))} · Poupanças: {money(sum(tabLines.filter(l=>!!l.reserveId).map(l=>l.plan??0)))}</small>}
              {plannedCount<tabLines.length&&<small>{plannedCount?`Subtotal · ${plannedCount} de ${tabLines.length} movimentos`:'Valores por indicar no plano'}</small>}
            </div>
          </div>
          <div className="list-toolbar plan-toolbar">
            <SearchField label="Pesquisar movimentos" placeholder="Pesquisar movimento…" value={search} onChange={setSearch}/>
            <div className="plan-toolbar-actions">
              <MovementFilters value={currentView} onApply={setPlanView} hasSnapshot={!!m.snapshot}
                accounts={filterAccounts} categories={filterCategories}/>
              <button type="button" className="button primary" disabled={writeBlocked} onClick={()=>open(tab==='saving'?'goal':'line',{kind:tab})}>
                <Icon name="plus" size={17}/>{createLabel[tab]}
              </button>
            </div>
          </div>
          <ActiveMovementFilters value={currentView} onRemove={setPlanView} accounts={filterAccounts} categories={filterCategories}/>
          {hasLineFilters&&<div className="plan-filter"><span>{pendingOnly?'A mostrar por realizar':`${filtered.length} de ${tabLines.length} movimentos`}</span><button type="button" className="text-button" onClick={()=>setPlanView(defaultMovementView)}>Ver todos os movimentos</button></div>}
          <div id="movement-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
            {search.trim()&&!filtered.length?<EmptySearch onClear={()=>setSearch('')}/>:hasLineFilters&&!filtered.length?<div className="empty">{pendingOnly?'Sem movimentos por realizar.':'Sem movimentos para estes filtros.'}</div>:lineList(filtered)}
          </div>
        </section>
      </>}
      {screen==='accounts'&&funding&&<><AccountFunding memory={memory} space={space} report={funding} month={m} open={fundingOpen} onOpenChange={setFundingOpen} busy={busy} uncertain={uncertain} readOnly={readOnly} disabled={busy||uncertain||conflict||!store.inboxReady} revision={store.revision} outdated={store.outdated} dateDefault={dateDefault()} refresh={store.refresh} retry={async()=>{const {committed}=await store.retry();notify(committed?'Gravação local confirmada sem duplicar efeitos.':'Tentativa encerrada sem efeito.');return committed;}} onPrepare={(account,amount,source,date)=>{open('transfer',{returnTo:'funding-launch'});setValues(v=>({...v,source,destination:aid(account.id),amount:inputMoney(amount),date}));}} onRecord={async(action,revision)=>{await run(action,`${action.routes.length} ${action.routes.length===1?'transferência registada':'transferências registadas'} localmente.`,undefined,revision);}}/><section className="metrics account-totals" aria-label="Totais de contas e poupanças">
          {catalogTotals.map(({label,keys,unit,tone,icon})=>{
            const amounts=keys.flatMap(key=>{const current=balance(m,key);return current===null?[]:[current];});
            const total=amounts.length||!keys.length?sum(amounts):null;
            return <article className={`metric account-total account-total-${tone}`} key={label}>
              <div className="metric-heading"><h2 className="metric-title">{label}</h2><span className="account-total-icon"><Icon name={icon} size={18}/></span></div>
              <strong className={isLongAmount(total)?'long-amount':undefined}>{total===null?'Por apurar':money(total)}</strong>
              <small>{amounts.length<keys.length&&total!==null?'Subtotal · ':''}{amounts.length} de {keys.length} {unit}{unit==='saldos conhecidos'?'':' com saldo conhecido'}</small>
              {label==='Poupanças'&&<button type="button" className="text-button metric-toggle" onClick={()=>navigate('savings')}>Ver poupanças <Icon name="arrow" size={15}/></button>}
            </article>;
          })}
        </section>
        <section className="bank-accounts" aria-labelledby="bank-accounts-title">
          <div className="bank-accounts-heading"><h2 id="bank-accounts-title" tabIndex={-1}>Contas bancárias</h2><p>Saldos, compromissos e gestão de cada conta.</p></div>
          {!s.accounts.length&&<div className="empty">Ainda não tem contas bancárias.</div>}
          <div className="account-grid">{s.accounts.map(a=>{
            const source=aid(a.id),b=balance(m,source),commit=obligations(m,source);
            const deletable=canDeleteAccount(s,a.id);
            return <article className="panel account-card" key={a.id}>
              <div className="section-top">{accountBadge(a.id)}<span className="pill">{a.archived?'Desativada':a.restricted?'Uso restrito':'Conta principal'}</span></div>
              <strong className="balance-value">{money(b)}</strong><span className="tiny">Saldo calculado</span>
              <dl className="kv-list"><div><dt>Saldo inicial</dt><dd>{money(m.initials[source])}</dd></div><div><dt>Efeitos realizados</dt><dd>{money(effects(m,source))}</dd></div>
                <div><dt>{hasInvestment?'Despesas, poupanças e investimentos por realizar':'Despesas e poupanças por realizar'}</dt><dd>{money(commit)}</dd></div>
                <div><dt>Saldo previsto</dt><dd className={b!=null&&commit!=null&&b-commit<0?'negative':''}>{money(b==null||commit==null?null:b-commit)}</dd></div></dl>
              {b!=null&&commit!=null&&b<commit&&<p className="warning">Fundos insuficientes nesta conta.</p>}
              <button type="button" className="button" disabled={writeBlocked} onClick={()=>open(b==null?'initial':'reconcile',{source})}>{b==null?'Introduzir saldo inicial':'Atualizar montante'}</button>
              <button type="button" id={`account-history-${a.id}`} className="button" aria-haspopup="dialog" onClick={()=>{
                setNotice('');
                setModal({kind:'accountHistory',source,returnTo:`account-history-${a.id}`,requestId:newRequestId()});
              }}>Ver movimentos da conta</button>
              <details className="disclosure account-management"><summary>Gerir conta</summary>
                <p>{a.archived?'Fora das novas seleções de conta.':'Pode retirar esta conta das novas seleções.'} Os registos guardados continuam disponíveis.</p>
                <div className="account-actions">
                  <button type="button" className="text-button" disabled={writeBlocked} onClick={()=>open('account',{id:a.id})}>Editar conta</button>
                  <button type="button" className="text-button" disabled={writeBlocked} onClick={()=>toggleAccount(a)}>{a.archived?'Reativar':'Desativar'}</button>
                  <button type="button" className={`text-button${deletable?' danger':''}`} disabled={writeBlocked||!deletable} onClick={()=>open('deleteAccount',{id:a.id})}>Eliminar conta</button>
                </div>
                {!deletable&&<p>Disponível para eliminação quando a conta nunca foi usada em saldos ou movimentos e está sem referências no plano, nas poupanças e nos lembretes.</p>}
              </details>
            </article>;
          })}</div>
        </section>
      </>}
      {screen==='savings'&&<>
        <div className="savings-toolbar">
          <SearchField label="Pesquisar poupanças" placeholder="Pesquisar poupança ou banco…" value={search} onChange={setSearch}/>
          <button type="button" className="button" disabled={writeBlocked} onClick={()=>open('reserve')}>Criar poupança</button>
        </div>
        <div className="callout savings-explainer"><Icon name="leaf"/><p>Quando põe dinheiro numa poupança, o saldo disponível na conta à ordem baixa e o saldo da poupança aumenta. Se pagar uma despesa com esse dinheiro, o valor é descontado da poupança.</p></div>
        {!s.reserves.length&&<div className="empty"><h2>Ainda não tem poupanças</h2><p>Crie uma poupança para indicar o saldo acumulado e definir um objetivo para o mês.</p></div>}
        {s.reserves.length>0&&!visibleReserves.length&&<EmptySearch onClear={()=>setSearch('')}/>}
        <div className="account-grid">{visibleReserves.map(r=>{
          const key=rid(r.id),b=balance(m,key),goalLines=savingGoals(m,r.id),progress=savingProgress(m,r.id);
          const extra=sum(activeEvents(m).map(e=>freeSaving(m,e,r.id)));
          const {spent,withdrawn}=reserveUse(m,r.id);
          const warning=reserveWarnings.find(row=>row.reserve.id===r.id);
          const canAssociate=goalLines.some(l=>(pending(m,l)??0)>0&&activeEvents(m).some(e=>
            freeSaving(m,e,r.id)>0&&!activeEvents(m).some(x=>x.savingParentId===e.id&&x.lineId===l.id)));
          return <article className="panel account-card savings-card" id={`reserve-${r.id}`} tabIndex={-1} key={r.id}>
            <div className="section-top"><h2>{reserveLabel(r)}</h2><Icon name="savings"/></div>{accountBadge(r.accountId)}
            <div className="savings-balance">
              <span>Saldo disponível na poupança</span>
              <strong className="balance-value">{money(b??defaultReserveInitial(s,m,r.id))}</strong>
              {b===null&&<small>Estimativa por confirmar</small>}
            </div>
            <button type="button" className="button" disabled={writeBlocked} onClick={()=>open(b===null?'initial':'reconcile',{source:key})}>
              {b===null?'Introduzir Total Acumulado da Poupança':'Atualizar montante total poupado'}
            </button>
            <dl className="kv-list savings-progress">
              <div><dt>Objetivo do mês</dt><dd>{goalLines.length?money(progress.target):'Por definir'}</dd></div>
              <div><dt>Reforçado para o objetivo este mês</dt><dd>{money(progress.saved)}</dd></div>
              <div><dt>Falta poupar</dt><dd>{goalLines.length?money(progress.remaining):'Por definir'}</dd></div>
              <div><dt>Reforços extra deste mês</dt><dd>{money(extra)}</dd></div>
            </dl>
            <h3 className="savings-outflows-title">Saídas deste mês</h3>
            <dl className="kv-list savings-outflows">
              <div><dt>Gasto a partir desta poupança</dt><dd>{money(spent)}</dd></div>
              <div><dt>Devolvido à conta</dt><dd>{money(withdrawn-spent)}</dd></div>
            </dl>
            {warning&&<p className="warning">{reserveWarningText(warning)}</p>}
            <button type="button" className="text-button" disabled={writeBlocked} onClick={()=>open('goal',{reserveId:r.id})}>{goalLines.length?'Editar objetivo do mês':'Quanto quer poupar este mês?'}</button>
            <button type="button" className="button primary-soft" disabled={writeBlocked} onClick={()=>open('save',{reserveId:r.id})}>Poupar</button>
            {canAssociate&&<button type="button" className="text-button" disabled={writeBlocked} onClick={()=>open('associateSaving',{reserveId:r.id})}>Associar reforço já registado</button>}
            <HistoryDisclosure title="Histórico da poupança">{history(key)}</HistoryDisclosure>
            <div className="account-actions savings-object-actions">
              <button type="button" id={`edit-reserve-${r.id}`} className="text-button" disabled={writeBlocked} onClick={()=>open('reserve',{id:r.id,returnTo:`edit-reserve-${r.id}`})}>Editar poupança</button>
              <button type="button" id={`delete-reserve-${r.id}`} className={`text-button${canDeleteReserve(s,r.id)?' danger':''}`} disabled={writeBlocked} onClick={()=>open('deleteReserve',{id:r.id,returnTo:`delete-reserve-${r.id}`})}>Eliminar poupança</button>
            </div>
          </article>;
        })}</div>
        <section className="panel spaced" aria-labelledby="planned-savings-title">
          <div className="section-top"><h2 id="planned-savings-title" tabIndex={-1}>Reforços planeados para este mês</h2>
            <button type="button" className="text-button" onClick={()=>{navigate('plan');setTab('saving');}}>Abrir no plano<Icon name="arrow" size={16}/></button>
          </div>{lineList(m.lines.filter(l=>l.kind==='saving'))}
        </section>
      </>}
      {screen==='recurring'&&<RecurringPayments state={s} month={m} readOnly={readOnly} disabled={busy||uncertain||conflict||!store.inboxReady}
        missingCount={missingDefs.recurring.length} onSyncPlan={()=>void syncMonthPlan()}
        onEdit={id=>open('recurring',{id})} onDelete={id=>open('deleteRecurring',{id,returnTo:`delete-recurring-${id}`})}
        onLink={id=>open('link',{id})}
        onResolve={(id,mode)=>safe({type:'occurrence',id,mode},mode==='add'?'Despesa adicionada ao plano. O pagamento continua por registar.':'Lembrete dispensado apenas neste mês.')}
        onView={id=>{navigate('plan');setTab('expense');open('detail',{id});}}/>}
      {screen==='base'&&<><div className="callout"><Icon name="base"/><p>Novas definições entram automaticamente em {monthLabel(m.period)} e em todos os meses futuros. Edições aplicam-se aos próximos meses.</p></div>
        {missingDefs.base.length>0&&!readOnly&&<div className="callout sync-callout" role="status">
          <p><strong>{missingDefs.base.length}</strong> {missingDefs.base.length===1?'definição do Modelo Base ainda não está':'definições do Modelo Base ainda não estão'} em {monthLabel(m.period)}.</p>
          <button type="button" className="button small primary-soft" disabled={writeBlocked} onClick={()=>void syncMonthPlan()}>Carregar em {monthLabel(m.period)}</button>
        </div>}
        <div className="section-links">{modelKinds.map(k=><a key={k} href={`#base-${k}`}>{kindLabel[k]}</a>)}</div>
        {modelKinds.map(k=><section className="panel spaced monthly-section" id={`base-${k}`} key={k}>
          <div className="section-top"><h2>{kindLabel[k]}</h2><span className="tiny">{s.base.filter(l=>l.kind===k).length} no modelo</span></div>
          {k==='income'&&<p className="panel-intro">Inclua aqui salários e outros rendimentos mensais. Entram no plano de cada novo mês e somam ao saldo quando registar o recebimento.</p>}
          {lineList(s.base.filter(l=>l.kind===k),k)}
        </section>)}</>}
      {screen==='categories'&&renderCatalog('category')}
      {screen==='settings'&&<>{sharing}<div className="callout"><Icon name="info"/><p>Desativar uma conta retira-a das novas seleções e preserva as referências existentes.</p></div>{renderCatalog('account')}</>}
      <footer className="page-footer"><span>O meu mês <span>·</span> Cada mês, um novo ponto de partida.</span></footer>
    </main></div></div>
    {duplicate?<DuplicateReview notice={duplicate.notice} busy={busy||uncertain} onClose={dismissDuplicate} onConfirm={()=>void confirmDuplicate()} refresh={store.outdated?()=>void store.refresh():undefined}/>:modal&&<Dialog focusKey={`${modal.kind}:${modal.id??modal.source??modal.eventId??''}`} title={titles[modal.kind]} onClose={close} returnTo={modal.returnTo} eyebrow={modal.kind==='accountHistory'?monthLabel(m.period):undefined}>{modal.kind==='accountHistory'?<>
      <div className="dialog-body account-history">
        {dialogNotices}
        <p>A data do movimento indica quando ocorreu. A data de registo indica quando foi guardado na aplicação.</p>
        {notice&&<StatusMessage className="toast">{notice}</StatusMessage>}
        {error&&<p id="form-error" role="alert" className="form-error">{error}</p>}
        {history(modal.source,undefined,true)}
      </div>
      <div className="dialog-footer"><button type="button" className="button" onClick={close}>Fechar</button></div>
    </>:modal.kind==='detail'&&selectedLine?<>
      <div className="dialog-body">{dialogNotices}<div className="detail-subheading">{accountBadge(selectedLine.accountId)}<span className="pill">{status(selectedLine)}</span></div><dl className="kv-list detail-values"><div><dt>Plano inicial {m.snapshot?`· ${dateLabel(m.snapshot.date)}`:'· ainda não guardado'}</dt><dd>{m.snapshot?money(initialPlan(m,selectedLine)):'Sem referência'}</dd></div><div><dt>{selectedLine.kind==='saving'?'Objetivo do mês':'Plano atual'}</dt><dd>{money(selectedLine.plan)}</dd></div>{selectedReminder&&<div><dt>Data do lembrete</dt><dd>{dateLabel(selectedReminder.date)}</dd></div>}{m.snapshot?.reminderDates?.[selectedLine.id]&&<div><dt>Data na referência inicial</dt><dd>{dateLabel(m.snapshot.reminderDates[selectedLine.id])}</dd></div>}<div><dt>{selectedLine.kind==='saving'?'Reforçado para o objetivo este mês':'Realizado'}</dt><dd>{money(realized(m,selectedLine.id))}</dd></div><div><dt>{selectedLine.kind==='saving'?'Falta poupar':'Por realizar'}</dt><dd>{money(pending(m,selectedLine))}</dd></div><div><dt>Desvio realizado face ao plano atual</dt><dd>{selectedLine.plan==null?'Por indicar':`${realized(m,selectedLine.id)>selectedLine.plan?'+':''}${money(realized(m,selectedLine.id)-selectedLine.plan)}`}</dd></div>{m.snapshot&&<div><dt>Alteração do plano face ao inicial</dt><dd>{selectedLine.plan==null||initialPlan(m,selectedLine)==null?'Por indicar':money(selectedLine.plan-initialPlan(m,selectedLine)!)}</dd></div>}</dl>{m.snapshot&&!m.snapshot.lines.some(l=>l.id===selectedLine.id)&&<p className="warning">Adicionado depois do plano inicial. Referência inicial: 0,00 €.</p>}{!readOnly&&<><div className="detail-buttons">
        {canRegisterLine(selectedLine)&&<button type="button" className="button primary" disabled={writeBlocked} onClick={()=>selectedLine.kind==='saving'
          ?open('save',{id:selectedLine.id,reserveId:selectedLine.reserveId,returnTo:`detail-${selectedLine.id}`})
          :open('payment',{id:selectedLine.id,returnTo:`detail-${selectedLine.id}`})}>
          {selectedLine.kind==='saving'?'Poupar':selectedLine.variable?'Registar compra / total':selectedLine.kind==='expense'?'Parcial ou diferente':selectedLine.kind==='income'?'Registar recebimento':'Registar investimento'}
        </button>}
        <button type="button" className="button" disabled={writeBlocked} onClick={()=>selectedLine.kind==='saving'
          ?open('goal',{id:selectedLine.id,reserveId:selectedLine.reserveId,returnTo:`detail-${selectedLine.id}`})
          :open('line',{id:selectedLine.id,returnTo:`detail-${selectedLine.id}`})}>
          {selectedLine.kind==='saving'?'Editar objetivo do mês':'Editar plano atual'}
        </button>
      </div>
      {selectedLine.kind==='expense'&&!completed(m,selectedLine.id)&&<div className="other-bank">
        <button type="button" className="button" disabled={writeBlocked} onClick={()=>open('payment',{id:selectedLine.id,otherBank:true,returnTo:`detail-${selectedLine.id}`})}>Registar pagamento por outro banco</button>
        <p className="tiny">Use esta opção se pagou a despesa a partir de um banco diferente do previsto. O montante será descontado no banco que indicar.</p>
      </div>}</>}{m.snapshot&&<p className="tiny">Referência guardada: {m.snapshot.lines.find(l=>l.id===selectedLine.id)?.name??'Linha adicionada depois'} · {m.snapshot.catalog.accounts.find(a=>a.id===m.snapshot!.lines.find(l=>l.id===selectedLine.id)?.accountId)?.name??'Conta por indicar'} · {m.snapshot.catalog.categories.find(c=>c.id===m.snapshot!.lines.find(l=>l.id===selectedLine.id)?.categoryId)?.name??'Categoria por indicar'}</p>}<h3 className="spaced">Registos e correções</h3>{history(undefined,selectedLine.id)}{error&&<p id="form-error" role="alert" className="form-error">{error}</p>}</div><div className="dialog-footer"><button type="button" className="button" onClick={close}>Fechar</button></div>
    </>:<form key={`${modal.kind}:${modal.id??modal.source??modal.eventId??''}`} onSubmit={submit} noValidate aria-busy={busy}><div className="dialog-body">{dialogNotices}<fieldset className="form-fields" disabled={writeBlocked}>
      <InitialBalances sources={missingBalances.filter(source=>source.id!==secondSource)} values={values} errorSource={initialErrorSource} error={error} onChange={(source,value)=>set(`initial:${source}`,value)}/>
      {correction&&<><p className="preview">Ao confirmar, o histórico guarda a compensação e o registo corrigido no mesmo mês.</p>
        {amountField(correction.type==='total'?'Total gasto até à data (€)':'Montante (€)')}{dateField}
        {correction.type==='adjustment'?<label>Motivo da diferença<input name="note" aria-invalid={invalidField('NOTE')} aria-describedby={invalidField('NOTE')?'form-error':undefined} value={value('note')} onChange={e=>set('note',e.target.value)} required/>{fieldError('NOTE')}</label>:
          correction.line?.kind==='expense'&&correction.type!=='total'&&<label>Descrição<input value={value('description')} onChange={e=>set('description',e.target.value)}/></label>}
        {value('source')&&<p className="tiny">Origem: {sourceName(value('source'))}{value('destination')&&correction.type==='transfer'?` · Destino: ${sourceName(value('destination'))}`:''}</p>}
        {reserveAfterField}{paymentShortfall}
        {!!correction.lineId&&!correction.line?.variable&&correction.type!=='detail'&&
          <label className="checkbox"><input type="checkbox" checked={value('complete')==='true'} onChange={e=>set('complete',String(e.target.checked))}/>Concluir pelo valor indicado</label>}
      </>}
      {modal.kind==='deleteAccount'&&<p>Eliminar definitivamente <strong>{nameOf(modal.id!)}</strong>? Para voltar a usá-la, terá de adicionar uma conta nova.</p>}

      {modal.kind==='month'&&(()=>{
        const targetPeriod=value('period');
        const recurringDue=/^\d{4}-\d{2}$/.test(targetPeriod)?s.recurring.filter(r=>r.active&&recurringDueDate(r,targetPeriod)).length:0;
        return <><MonthField label="Mês" initialFocus value={targetPeriod} invalid={invalidField('PERIOD')} describedBy={invalidField('PERIOD')?'form-error':undefined} error={fieldError('PERIOD')} onChange={period=>set('period',period)}/>
          <p className="preview" aria-live="polite">{store.periods.includes(targetPeriod)?'Já existe. Vai reabrir o plano, os recorrentes e os registos guardados.':`Mês novo · ${s.base.length} definições do Modelo Base${recurringDue?` e ${recurringDue} ${recurringDue===1?'pagamento recorrente':'pagamentos recorrentes'}`:''}. ${store.periods.includes(previousPeriod(targetPeriod))?'Usa os saldos conhecidos das contas no mês anterior.':'Sem mês anterior, os saldos das contas ficam por indicar.'} As receitas entram como previstas.`}</p></>;
      })()}
      {modal.kind==='deleteMonth'&&(()=>{
        const activeCount=activeEvents(m).length;
        const initialCount=Object.values(m.initials).filter(v=>v!==null).length;
        const hasSensitiveHistory=activeCount>0||!!m.snapshot;
        return <>
          <p>Está prestes a eliminar definitivamente o mês <strong>{monthLabel(m.period)}</strong> ({m.period}).</p>
          <div className={hasSensitiveHistory?'warning':'preview'} data-testid="delete-month-summary">
            <p><strong>O que será removido deste mês:</strong></p>
            <ul>
              <li>{m.lines.length} {m.lines.length===1?'linha no plano':'linhas no plano'}</li>
              <li>{activeCount} {activeCount===1?'movimento financeiro ativo':'movimentos financeiros ativos'}</li>
              <li>{initialCount} {initialCount===1?'saldo inicial registado':'saldos iniciais registados'}</li>
              <li>{m.snapshot?`Plano inicial guardado em ${dateLabel(m.snapshot.date)}`:'Sem plano inicial guardado'}</li>
            </ul>
            <p>O Modelo Base, os pagamentos recorrentes, as contas, as poupanças e os outros meses não são afetados. Pode voltar a criar este mês mais tarde.</p>
          </div>
          {hasSensitiveHistory
            ?<label>Para confirmar, escreva exatamente <strong>{m.period}</strong>
              <input data-initial-focus name="confirmPeriod" autoComplete="off" value={value('confirmPeriod')} onChange={e=>set('confirmPeriod',e.target.value)} placeholder={m.period} required/>
            </label>
            :<label className="checkbox"><input type="checkbox" checked={value('confirmDelete')==='true'} onChange={e=>set('confirmDelete',e.target.checked?'true':'false')}/>Compreendo que {monthLabel(m.period)} será eliminado definitivamente</label>}
        </>;
      })()}
      {modal.kind==='deleteRecurring'&&(()=>{
        const target=s.recurring.find(r=>r.id===modal.id);
        return target&&<>
          <p>Eliminar definitivamente o pagamento recorrente <strong>{target.name}</strong> ({target.frequency==='monthly'?'Mensal':'Anual'} · {money(target.amount)})?</p>
          <p className="preview">Deixará de entrar automaticamente nos próximos meses. As linhas e movimentos já registados nos meses existentes mantêm-se preservados.</p>
        </>;
      })()}
      {['initial','reconcile'].includes(modal.kind)&&<>
        <p className="scope-label"><strong>{sourceName(modal.source!)}</strong></p>
        {amountField(savingsInitial?'Total que vê hoje no banco (€)':modal.kind==='initial'?'Saldo inicial deste mês (€)':'Saldo observado no banco (€)',!(savingsInitial&&modal.kind==='initial'))}
        {suggestedBalance&&<p className="preview">Sugestão editável · saldo calculado em {monthLabel(suggestedBalance.period)}: {money(suggestedBalance.amount)}. Confirme o total que vê hoje no banco.</p>}
        {savingsInitial&&<p className="preview">Indique todo o dinheiro disponível nesta poupança à data de hoje. {observedBalance===null?`Se deixar em branco, é usado ${money(defaultReserveInitial(s,m,modal.source!.slice(2)))}.`:`Saldo calculado: ${money(observedBalance)}.`}
          {observedBalance!==null&&enteredAmount!==null&&<> Diferença a registar: {money(sum([enteredAmount,-observedBalance]))}.</>}
        </p>}
        {modal.kind==='reconcile'&&<>{dateField}<label>Motivo da diferença<input name="note" aria-invalid={invalidField('NOTE')} aria-describedby={invalidField('NOTE')?'form-error':undefined} value={value('note')} onChange={e=>set('note',e.target.value)} placeholder="Ex.: diferença identificada na conferência" required/>{fieldError('NOTE')}</label>
          {!savingsInitial&&<p className="preview">Saldo calculado: {money(observedBalance)}. A diferença fica no histórico.</p>}
        </>}
        {modal.kind==='initial'&&!savingsInitial&&<p className="preview">Indique o saldo da conta à ordem, separado das poupanças.</p>}
      </>}
      {modal.kind==='payment'&&selectedLine&&<><p><strong>{selectedLine.name}</strong> · previsto {money(selectedLine.plan)} · falta {money(pending(m,selectedLine))}</p>{selectedLine.variable&&!modal.otherBank&&<label>Tipo de registo<select className="select" value={value('mode')} onChange={e=>{set('mode',e.target.value);set('amount',e.target.value==='total'?inputMoney(realized(m,selectedLine.id)):'' );}}><option value="purchase">Compra individual</option><option value="total">Total acumulado</option><option value="detail">Detalhar compra já incluída num total</option></select></label>}{selectedLine.variable&&value('mode')!=='total'&&<label>Nome da compra (opcional)<input value={value('description')} onChange={e=>set('description',e.target.value)} placeholder="Ex.: Continente ou Mercearia" maxLength={120}/></label>}{value('mode')==='detail'&&<><label>Ajuste que já inclui esta compra<Select options={activeEvents(m).filter(e=>e.lineId===selectedLine.id&&e.type==='total'&&e.amount>0&&totalUnallocated(m,e)>0).map(e=>({id:e.id,name:`${dateLabel(e.date)} · ${money(totalUnallocated(m,e))} por detalhar · ${Object.keys(e.deltas).map(sourceName).join(', ')}`}))} emptyLabel="Sem ajustes por detalhar" placeholder="Escolha o ajuste" aria-invalid={invalidField('DETAIL')} aria-describedby={invalidField('DETAIL')?'form-error':undefined} value={value('totalId')} onChange={e=>set('totalId',e.target.value)} required/>{fieldError('DETAIL')}</label><p className="preview">Use a mesma origem do ajuste. Este detalhe identifica uma compra já contabilizada e não aumenta o gasto nem volta a descontar dinheiro.</p></>}{amountField(value('mode')==='total'?'Total gasto até à data (€)':'Montante (€)')}<div className="form-two">{dateField}{sourceField(selectedLine.kind==='income'?'Banco onde recebe o dinheiro':modal.otherBank?'Banco de onde saiu o dinheiro':'Origem do dinheiro','source',expensePaymentSources)}</div>{selectedLine.kind==='expense'&&value('mode')!=='detail'&&<p className="tiny">Escolha a conta ou poupança que usou. No plano: {sourceName(plannedSource(selectedLine))}.</p>}{selectedLine.kind==='saving'&&<p className="preview">Destino: {sourceName(rid(selectedLine.reserveId!))}. Não conta como despesa.</p>}{selectedLine.kind==='investment'&&<p className="preview">A aplicação reduz o saldo da conta principal e fica no histórico. O valor da carteira não é acompanhado nesta aplicação.</p>}{value('mode')==='total'&&totalPreviewBox}{!selectedLine.variable&&value('mode')!=='detail'&&completionField}<p className="tiny">O estado e o saldo mudam após confirmar. Pode corrigir ou anular o registo no detalhe.</p></>}
      {expenseRemainder>0&&!shortage&&remainderReserves.length>0&&<div className="preview expense-remainder">
        <p>Sobraram <strong>{money(expenseRemainder)}</strong> do valor previsto.</p>
        <Choice label="Para que poupança quer mover a sobra?" name="remainderReserve"
          options={remainderReserves.map(reserve=>({id:reserve.id,name:`${reserveLabel(reserve)} · ${nameOf(reserve.accountId)}`}))}
          emptyLabel="Sem poupanças disponíveis" clearLabel="Não mover a sobra" value={value('remainderReserve')}
          onChange={id=>set('remainderReserve',id)}/>
        {value('remainderReserve')&&<p>Pode confirmar o reforço depois de guardar a despesa.</p>}
      </div>}
      {modal.kind==='payment'&&<>{reserveAfterField}{paymentShortfall}</>}
      {modal.kind==='line'&&<>
        {nameField}
        {modal.target&&<label>Tipo<select className="select" value={value('kind')} onChange={e=>{set('kind',e.target.value);set('reserve','');}}><option value="expense">Despesa</option><option value="income">Receita</option><option value="saving">Reforço de poupança</option><option value="investment">Investimento</option></select></label>}
        {value('kind')==='expense'&&<label>Tipo de despesa<select className="select" value={value('variable')||'false'} onChange={e=>set('variable',e.target.value)}>
          <option value="false">Despesa de valor definido</option><option value="true">Despesa com várias compras</option>
        </select><small>{value('variable')==='true'?'Registe cada compra ou atualize o total gasto, por exemplo em Comida.':'Pode registar um pagamento único ou pagar em prestações.'}</small></label>}
        {!modal.target&&!modal.id&&['expense','income'].includes(value('kind'))&&<label>Estado do registo<select className="select" value={value('when')||'pending'} onChange={e=>set('when',e.target.value)}>
          <option value="pending">{value('kind')==='income'?'Ainda espero receber':'Ainda por pagar'}</option>
          <option value="done">{value('kind')==='income'?'Já recebi':'Já paguei'}</option>
        </select></label>}
        {amountField(modal.target?'Montante habitual (€) · opcional':
          value('kind')==='expense'?(value('variable')==='true'?'Orçamento total da despesa (€)':'Valor total da despesa (€)'):
          immediate?'Montante recebido (€)':'Montante previsto (€)',
          !!immediate&&value('variable')!=='true',immediate&&value('variable')!=='true'?undefined:'Deixe em branco se ainda não sabe o valor.')}
        {immediate&&value('variable')==='true'&&<>
          <label>Montante da compra (€)<MoneyInput value={value('actual')} onValue={v=>set('actual',v)}
            aria-invalid={invalidField('ACTUAL')} aria-describedby={invalidField('ACTUAL')?'form-error':undefined} required/>{fieldError('ACTUAL')}</label>
          <label>Nome da compra (opcional)<input value={value('description')} onChange={e=>set('description',e.target.value)} maxLength={120}/></label>
        </>}
        {immediate&&dateField}{!immediate&&!modal.target&&plannedDateField}{accountField}
        {(value('kind')!=='income'||modal.target)&&categoryField}
        {(value('kind')==='saving'||value('kind')==='expense')&&reserveSelect}
        {reservePreview&&!reservePreview.report.known&&<p className="preview" role="status">O saldo de {reserveForm?reserveLabel(reserveForm):'esta poupança'} está por confirmar. Confirme o saldo em Poupanças para calcular reforços automáticos.</p>}
        {reservePreview&&reservePreview.report.known&&reservePreview.allocation&&reservePreview.allocation.extraNeeded>0&&<div className="warning" role="status" data-testid="reserve-shortfall-notice">
          <p>Saldo disponível em {reserveForm?reserveLabel(reserveForm):'poupança'}: <strong>{money(reservePreview.allocation.availableBefore)}</strong> · Coberto pela poupança: <strong>{money(reservePreview.allocation.covered)}</strong> · Reforço automático previsto: <strong>{money(reservePreview.allocation.extraNeeded)}</strong>.</p>
          <p>Apenas os {money(reservePreview.allocation.extraNeeded)} do reforço afetam a disponibilidade prevista das contas à ordem.</p>
          <Choice label="Conta que financia o reforço automático" name="reserveFundingAccountId"
            options={accounts.filter(a=>!a.restricted)} emptyLabel={noAccounts}
            value={value('reserveFundingAccountId')||(accounts.some(a=>a.id===reserveForm?.accountId&&!a.restricted)?reserveForm!.accountId:accounts.find(a=>!a.restricted)?.id??'')}
            onChange={id=>set('reserveFundingAccountId',id)}/>
        </div>}
        {reservePreview&&reservePreview.report.known&&reservePreview.allocation&&reservePreview.allocation.extraNeeded===0&&<p className="preview" role="status">Coberta integralmente por {reserveForm?reserveLabel(reserveForm):'poupança'} ({money(reservePreview.allocation.availableBefore)} disponíveis). Sem impacto adicional nas contas à ordem.</p>}
        {reserveAfterField}
        {paymentShortfall}
        {modal.id&&(!confirmRemoveLine
          ?<button type="button" className="text-button danger" onClick={()=>setConfirmRemoveLine(true)}>Remover do {modal.target==='base'?'Modelo Base':'plano atual'}</button>
          :<div ref={confirmRemoveRef} className="share-confirm inline-confirm" role="region" aria-label="Confirmar remoção">
            <p>{modal.target==='base'?'Remover esta definição do Modelo Base? Os meses já criados não são alterados.':'Remover este movimento do plano atual?'}</p>
            <div className="inline-confirm-actions">
              <button type="button" className="button danger" disabled={busy||uncertain||conflict} onClick={async()=>{try{await run({type:'removeLine',id:modal.id!,target:modal.target},modal.target?'Definição removida do Modelo Base.':'Movimento removido do plano atual.',modal.requestId,modal.revision);close();}catch(e){setConfirmRemoveLine(false);formFailure(e);}}}>Confirmar remoção</button>
              <button type="button" className="text-button" onClick={()=>setConfirmRemoveLine(false)}>Cancelar</button>
            </div>
          </div>)}
      </>}
      {modal.kind==='goal'&&<>
        {!modal.reserveId&&<><Choice label="Poupança" name="reserve" options={reserveChoices} emptyLabel="Sem poupanças disponíveis"
          initialFocus value={value('reserve')} invalid={invalidField('RESERVE')} describedBy={invalidField('RESERVE')?'form-error':undefined} error={fieldError('RESERVE')} onChange={id=>{
          const existing=savingGoals(m,id),goal=existing.length===1?existing[0]:undefined;
          set('reserve',id);set('goalId',goal?.id??'');
          set('amount',inputMoney(goal?.plan));set('account',goal?.accountId??s.reserves.find(r=>r.id===id)?.accountId??'');
          set('category',goal?.categoryId??'');set('dueDate',goal?.dueDate??'');
        }}/>
          <button type="button" className="text-button" onClick={()=>open('reserve')}>Criar poupança</button></>}
        {reserveForm&&<><p><strong>{reserveLabel(reserveForm)}</strong> · {nameOf(reserveForm.accountId)}</p>
          {goals.length>1&&goalSelect(goals,id=>{
            const goal=goals.find(l=>l.id===id);
            set('goalId',id);set('amount',inputMoney(goal?.plan));set('account',goal?.accountId??reserveForm.accountId);
            set('category',goal?.categoryId??'');set('dueDate',goal?.dueDate??'');
          })}
          {amountField('Quanto quer poupar este mês? (€)',!modal.optionalGoal,modal.optionalGoal?'Pode definir o objetivo mais tarde.':undefined)}
          {accountField}{categoryField}{plannedDateField}
          <p className="preview">O reforço está previsto para sair do banco que escolher. A poupança está em {nameOf(reserveForm.accountId)}.</p>
        </>}
      </>}
      {modal.kind==='save'&&reserveForm&&<>
        {modal.fromExpenseRemainder&&<p role="status">Despesa registada. Confirme o reforço quando o tiver efetuado no banco.</p>}
        <p><strong>{reserveLabel(reserveForm)}</strong> · Poupança em {nameOf(reserveForm.accountId)}</p>
        {!savingFromPlan&&<label>Tipo de reforço<select className="select" value={value('savingMode')} onChange={e=>{set('savingMode',e.target.value);set('amount',e.target.value==='goal'?inputMoney(goalRemaining):'');if(e.target.value==='goal'&&goalForSaving)set('source',aid(goalForSaving.accountId));}}>
          {openGoals.length>0&&<option value="goal">Poupar para o objetivo do mês</option>}
          <option value="extra">Reforço extra</option>
        </select></label>}
        {value('savingMode')==='goal'&&(!savingFromPlan&&openGoals.length>1?goalSelect(openGoals,id=>{
          const goal=openGoals.find(l=>l.id===id);
          set('goalId',id);set('amount',inputMoney(goal?pending(m,goal):null));if(goal)set('source',aid(goal.accountId));
        }):<p>Falta poupar {money(goalRemaining)} para o objetivo.</p>)}
        {!savingWithoutTransfer&&<>{sourceField('De que banco sai o dinheiro?','source',selectableBanks)}
          <p aria-live="polite">{value('source')?<>{sourceName(value('source'))} · {bankAvailable===null?'Saldo por indicar':`${money(bankAvailable)} disponíveis`}</>:'Escolha o banco que fez o débito.'}</p>
        </>}
        <div className="form-two">{amountField()}{dateField}</div>
        {savingFromPlan&&completionField}
        <div className="preview saving-preview">
          <h3>Efeitos do registo</h3>
          {savingWithoutTransfer?<p>O objetivo do mês fica concluído sem alteração aos saldos.</p>:<>
          {separateBank&&<p>Transferência própria de {sourceName(value('source'))} para {nameOf(reserveForm.accountId)}: {money(enteredAmount)}.</p>}
          <p>Reforço de {nameOf(reserveForm.accountId)} para {reserveLabel(reserveForm)}: {money(enteredAmount)}.</p>
          {savingAmount>0&&<p>{money(savingAmount)} para o objetivo do mês.</p>}
          {!savingFromPlan&&extraAmount!==null&&extraAmount>0&&<p>{money(extraAmount)} de reforço extra.</p>}
          <p>Registe aqui as operações que efetuou no banco. Se já registou a transferência, escolha o banco onde o dinheiro já se encontra.</p>
          </>}
        </div>
      </>}
      {modal.kind==='associateSaving'&&reserveForm&&<>
        <p><strong>{reserveLabel(reserveForm)}</strong> · {monthLabel(m.period)}</p>
        {goalSelect(openGoals,id=>{set('goalId',id);set('savingEvent','');set('amount','');})}
        <label>Reforço registado<Select options={associationOptions.map((e,index)=>({id:e.id,name:`${dateLabel(e.date)} · ${money(e.deltas[savingSource])} · ${money(freeSaving(m,e,reserveForm.id))} por associar · Registo ${index+1}`}))}
          emptyLabel="Sem reforços disponíveis" placeholder="Escolha o reforço" value={value('savingEvent')} onChange={e=>{
          const entry=associationOptions.find(event=>event.id===e.target.value);
          set('savingEvent',e.target.value);set('amount',entry&&goalForSaving?inputMoney(Math.min(freeSaving(m,entry,reserveForm.id),pending(m,goalForSaving)??0)):'');
        }} aria-invalid={invalidField('SAVING_EVENT')} aria-describedby={invalidField('SAVING_EVENT')?'form-error':undefined}/>
        {fieldError('SAVING_EVENT')}</label>
        {amountField('Montante a associar (€)')}
        <p className="preview">A associação atualiza o objetivo. O saldo do banco e o total acumulado da poupança mantêm-se.</p>
      </>}
      {modal.kind==='transfer'&&<><p>Operação entre contas próprias ou poupanças. Não cria receita nem despesa. Para transferir de uma poupança para outro banco, o sistema regista automaticamente a devolução e a transferência.</p>{sourceField()}{sourceField('Destino','destination')}{value('destination')&&<p className="preview">Destino do registo · <strong>{sourceName(value('destination'))}</strong></p>}{transferViaBank&&<div className="preview saving-preview"><h3>Efeitos do registo</h3><p>Devolução de {sourceName(value('source'))} para {sourceName(transferViaBank)}{enteredAmount!==null?`: ${money(enteredAmount)}`:''}.</p><p>Transferência própria de {sourceName(transferViaBank)} para {sourceName(value('destination'))}{enteredAmount!==null?`: ${money(enteredAmount)}`:''}.</p><p>O saldo de {sourceName(transferViaBank)} mantém-se após os dois passos.</p></div>}{amountField()}{dateField}</>}
      {modal.kind==='link'&&reminder&&<>
        <p><strong>{reminder.name}</strong> · {dateLabel(reminder.date)} · {money(reminder.amount)}</p>
        <label>Movimento existente<Select options={linkOptions.map(l=>({id:l.id,name:`${l.name} · ${nameOf(l.accountId)} · ${money(l.plan)}`}))}
          emptyLabel="Sem despesas para associar" placeholder="Escolha uma despesa"
          data-initial-focus value={value('lineId')} onChange={e=>set('lineId',e.target.value)} required/></label>
        {linkTarget&&<p className="preview"><strong>{linkTarget.name}</strong><br/>{nameOf(linkTarget.accountId)} · {money(linkTarget.plan)} previstos</p>}
        <p>A associação usa a despesa selecionada. O plano e os saldos mantêm os mesmos valores.</p>
      </>}
      {modal.kind==='recurring'&&<>{nameField}<div className="form-two">{dateField}<label>Periodicidade<select className="select" value={value('frequency')} onChange={e=>set('frequency',e.target.value)}><option value="monthly">Mensal</option><option value="annual">Anual</option></select></label></div>
        {amountField('Montante previsto (€) · opcional',false)}{accountField}{reserveSelect}
        <label className="checkbox"><input type="checkbox" checked={value('active')==='true'} onChange={e=>set('active',e.target.checked?'true':'false')}/>Ativo · entrar automaticamente no plano do mês devido</label>
        <div className="advance-reminder-fields">
          <label>Lembrete no painel (opcional)<input value={value('reminderText')} onChange={e=>set('reminderText',e.target.value)} placeholder="Ex.: Renegociar seguro auto" maxLength={200}/></label>
          {value('reminderText').trim()&&<label>Dias de antecedência<input type="number" min={0} max={365} step={1} value={value('reminderDays')} onChange={e=>set('reminderDays',e.target.value)} required aria-invalid={invalidField('REMINDER')} aria-describedby={invalidField('REMINDER')?'form-error':undefined}/>{fieldError('REMINDER')}</label>}
        </div>
        <p className="preview">O montante em branco fica por indicar. Se escolher uma poupança, a conta é preenchida automaticamente.</p>
      </>}
      {modal.kind==='reserve'&&<>
        <label>Nome da poupança<input autoFocus value={value('name')} onChange={e=>set('name',e.target.value)} aria-invalid={invalidField('NAME')} aria-describedby={invalidField('NAME')?'form-error':undefined} required/>{fieldError('NAME')}</label>
        {accountField}
        {reserveBankMigration?<div className="warning" data-testid="reserve-bank-migration-preview">
          <p><strong>Migração de banco:</strong> {nameOf(reserveBankMigration.reserve.accountId)} → {nameOf(reserveBankMigration.newAccountId)}.</p>
          <p>{reserveBankMigration.refs.lines||reserveBankMigration.refs.events||reserveBankMigration.refs.baseLines||reserveBankMigration.refs.recurring||reserveBankMigration.refs.occurrences
            ?`Vão ser atualizados: ${reserveBankMigration.refs.lines} ${reserveBankMigration.refs.lines===1?'linha mensal':'linhas mensais'}, ${reserveBankMigration.refs.events} ${reserveBankMigration.refs.events===1?'movimento e efeitos':'movimentos e efeitos'}, ${reserveBankMigration.refs.baseLines} ${reserveBankMigration.refs.baseLines===1?'definição no Modelo Base':'definições no Modelo Base'}, ${reserveBankMigration.refs.recurring} ${reserveBankMigration.refs.recurring===1?'recorrente':'recorrentes'} e ${reserveBankMigration.refs.occurrences} ${reserveBankMigration.refs.occurrences===1?'lembrete':'lembretes'} em ${reserveBankMigration.refs.months.length} ${reserveBankMigration.refs.months.length===1?'mês':'meses'}.`
            :'Ainda não há linhas nem movimentos associados a esta poupança.'}</p>
          {reserveBankMigration.refs.snapshots>0&&<p>Os {reserveBankMigration.refs.snapshots} {reserveBankMigration.refs.snapshots===1?'plano inicial guardado mantém-se intacto':'planos iniciais guardados mantêm-se intactos'}.</p>}
        </div>:!modal.id&&<p className="preview">Depois pode indicar o total acumulado e definir quanto quer poupar neste mês.</p>}
      </>}
      {modal.kind==='deleteReserve'&&(()=>{
        const target=s.reserves.find(r=>r.id===modal.id);
        const refs=modal.id?reserveReferences(s,modal.id):null;
        const deletable=!!modal.id&&canDeleteReserve(s,modal.id);
        return target&&refs&&<>
          {deletable
            ?<p>Eliminar definitivamente a poupança <strong>{target.name}</strong> ({nameOf(target.accountId)})? Para voltar a usá-la, terá de criar uma poupança nova.</p>
            :<div className="warning" data-testid="reserve-delete-blocked">
              <p>Não é possível eliminar <strong>{target.name}</strong> porque já tem registos ou referências que garantem a integridade dos saldos e do histórico:</p>
              <ul>
                {refs.initials>0&&<li>{refs.initials} {refs.initials===1?'mês com saldo inicial confirmado':'meses com saldo inicial confirmado'}</li>}
                {refs.events>0&&<li>{refs.events} {refs.events===1?'movimento registado':'movimentos registados'}</li>}
                {refs.lines>0&&<li>{refs.lines} {refs.lines===1?'linha no plano mensal':'linhas no plano mensal'} (incluindo despesas ou reforços)</li>}
                {refs.baseLines>0&&<li>{refs.baseLines} {refs.baseLines===1?'definição no Modelo Base':'definições no Modelo Base'}</li>}
                {refs.recurring>0&&<li>{refs.recurring} {refs.recurring===1?'pagamento recorrente':'pagamentos recorrentes'}</li>}
                {refs.occurrences>0&&<li>{refs.occurrences} {refs.occurrences===1?'lembrete nos meses':'lembretes nos meses'}</li>}
                {refs.snapshots>0&&<li>{refs.snapshots} {refs.snapshots===1?'plano inicial guardado':'planos iniciais guardados'}</li>}
              </ul>
              {refs.months.length>0&&<p>Meses afetados: {refs.months.map(monthLabel).join(', ')}.</p>}
            </div>}
        </>;
      })()}
      {modal.kind==='category'&&nameField}
      {modal.kind==='account'&&<>{nameField}<div className="color-picker-group" role="group" aria-labelledby="account-color-label">
        <span id="account-color-label" className="color-picker-label">Cor de identificação</span>
        <div className="color-swatches">
          {(accountColorPalette.some(item=>item.hex.toLowerCase()===value('color').toLowerCase())||!isReadableAccountColor(value('color'))
            ?accountColorPalette
            :[{hex:value('color'),name:'Cor atual'},...accountColorPalette]
          ).map(item=>{
            const selected=value('color').toLowerCase()===item.hex.toLowerCase();
            return <button key={item.hex} type="button" className="color-swatch" style={{backgroundColor:item.hex}} aria-label={item.name} title={item.name} aria-pressed={selected} onClick={()=>set('color',item.hex)}>{selected&&<Icon name="check" size={16}/>}</button>;
          })}
        </div>
        {fieldError('COLOR')}
      </div></>}
      {error&&!fieldCode&&<div id="form-error" role="alert" className="form-error"><p>{error}</p>

      </div>}
    </fieldset></div><div className="dialog-footer">{modal.kind==='deleteReserve'&&!canDeleteReserve(s,modal.id!)?<button type="button" className="button" disabled={busy} onClick={close}>Fechar</button>:<><button type="button" className="button" disabled={busy} onClick={close}>{modal.optionalGoal?'Agora não':'Cancelar'}</button><button className={`button ${modal.kind==='deleteAccount'||modal.kind==='deleteReserve'||modal.kind==='deleteRecurring'||modal.kind==='deleteMonth'?'danger':'primary'}`} type="submit" disabled={writeBlocked||conflict||store.outdated||(modal.kind==='link'&&!linkTarget)||(modal.kind==='deleteMonth'&&((activeEvents(m).length>0||!!m.snapshot)?value('confirmPeriod').trim()!==m.period:value('confirmDelete')!=='true'))}>{modal.kind==='deleteMonth'?'Apagar mês definitivamente':modal.kind==='deleteAccount'||modal.kind==='deleteReserve'||modal.kind==='deleteRecurring'?'Eliminar definitivamente':modal.kind==='month'?'Abrir mês':missingBalances.length?'Confirmar saldos e registo':modal.kind==='payment'?'Confirmar registo':'Confirmar'}</button></>}</div></form>}</Dialog>}
  </div>;

  function history(source?:string,lineId?:string,accountHistory=false) {
    return <MovementHistory key={lineId??source} owner={store.historyHeaders['X-Account']} space={store.spaceId} month={m} categories={s.categories} source={source} lineId={lineId}
      focusedEvent={modal?.eventId} sourceName={sourceName} disabled={busy||uncertain||conflict||!store.inboxReady} readOnly={readOnly} accountHistory={accountHistory}
      onVoid={(id,message)=>{
        if(accountHistory){setNotice('');setError('');}
        return safe({type:'void',id},message);
      }} onCorrect={openCorrection}/>;
  }
}
