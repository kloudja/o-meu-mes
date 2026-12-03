import { test as authTest, syntheticCredentials } from './identity-application';
import { createTestSpace, expect, registerOwner, test } from './application';
import { goToScreen } from './navigation';
import { monthPopup } from './calendar';
import type { APIRequestContext, Page } from '@playwright/test';

const period = '2026-11';
const dialog = (page: Page) => page.getByRole('dialog');

async function share(api: APIRequestContext, url: string, account: string, spaceId: string, data: object) {
  const response = await api.post(`${url}/api/sharing?spaceId=${spaceId}`, {
    headers: { Origin: url, 'X-Account': account },
    data,
  });
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

authTest('T04 SpaceChoice faz clamp quando proposeTransfer desaparece após submissão', async ({
  application,
  browser,
  page,
}) => {
  const ownerData = syntheticCredentials();
  const owner = await registerOwner(page.request, application, ownerData);
  const finance = await createTestSpace(page.request, application.url, owner, 'Espaço transferência segura');
  const guestContext = await browser.newContext({ locale: 'pt-PT' });
  try {
    const guestData = {
      ...syntheticCredentials(),
      email: 'convidado.g4@example.invalid',
      firstName: 'Marta',
      lastName: 'Gomes',
    };
    const guest = await registerOwner(guestContext.request, application, guestData);
    const invite = await share(page.request, application.url, owner, finance.spaceId, {
      action: 'issue',
      email: guestData.email,
      role: 'reader',
    });
    await share(guestContext.request, application.url, guest, finance.spaceId, {
      action: 'acceptInvite',
      code: invite.code,
    });

    await page.goto(application.url);
    await page.getByRole('button', { name: 'Definições do utilizador' }).click();
    await page.getByRole('button', { name: 'Gerir eliminação e encerramento' }).click();
    const spaceSummary = page.getByText('Espaço transferência segura · Ativo', { exact: true });
    await spaceSummary.click();
    const spaceDetails = page.locator('details').filter({ has: spaceSummary });
    const actionSelect = spaceDetails.getByLabel('Ação no espaço');
    await actionSelect.selectOption('proposeTransfer');
    await expect(spaceDetails.getByLabel('Novo proprietário')).toBeVisible();
    await spaceDetails.getByLabel('Confirmar palavra-passe').fill(ownerData.password);
    await spaceDetails.getByRole('button', { name: 'Confirmar ação no espaço' }).click();

    await expect(spaceDetails.getByText('Transferência · A aguardar aceitação')).toBeVisible();
    await expect(actionSelect).toHaveValue('deleteSpace');
    await expect(actionSelect.locator('option[value="proposeTransfer"]')).toHaveCount(0);
    await expect(spaceDetails.getByLabel('Novo proprietário')).toHaveCount(0);
    await expect(spaceDetails).toContainText('Durante sete dias todos os membros podem consultar');
  } finally {
    await guestContext.close();
  }
});

test('T04 erros nos modais, recuperação de inbox/recibo, AccountFunding retry false e FinanceApp', async ({
  page,
  openExamples,
  finance,
}) => {
  await openExamples(page);
  await goToScreen(page, 'Contas');
  const bankCard = page.locator('.account-card').filter({ has: page.getByText('ActivoBank A', { exact: true }) });
  await bankCard.getByRole('button', { name: 'Atualizar montante' }).click();
  await dialog(page).getByLabel('Saldo observado no banco (€)').fill('940');
  await dialog(page).getByLabel('Motivo da diferença').fill('Acerto inicial');
  await dialog(page).getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);

  await bankCard.getByRole('button', { name: 'Ver movimentos da conta' }).click();
  await dialog(page).getByRole('button', { name: 'Corrigir', exact: true }).click();
  const noteInput = dialog(page).getByLabel('Motivo da diferença');
  await noteInput.fill('');
  await dialog(page).getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(noteInput).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog(page).locator('#form-error')).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
  await dialog(page).getByRole('button', { name: 'Fechar', exact: true }).click();

  // Simular erro sem campo montado (ex.: código GOAL no modal de poupança com 1 objetivo ou erro em link)
  await goToScreen(page, 'Pagamentos recorrentes');
  await page.route('**/api/state*', async (route) => {
    if (route.request().method() === 'POST' && route.request().postDataJSON()?.action?.type === 'occurrence') {
      return route.fulfill({
        status: 422,
        json: { code: 'ACCOUNT', message: 'Erro simulado sem campo montado no diálogo.' },
      });
    }
    return route.continue();
  });
  await page.getByTestId('occ-car-annual').getByRole('button', { name: 'Associar a movimento existente' }).click();
  await dialog(page).getByLabel('Movimento existente').selectOption('insurance');
  await dialog(page).getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(dialog(page).locator('#form-error')).toHaveText('Erro simulado sem campo montado no diálogo.');
  await dialog(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.unroute('**/api/state*');

  // Falha de /api/requests GET não bloqueia a UI com "A confirmar gravação local…"
  let failInbox = true;
  await page.route('**/api/requests*', async (route) => {
    if (failInbox && route.request().method() === 'GET') {
      return route.fulfill({ status: 503, contentType: 'text/html', body: '<html>503</html>' });
    }
    return route.continue();
  });
  await page.reload();
  await expect(page.getByText('A confirmar gravação local…')).toHaveCount(0);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tentar novamente' })).toBeVisible();
  failInbox = false;
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(page.getByRole('button', { name: 'Tentar novamente' })).toHaveCount(0);
  await page.unroute('**/api/requests*');

  // Resposta perdida no pagamento de despesa -> Verificar confirmação preserva resultId e abre o registo no detalhe
  await goToScreen(page, 'Plano e movimentos');
  let abortStatePost = true;
  await page.route('**/api/state*', async (route) => {
    if (abortStatePost && route.request().method() === 'POST') {
      abortStatePost = false;
      const res = await route.fetch();
      expect(res.ok()).toBe(true);
      await route.abort('failed');
      return;
    }
    return route.continue();
  });
  await page.getByTestId('line-rent').getByRole('button', { name: 'Pagar com ActivoBank A', exact: true }).click();
  await expect(dialog(page).getByRole('button', { name: 'Verificar confirmação' })).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Verificar confirmação' }).click();
  const rentRow = page.getByTestId('line-rent');
  await expect(rentRow.getByRole('button', { name: 'Ver registo' })).toBeVisible();
  await rentRow.getByRole('button', { name: 'Ver registo' }).click();
  await expect(dialog(page).locator('.history [data-initial-focus]')).toHaveCount(1);
  await dialog(page).getByRole('button', { name: 'Fechar', exact: true }).click();
  await page.unroute('**/api/state*');

  // AccountFunding não fecha quando retry() devolve false
  await goToScreen(page, 'Contas');
  await page.getByRole('button', { name: /^Quanto transferir para cada conta/ }).click();
  let rejectBatch = true;
  await page.route('**/api/state*', async (route) => {
    if (rejectBatch && route.request().method() === 'POST') {
      rejectBatch = false;
      return route.fulfill({ status: 503, json: { code: 'STORAGE', message: 'Falha transitória de teste.' } });
    }
    return route.continue();
  });
  await dialog(page).getByRole('button', { name: /Registar \d+ transferências? já efetuadas?/ }).click();
  const verifyFunding = dialog(page).getByRole('button', { name: 'Verificar confirmação' });
  await expect(verifyFunding).toBeVisible();
  await verifyFunding.click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole('heading', { name: 'Quanto transferir para cada conta' })).toBeVisible();
  await page.unroute('**/api/state*');
  await dialog(page).getByRole('button', { name: 'Fechar', exact: true }).click();
  expect((await (await finance.read(period)).json()).state.months[period].events.filter((e: { type: string }) => e.type === 'transfer')).toHaveLength(0);
});

