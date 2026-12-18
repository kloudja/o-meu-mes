import { expect, it } from 'vitest';
import { accountFunding } from '../../src/modules/finance/domain/funding';
import { balance, newMonth, realized, reserveUse, transact } from '../../src/modules/finance/domain/engine';
import type { State } from '../../src/modules/finance/domain/model';
function setup(){
  const s:State={selected:'2026-11',requests:{},accounts:[{id:'a',name:'Conta A',color:'#123456',restricted:false},{id:'b',name:'Conta B',color:'#abcdef',restricted:false}],categories:[],reserves:[{id:'r',name:'Reserva',accountId:'a'}],recurring:[],base:[],months:{}};
  s.months[s.selected]=newMonth(s,s.selected);
  const m=s.months[s.selected];m.initials={'a:a':10000,'a:b':50000,'r:r':100000};
  m.lines=[{id:'expense',name:'Despesa',kind:'expense',plan:15000,accountId:'a',categoryId:''},{id:'saving',name:'Reforço',kind:'saving',plan:5000,accountId:'a',categoryId:'',reserveId:'r'},{id:'reserved',name:'Paga pela reserva',kind:'expense',plan:4000,accountId:'a',categoryId:'',reserveId:'r'},{id:'income',name:'Receita por receber',kind:'income',plan:90000,accountId:'a',categoryId:''}];
  return s;
}
const report=(s:State)=>accountFunding(s,s.months[s.selected]);
it('despesas 150 + reforço 50 − saldo 100 = transferir 100; outra conta com saldo não compensa',()=>{
  const s=setup(),before=structuredClone(s),r=report(s);expect(r.accounts[0]).toMatchObject({expenses:15000,savings:5000,required:20000,current:10000,transfer:10000});expect(r.accounts[1].transfer).toBe(0);expect(r.total).toBe(10000);expect(s).toEqual(before);
});
it('exclui receitas futuras e despesa de 40 financiada pela reserva já constituída',()=>{
  const s=setup();expect(report(s).accounts[0].required).toBe(20000);expect(report(s).reserves).toEqual([]);
  s.months[s.selected].initials['r:r']=0;const r=report(s);expect(r.accounts[0].transfer).toBe(10000);expect(r.reserves).toMatchObject([{reserve:{id:'r'},current:0,required:4000,missing:4000}]);
});
it('pagamento parcial reduz saldo e pendente sem alterar a necessidade; receber dinheiro reduz a falta',()=>{
  let s=transact(setup(),{type:'execute',lineId:'expense',amount:4000,source:'a:a',complete:false,date:'2026-11-02'},'pay');expect(report(s).accounts[0]).toMatchObject({expenses:11000,current:6000,transfer:10000});
  s=transact(s,{type:'execute',lineId:'income',amount:2500,source:'a:a',complete:false,date:'2026-11-02'},'income');expect(report(s).accounts[0].transfer).toBe(7500);
});
it('transferência recebida atualiza o cálculo e anular restaura a indicação',()=>{
  let s=transact(setup(),{type:'transfer',source:'a:b',destination:'a:a',amount:10000,date:'2026-11-02'},'transfer');expect(report(s).accounts[0].transfer).toBe(0);s=transact(s,{type:'void',id:'transfer'},'void');expect(report(s).accounts[0].transfer).toBe(10000);
});
it('saldos e planos desconhecidos não são tratados como zero; linhas concluídas não exigem a diferença',()=>{
  const s=setup(),m=s.months[s.selected];m.initials['a:a']=null;expect(report(s).accounts[0].transfer).toBeNull();expect(report(s).total).toBeNull();
  m.initials['a:a']=10000;m.lines[0].plan=null;expect(report(s).accounts[0].expenses).toBeNull();
  const next=transact(s,{type:'execute',lineId:'expense',amount:2000,source:'a:a',complete:true,date:'2026-11-02'},'complete');expect(report(next).accounts[0]).toMatchObject({expenses:0,savings:5000,current:8000,transfer:0});
});
it('despesas sem conta deixam total por apurar, sem serem atribuídas a outra conta',()=>{
  const s=setup();s.months[s.selected].lines[0].accountId='';const r=report(s);expect(r.unassigned.map(l=>l.id)).toEqual(['expense']);expect(r.total).toBeNull();expect(r.accounts[0].expenses).toBe(0);
});
it('arquivo não oculta compromissos antigos e origem restrita não financia outras contas',()=>{
  const s=setup();s.accounts[0].archived=true;s.accounts[1].restricted=true;const r=report(s);expect(r.accounts).toHaveLength(1);expect(r.accounts[0].transfer).toBe(10000);
});
it('mês novo usa o saldo da conta do mês anterior; cêntimos são exatos e a falta nunca é negativa',()=>{
  const s=setup();s.months[s.selected].lines[0].plan=5001;s.months[s.selected].initials['a:a']=10000;expect(report(s).accounts[0].transfer).toBe(1);
  s.months[s.selected].initials['a:a']=20000;expect(report(s).accounts[0].transfer).toBe(0);
  s.selected='2026-12';s.months[s.selected]=newMonth(s,s.selected);expect(report(s).accounts[0]).toMatchObject({current:20000,transfer:0});expect(report(s).total).toBe(0);
});

