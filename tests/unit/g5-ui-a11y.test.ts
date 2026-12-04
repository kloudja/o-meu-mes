import { describe, expect, it } from 'vitest';
import { navigation, navigationGroups } from '../../src/modules/finance/i18n/pt-PT';
import {
  accountColorPalette,
  contrastRatio,
  isReadableAccountColor,
} from '../../src/modules/finance/ui/amount-display';

describe('G5 navegação e acessibilidade de cores', () => {
  it('organiza os 8 ecrãs em dois grupos com Definições no fim e ícone distinto para Plano e movimentos', () => {
    expect(navigationGroups.map((g) => g.label)).toEqual(['Este mês', 'Configuração']);
    expect(navigationGroups[0].items.map((item) => item.id)).toEqual([
      'month',
      'plan',
      'accounts',
      'savings',
    ]);
    expect(navigationGroups[1].items.map((item) => item.id)).toEqual([
      'recurring',
      'base',
      'categories',
      'settings',
    ]);
    expect(navigation).toHaveLength(8);
    const plan = navigation.find((item) => item.id === 'plan');
    const base = navigation.find((item) => item.id === 'base');
    expect(plan?.icon).toBe('plan');
    expect(base?.icon).toBe('base');
    expect(plan?.icon).not.toBe(base?.icon);
  });

  it('garante contraste WCAG >= 4.5:1 na paleta de cores de conta e rejeita cores ilegíveis', () => {
    expect(accountColorPalette.length).toBeGreaterThanOrEqual(6);
    for (const swatch of accountColorPalette) {
      expect(contrastRatio(swatch.hex, '#ffffff')).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(swatch.hex, '#fbfcfa')).toBeGreaterThanOrEqual(4.5);
      expect(isReadableAccountColor(swatch.hex)).toBe(true);
    }
    for (const unreadable of ['#ffffff', '#f5f6f2', '#eeeeee', '#ffff00', '#cccccc', 'invalid']) {
      expect(isReadableAccountColor(unreadable)).toBe(false);
    }
  });
});
