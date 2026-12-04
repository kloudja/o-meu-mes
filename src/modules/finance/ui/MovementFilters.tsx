import { locale } from '../../../shared/i18n/pt-PT';
import { useId, useState } from 'react';
import { Dialog } from '../../../shared/ui/Dialog';
import { Choice, Select } from '../../../shared/ui/Select';
import { Icon } from '../../../shared/ui/Icon';

type Order='name'|'plan'|'realized'|'pending'|'date';
type Group='none'|'category'|'bank'|'date';
type Status='all'|'pending'|'done'|'unplanned';
export interface MovementView {
  order:Order; descending:boolean; group:Group;
  status:Status; account:string; category:string; afterSnapshot:boolean;
}
export const defaultMovementView:MovementView={order:'name',descending:false,group:'none',status:'all',account:'',category:'',afterSnapshot:false};

type Option={id:string;name:string};
const orders=[{id:'name',name:'Nome'},{id:'plan',name:'Plano atual'},{id:'realized',name:'Realizado'},{id:'pending',name:'Falta'},{id:'date',name:'Data'}];
const groups=[{id:'none',name:'Sem agrupamento'},{id:'category',name:'Categoria'},{id:'bank',name:'Banco'},{id:'date',name:'Data'}];
const statuses=[{id:'all',name:'Todos os estados'},{id:'pending',name:'Por realizar'},{id:'done',name:'Concluídos'},{id:'unplanned',name:'Valor por indicar'}];

export function ActiveMovementFilters({value,onRemove,accounts,categories}:{
  value:MovementView;onRemove:(view:MovementView)=>void;accounts:Option[];categories:Option[];
}){
  const name=(options:Option[],id:string)=>options.find(option=>option.id===id)?.name;
  const labels:Record<keyof MovementView,string|undefined>={
    order:`Ordenar por ${name(orders,value.order)}`,
    descending:'Ordem decrescente',
    group:`Agrupar por ${name(groups,value.group)?.toLocaleLowerCase(locale)}`,
    status:name(statuses,value.status),
    account:name(accounts,value.account)??'Conta selecionada',
    category:name(categories,value.category)??'Categoria selecionada',
    afterSnapshot:'Adicionado depois do plano inicial',
  };
  const active=(Object.keys(labels) as (keyof MovementView)[]).filter(key=>value[key]!==defaultMovementView[key]);
  if(!active.length)return null;
  return <ul className="active-filters" aria-label="Filtros ativos">
    {active.map(key=><li key={key}>
      <button type="button" className="button small" aria-label={`Remover filtro: ${labels[key]}`}
        onClick={()=>onRemove({...value,[key]:defaultMovementView[key]})}>
        {labels[key]}<Icon name="close" size={14}/>
      </button>
    </li>)}
  </ul>;
}

