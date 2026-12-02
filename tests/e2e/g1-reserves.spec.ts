import { aid, rid } from '../../src/modules/finance/domain/model';
import { expect, test } from './application';
import { goToScreen } from './navigation';

const period = '2026-11';
const euros = (amount: string) => `${amount}\u00a0€`;

test('OMM-001: despesa de 50 € com 30 € na poupança cria reforço automático de 20 €, mostra aviso e atualiza resumos', async ({
  page,
  finance,
}, info) => {
  await finance.setup(
    [
      { type: 'month', period },
      { type: 'reserve', reserve: { id: 'ferias', name: 'Férias E2E', accountId: 'act-r' } },
      { type: 'initial', source: aid('act-r'), amount: 100000 },
      { type: 'initial', source: aid('moey-r'), amount: 50000 },
      { type: 'initial', source: rid('ferias'), amount: 3000 },
    ],
    period,
  );
  await page.setViewportSize({ width: 1366, height: 860 });
  await page.goto('/');
  await page.locator('.app-shell[data-ready="true"]').waitFor();
  await expect(page.getByLabel('Mês selecionado')).toHaveValue(period);

  await goToScreen(page, 'Plano e movimentos');
  await page.getByRole('button', { name: 'Adicionar despesa ao plano' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nome', { exact: true }).fill('Bilhetes avião');
  await dialog.getByLabel('Valor total da despesa (€)', { exact: true }).fill('50');

  const reserveInput = dialog.getByRole('combobox', { name: 'Poupança usada para pagar (opcional)' });
  await reserveInput.fill('Férias E2E');
  await dialog.getByRole('option', { name: /Férias E2E/ }).click();

  const notice = dialog.getByTestId('reserve-shortfall-notice');
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('30,00');
  await expect(notice).toContainText('20,00');
  await dialog.screenshot({ path: info.outputPath('omm-001-aviso-reforco.png') });
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  // Separação no total de despesas + aba Poupanças com o reforço automático de 20 €.
  await expect(page.locator('.plan-total')).toContainText(euros('50,00'));
  await expect(page.locator('.plan-total')).toContainText(`Contas à ordem: ${euros('0,00')} · Poupanças: ${euros('50,00')}`);

  await page.getByRole('tab', { name: 'Poupanças' }).click();
  const autoRow = page.locator('.movement').filter({ hasText: 'Reforço · Bilhetes avião' });
  await expect(autoRow).toContainText(euros('20,00'));
  await expect(autoRow).toContainText('Reforço automático');

  // Resumo mensal em Mês e saldo previsto em Contas refletem apenas os 20 € do reforço nas contas à ordem.
  await goToScreen(page, 'Mês');
  const metrics = page.getByRole('region', { name: 'Resumo mensal' });
  await expect(metrics.locator('.metric').filter({ hasText: 'Despesas por pagar' })).toContainText(euros('50,00'));
  await expect(metrics.locator('.metric').filter({ hasText: 'Despesas por pagar' })).toContainText(
    `Contas à ordem: ${euros('0,00')} · Poupanças: ${euros('50,00')}`,
  );
  await expect(
    metrics.locator('.metric').filter({ has: page.getByRole('heading', { name: 'Poupanças', exact: true }) }),
  ).toContainText(euros('20,00'));
  await expect(page.locator('.account-mini').filter({ hasText: 'ActivoBank A' })).toContainText(euros('980,00'));

  // Editar a despesa para 25 € (coberta integralmente pelos 30 €) -> remove reforço automático.
  await goToScreen(page, 'Plano e movimentos');
  await page.getByRole('tab', { name: 'Despesas' }).click();
  await page.getByRole('button', { name: 'Detalhe de Bilhetes avião' }).click();
  await dialog.getByRole('button', { name: 'Editar plano atual' }).click();
  await dialog.getByLabel('Valor total da despesa (€)', { exact: true }).fill('25');
  await expect(dialog).toContainText('Coberta integralmente por Férias E2E');
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  await page.reload();
  await page.locator('.app-shell[data-ready="true"]').waitFor();
  await goToScreen(page, 'Plano e movimentos');
  await page.getByRole('tab', { name: 'Poupanças' }).click();
  await expect(page.locator('.movement').filter({ hasText: 'Reforço · Bilhetes avião' })).toHaveCount(0);
  await goToScreen(page, 'Mês');
  await expect(page.locator('.account-mini').filter({ hasText: 'ActivoBank A' })).toContainText(euros('1.000,00'));
});

for (const width of [1366, 360]) {
  test(`OMM-002: editar poupança (migrar Banco X -> Banco Y) e eliminar/proteger em ${width} px`, async ({
    page,
    finance,
  }, info) => {
    await finance.setup(
      [
        { type: 'month', period },
        { type: 'reserve', reserve: { id: 'viagem', name: 'Viagem', accountId: 'act-r' } },
        { type: 'reserve', reserve: { id: 'vazia', name: 'Poupança Vazia', accountId: 'act-r' } },
        { type: 'initial', source: aid('act-r'), amount: 100000 },
        { type: 'initial', source: aid('moey-r'), amount: 50000 },
        { type: 'initial', source: rid('viagem'), amount: 0 },
        {
          type: 'line',
          line: {
            id: 'exp-viagem',
            name: 'Voo',
            kind: 'expense',
            plan: 15000,
            accountId: 'act-r',
            categoryId: '',
            reserveId: 'viagem',
          },
        },
        { type: 'save', reserveId: 'viagem', amount: 15000, date: `${period}-02`, source: aid('act-r') },
      ],
      period,
    );
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await page.locator('.app-shell[data-ready="true"]').waitFor();

    await goToScreen(page, 'Poupanças');
    const dialog = page.getByRole('dialog');
    const viagemCard = page.locator('#reserve-viagem');
    const vaziaCard = page.locator('#reserve-vazia');

    // Eliminar poupança sem referências em 2 passos.
    await vaziaCard.getByRole('button', { name: 'Eliminar poupança', exact: true }).click();
    await expect(dialog).toContainText('Eliminar definitivamente a poupança Poupança Vazia');
    await dialog.getByRole('button', { name: 'Eliminar definitivamente', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(vaziaCard).toHaveCount(0);

    // Tentar eliminar poupança com movimentos -> bloqueio informativo sem botão destrutivo.
    await viagemCard.getByRole('button', { name: 'Eliminar poupança', exact: true }).click();
    await expect(dialog.getByTestId('reserve-delete-blocked')).toBeVisible();
    await expect(dialog).toContainText('movimento');
    await expect(dialog.getByRole('button', { name: 'Eliminar definitivamente' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Fechar', exact: true }).click();

    // Editar poupança Viagem: alterar nome e migrar de ActivoBank A -> Moey! A com prévia de impacto.
    await viagemCard.getByRole('button', { name: 'Editar poupança', exact: true }).click();
    await dialog.getByLabel('Nome da poupança', { exact: true }).fill('Viagem 2027');
    const bankInput = dialog.getByRole('combobox', { name: 'Banco onde está a poupança' });
    await bankInput.fill('Moey! A');
    await dialog.getByRole('option', { name: 'Moey! A', exact: true }).click();

    const preview = dialog.getByTestId('reserve-bank-migration-preview');
    await expect(preview).toBeVisible();
    await expect(preview).toContainText('ActivoBank A → Moey! A');
    await dialog.screenshot({ path: info.outputPath(`omm-002-migracao-${width}.png`) });
    await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(dialog).toHaveCount(0);

    await expect(viagemCard).toContainText('Viagem 2027');
    await expect(viagemCard).toContainText('Moey! A');
    await viagemCard.screenshot({ path: info.outputPath(`omm-002-cartao-${width}.png`) });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // Recarregar e validar que os saldos bancários foram recalculados em ActivoBank A (1.000 €) e Moey! A (350 €).
    await page.reload();
    await page.locator('.app-shell[data-ready="true"]').waitFor();
    await goToScreen(page, 'Contas');
    await expect(
      page.locator('.account-card').filter({ has: page.getByText('ActivoBank A', { exact: true }) }).locator('.balance-value'),
    ).toHaveText(euros('1.000,00'));
    await expect(
      page.locator('.account-card').filter({ has: page.getByText('Moey! A', { exact: true }) }).locator('.balance-value'),
    ).toHaveText(euros('350,00'));
  });
}
