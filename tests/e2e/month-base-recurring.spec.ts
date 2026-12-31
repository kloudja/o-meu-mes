import { expect, test } from './application';
import { chooseDate } from './calendar';
import { goToScreen } from './navigation';

for (const width of [1366, 390]) {
  test(`Modelo Base no mês atual, sincronização, recorrentes automáticos e eliminação de mês (${width}px)`, async ({
    page,
    finance,
  }, info) => {
    const height = width === 1366 ? 860 : 844;
    await page.setViewportSize({ width, height });
    const dialog = page.getByRole('dialog');

    // Cenário real: 2026-12 com movimento e snapshot, e 2027-01 criado vazio antes do Modelo Base
    await finance.setup(
      [
        { type: 'month', period: '2026-12' },
        { type: 'initial', source: 'a:san', amount: 100000 },
        {
          type: 'line',
          line: {
            id: 'dez-despesa',
            name: 'Despesa dezembro',
            kind: 'expense',
            plan: 10000,
            accountId: 'san',
            categoryId: 'cat-habitacao',
          },
        },
        {
          type: 'execute',
          lineId: 'dez-despesa',
          amount: 10000,
          date: '2026-12-05',
          source: 'a:san',
          complete: true,
        },
        { type: 'snapshot', date: '2026-12-06' },
        { type: 'month', period: '2027-01' },
        // Criar uma linha base enquanto 2026-12 está selecionado para ficar "em falta" em 2027-01
      ],
      '2026-12',
    );
    await finance.setup(
      [
        {
          type: 'line',
          target: 'base',
          line: {
            id: 'base-sal',
            name: 'Salário Mensal',
            kind: 'income',
            plan: 200000,
            accountId: 'san',
            categoryId: '',
          },
        },
      ],
      '2026-12',
    );

    await page.goto('/');
    await page.locator('.app-shell[data-ready="true"]').waitFor();
    await expect(page.getByLabel('Mês selecionado')).toHaveValue('2027-01');

    // 1. 2027-01 deteta a definição em falta e permite carregá-la num clique
    await expect(page.getByRole('button', { name: 'Carregar definições em falta' })).toBeVisible();
    await page.getByRole('button', { name: 'Carregar definições em falta' }).click();
    await expect(page.locator('.toast')).toContainText('1 definição carregada no plano de janeiro de 2027');

    // 2. Criar nova definição no Modelo Base entra automaticamente no mês aberto 2027-01
    await goToScreen(page, 'Modelo Base');
    await page.getByRole('button', { name: 'Adicionar ao modelo' }).click();
    await dialog.getByRole('textbox', { name: 'Nome', exact: true }).fill('Condomínio Base');
    await dialog.getByLabel('Montante habitual (€) · opcional').fill('140');
    await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(dialog).toHaveCount(0);

    await goToScreen(page, 'Plano e movimentos');
    await expect(page.locator('.movement').filter({ hasText: 'Condomínio Base' })).toBeVisible();
    await page.getByRole('tab', { name: /Receitas/ }).click();
    await expect(page.locator('.movement').filter({ hasText: 'Salário Mensal' })).toBeVisible();

    // 3. Criar pagamento recorrente mensal ativo entra automaticamente no plano de 2027-01 + eliminar recorrente
    await goToScreen(page, 'Pagamentos recorrentes');
    await page.getByRole('button', { name: 'Novo recorrente' }).click();
    await dialog.getByRole('textbox', { name: 'Nome', exact: true }).fill('Internet Fibra');
    await chooseDate(dialog, '2027-01-10', 'Data de referência');
    await dialog.getByLabel('Montante previsto (€) · opcional').fill('40,49');
    await expect(
      dialog.getByLabel('Ativo · entrar automaticamente no plano do mês devido'),
    ).toBeChecked();
    await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(dialog).toHaveCount(0);

    const occRow = page.locator('.recurring-row').filter({ hasText: 'Internet Fibra' });
    await expect(occRow).toContainText('No plano do mês');
    await expect(occRow.getByRole('button', { name: 'Ver no plano' })).toBeVisible();
    await page.screenshot({ path: info.outputPath(`recorrentes-${width}.png`), animations: 'disabled' });

    // Eliminar a definição recorrente em 2 passos
    const defRow = page.locator('.definition-row').filter({ hasText: 'Internet Fibra' });
    await defRow.getByRole('button', { name: 'Eliminar', exact: true }).click();
    await expect(dialog).toContainText('Internet Fibra');
    await dialog.getByRole('button', { name: 'Eliminar definitivamente', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(defRow).toHaveCount(0);

    // 4. Apagar mês sem movimentos (2027-01) usando checkbox em 2 passos
    await goToScreen(page, 'Mês');
    await page.getByRole('button', { name: 'Apagar janeiro de 2027' }).click();
    await expect(dialog.getByTestId('delete-month-summary')).toContainText('0 movimentos financeiros ativos');
    const delBtn = dialog.getByRole('button', { name: 'Apagar mês definitivamente' });
    await expect(delBtn).toBeDisabled();
    await dialog.getByLabel(/Compreendo que janeiro de 2027 será eliminado definitivamente/).check();
    await expect(delBtn).toBeEnabled();
    await dialog.screenshot({ path: info.outputPath(`apagar-mes-vazio-${width}.png`), animations: 'disabled' });
    await delBtn.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByLabel('Mês selecionado')).toHaveValue('2026-12');

    // 5. Apagar mês com movimentos + plano inicial (2026-12) exigindo escrever '2026-12'
    await page.getByRole('button', { name: 'Apagar dezembro de 2026' }).click();
    await expect(dialog.getByTestId('delete-month-summary')).toContainText('1 movimento financeiro ativo');
    await expect(dialog.getByTestId('delete-month-summary')).toContainText('Plano inicial guardado');
    const delDecBtn = dialog.getByRole('button', { name: 'Apagar mês definitivamente' });
    await expect(delDecBtn).toBeDisabled();
    await dialog.getByPlaceholder('2026-12').fill('2026-12');
    await expect(delDecBtn).toBeEnabled();
    await dialog.screenshot({
      path: info.outputPath(`apagar-mes-historico-${width}.png`),
      animations: 'disabled',
    });
    await delDecBtn.click();
    await expect(dialog).toHaveCount(0);

    // Ainda resta o mês inicial 2026-10 criado pela fixture; eliminá-lo também deixa o espaço sem meses
    await expect(page.getByLabel('Mês selecionado')).toHaveValue('2026-10');
    await page.getByRole('button', { name: 'Apagar outubro de 2026' }).click();
    await dialog.getByLabel(/Compreendo que outubro de 2026 será eliminado definitivamente/).check();
    await dialog.getByRole('button', { name: 'Apagar mês definitivamente' }).click();
    await expect(dialog).toHaveCount(0);

    // Sem meses restantes, volta ao ecrã "Ainda sem meses" e permite recriar 2027-01 limpo com Modelo Base
    await expect(page.getByRole('heading', { name: 'Ainda sem meses' })).toBeVisible();
    await expect(page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).resolves.toBe(true);
  });
}
