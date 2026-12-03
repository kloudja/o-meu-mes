import { expect, type Locator } from '@playwright/test';

const dates = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'full', timeZone: 'UTC' });
const months = new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric' });

export function calendarDay(calendar: Locator, iso: string) {
  return calendar.getByRole('button', { name: dates.format(new Date(`${iso}T00:00:00Z`)), exact: true });
}

export function calendarPopup(form: Locator) {
  return form.page().getByRole('dialog', { name: 'Calendário', exact: true });
}

export function monthPopup(form: Locator) {
  return form.page().getByRole('dialog', { name: 'Escolher mês', exact: true });
}

export async function chooseDate(form: Locator, iso: string, label = 'Data') {
  const field = form.getByRole('button', { name: label });
  const current = await field.locator('time').getAttribute('datetime');
  const calendar = calendarPopup(form);
  await field.click();
  const monthNumber = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
  const offset = monthNumber(iso) - monthNumber(current!);
  for (let years = Math.floor(Math.abs(offset) / 12); years > 0; years--) {
    await calendar.getByRole('button', { name: offset < 0 ? 'Ano anterior' : 'Ano seguinte' }).click();
  }
  for (let months = Math.abs(offset) % 12; months > 0; months--) {
    await calendar.getByRole('button', { name: offset < 0 ? 'Mês anterior' : 'Mês seguinte' }).click();
  }
  await calendarDay(calendar, iso).click();
  await expect(calendar).toHaveCount(0);
}

export async function chooseMonth(form: Locator, period: string, label = 'Mês') {
  const field = form.getByRole('button', { name: new RegExp(`^${label}\\b`) });
  const current = await field.locator('time').getAttribute('datetime');
  const calendar = monthPopup(form);
  await field.click();
  const targetYear = Number(period.slice(0, 4));
  const currentYear = Number(current!.slice(0, 4));
  const offset = targetYear - currentYear;
  for (let years = Math.abs(offset); years > 0; years--) {
    await calendar.getByRole('button', { name: offset < 0 ? 'Ano anterior' : 'Ano seguinte' }).click();
  }
  const date = new Date(0);
  date.setFullYear(targetYear, Number(period.slice(5)) - 1, 1);
  date.setHours(12, 0, 0, 0);
  await calendar.getByRole('button', { name: months.format(date), exact: true }).click();
  await expect(calendar).toHaveCount(0);
}
