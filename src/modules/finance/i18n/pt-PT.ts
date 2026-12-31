import type { Kind } from '../domain/model';
export type Screen =
  | 'month'
  | 'plan'
  | 'accounts'
  | 'savings'
  | 'categories'
  | 'recurring'
  | 'base'
  | 'settings';
export type NavItem = { id: Screen; label: string; icon: string };
export const navigationGroups: { id: 'month' | 'config'; label: string; items: NavItem[] }[] = [
  {
    id: 'month',
    label: 'Este mês',
    items: [
      { id: 'month', label: 'Mês', icon: 'month' },
      { id: 'plan', label: 'Plano e movimentos', icon: 'plan' },
      { id: 'accounts', label: 'Contas', icon: 'accounts' },
      { id: 'savings', label: 'Poupanças', icon: 'savings' },
    ],
  },
  {
    id: 'config',
    label: 'Configuração',
    items: [
      { id: 'recurring', label: 'Pagamentos recorrentes', icon: 'recurring' },
      { id: 'base', label: 'Modelo Base', icon: 'base' },
      { id: 'categories', label: 'Categorias', icon: 'categories' },
      { id: 'settings', label: 'Definições', icon: 'settings' },
    ],
  },
];
export const navigation: NavItem[] = navigationGroups.flatMap((group) => group.items);
export const kindLabel: Record<Kind, string> = {
  expense: 'Despesas',
  income: 'Receitas mensais',
  saving: 'Reforços de poupança',
  investment: 'Investimentos',
};
export const monthKindLabel: Record<Kind, string> = {
  expense: 'Despesas',
  income: 'Receitas',
  saving: 'Poupanças',
  investment: 'Investimentos',
};
export const monthKindTotal: Record<Kind, string> = {
  expense: 'Total de despesas',
  income: 'Total de receitas previstas',
  saving: 'Reforços previstos',
  investment: 'Total de investimentos',
};
export const baseKinds: Kind[] = ['income', 'expense', 'saving'];
export const createLabel: Record<Kind, string> = {
  expense: 'Adicionar despesa ao plano',
  income: 'Adicionar receita ao plano',
  saving: 'Adicionar poupança ao mês',
  investment: 'Adicionar investimento',
};
export const noAccounts = 'Sem contas disponíveis';
export const screenDescriptions = {
  plan: 'Consulte o plano e registe o que já aconteceu.',
  accounts: 'Saldos atuais e compromissos por banco.',
  savings: 'Dinheiro separado por finalidade.',
  categories: 'As categorias arquivadas saem das novas seleções e continuam no histórico.',
  recurring: 'Despesas mensais ou anuais que entram automaticamente no plano do mês devido.',
  base: 'O ponto de partida do mês atual e dos próximos meses.',
  settings: 'Contas e partilha deste espaço.',
};
