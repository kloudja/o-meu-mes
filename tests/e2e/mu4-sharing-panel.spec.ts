import type { Locator } from '@playwright/test';
import { registerOwner } from './application';
import { expect, syntheticCredentials, test } from './identity-application';
import { goToScreen } from './navigation';

const spaceName = 'Planeamento familiar com despesas da casa, férias e o Fundo de Emergência';

async function expectMember(list: Locator, name: string, role: string, self: boolean) {
  const row = list.getByRole('listitem').filter({ hasText: name });
  await expect(row.getByText(name, { exact: true })).toBeVisible();
  const roleLabel = row.locator('.share-member-role');
  await expect(roleLabel).toBeVisible();
  await expect(roleLabel).toHaveText(role);
  await expect(row.getByText('tu', { exact: true })).toHaveCount(self ? 1 : 0);
  if (self) await expect(row.getByText('tu', { exact: true })).toBeVisible();
}

for (const width of [1366, 360]) {
  test(`Partilha distingue o espaço, a privacidade e os membros a ${width} px`, async ({
    application,
    browser,
    page,
  }, info) => {
    const viewport = { width, height: width === 360 ? 800 : 900 };
    await page.setViewportSize(viewport);
    const ownerData = syntheticCredentials();
    const ownerName = `${ownerData.firstName} ${ownerData.lastName}`;
    const owner = await registerOwner(page.request, application, ownerData);
    await page.goto('/');
    await page.getByLabel('Nome do espaço').fill(spaceName);
    await page.getByRole('radio', { name: 'Configurar agora' }).check();
    await page.getByRole('button', { name: 'Criar espaço', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Ainda sem meses' })).toBeVisible();

    const panel = page.getByRole('region', { name: 'Partilha' });
    const members = panel.getByRole('list', { name: 'Membros' });
    const name = panel.getByRole('definition').filter({ hasText: spaceName });
    const privacy = panel.getByRole('definition').filter({ hasText: /^Espaço (privado|partilhado)$/ });
    await expect(name).toHaveText(spaceName);
    await expect(privacy).toHaveText('Espaço privado');
    await expect(members.getByRole('listitem')).toHaveCount(1);
    await expectMember(members, ownerName, 'Proprietário', true);
    expect(await name.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath('configuracao-privado.png'), animations: 'disabled' });

    const spaceId = await page.getByLabel('Espaço', { exact: true }).inputValue();
    await page.getByRole('button', { name: 'Criar primeiro mês' }).click();
    await goToScreen(page, 'Definições');
    await expect(privacy).toHaveText('Espaço privado');
    await expectMember(members, ownerName, 'Proprietário', true);
    await page.screenshot({ path: info.outputPath('definicoes-privado.png'), animations: 'disabled' });

    const guestContext = await browser.newContext({ viewport, locale: 'pt-PT' });
    try {
      const guestData = {
        ...syntheticCredentials(),
        email: 'bruno.qa@example.invalid',
        firstName: 'Bruno',
        lastName: 'Sintético',
      };
      const guestName = `${guestData.firstName} ${guestData.lastName}`;
      const guest = await registerOwner(guestContext.request, application, guestData);
      const origin = application.url;
      const issued = await page.request.post(`${origin}/api/sharing?spaceId=${spaceId}`, {
        headers: { Origin: origin, 'X-Account': owner },
        data: { action: 'issue', email: guestData.email, role: 'reader' },
      });
      expect(issued.ok()).toBe(true);
      const { code } = await issued.json();
      const accepted = await guestContext.request.post(`${origin}/api/sharing`, {
        headers: { Origin: origin, 'X-Account': guest },
        data: { action: 'acceptInvite', code },
      });
      expect(accepted.ok()).toBe(true);

      await page.reload();
      await goToScreen(page, 'Definições');
      await expect(name).toHaveText(spaceName);
      await expect(privacy).toHaveText('Espaço partilhado');
      await expect(members.getByRole('listitem')).toHaveCount(2);
      await expectMember(members, ownerName, 'Proprietário', true);
      await expectMember(members, guestName, 'Leitor', false);
      await expect(members.getByRole('button', { name: 'Guardar papel' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath('definicoes-partilhado.png'), animations: 'disabled' });

      const guestPage = await guestContext.newPage();
      await guestPage.goto(origin);
      await goToScreen(guestPage, 'Definições');
      const guestPanel = guestPage.getByRole('region', { name: 'Partilha' });
      const guestMembers = guestPanel.getByRole('list', { name: 'Membros' });
      await expect(guestPanel.getByText('Espaço partilhado', { exact: true })).toBeVisible();
      await expectMember(guestMembers, ownerName, 'Proprietário', false);
      await expectMember(guestMembers, guestName, 'Leitor', true);
      await expect(guestPanel.getByRole('button', { name: 'Guardar papel' })).toHaveCount(0);
      await guestPage.screenshot({ path: info.outputPath('definicoes-leitor.png'), animations: 'disabled' });
    } finally {
      await guestContext.close();
    }
  });
}