it('sugere origem, destino e montante usando só o excedente depois dos compromissos da origem',()=>{
  const s=setup(),m=s.months[s.selected];
  m.lines.push({id:'own-b',name:'Compromisso da origem',kind:'expense',plan:45000,accountId:'b',categoryId:''});
  const before=structuredClone(s),r=report(s);
  expect(r.suggestions.map(x=>[x.source.id,x.destination.id,x.amount])).toEqual([['b','a',5000]]);
  expect(r.suggested).toBe(5000);expect(r.uncovered).toBe(5000);expect(r.remaining.find(x=>x.account.id==='a')?.amount).toBe(5000);expect(s).toEqual(before);
});
it('reparte várias origens e destinos sem reutilizar o mesmo excedente e mostra a parte não coberta',()=>{
  const s=setup(),m=s.months[s.selected];
  s.accounts.push({id:'c',name:'Conta C',color:'#123456',restricted:false},{id:'d',name:'Conta D',color:'#123456',restricted:false});
  m.initials['a:b']=12000;m.initials['a:c']=3000;m.initials['a:d']=0;
  m.lines.push({id:'d-expense',name:'Despesa D',kind:'expense',plan:8000,accountId:'d',categoryId:''});
  const r=report(s);expect(r.suggestions.map(x=>[x.source.id,x.destination.id,x.amount])).toEqual([['b','a',10000],['c','d',3000],['b','d',2000]]);expect(r.suggested).toBe(15000);expect(r.uncovered).toBe(3000);
  const action={type:'recordSuggestedTransfers',period:s.selected,date:'2026-11-03',routes:[
    {source:'a:b',destination:'a:a',amount:10000},{source:'a:c',destination:'a:d',amount:3000},{source:'a:b',destination:'a:d',amount:2000}
  ]} as const satisfies import('../../src/modules/finance/domain/engine').Action;
  expect(()=>transact(s,{...action,routes:action.routes.slice(0,2)},'partial')).toThrow('sugeridas mudaram');
  expect(()=>transact(s,{...action,period:'2026-12'},'wrong-month')).toThrow('sugeridas mudaram');
  const next=transact(s,action,'batch');
  expect(next.months[next.selected].events.map(event=>event.deltas)).toEqual([
    {'a:b':-10000,'a:a':10000},{'a:c':-3000,'a:d':3000},{'a:b':-2000,'a:d':2000}
  ]);
  expect(transact(next,action,'batch')).toBe(next);
  expect(m.events).toEqual([]);
  expect(report(next).suggestions).toEqual([]);expect(report(next).uncovered).toBe(3000);
});

it('dá prioridade à conta planeada quando a compra noutra conta cria uma falta',()=>{
  const s=setup(),m=s.months[s.selected];
  s.accounts.push({id:'c',name:'Conta C',color:'#123456',restricted:false});
  m.initials['a:c']=20000;
  m.lines.push({id:'food',name:'Comida',kind:'expense',plan:10000,accountId:'c',categoryId:'',variable:true});
  const next=transact(s,{type:'execute',lineId:'food',amount:3000,source:'a:a',complete:false,date:'2026-11-04'},'purchase');
  const month=next.months[next.selected];
  expect(balance(month,'a:a')).toBe(7000);
  expect(balance(month,'a:c')).toBe(20000);
  expect(realized(month,'food')).toBe(3000);
  expect(report(next).reimbursements[0].suggested).toBe(3000);
  expect(report(next).suggestions.map(x=>[x.source.id,x.destination.id,x.amount])).toEqual([['c','a',13000]]);
  const undo=transact(next,{type:'void',id:'purchase'},'undo');
  expect(report(undo).suggestions.map(x=>[x.source.id,x.destination.id,x.amount])).toEqual([['b','a',10000]]);
});
it('cobre a falta numa só transferência quando há uma conta com excedente suficiente',()=>{
  const s=setup(),m=s.months[s.selected];
  s.accounts.push({id:'c',name:'Conta C',color:'#123456',restricted:false});
  m.initials['a:b']=10;
  m.initials['a:c']=20000;
  const result=report(s);
  expect(result.suggestions.map(({source,destination,amount})=>[source.id,destination.id,amount])).toEqual([['c','a',10000]]);
  expect(result.uncovered).toBe(0);
});
it('sugere repor uma compra mesmo sem falta na conta usada e protege os compromissos da conta prevista',()=>{
  const s=setup(),m=s.months[s.selected];
  m.initials['a:a']=19000;
  m.lines[0].variable=true;
  const purchase=transact(s,{type:'execute',lineId:'expense',amount:3000,source:'a:b',complete:false,date:'2026-11-04'},'purchase');
  expect(report(purchase).total).toBe(0);
  expect(report(purchase).reimbursements).toMatchObject([{source:{id:'a'},destination:{id:'b'},amount:3000,suggested:2000}]);
  expect(report(purchase).suggested).toBe(2000);
  const next=transact(purchase,{type:'recordSuggestedTransfers',period:s.selected,date:'2026-11-05',
    routes:[{source:'a:a',destination:'a:b',amount:2000}]},'batch');
  expect(report(next).reimbursements).toMatchObject([{amount:1000,suggested:0}]);
  expect(report(next).suggestions).toEqual([]);
  expect(balance(next.months[s.selected],'a:a')).toBe(17000);
});

