import { balance, obligations, pending, plannedSource, trackReimbursements } from './projections';
import { aid, rid, type Month, type Reserve, type State } from './model';
import { knownSum, sum } from './validation';

export interface TransferRoute { source:string; destination:string; amount:number }
export interface FundingOrigin {
  id: string;
  source: string;
  name: string;
  kind: 'account' | 'reserve';
  accountId: string;
  archived?: boolean;
}
interface PaymentReason { id:string; name:string; category?:string; description?:string; amount:number }

function reserveOriginName(state:State,reserve:Reserve){
  const bankName=state.accounts.find(a=>a.id===reserve.accountId)?.name??'Conta por indicar';
  const duplicates=state.reserves.filter(x=>x.accountId===reserve.accountId&&x.name===reserve.name);
  const label=duplicates.length<2?reserve.name:`${reserve.name} · Poupança ${duplicates.findIndex(x=>x.id===reserve.id)+1} de ${duplicates.length}`;
  return `Poupança · ${label} (${bankName})`;
}
export const transferRoutes=(suggestions:ReturnType<typeof accountFunding>['suggestions']):TransferRoute[]=>
  suggestions.map(({source,destination,amount})=>({source:source.source,destination:aid(destination.id),amount}));

export function reserveFunding(state:State,month:Month){
  return state.reserves.flatMap(reserve=>{
    const required=obligations(month,rid(reserve.id)),current=balance(month,rid(reserve.id));
    if(required===0)return [];
    const missing=current===null||required===null?null:Math.max(0,sum([required,-current]));
    return missing===0?[]:[{reserve,required,current,missing}];
  });
}

