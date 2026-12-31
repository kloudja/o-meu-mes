import { locale } from '../../../shared/i18n/pt-PT';
import { completed, linkableExpenses, occurrenceLineId, realized } from '../domain/projections';
import { dateLabel, money, monthLabel } from '@/modules/finance/domain/money';
import type { Month, Occurrence, State } from '@/modules/finance/domain/model';
import { compareNames } from '@/shared/i18n/text';

export function RecurringPayments({state,month,readOnly,disabled,missingCount,onSyncPlan,onEdit,onDelete,onLink,onResolve,onView}:{
  state:State;month:Month;readOnly:boolean;disabled:boolean;missingCount:number;onSyncPlan:()=>void;
  onEdit:(id?:string)=>void;onDelete:(id:string)=>void;onLink:(id:string)=>void;
  onResolve:(id:string,mode:'add'|'dismiss')=>void;onView:(id:string)=>void;
}){
  const writeDisabled=readOnly||disabled;
  const openCount=month.occurrences.filter(o=>o.state==='open').length;
  const expenses=linkableExpenses(month);
  const canLink=expenses.length>0;
  const normalName=(name:string)=>name.trim().toLocaleLowerCase(locale);
  const occurrences=[...month.occurrences].sort((a,b)=>a.date.localeCompare(b.date));
  function funding(item:{accountId:string;reserveId?:string}){
    const account=state.accounts.find(a=>a.id===item.accountId);
    const reserve=state.reserves.find(r=>r.id===item.reserveId);
    return <span>{account?.name??'Conta por indicar'}{reserve&&<> · Poupança {reserve.name}</>}</span>;
  }
  function reminder(o:Occurrence){
    const line=month.lines.find(l=>l.id===o.lineId);
    const candidates=o.state==='open'?expenses.filter(l=>normalName(l.name)===normalName(o.name)):[];
    const hasCandidate=candidates.length>0;
    return <article className="recurring-row" key={o.id} data-testid={`occ-${o.definitionId}`}>
      <div className="recurring-info">
        <h3>{o.name}</h3>
        <p className="recurring-meta"><time dateTime={o.date}>{dateLabel(o.date)}</time><strong>{money(o.amount)}</strong></p>
        <p>{funding(o)}</p>
        <span className="status">{o.state==='open'?'Por rever':o.state==='dismissed'?'Dispensado neste mês':o.lineId===occurrenceLineId(o.id)?'No plano do mês':`Associado a ${line?.name??'movimento removido'}`}{line&&completed(month,line.id)&&' · Concluído no plano'}</span>
        {hasCandidate&&<div className="reminder-candidates">
          <p><strong>Possível correspondência no plano</strong> · O nome coincide. Confirme se é a mesma despesa.</p>
          <ul>{candidates.map(l=><li key={l.id}><strong>{l.name}</strong> · {funding(l)} · {money(l.plan)} previstos · {money(realized(month,l.id))} registados</li>)}</ul>
        </div>}
      </div>
      {o.state==='open'?<div className="recurring-actions">
        {hasCandidate&&<button type="button" className="button small primary-soft" disabled={writeDisabled} onClick={()=>onLink(o.id)}>Associar a movimento existente</button>}
        <button type="button" className={hasCandidate?'button small':'button small primary-soft'} disabled={writeDisabled} onClick={()=>onResolve(o.id,'add')}>{hasCandidate?'Criar despesa separada':'Adicionar ao plano'}</button>
        {canLink&&!hasCandidate&&<button type="button" className="text-button" disabled={writeDisabled} onClick={()=>onLink(o.id)}>Associar a movimento existente</button>}
        <button type="button" className="text-button muted" disabled={writeDisabled} onClick={()=>onResolve(o.id,'dismiss')}>Dispensar neste mês</button>
      </div>:line&&<button type="button" className="button small" disabled={disabled} onClick={()=>onView(line.id)}>Ver no plano</button>}
    </article>;
  }
  return <>
    <div className="section-links"><a href="#lembretes">Neste mês <span>{occurrences.length} {occurrences.length===1?'registo':'registos'}{openCount>0?` · ${openCount} por rever`:''}</span></a><a href="#definicoes-recorrentes">Definições habituais</a></div>
    {missingCount>0&&!readOnly&&<div className="callout sync-callout" role="status">
      <p>{missingCount===1?'Existe':'Existem'} <strong>{missingCount}</strong> {missingCount===1?'definição recorrente ativa ainda ausente':'definições recorrentes ativas ainda ausentes'} em {monthLabel(month.period)}.</p>
      <button type="button" className="button small primary-soft" disabled={writeDisabled} onClick={onSyncPlan}>Carregar no mês atual</button>
    </div>}
    <section className="panel monthly-section" id="lembretes" aria-labelledby="reminders-title">
      <div className="section-top"><h2 id="reminders-title">Recorrentes de {monthLabel(month.period)}</h2></div>
      <p className="panel-intro">Os pagamentos recorrentes ativos entram automaticamente no plano do mês devido como despesas previstas. O saldo só muda quando registar o pagamento.</p>
      {occurrences.length===0&&<div className="empty"><h3>Sem pagamentos recorrentes neste mês</h3><p>As definições ativas entram automaticamente no plano do mês correspondente.</p><a className="text-button" href="#definicoes-recorrentes">Ver definições habituais</a></div>}
      {occurrences.map(reminder)}
    </section>
    <section className="panel spaced monthly-section" id="definicoes-recorrentes" aria-labelledby="recurring-definitions-title">
      <div className="section-top recurring-definitions-head"><h2 id="recurring-definitions-title">Definições habituais</h2>
        <button type="button" className="button small primary" disabled={writeDisabled} onClick={()=>onEdit()}>Novo recorrente</button>
      </div>
      <p className="panel-intro">Novos pagamentos recorrentes ativos (ou reativados) entram automaticamente no plano do mês atual quando aplicáveis e em todos os meses futuros. Pode também escrever um aviso para aparecer no painel antes da data.</p>
      {state.recurring.length===0&&<div className="empty"><h3>Ainda sem pagamentos recorrentes</h3><p>Crie uma definição mensal ou anual para entrar automaticamente no plano de cada período devido.</p></div>}
      {[...state.recurring].sort((a,b)=>compareNames(a.name,b.name)).map(r=><article className="definition-row" key={r.id} data-testid={`def-${r.id}`}>
        <div className="recurring-info"><h3>{r.name}</h3>
          <p className="recurring-meta"><span>{r.frequency==='monthly'?'Mensal':'Anual'} · {dateLabel(r.date)}</span><strong>{money(r.amount)}</strong></p>
          <p>{funding(r)}</p><span className="status">{r.active?'Ativo':'Inativo'}</span>
          {r.reminderText&&<p><strong>{r.reminderText}</strong> · {r.reminderDays===0?'No dia do pagamento':r.reminderDays===1?'1 dia antes':`${r.reminderDays} dias antes`}</p>}
        </div>
        <div className="definition-actions">
          <button type="button" className="button small" disabled={writeDisabled} onClick={()=>onEdit(r.id)}>Editar</button>
          <button type="button" id={`delete-recurring-${r.id}`} className="text-button danger" disabled={writeDisabled} onClick={()=>onDelete(r.id)}>Eliminar</button>
        </div>
      </article>)}
      <details className="calendar-rule"><summary>Como são calculadas as datas</summary><p>Se o dia 29, 30 ou 31 não existir no mês, a data fica no último dia. Um pagamento anual de 29 de fevereiro fica a 28 nos anos comuns.</p></details>
    </section>
  </>;
}
