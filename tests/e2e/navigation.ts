import type { Page } from '@playwright/test';

export async function goToScreen(page: Page, name: string, touch = false) {
  await page.locator('.app-shell[data-ready="true"]').waitFor();
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  const desktopNav = page.getByRole('navigation', { name: 'Navegação principal' });
  const mobileNav = page.getByRole('navigation', { name: 'Navegação principal móvel' });
  await page.waitForFunction(() => {
    const mobile = document.querySelector<HTMLElement>('.mobile-navigation');
    const sidebar = document.querySelector<HTMLElement>('.sidebar');
    if (!mobile || !sidebar) return false;
    const mVisible = getComputedStyle(mobile).display !== 'none';
    const sVisible = getComputedStyle(sidebar).display !== 'none';
    return mVisible !== sVisible;
  });
  const mobile = await menu.isVisible();
  if (mobile && (await menu.getAttribute('aria-expanded')) === 'false') await menu.click();
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const destination = (mobile ? mobileNav : desktopNav).getByRole('button', {
    name: new RegExp(`^${escaped}(?:,\\s+\\d+\\s+lembretes? por rever)?$`),
  });
  if (touch) await destination.tap();
  else await destination.click();
}