/** Amount still needed in each principal account, using confirmed execution only. */
export function accountFunding(state:State,month:Month){
  const principalAccounts=state.accounts.filter(a=>!a.restricted);
  const accounts=principalAccounts.flatMap(account=>{
    const source=aid(account.id);
    const expenses=knownSum(month.lines.filter(l=>l.kind==='expense'&&plannedSource(l)===source).map(l=>pending(month,l)));
    const savings=knownSum(month.lines.filter(l=>(l.kind==='saving'||l.kind==='investment')&&plannedSource(l)===source).map(l=>pending(month,l)));
    const required=obligations(month,source),current=balance(month,source);
    if(account.archived&&required===0)return [];
    const transfer=current===null||required===null?null:Math.max(0,sum([required,-current]));
    const surplus=current===null||required===null?null:Math.max(0,sum([current,-required]));
    return [{account,expenses,savings,required,current,transfer,surplus}];
  });
  const accountOrigin=(account:State['accounts'][number]):FundingOrigin=>({
    id:account.id,source:aid(account.id),name:account.name,kind:'account',accountId:account.id,archived:account.archived,
  });
  const reserveOrigin=(reserve:Reserve):FundingOrigin|undefined=>{
    const bank=state.accounts.find(a=>a.id===reserve.accountId);
    if(!bank||bank.restricted)return undefined;
    return {
      id:reserve.id,source:rid(reserve.id),name:reserveOriginName(state,reserve),kind:'reserve',accountId:reserve.accountId,archived:bank.archived,
    };
  };
  const unassigned=month.lines.filter(l=>l.kind!=='income'&&!state.accounts.some(a=>a.id===l.accountId)&&pending(month,l)!==0);
  const reserves=reserveFunding(state,month);
  const donors=accounts.filter(r=>!r.account.archived&&r.surplus!==null&&r.surplus>0).map(r=>({account:r.account,available:r.surplus!}));
  const reserveDonors=state.reserves.flatMap(reserve=>{
    const bank=state.accounts.find(a=>a.id===reserve.accountId);
    if(!bank||bank.restricted)return [];
    const current=balance(month,rid(reserve.id)),required=obligations(month,rid(reserve.id));
    const surplus=current===null||required===null?null:Math.max(0,sum([current,-required]));
    const bankBalance=balance(month,aid(reserve.accountId));
    return [{reserve,bank,current,required,surplus,bankBalance,available:!bank.archived&&surplus!==null?surplus:0}];
  });
  const suggestions:{source:FundingOrigin;destination:State['accounts'][number];amount:number}[]=[];
  const remaining=accounts.map(row=>({account:row.account,amount:row.transfer}));
  const tracked=trackReimbursements(month);
  const reimbursements=tracked.routes.flatMap(route=>{
    const source=route.source.startsWith('a:')
      ?(()=>{const acc=principalAccounts.find(a=>aid(a.id)===route.source);return acc?accountOrigin(acc):undefined;})()
      :(()=>{const res=state.reserves.find(r=>rid(r.id)===route.source);return res?reserveOrigin(res):undefined;})();
    const destination=principalAccounts.find(account=>aid(account.id)===route.destination);
    if(!source||!destination||route.amount<=0)return [];
    const reasons:PaymentReason[]=route.reasons.map(reason=>({
      id:reason.id,
      name:reason.line.name,
      category:state.categories.find(c=>c.id===reason.line.categoryId)?.name,
      description:reason.description,
      amount:reason.amount,
    }));
    return [{source,destination,amount:route.amount,suggested:0,reasons}];
  });
  const addSuggestion=(origin:FundingOrigin,pool:{available:number},row:typeof remaining[number],amount:number)=>{
    const route=suggestions.find(r=>r.source.source===origin.source&&r.destination===row.account);
    if(route)route.amount=sum([route.amount,amount]);
    else suggestions.push({source:origin,destination:row.account,amount});
    pool.available-=amount;
    if(row.amount!==null)row.amount=Math.max(0,row.amount-amount);
  };
  // Allocate reimbursements first, while protecting the donor's own remaining plan.
  // Prefer extending an existing route, then covering the remainder from one account.
  if(!unassigned.length){
    for(const reimbursement of reimbursements){
      const row=remaining.find(r=>r.account===reimbursement.destination);
      if(!row||row.account.archived||balance(month,aid(row.account.id))===null)continue;
      if(reimbursement.source.kind==='account'){
        const donor=donors.find(d=>d.account.id===reimbursement.source.id);
        if(!donor)continue;
        const amount=Math.min(donor.available,reimbursement.amount);
        if(amount>0){
          addSuggestion(reimbursement.source,donor,row,amount);
          reimbursement.suggested=amount;
        }
      }else{
        const rDonor=reserveDonors.find(d=>d.reserve.id===reimbursement.source.id);
        if(!rDonor||reimbursement.source.archived||(reimbursement.source.accountId!==row.account.id&&rDonor.bankBalance===null))continue;
        const amount=Math.min(rDonor.available,reimbursement.amount);
        if(amount>0){
          addSuggestion(reimbursement.source,rDonor,row,amount);
          reimbursement.suggested=amount;
        }
      }
    }
    const shortages=remaining.filter(row=>row.amount!==null&&row.amount>0&&!row.account.archived);
    if(sum(donors.map(donor=>donor.available))>=sum(shortages.map(row=>row.amount!))){
      // When all deficits can be covered, try the ones that fit a single donor before splitting.
      const largest=Math.max(0,...donors.map(donor=>donor.available));
      shortages.sort((a,b)=>Number(a.amount!>largest)-Number(b.amount!>largest));
    }
    for(const row of shortages){
      const existing=donors.filter(donor=>suggestions.some(route=>route.source.source===aid(donor.account.id)&&route.destination===row.account));
      for(const donor of existing){
        const take=Math.min(row.amount!,donor.available);
        if(take>0)addSuggestion(accountOrigin(donor.account),donor,row,take);
      }
      if(row.amount===0)continue;
      const needed=row.amount!;
      const eligible=donors.filter(donor=>donor.available>=needed);
      if(shortages.length>1)eligible.sort((a,b)=>a.available-b.available);
      const covering=eligible[0];
      if(covering){
        addSuggestion(accountOrigin(covering.account),covering,row,needed);
        continue;
      }
      const largestFirst=[...donors].sort((a,b)=>b.available-a.available);
      for(const donor of largestFirst){
        const take=Math.min(row.amount!,donor.available);
        if(take>0)addSuggestion(accountOrigin(donor.account),donor,row,take);
        if(row.amount===0)break;
      }
    }
  }
  return {accounts,total:unassigned.length?null:knownSum(accounts.map(a=>a.transfer)),unassigned,reserves,reimbursements,suggestions,remaining,
    suggested:sum(suggestions.map(s=>s.amount)),uncovered:unassigned.length?null:knownSum(remaining.map(r=>r.amount))};
}

/** Only include accounts whose balances and commitments are both known. */
export function knownBankAvailability(state:State,month:Month,includeArchived=true){
  const accounts=state.accounts.filter(a=>!a.restricted&&(includeArchived||!a.archived));
  const unassigned=month.lines.some(l=>l.kind!=='income'&&!l.reserveId&&!state.accounts.some(a=>a.id===l.accountId)&&pending(month,l)!==0);
  const rows=accounts.map(a=>({current:balance(month,aid(a.id)),required:obligations(month,aid(a.id))}));
  const known=rows.filter(row=>row.current!==null&&row.required!==null);
  // Unassigned commitments could affect any account, so there is no reliable subset.
  const amount=unassigned||!known.length?null:sum(known.map(row=>row.current!-row.required!));
  return {amount,partial:amount!==null&&known.length<accounts.length,knownCount:known.length,
    cause:!accounts.length?'Sem contas à ordem ativas.':unassigned?'Há compromissos sem conta.':
      rows.some(row=>row.required===null)?'Há valores por indicar no plano.':'Há saldos iniciais por indicar.'};
}