it('compensa pagamentos em direções opostas e reapura o acerto após anular a transferência',()=>{
  const s=setup(),m=s.months[s.selected];
  m.initials['a:a']=50000;
  m.lines.push({id:'food',name:'Comida',kind:'expense',plan:10000,accountId:'b',categoryId:'',variable:true});
  const first=transact(s,{type:'execute',lineId:'expense',amount:3000,source:'a:b',complete:false,date:'2026-11-04'},'one');
  const second=transact(first,{type:'execute',lineId:'food',amount:2000,source:'a:a',complete:false,date:'2026-11-04'},'two');
  expect(report(second).reimbursements).toMatchObject([{source:{id:'a'},destination:{id:'b'},amount:1000,suggested:1000}]);
  const paid=transact(second,{type:'transfer',source:'a:a',destination:'a:b',amount:1000,date:'2026-11-05'},'paid');
  expect(report(paid).reimbursements).toEqual([]);
  expect(report(transact(paid,{type:'void',id:'paid'},'undo')).suggested).toBe(1000);

  // A transfer may also cover other commitments without recreating the offset.
  const third=transact(second,{type:'line',line:{id:'extra',name:'Despesa prevista',kind:'expense',plan:44000,
    accountId:'b',categoryId:''}},'extra');
  expect(report(third).suggested).toBe(5000);
  const combined=transact(third,{type:'transfer',source:'a:a',destination:'a:b',amount:5000,date:'2026-11-05'},'combined');
  expect(report(combined).reimbursements).toEqual([]);
});
it('origem desconhecida, arquivada ou restrita não financia sugestões; reservas e receitas futuras não são usadas',()=>{
  const s=setup(),m=s.months[s.selected];m.initials['a:b']=null;expect(report(s).suggestions).toEqual([]);
  m.initials['a:b']=50000;m.lines.push({id:'unknown-b',name:'Sem previsão',kind:'expense',plan:null,accountId:'b',categoryId:''});expect(report(s).suggestions).toEqual([]);
  m.lines.pop();s.accounts[1].archived=true;expect(report(s).suggestions).toEqual([]);
  s.accounts[1].archived=false;s.accounts[1].restricted=true;expect(report(s).suggestions).toEqual([]);
  expect(report(s).remaining[0].amount).toBe(10000);
});
it('compromisso sem conta impede gastar excedente que pode pertencer a esse compromisso',()=>{
  const s=setup();s.months[s.selected].lines.push({id:'unassigned',name:'Conta em falta',kind:'expense',plan:10000,accountId:'',categoryId:''});const r=report(s);expect(r.suggestions).toEqual([]);expect(r.total).toBeNull();expect(r.uncovered).toBeNull();
});
it('uma transferência completa elimina a sugestão e a anulação volta a propô-la',()=>{
  let s=setup();expect(report(s).suggestions.map(x=>[x.source.id,x.destination.id,x.amount])).toEqual([['b','a',10000]]);
  s=transact(s,{type:'transfer',source:'a:b',destination:'a:a',amount:10000,date:'2026-11-03'},'full');expect(report(s).suggestions).toEqual([]);
  s=transact(s,{type:'void',id:'full'},'undo-full');expect(report(s).suggestions[0].amount).toBe(10000);
});