authTest('T04 FinanceApp sem meses mostra Verificar confirmação e evita duplo role="alert"', async ({
  page,
  application,
}) => {
  const owner = await registerOwner(page.request, application, syntheticCredentials());
  await createTestSpace(page.request, application.url, owner, 'Espaço inicial incerto');
  await page.route('**/api/state*', async (route) => {
    if (route.request().method() === 'POST') {
      return route.fulfill({ status: 503, json: { code: 'STORAGE', message: 'Erro temporário simulado.' } });
    }
    return route.continue();
  });
  await page.goto(application.url);
  await page.getByRole('button', { name: 'Criar primeiro mês' }).click();
  await expect(page.getByRole('alert')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Verificar confirmação' })).toBeVisible();
});

test('T05 Choice, MovementFilters, MonthField em Novo mês, contraste 2027 e reflow 320px', async ({
  page,
  openExamples,
}, info) => {
  await openExamples(page);
  await goToScreen(page, 'Plano e movimentos');

  // 1. Choice: texto não confirmado não mantém ID antigo, Tab confirma exato único, clique em Sem resultados não limpa, Escape restaura
  await page.getByTestId('line-services').getByRole('button', { name: 'Detalhe de Serviços Essenciais' }).click();
  await dialog(page).getByRole('button', { name: 'Parcial ou diferente' }).click();
  await dialog(page).getByLabel('Montante (€)', { exact: true }).fill('15');
  const source = dialog(page).getByRole('combobox', { name: 'Origem do dinheiro' });
  await source.fill('sant');
  // Submeter diretamente sem blur (simula requestSubmit / leitor de ecrã) -> ID antigo NÃO pode ficar ativo
  await dialog(page).locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit());
  await expect(source).toHaveAttribute('aria-invalid', 'true');
  await expect(source).toHaveValue('sant');
  await expect(dialog(page).locator('#form-error')).toBeVisible();

  await source.fill('zzz-sem-correspondencia');
  await dialog(page).getByText('Sem resultados').dispatchEvent('mousedown');
  await dialog(page).getByText('Sem resultados').click();
  await expect(source).toHaveValue('zzz-sem-correspondencia');

  await source.fill('Santander');
  await source.press('Tab');
  await expect(source).toHaveValue('Santander');
  await expect(source).not.toBeFocused();
  await dialog(page).getByRole('button', { name: 'Cancelar', exact: true }).click();

  // 2. MovementFilters: texto parcial em Banco não reverte para Todos e impede aplicar até escolher/limpar
  await page.getByRole('button', { name: 'Filtros' }).click();
  const bankFilter = dialog(page).getByRole('combobox', { name: 'Banco' });
  await bankFilter.fill('moey');
  await bankFilter.press('Tab');
  await expect(bankFilter).toHaveValue('moey');
  await dialog(page).getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(bankFilter).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog(page).getByRole('alert')).toContainText('Escolha um banco da lista');
  await dialog(page).getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(dialog(page)).toHaveCount(0);

  // 3. MonthField dentro de "Criar ou abrir mês" (Novo mês), contraste 2027, Escape, Mês atual e 320px
  await page.getByRole('button', { name: 'Novo mês', exact: true }).click();
  const newMonthDialog = dialog(page);
  const monthTrigger = newMonthDialog.getByRole('button', { name: /^Mês / });
  await expect(monthTrigger).toHaveAccessibleName('Mês dezembro de 2026');
  await monthTrigger.click();
  const monthCal = monthPopup(newMonthDialog);
  const nextYear = monthCal.getByRole('button', { name: 'Ano seguinte' });
  await nextYear.click();
  await expect(nextYear).toBeFocused();
  await expect(monthCal.getByRole('heading', { name: '2027' })).toBeVisible();
  await monthCal.getByRole('button', { name: 'janeiro de 2027', exact: true }).click();
  await expect(monthTrigger).toHaveAccessibleName('Mês janeiro de 2027');

  // Reabrir em 2027, verificar contraste do mês selecionado e testar Escape apenas no MonthField
  await monthTrigger.click();
  const selectedCellButton = monthCal.locator('td[aria-selected="true"] button');
  const contrast = await selectedCellButton.evaluate((el) => {
    const lum = (rgb: string) => {
      const [r, g, b] = rgb.match(/[\d.]+/g)!.slice(0, 3).map((v) => {
        const c = Number(v) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const fg = lum(getComputedStyle(el).color);
    const bg = lum(getComputedStyle(el).backgroundColor);
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
  await page.screenshot({ path: info.outputPath('monthfield-2027-desktop.png') });
  await page.keyboard.press('Escape');
  await expect(monthCal).toHaveCount(0);
  await expect(newMonthDialog).toBeVisible();

  await monthTrigger.click();
  await monthCal.getByRole('button', { name: 'Mês atual', exact: true }).click();
  await expect(monthCal).toHaveCount(0);

  // Reflow em 320px e 390px
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    await monthTrigger.click();
    expect(await monthCal.evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: info.outputPath(`monthfield-${width}.png`) });
    await page.keyboard.press('Escape');
  }
  await newMonthDialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
});

authTest('T06 reader acede a AccountFunding e Ver no plano; confirmações em 2 passos em linha', async ({
  application,
  browser,
  page,
}, info) => {
  const ownerData = syntheticCredentials();
  const owner = await registerOwner(page.request, application, ownerData);
  const finance = await createTestSpace(page.request, application.url, owner, 'Espaço partilhado T06');
  await finance.setup(
    [
      { type: 'month', period },
      { type: 'account', account: { id: 'act-a', name: 'ActivoBank A', color: '#2b6cb0', restricted: false } },
      { type: 'account', account: { id: 'san', name: 'Santander', color: '#c53030', restricted: false } },
      { type: 'category', category: { id: 'cat', name: 'Casa' } },
      { type: 'initial', source: 'a:act-a', amount: 50000 },
      { type: 'initial', source: 'a:san', amount: 0 },
      { type: 'line', line: { id: 'seguro', name: 'Seguro anual', kind: 'expense', accountId: 'san', categoryId: 'cat', plan: 10000 } },
      { type: 'execute', lineId: 'seguro', amount: 2500, date: '2026-11-05', source: 'a:act-a', complete: false },
      { type: 'recurring', definition: { id: 'rec-1', name: 'Subscrição Cloud', date: '2026-11-10', frequency: 'monthly', active: true, amount: 1000, accountId: 'act-a' } },
      { type: 'line', line: { id: 'base-only', name: 'Linha base teste', kind: 'expense', accountId: 'act-a', categoryId: 'cat', plan: 1500 }, target: 'base' },
      { type: 'line', line: { id: 'san-base', name: 'Seguro base', kind: 'expense', accountId: 'san', categoryId: 'cat', plan: 5000 }, target: 'base' },
      { type: 'month', period: '2026-12' },
    ],
    period,
  );
  // Abrir 2026-11 e adicionar ocorrência no plano para ter "Ver no plano"
  await finance.setup([{ type: 'occurrence', id: 'rec-1:2026-12', mode: 'add' }], '2026-12');

  // 1. Confirmação em 2 passos antes de Remover do plano atual / Modelo Base e Anular
  await page.goto(application.url);
  await page.getByLabel('Mês selecionado').selectOption('2026-11');
  await goToScreen(page, 'Plano e movimentos');
  await page.getByTestId('line-seguro').getByRole('button', { name: 'Detalhe de Seguro anual' }).click();
  await dialog(page).getByRole('button', { name: 'Anular', exact: true }).click();
  await expect(dialog(page).getByRole('region', { name: 'Confirmar anulação' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('confirmar-anulacao-desktop.png') });
  await dialog(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(dialog(page).getByRole('button', { name: 'Anular', exact: true })).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Anular', exact: true }).click();
  await dialog(page).getByRole('button', { name: 'Confirmar anulação', exact: true }).click();
  await expect(dialog(page)).toContainText('Anulado');
  await dialog(page).getByRole('button', { name: 'Fechar', exact: true }).click();

  await page.getByTestId('line-seguro').getByRole('button', { name: 'Detalhe de Seguro anual' }).click();
  await dialog(page).getByRole('button', { name: 'Editar plano atual' }).click();
  await dialog(page).getByRole('button', { name: 'Remover do plano atual' }).click();
  const removeConfirm = dialog(page).getByRole('region', { name: 'Confirmar remoção' });
  await expect(removeConfirm).toBeVisible();
  await removeConfirm.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(removeConfirm).toHaveCount(0);
  await dialog(page).getByRole('button', { name: 'Remover do plano atual' }).click();
  await dialog(page).getByRole('button', { name: 'Confirmar remoção', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId('line-seguro')).toHaveCount(0);

  await goToScreen(page, 'Modelo Base');
  await page.getByTestId('line-base-only').getByRole('button', { name: 'Editar', exact: true }).click();
  await dialog(page).getByRole('button', { name: 'Remover do Modelo Base' }).click();
  await expect(dialog(page).getByRole('region', { name: 'Confirmar remoção' })).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Confirmar remoção', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId('line-base-only')).toHaveCount(0);

  // 2. Acesso de Leitor (reader) a AccountFunding e Ver no plano
  const readerContext = await browser.newContext({ locale: 'pt-PT', viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    const readerData = { ...syntheticCredentials(), email: 'leitor.g4@example.invalid', firstName: 'Rita', lastName: 'Leitora' };
    const reader = await registerOwner(readerContext.request, application, readerData);
    const invite = await share(page.request, application.url, owner, finance.spaceId, {
      action: 'issue',
      email: readerData.email,
      role: 'reader',
    });
    await share(readerContext.request, application.url, reader, finance.spaceId, {
      action: 'acceptInvite',
      code: invite.code,
    });

    const readerPage = await readerContext.newPage();
    await readerPage.goto(application.url);
    await readerPage.getByLabel('Mês selecionado').selectOption('2026-12');
    await goToScreen(readerPage, 'Contas', true);
    const fundingLaunch = readerPage.getByRole('button', { name: /^Quanto transferir para cada conta/ });
    await expect(fundingLaunch).toBeEnabled();
    await fundingLaunch.click();
    await expect(dialog(readerPage).getByRole('heading', { name: 'Quanto transferir para cada conta' })).toBeVisible();
    await expect(dialog(readerPage).getByRole('button', { name: 'Preparar esta transferência' }).first()).toBeDisabled();
    await expect(dialog(readerPage).getByRole('button', { name: /Registar \d+ transferências? já efetuadas?/ })).toBeDisabled();
    await readerPage.screenshot({ path: info.outputPath('reader-account-funding-390.png') });
    await dialog(readerPage).getByRole('button', { name: 'Fechar', exact: true }).click();

    await goToScreen(readerPage, 'Pagamentos recorrentes', true);
    const occCard = readerPage.getByTestId('occ-rec-1');
    const viewInPlan = occCard.getByRole('button', { name: 'Ver no plano', exact: true });
    await expect(viewInPlan).toBeEnabled();
    await viewInPlan.click();
    await expect(dialog(readerPage)).toBeVisible();
    await expect(dialog(readerPage)).toContainText('Subscrição Cloud');
  } finally {
    await readerContext.close();
  }
});
