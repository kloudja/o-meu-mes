import type { Locator, Page } from '@playwright/test';
import { createTestSpace, expect, registerOwner, test } from './application';
import { syntheticCredentials, test as authTest } from './identity-application';
import { goToScreen } from './navigation';

async function checkHeadingsSequential(page: Page, contextLabel: string) {
  const levels = await page.evaluate(() =>
    Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'))
      .filter((el) => {
        const style = getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden' && el.getClientRects().length > 0;
      })
      .map((el) => ({ level: Number(el.tagName.slice(1)), text: el.textContent?.trim() ?? '' })),
  );
  expect(levels.length, contextLabel).toBeGreaterThan(0);
  expect(levels[0].level, `${contextLabel} first heading: ${levels[0].text}`).toBe(1);
  for (let i = 1; i < levels.length; i++) {
    expect(
      levels[i].level - levels[i - 1].level,
      `${contextLabel}: heading skip ${levels[i - 1].level} ("${levels[i - 1].text}") -> ${levels[i].level} ("${levels[i].text}")`,
    ).toBeLessThanOrEqual(1);
  }
}

async function checkNoTinyVisibleText(page: Page, contextLabel: string) {
  const smallest = await page.evaluate(() => {
    const violations: string[] = [];
    for (const el of document.querySelectorAll('*')) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || el.getClientRects().length === 0) {
        continue;
      }
      if (el.classList.contains('sr-only')) continue;
      const hasDirectText = Array.from(el.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      );
      if (!hasDirectText) continue;
      const size = Number.parseFloat(style.fontSize);
      if (size < 11) violations.push(`${el.tagName}.${el.className}: ${size}px ("${el.textContent?.trim().slice(0, 30)}")`);
    }
    return violations;
  });
  expect(smallest, contextLabel).toEqual([]);
}

