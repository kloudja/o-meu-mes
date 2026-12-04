import { expect, test } from './application';
import { goToScreen } from './navigation';

for (const width of [1366, 390]) {
  const mobile = width === 390;
  test.describe(`Categorias a ${width} px`, () => {
    test.use({ viewport: { width, height: mobile ? 844 : 768 }, hasTouch: mobile });

    test('pesquisa, cria, renomeia e arquiva uma categoria usada, preservando o histórico', async ({
      page,
      openExamples,
    }, info) => {
      const originalName = 'Manutenção sintética';
      const newName = 'Oficina sintética';
      const expense = 'Revisão sintética';
      const navigation = page.getByRole('navigation', { name: /^Navegação principal/ });
      const categoryNav = navigation.getByRole('button', { name: 'Categorias', exact: true });
      const menu = page.getByRole('button', { name: 'Menu', exact: true });
      const catalog = page.getByRole('region', { name: 'Catálogo de categorias' });
      const search = catalog.getByRole('textbox', { name: 'Pesquisar categorias' });
      const row = (name: string) => catalog.locator('.catalog-row').filter({ hasText: name });
      const dialog = page.getByRole('dialog');
      const nameField = dialog.getByRole('textbox', { name: 'Nome', exact: true });
      const confirm = dialog.getByRole('button', { name: 'Confirmar', exact: true });
      const categoryField = dialog.getByRole('combobox', { name: 'Categoria', exact: true });
      const addExpense = page.getByRole('button', { name: 'Adicionar despesa ao plano' });
      const movementSearch = page.getByRole('textbox', { name: 'Pesquisar movimentos' });

      await openExamples(page);
      await goToScreen(page, 'Definições');
      await expect(catalog).toHaveCount(0);
      await expect(page.getByRole('textbox', { name: 'Pesquisar contas' })).toBeVisible();
      if (mobile) {
        await menu.tap();
        await expect(categoryNav).toBeInViewport();
        await page.screenshot({ path: info.outputPath('menu.png') });
        await categoryNav.tap();
        await expect(menu).toHaveAttribute('aria-expanded', 'false');
        await expect(menu).toBeFocused();
      } else {
        await categoryNav.click();
        await expect(categoryNav).toHaveAttribute('aria-current', 'page');
      }
      await expect(page.getByRole('heading', { name: 'Categorias', level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: info.outputPath('catalogo.png') });

      await page.getByRole('button', { name: 'Definições do utilizador' }).click();
      await page.getByRole('button', { name: 'Voltar aos espaços' }).click();
      await expect(catalog).toBeVisible();

      await search.fill('habitacao');
      await expect(row('Habitação')).toBeVisible();
      await expect(catalog.locator('.catalog-row')).toHaveCount(1);
      await search.fill('sem coincidência');
      await expect(catalog.getByText('Sem resultados para esta pesquisa')).toBeVisible();
      await catalog.getByRole('button', { name: 'Limpar pesquisa', exact: true }).click();

      await page.getByRole('button', { name: 'Adicionar categoria' }).click();
      await nameField.fill('Habitação');
      await confirm.click();
      await expect(nameField).toHaveAttribute('aria-invalid', 'true');
      await expect(dialog.getByText('Já existe uma categoria com esse nome.')).toBeVisible();
      await nameField.fill(originalName);
      await confirm.click();
      await expect(row(originalName)).toBeVisible();

      await goToScreen(page, 'Plano e movimentos');
      await addExpense.click();
      await nameField.fill(expense);
      await dialog.getByLabel('Valor total da despesa (€)').fill('23,45');
      await categoryField.fill('manutencao');
      await dialog.getByRole('option', { name: originalName, exact: true }).click();
      await confirm.click();
      const movement = page.locator('.movement').filter({ hasText: expense });
      await movementSearch.fill('manutencao');
      await expect(movement).toBeVisible();
      await movement.getByRole('button', { name: 'Pagar com ActivoBank A' }).click();
      await expect(movement).toContainText('Concluída');
      await goToScreen(page, 'Mês');
      await page.getByRole('button', { name: 'Guardar plano inicial' }).click();
      await expect(page.getByRole('button', { name: 'Referência preservada' })).toBeDisabled();

      await goToScreen(page, 'Categorias', mobile);
      await expect(search).toHaveValue('');
      await search.fill('manutencao');
      await row(originalName).getByRole('button', { name: 'Editar' }).click();
      await expect(dialog.getByRole('heading', { name: 'Editar categoria' })).toBeVisible();
      await nameField.fill(newName);
      await page.screenshot({ path: info.outputPath('editar.png') });
      await confirm.click();
      await expect(catalog.getByText('Sem resultados para esta pesquisa')).toBeVisible();
      await search.fill('oficina');
      await row(newName).getByRole('button', { name: 'Arquivar' }).click();
      await expect(row(newName)).toContainText('Arquivada');
      await expect(page.getByRole('status').filter({ hasText: 'Categoria arquivada.' })).toBeVisible();
      await page.screenshot({ path: info.outputPath('arquivada.png') });

      await page.reload();
      await goToScreen(page, 'Categorias', mobile);
      await expect(row(newName)).toContainText('Arquivada');
      await expect(row(originalName)).toHaveCount(0);
      await goToScreen(page, 'Plano e movimentos');
      await movementSearch.fill('oficina');
      await movement.getByRole('button', { name: `Detalhe de ${expense}` }).click();
      await expect(dialog).toContainText(`Referência guardada: ${expense} · ActivoBank A · ${originalName}`);
      await expect(dialog.locator('.history')).toContainText('23,45');
      await page.screenshot({ path: info.outputPath('historico.png') });
      await dialog.getByRole('button', { name: 'Editar plano atual' }).click();
      await expect(categoryField).toHaveValue(newName);
      await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await addExpense.click();
      await categoryField.fill('oficina');
      await expect(dialog.getByRole('option', { name: newName, exact: true })).toHaveCount(0);
      await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();

      await goToScreen(page, 'Contas');
      const bank = page.locator('.account-card').filter({ has: page.getByText('ActivoBank A', { exact: true }) });
      await bank.getByRole('button', { name: 'Ver movimentos da conta' }).click();
      await expect(dialog.locator('.history > div').filter({ hasText: expense })).toContainText(newName);
      await dialog.getByRole('button', { name: 'Fechar', exact: true }).click();

      await goToScreen(page, 'Categorias', mobile);
      await row(newName).getByRole('button', { name: 'Reativar' }).click();
      await expect(row(newName)).not.toContainText('Arquivada');
      await expect(page.getByRole('status').filter({ hasText: 'Categoria reativada.' })).toBeVisible();
      await goToScreen(page, 'Plano e movimentos');
      await addExpense.click();
      await categoryField.fill('oficina');
      await expect(dialog.getByRole('option', { name: newName, exact: true })).toBeVisible();
    });
  });
}