it('despesa parcelada prevista numa poupança e paga por outro banco sugere reposição sem usar poupanças para faltas gerais',()=>{
  const s:State={selected:'2026-11',requests:{},accounts:[
    {id:'moey-s',name:'Moey Susana',color:'#6eaaa6',restricted:false},
    {id:'san',name:'Santander',color:'#c79586',restricted:false},
    {id:'act-r',name:'ActivoBank A',color:'#7a9c8c',restricted:false},
  ],categories:[{id:'cat-mob',name:'Mobilidade'}],reserves:[
    {id:'gas',name:'Gasolina',accountId:'moey-s'},
  ],recurring:[],base:[],months:{}};
  s.months[s.selected]=newMonth(s,s.selected);
  const m=s.months[s.selected];
  m.initials={'a:moey-s':0,'a:san':10000,'a:act-r':50000,'r:gas':12000};
  m.lines=[
    {id:'gasolina',name:'Gasolina',kind:'expense',plan:10000,accountId:'moey-s',categoryId:'cat-mob',reserveId:'gas'},
    {id:'san-own',name:'Seguro',kind:'expense',plan:11000,accountId:'san',categoryId:''},
  ];
  const paid=transact(s,{type:'execute',lineId:'gasolina',amount:4000,source:'a:san',complete:false,date:'2026-11-04'},'gas-1');
  // r:gas: current 120, remaining obligation 60 -> surplus 60 (covers 40 reimbursement; 20 extra stays in reserve and NEVER covers san's own 10 shortage).
  const r=report(paid);
  expect(r.reimbursements).toMatchObject([{source:{id:'gas',source:'r:gas',kind:'reserve'},destination:{id:'san'},amount:4000,suggested:4000}]);
  expect(r.suggestions.map(x=>[x.source.source,x.destination.id,x.amount])).toEqual([
    ['r:gas','san',4000],
    ['a:act-r','san',1000],
  ]);
  expect(r.suggested).toBe(5000);
  expect(r.uncovered).toBe(0);

  const batch=transact(paid,{type:'recordSuggestedTransfers',period:'2026-11',date:'2026-11-05',routes:[
    {source:'r:gas',destination:'a:san',amount:4000},
    {source:'a:act-r',destination:'a:san',amount:1000},
  ]},'batch-reserve');
  const monthAfter=batch.months[batch.selected];
  expect(balance(monthAfter,'r:gas')).toBe(8000);
  expect(balance(monthAfter,'a:moey-s')).toBe(0);
  expect(balance(monthAfter,'a:san')).toBe(11000);
  expect(balance(monthAfter,'a:act-r')).toBe(49000);
  expect(report(batch).reimbursements).toEqual([]);
  expect(report(batch).suggestions).toEqual([]);
  expect(reserveUse(monthAfter,'gas')).toEqual({spent:4000,withdrawn:4000});

  const transferId=monthAfter.events.find(e=>e.transferLink?.withdrawalId)?.id!;
  const undone=transact(batch,{type:'void',id:transferId},'void-reimbursement');
  expect(reserveUse(undone.months[undone.selected],'gas')).toEqual({spent:0,withdrawn:0});
  expect(report(undone).reimbursements).toMatchObject([{source:{source:'r:gas'},amount:4000,suggested:4000}]);
});

it('protege banco intermédio por apurar, não gera reposição em repartição explícita e suporta pagamento pelo próprio banco da poupança',()=>{
  const s=setup(),m=s.months[s.selected];
  m.initials['a:a']=null;
  const paid=transact(s,{type:'execute',lineId:'reserved',amount:1500,source:'a:b',complete:false,date:'2026-11-04'},'paid-b');
  expect(report(paid).reimbursements).toMatchObject([{source:{source:'r:r'},destination:{id:'b'},amount:1500,suggested:0}]);
  expect(report(paid).suggestions).toEqual([]);

  // Own bank paid for the reserve expense -> 1-step suggestion r:r -> a:a
  const s2=setup();
  const paidByOwn=transact(s2,{type:'execute',lineId:'reserved',amount:1500,source:'a:a',complete:false,date:'2026-11-04'},'paid-own');
  expect(report(paidByOwn).reimbursements).toMatchObject([{source:{source:'r:r'},destination:{id:'a'},amount:1500,suggested:1500}]);
  const settled=transact(paidByOwn,{type:'transfer',source:'r:r',destination:'a:a',amount:1500,date:'2026-11-05'},'own-repay');
  expect(reserveUse(settled.months[settled.selected],'r')).toEqual({spent:1500,withdrawn:1500});
  expect(report(settled).reimbursements).toEqual([]);

  // Explicit shortfall split does not generate a reimbursement back to the depleted reserve.
  const s3=setup();
  s3.months[s3.selected].initials['r:r']=1000;
  const split=transact(s3,{type:'execute',lineId:'reserved',amount:4000,source:'r:r',complete:true,date:'2026-11-04',shortfall:{available:1000,secondSource:'a:b'}},'split');
  expect(report(split).reimbursements).toEqual([]);
});
