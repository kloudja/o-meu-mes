import { expect, it } from 'vitest';
import { examples } from '../fixtures';
import { balance, budgetRemainder, dueDate, missingMonthDefinitions, transact } from '../../src/modules/finance/domain/engine';
import { knownBankAvailability } from '../../src/modules/finance/domain/funding';

it.each([
  ['2026-01-29','2027-02','2027-02-28'],
  ['2026-01-30','2028-02','2028-02-29'],
  ['2026-01-31','2027-04','2027-04-30'],
  ['2026-01-31','2027-05','2027-05-31'],
])('ajusta a referência mensal %s em %s', (date,period,expected)=>{
  expect(dueDate({...examples().recurring[0],date},period)).toBe(expected);
});

it('fixa o mês e a data dos recorrentes, impede segunda associação e entra automaticamente em meses novos',()=>{
  const original=examples();
  const period=original.selected;
  const linked=transact(original,{type:'occurrence',id:`car-annual:${period}`,mode:'link',lineId:'insurance'},'link');
  expect(()=>transact(linked,{type:'occurrence',id:`prime:${period}`,mode:'link',lineId:'insurance'},'second')).toThrow('ainda não esteja associada');
  const captured=transact(linked,{type:'snapshot',date:'2026-11-03'},'capture');
  const revised=transact(captured,{type:'recurring',definition:{...original.recurring[2],name:'Seguro revisto',date:'2026-11-29',amount:null}},'revise');
  const future=transact(revised,{type:'month',period:'2027-11'},'open');
  expect(future.months[period]).toEqual(captured.months[period]);
  expect(future.months[period].snapshot?.reminderDates).toEqual({insurance:'2026-11-20'});
  expect(future.months['2027-11'].occurrences.find(o=>o.definitionId==='car-annual')).toMatchObject({date:'2027-11-29',amount:null,state:'linked',lineId:'occ:car-annual:2027-11'});
  expect(future.months['2027-11'].lines.find(l=>l.id==='occ:car-annual:2027-11')).toMatchObject({name:'Seguro revisto',plan:null,dueDate:'2027-11-29'});
  expect(future.recurring[2].date).toBe('2026-11-29');
});

it('adiciona um recorrente ativo sem montante nem conta diretamente ao mês aberto e aos novos meses sem presumir zero',()=>{
  const original=examples();
  const definition={id:'unknown',name:'Serviço fictício',date:'2026-11-30',frequency:'monthly' as const,active:true,amount:null,accountId:''};
  const defined=transact(original,{type:'recurring',definition},'define');
  expect(defined.months['2026-11'].lines.find(l=>l.id==='occ:unknown:2026-11')).toMatchObject({plan:null,accountId:'',dueDate:'2026-11-30'});
  expect(defined.months['2026-11'].occurrences.find(o=>o.id==='unknown:2026-11')).toMatchObject({state:'linked',lineId:'occ:unknown:2026-11'});
  const withReserve=transact(defined,{type:'recurring',definition:{...definition,id:'reserve-only',reserveId:'car'}},'with-reserve');
  expect(withReserve.recurring.at(-1)?.accountId).toBe('moey-r');
  const december=transact(withReserve,{type:'month',period:'2026-12'},'open');
  const month=december.months['2026-12'];
  expect(month.lines.find(l=>l.id==='occ:unknown:2026-12')).toMatchObject({plan:null,accountId:'',dueDate:'2026-12-30'});
  expect(month.events).toEqual([]);
  expect(knownBankAvailability(december,month)).toMatchObject({amount:null,partial:false});
});

