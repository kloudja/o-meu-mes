import { locale } from '../../../shared/i18n/pt-PT';
import { integer } from './validation';
export function normalizeMoneyInput(value:string):string {
  const input=value.trim().replace(/\s|€/g,'');
  if(/^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d{0,2})?$/.test(input))return input.replaceAll('.','');
  return input.replace('.',',');
}
export function parseMoney(value:string):number {
  const s=normalizeMoneyInput(value);
  if(!/^(?:\d+(?:,\d{0,2})?|,\d{1,2})$/.test(s)) throw new Error('Indique um montante válido com até duas casas decimais, por exemplo 1234,56.');
  const [whole,fraction='']=s.split(',');
  const result=BigInt(whole||'0')*100n+BigInt(fraction.padEnd(2,'0'));
  if(result>BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Montante demasiado elevado.');
  return Number(result);
}
export const money=(n:number|null|undefined)=>{
  if(n==null)return 'Por indicar';
  integer(n);
  const absolute=Math.abs(n);
  const euros=String(Math.floor(absolute/100)).replace(/\B(?=(\d{3})+(?!\d))/g,'.');
  return `${n<0?'-':''}${euros},${String(absolute%100).padStart(2,'0')}\u00a0€`;
};
export const inputMoney=(n:number|null|undefined)=>{
  if(n==null)return '';
  integer(n);
  const absolute=Math.abs(n);
  return `${n<0?'-':''}${Math.floor(absolute/100)},${String(absolute%100).padStart(2,'0')}`;
};
export const calendarDate=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
export const dateLabel=(date:string)=>date.slice(0,10).split('-').reverse().join('/');
export const monthLabel=(period:string)=>{
  const date=new Date(0);
  date.setFullYear(Number(period.slice(0,4)),Number(period.slice(5))-1,1);
  date.setHours(12,0,0,0);
  return new Intl.DateTimeFormat(locale,{month:'long',year:'numeric'}).format(date);
};