export function MovementFilters({value,onApply,base=false,accounts,categories,hasSnapshot}: {
  value:MovementView;onApply:(view:MovementView)=>void;base?:boolean;accounts?:Option[];categories?:Option[];hasSnapshot?:boolean;
}){
  const errorId = useId();
  const [draft,setDraft]=useState<MovementView|null>(null);
  const [pendingChoice,setPendingChoice]=useState<{account:boolean;category:boolean}>({account:false,category:false});
  const [choiceErrors,setChoiceErrors]=useState<{account?:string;category?:string}>({});
  const set=<K extends keyof MovementView,>(key:K,next:MovementView[K])=>setDraft(current=>current&&({...current,[key]:next}));
  const count=Object.entries(defaultMovementView).filter(([key,initial])=>value[key as keyof MovementView]!==initial).length;
  const orderOptions=base?[orders[0],{...orders[1],name:'Previsto'}]:orders;
  const groupOptions=base?groups.filter(group=>group.id!=='date'):groups;
  const close=()=>{setDraft(null);setPendingChoice({account:false,category:false});setChoiceErrors({});};
  const apply=(next:MovementView)=>{onApply(next);close();};
  return <>
    <button className="button filter-button" type="button" aria-haspopup="dialog" onClick={()=>{setDraft(value);setPendingChoice({account:false,category:false});setChoiceErrors({});}}>
      <Icon name="filter" size={16}/>Filtros{count>0&&<span className="pill"><span aria-hidden="true">{count}</span><span className="sr-only">{count===1?' (1 opção ativa)':` (${count} opções ativas)`}</span></span>}
    </button>
    {draft&&<Dialog title="Filtros de movimentos" eyebrow="VISTA DA LISTA" onClose={close}>
      <form noValidate onSubmit={e=>{
        e.preventDefault();
        if(pendingChoice.account||pendingChoice.category){
          setChoiceErrors({
            account:pendingChoice.account?'Escolha um banco da lista ou limpe o texto.':undefined,
            category:pendingChoice.category?'Escolha uma categoria da lista ou limpe o texto.':undefined,
          });
          return;
        }
        apply(draft);
      }}>
        <div className="dialog-body">
          <div className="form-two">
            <label>Ordenar por<Select data-initial-focus options={orderOptions} emptyLabel="Sem opções" value={draft.order} onChange={e=>set('order',e.target.value as Order)}/></label>
            <label>Ordem<Select options={[{id:'asc',name:'Crescente'},{id:'desc',name:'Decrescente'}]} emptyLabel="Sem opções" value={draft.descending?'desc':'asc'} onChange={e=>set('descending',e.target.value==='desc')}/></label>
          </div>
          <label>Agrupar por<Select options={groupOptions} emptyLabel="Sem opções" value={draft.group} onChange={e=>set('group',e.target.value as Group)}/></label>
          {accounts&&categories&&<>
            <div className="form-two">
              <Choice label="Banco" name="account" options={accounts} clearLabel="Todos os bancos" emptyLabel="Sem bancos" value={draft.account}
                invalid={!!choiceErrors.account} describedBy={choiceErrors.account?`${errorId}-account`:undefined}
                error={choiceErrors.account&&<span id={`${errorId}-account`} role="alert" className="inline-error">{choiceErrors.account}</span>}
                onPendingChange={pending=>{setPendingChoice(c=>({...c,account:pending}));if(!pending)setChoiceErrors(e=>({...e,account:undefined}));}}
                onChange={id=>{set('account',id);setChoiceErrors(e=>({...e,account:undefined}));}}/>
              <Choice label="Categoria" name="category" options={categories} clearLabel="Todas as categorias" emptyLabel="Sem categorias" value={draft.category}
                invalid={!!choiceErrors.category} describedBy={choiceErrors.category?`${errorId}-category`:undefined}
                error={choiceErrors.category&&<span id={`${errorId}-category`} role="alert" className="inline-error">{choiceErrors.category}</span>}
                onPendingChange={pending=>{setPendingChoice(c=>({...c,category:pending}));if(!pending)setChoiceErrors(e=>({...e,category:undefined}));}}
                onChange={id=>{set('category',id);setChoiceErrors(e=>({...e,category:undefined}));}}/>
            </div>
            <label>Estado<Select options={statuses} emptyLabel="Sem opções" value={draft.status} onChange={e=>set('status',e.target.value as Status)}/></label>
            <label className="checkbox"><input type="checkbox" checked={!!hasSnapshot&&draft.afterSnapshot} disabled={!hasSnapshot}
              onChange={e=>set('afterSnapshot',e.target.checked)}/>Adicionado depois do plano inicial</label>
            {!hasSnapshot&&<small>Disponível depois de guardar o plano inicial do mês.</small>}
          </>}
        </div>
        <div className="dialog-footer movement-filter-footer">
          <button type="button" className="button" onClick={()=>apply(defaultMovementView)}>Limpar filtros</button>
          <button type="submit" className="button primary">Aplicar filtros</button>
        </div>
      </form>
    </Dialog>}
  </>;
}