it('nova definição do Modelo Base entra no mês aberto; edição só afeta próximos meses; syncMonthPlan carrega em falta sem duplicar',()=>{
  let state=examples();
  state=transact(state,{type:'month',period:'2027-01'},'open-jan');
  const decBefore=structuredClone(state.months['2026-11']);
  const newBase={id:'internet',name:'Fibra',kind:'expense' as const,plan:3500,accountId:'act-r',categoryId:'cat-comunicacoes'};
  state=transact(state,{type:'line',target:'base',line:newBase},'add-base');
  expect(state.months['2027-01'].lines.find(l=>l.id==='internet')).toMatchObject({name:'Fibra',plan:3500});
  expect(state.months['2026-11']).toEqual(decBefore);
  state=transact(state,{type:'line',target:'base',line:{...newBase,plan:4200}},'edit-base');
  expect(state.months['2027-01'].lines.find(l=>l.id==='internet')?.plan).toBe(3500);

  // Simular mês criado antes de existir Modelo Base/Recorrentes
  state.months['2027-01'].lines=[];
  state.months['2027-01'].occurrences=[];
  const missing=missingMonthDefinitions(state,state.months['2027-01']);
  expect(missing.base.length).toBe(state.base.length);
  expect(missing.recurring.map(r=>r.id)).toEqual(['google']);
  state=transact(state,{type:'syncMonthPlan'},'sync-1');
  expect(state.months['2027-01'].lines.some(l=>l.id==='internet')).toBe(true);
  expect(state.months['2027-01'].lines.some(l=>l.id==='occ:google:2027-01')).toBe(true);
  const countAfterSync=state.months['2027-01'].lines.length;
  // Remover uma linha e voltar a sincronizar não a recria nem duplica existentes
  state=transact(state,{type:'removeLine',id:'internet'},'rem-internet');
  state=transact(state,{type:'syncMonthPlan'},'sync-2');
  expect(state.months['2027-01'].lines).toHaveLength(countAfterSync-1);
});

it('elimina pagamentos recorrentes e qualquer mês permitindo recriar o mesmo período limpo',()=>{
  let state=examples();
  // Eliminar recorrente com ocorrência aberta em 2026-11 dispensa-a e impede futuras gerações
  state=transact(state,{type:'deleteRecurring',id:'google'},'del-rec');
  expect(state.recurring.some(r=>r.id==='google')).toBe(false);
  expect(state.months['2026-11'].occurrences.find(o=>o.definitionId==='google')?.state).toBe('dismissed');

  // Criar 2026-12, guardar snapshot e eliminar 2026-12
  state=transact(state,{type:'month',period:'2026-12'},'open-12');
  expect(state.months['2026-12'].occurrences.some(o=>o.definitionId==='google')).toBe(false);
  state=transact(state,{type:'snapshot',date:'2026-12-01'},'snap-12');
  state=transact(state,{type:'deleteMonth',period:'2026-12'},'del-12');
  expect(state.months['2026-12']).toBeUndefined();
  expect(state.selected).toBe('2026-11');

  // Eliminar também o último mês deixa selected vazio
  state=transact(state,{type:'deleteMonth',period:'2026-11'},'del-11');
  expect(state.selected).toBe('');
  expect(Object.keys(state.months)).toEqual([]);

  // Recriar 2026-12 limpo funciona sem conflito
  state=transact(state,{type:'month',period:'2026-12'},'reopen-12');
  expect(state.selected).toBe('2026-12');
  expect(state.months['2026-12'].snapshot).toBeUndefined();
  expect(state.months['2026-12'].lines.length).toBe(state.base.length);
});

it('separa sobra líquida da disponibilidade bancária e assinala valores por indicar',()=>{
  let state=examples();
  const month=()=>state.months[state.selected];
  expect(knownBankAvailability(state,month())).toMatchObject({amount:173500,partial:true});
  // The missing bank account has a commitment of €100. The other accounts
  // still have exactly €1,735 net, rather than a subtotal reduced by €100.
  month().lines.push({...month().lines[0],id:'bank-expense',accountId:'bank',plan:10000});
  expect(knownBankAvailability(state,month())).toMatchObject({amount:173500,partial:true});
  for(const [lineId,amount,source] of [['food',22000,'a:act-r'],['mimos',6500,'a:act-s']] as const){
    state=transact(state,{type:'execute',lineId,amount,source,date:'2026-11-04',complete:false},lineId);
  }
  expect(budgetRemainder(month())).toBe(4500);
  expect(knownBankAvailability(state,month())).toMatchObject({amount:170000,partial:true});
  expect(balance(month(),'r:em')).toBe(30000);
  month().lines.find(l=>l.id==='other')!.plan=null;
  expect(budgetRemainder(month())).toBeNull();
  // With ActivoBank A also excluded, the four other known forecasts total €1,235.
  expect(knownBankAvailability(state,month())).toMatchObject({amount:123500,partial:true,knownCount:4});
});