async function contrastOf(locator: Locator) {
  return locator.evaluate((node) => {
    const lum = (color: string) => {
      const m = color.match(/[\d.]+/g);
      if (!m || m.length < 3) return 0;
      const [r, g, b] = m.slice(0, 3).map((v) => {
        const s = Number(v) / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let bgNode: Element | null = node;
    while (bgNode && getComputedStyle(bgNode).backgroundColor === 'rgba(0, 0, 0, 0)') {
      bgNode = bgNode.parentElement;
    }
    const fg = lum(getComputedStyle(node).color);
    const bg = lum(bgNode ? getComputedStyle(bgNode).backgroundColor : 'rgb(255, 255, 255)');
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  });
}

test('T10 + T11 + T12 desktop 1366×768: shell unificado, grupos nav, larguras, contraste e WCAG', async ({
  page,
  openExamples,
}, info) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openExamples(page);
  await expect(page.locator('.app-shell')).toHaveAttribute('data-ready', 'true');

  // 1. Cabeçalho único unificado (sem cabeçalho duplo nem logo duplicado)
  await expect(page.locator('.space-bar')).toHaveCount(0);
  await expect(page.locator('.topbar')).toHaveCount(1);
  await expect(page.locator('.topbar-brand')).toContainText('O meu mês');
  await expect(page.locator('.sidebar .brand')).toHaveCount(0);
  const topbarBox = (await page.locator('.topbar').boundingBox())!;
  expect(topbarBox.height).toBeLessThanOrEqual(64);

  // 2. Sidebar sticky sem gap de 60px após scroll e overflow-y: auto
  await page.evaluate(() => window.scrollTo(0, 500));
  const sidebarBoxAfterScroll = (await page.locator('.sidebar').boundingBox())!;
  const topbarBoxAfterScroll = (await page.locator('.topbar').boundingBox())!;
  expect(sidebarBoxAfterScroll.y).toBeCloseTo(topbarBoxAfterScroll.y + topbarBoxAfterScroll.height, 1);
  expect(await page.locator('.sidebar').evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto');
  await page.screenshot({ path: info.outputPath('desktop-mes-scrolled.png') });
  await page.evaluate(() => window.scrollTo(0, 0));

  // 3. Dois grupos na navegação, ordem de 8 itens com Definições após Categorias, ícone distinto e badge
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await expect(nav.getByRole('group', { name: 'Este mês' }).getByRole('button')).toHaveText([
    'Mês',
    'Plano e movimentos',
    'Contas',
    'Poupanças',
  ]);
  await expect(nav.getByRole('group', { name: 'Configuração' }).getByRole('button')).toHaveText([
    /^Pagamentos recorrentes/,
    'Modelo Base',
    'Categorias',
    'Definições',
  ]);
  const planSvg = await nav.getByRole('button', { name: 'Plano e movimentos' }).locator('svg').innerHTML();
  const baseSvg = await nav.getByRole('button', { name: 'Modelo Base' }).locator('svg').innerHTML();
  expect(planSvg).not.toBe(baseSvg);
  await expect(nav.locator('.nav-badge')).toHaveCount(1);
  await expect(nav.getByRole('button', { name: /^Pagamentos recorrentes, 3 lembretes por rever$/ })).toBeVisible();

  // Dispensar todos os lembretes -> badge desaparece (nunca mostra 0)
  await goToScreen(page, 'Pagamentos recorrentes');
  for (const occ of ['occ-google', 'occ-car-annual', 'occ-prime']) {
    await page.getByTestId(occ).getByRole('button', { name: 'Dispensar neste mês' }).click();
  }
  await expect(nav.locator('.nav-badge')).toHaveCount(0);
  await expect(nav.getByRole('button', { name: 'Pagamentos recorrentes', exact: true })).toBeVisible();

  // 4. Semântica <aside>, headings sequenciais e ausência de micro-tipografia < 11px em todos os ecrãs
  await expect(page.locator('aside.sidebar')).toHaveAttribute('aria-label', 'Secções do espaço');
  for (const screenName of [
    'Mês',
    'Plano e movimentos',
    'Contas',
    'Poupanças',
    'Pagamentos recorrentes',
    'Modelo Base',
    'Categorias',
    'Definições',
  ]) {
    await goToScreen(page, screenName);
    await checkHeadingsSequential(page, `Desktop ${screenName}`);
    await checkNoTinyVisibleText(page, `Desktop ${screenName}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), screenName).toBe(
      true,
    );
  }

  // MovementFilters usa .sr-only no badge de contagem (sem span[aria-label])
  await goToScreen(page, 'Plano e movimentos');
  const filterBtn = page.getByRole('button', { name: /^Filtros/ });
  await filterBtn.click();
  const filterDlg = page.getByRole('dialog', { name: 'Filtros de movimentos' });
  await filterDlg.getByLabel('Estado').selectOption('pending');
  await filterDlg.getByRole('button', { name: 'Aplicar filtros', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Filtros (1 opção ativa)' })).toBeVisible();
  await expect(page.locator('.filter-button .pill span[aria-hidden="true"]')).toHaveText('1');
  await expect(page.locator('.filter-button .pill span[aria-label]')).toHaveCount(0);
  await expect(page.locator('.filter-button .pill .sr-only')).toHaveText(' (1 opção ativa)');

  // 5. Largura total de Categorias (alinhada ao rodapé) e Definições (catálogo = largura de Partilha)
  await goToScreen(page, 'Categorias');
  const catBox = (await page.getByRole('region', { name: 'Catálogo de categorias' }).boundingBox())!;
  const catFooterBox = (await page.locator('.page-footer').boundingBox())!;
  expect(catBox.width).toBeCloseTo(catFooterBox.width, 1);
  await page.screenshot({ path: info.outputPath('desktop-categorias.png') });

  await goToScreen(page, 'Definições');
  const sharingBox = (await page.getByRole('region', { name: 'Partilha' }).boundingBox())!;
  const accountsCatBox = (await page.getByRole('region', { name: 'Catálogo de contas' }).boundingBox())!;
  expect(accountsCatBox.width).toBeCloseTo(sharingBox.width, 1);
  const calloutContrast = await contrastOf(page.locator('.callout p').first());
  expect(calloutContrast).toBeGreaterThanOrEqual(6);
  await page.screenshot({ path: info.outputPath('desktop-definicoes.png') });

  // 6. Catálogo com role="list", aria-label por item e picker de cores acessíveis em Contas
  const accountsRegion = page.getByRole('region', { name: 'Catálogo de contas' });
  const accountList = accountsRegion.getByRole('list', { name: 'Lista de contas' });
  await expect(accountList).toBeVisible();
  await expect(accountList.getByRole('button', { name: 'Editar ActivoBank A', exact: true })).toBeVisible();
  await accountsRegion.getByRole('button', { name: 'Adicionar', exact: true }).click();
  const dlg = page.getByRole('dialog');
  const colorGroup = dlg.getByRole('group', { name: 'Cor de identificação' });
  await expect(colorGroup).toBeVisible();
  await expect(dlg.locator('input[type="color"]')).toHaveCount(0);
  await colorGroup.getByRole('button').first().click();
  await expect(colorGroup.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
  await dlg.getByRole('button', { name: 'Cancelar', exact: true }).click();
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 360, height: 800 },
]) {
  test.describe(`T10 + T11 + T12 móvel ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport, hasTouch: true, locale: 'pt-PT' });

    test('menu badge, modal CTA visível, scroll lock, calendário e alvos >=44px', async ({
      page,
      openExamples,
    }, info) => {
      await openExamples(page);
      await expect(page.locator('.app-shell')).toHaveAttribute('data-ready', 'true');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath(`mobile-${viewport.width}-mes.png`) });

      // Menu móvel com badge > 0 e grupos distintos
      const menuBtn = page.getByRole('button', { name: 'Menu', exact: true });
      await menuBtn.tap();
      const mobileNav = page.getByRole('navigation', { name: 'Navegação principal móvel' });
      await expect(mobileNav).toBeVisible();
      await expect(mobileNav.locator('.nav-badge')).toHaveText('3');
      await page.screenshot({ path: info.outputPath(`mobile-${viewport.width}-menu.png`) });
      await mobileNav.getByRole('button', { name: 'Plano e movimentos', exact: true }).tap();

      // Modal longo em móvel: html overflow hidden, footer fora do fieldset, CTA 100% dentro do viewport
      await page.getByRole('button', { name: 'Adicionar despesa ao plano' }).tap();
      const dlg = page.getByRole('dialog');
      await expect(dlg).toBeVisible();
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('hidden');
      expect(
        await dlg.evaluate((el) => {
          const footer = el.querySelector('.dialog-footer');
          const fieldset = el.querySelector('fieldset.form-fields');
          return !!footer && !!fieldset && !fieldset.contains(footer);
        }),
      ).toBe(true);
      const dateTrigger = dlg.getByRole('button', { name: /^Data prevista/ });
      expect((await dateTrigger.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const submitBtn = dlg.getByRole('button', { name: 'Confirmar', exact: true });
      const submitBox = (await submitBtn.boundingBox())!;
      expect(submitBox.height).toBeGreaterThanOrEqual(44);
      expect(submitBox.y + submitBox.height).toBeLessThanOrEqual(viewport.height);
      await page.screenshot({ path: info.outputPath(`mobile-${viewport.width}-modal.png`) });
      await dlg.getByRole('button', { name: 'Cancelar', exact: true }).tap();

      // DateField sem período fixo (Pagamentos recorrentes): botões do calendário >= 44×44px
      await goToScreen(page, 'Pagamentos recorrentes', true);
      await page.locator('.definition-row').first().getByRole('button', { name: 'Editar' }).tap();
      const recDlg = page.getByRole('dialog');
      await recDlg.getByRole('button', { name: /^Data de referência/ }).tap();
      for (const navLabel of ['Mês anterior', 'Mês seguinte']) {
        const navBox = (await recDlg.getByRole('button', { name: navLabel, exact: true }).boundingBox())!;
        expect(navBox.width, navLabel).toBeGreaterThanOrEqual(44);
        expect(navBox.height, navLabel).toBeGreaterThanOrEqual(44);
      }
      await recDlg.getByRole('button', { name: 'Cancelar', exact: true }).first().tap();
      await recDlg.getByRole('button', { name: 'Cancelar', exact: true }).tap();

      // Alvos >= 44px em Categorias e Definições
      await goToScreen(page, 'Categorias', true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const catRow = page.locator('.catalog-row').first();
      for (const btn of await catRow.getByRole('button').all()) {
        expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await page.screenshot({ path: info.outputPath(`mobile-${viewport.width}-categorias.png`) });

      await goToScreen(page, 'Definições', true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const accRow = page.getByRole('list', { name: 'Lista de contas' }).locator('.catalog-row').first();
      for (const btn of await accRow.getByRole('button').all()) {
        expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await page.screenshot({ path: info.outputPath(`mobile-${viewport.width}-definicoes.png`) });
    });
  });
}

authTest(
  'T10 + T11 + T12 identidade, perfil, partilha, selects uniformes e /privacidade',
  async ({ page, application, browser }, info) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const ownerData = syntheticCredentials();
    const owner = await registerOwner(page.request, application, ownerData);
    const space = await createTestSpace(page.request, application.url, owner, 'Espaço G5');
    await space.setup([{ type: 'month', period: '2026-11' }], '2026-11');

    // Login page e /privacidade: skip-link + <main id="main"> (desktop e móvel 390×844)
    const anonContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      locale: 'pt-PT',
    });
    try {
      const anon = await anonContext.newPage();
      await anon.goto(application.url);
      await expect(anon.locator('main#main')).toBeVisible();
      await expect(anon.getByRole('link', { name: 'Saltar para o conteúdo' })).toBeAttached();
      await anon.getByRole('button', { name: 'Criar conta', exact: true }).click();
      const countryBg = await anon.locator('select#country').evaluate((el) => getComputedStyle(el).backgroundImage);
      expect(countryBg).toContain('select-arrow');

      await anon.goto(`${application.url}/privacidade`);
      await expect(anon.locator('main#main')).toBeVisible();
      await expect(anon.getByRole('link', { name: 'Saltar para o conteúdo' })).toBeAttached();
      await checkHeadingsSequential(anon, '/privacidade');

      const mob = await mobileContext.newPage();
      await mob.goto(application.url);
      await expect(mob.locator('main#main')).toBeVisible();
      expect((await mob.getByRole('button', { name: 'Entrar', exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect((await mob.getByRole('button', { name: 'Criar conta', exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await mob.screenshot({ path: info.outputPath('mobile-390-login.png') });

      await mob.goto(`${application.url}/privacidade`);
      await expect(mob.locator('main#main')).toBeVisible();
      expect(await mob.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await mob.screenshot({ path: info.outputPath('mobile-390-privacidade.png') });
    } finally {
      await anonContext.close();
      await mobileContext.close();
    }

    // Sem espaço / criar espaço: radio buttons com mesmo name
    await page.goto(application.url);
    await page.getByLabel('Espaço', { exact: true }).selectOption('new');
    const quickRadio = page.getByRole('radio', { name: 'Começar rapidamente' });
    const configRadio = page.getByRole('radio', { name: 'Configurar agora' });
    expect(await quickRadio.getAttribute('name')).toBe(await configRadio.getAttribute('name'));
    expect(await quickRadio.getAttribute('name')).toBeTruthy();
    await page.getByRole('button', { name: 'Voltar ao espaço' }).click();

    // Select uniforme em SharingPanel e ExportSpace role="alert" em falha
    await goToScreen(page, 'Definições');
    const inviteRoleBg = await page
      .locator('select[name="role"]')
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundImage);
    expect(inviteRoleBg).toContain('select-arrow');
    await page.getByText('Exportação do espaço', { exact: true }).click();
    await page.route('**/api/export*', (route) =>
      route.fulfill({ status: 500, json: { message: 'Falha simulada de exportação.' } }),
    );
    await page.getByRole('button', { name: 'Guardar ficheiro JSON' }).click();
    await expect(page.locator('.privacy-export [role="alert"]')).toHaveText('Falha simulada de exportação.');
    await page.unroute('**/api/export*');

    // Notice de eliminação pendente não sobrepõe a sidebar
    await page.getByRole('button', { name: 'Definições do utilizador' }).click();
    await expect(page.locator('main#main')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Saltar para o conteúdo' })).toBeAttached();
    // Perfil e preferências: <dd> próximo de <dt> (sem vazio de ~500px) e <h1> sem first-letter uppercase forçado
    await expect(page.locator('h1')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    const dtBox = (await page.locator('.account-preferences dt').first().boundingBox())!;
    const ddBox = (await page.locator('.account-preferences dd').first().boundingBox())!;
    expect(ddBox.x - (dtBox.x + dtBox.width)).toBeLessThan(80);
    const h1FirstLetter = await page
      .locator('h1')
      .evaluate((el) => getComputedStyle(el, '::first-letter').textTransform);
    expect(h1FirstLetter).toBe('none');
    await page.screenshot({ path: info.outputPath('desktop-perfil.png') });

    await page.getByRole('button', { name: 'Gerir eliminação e encerramento' }).click();
    const spaceDetails = page.locator('details').filter({ has: page.locator('summary', { hasText: 'Espaço G5' }) });
    await spaceDetails.locator('summary').click();
    await spaceDetails.getByLabel('Confirmar palavra-passe').fill(ownerData.password);
    await spaceDetails.getByRole('button', { name: 'Confirmar ação no espaço' }).click();
    await expect(spaceDetails.locator('summary')).toContainText('Eliminação pendente');
    await page.getByRole('button', { name: 'Voltar aos espaços' }).click();

    await expect(page.locator('.space-access-notice')).toBeVisible();
    await expect(page.locator('.sidebar')).toBeVisible();
    const noticeBox = (await page.locator('.space-access-notice').boundingBox())!;
    const sidebarBox = (await page.locator('.sidebar').boundingBox())!;
    expect(sidebarBox.y).toBeGreaterThanOrEqual(noticeBox.y + noticeBox.height - 1);
    await page.screenshot({ path: info.outputPath('desktop-notice-sidebar.png') });
  },
);
