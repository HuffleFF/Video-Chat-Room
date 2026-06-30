import { test, expect, type Browser, type Page } from '@playwright/test';

/**
 * E2E-сценарии комнаты (TDD §11): мульти-контекст = несколько участников,
 * у каждого свои фейковые камера/микрофон. Каждый тест создаёт свою комнату.
 */

/** Создать комнату и войти; вернуть URL комнаты. */
async function createRoom(page: Page, name: string): Promise<string> {
  await page.goto('/');
  await page.getByPlaceholder('Ваше имя').fill(name);
  await page.getByRole('button', { name: 'Создать комнату' }).click();
  await page.waitForURL(/\/room\//);
  return page.url();
}

/** Войти в существующую комнату по ссылке. */
async function joinRoom(page: Page, url: string, name: string): Promise<void> {
  await page.goto(url);
  await page.getByPlaceholder('Ваше имя').fill(name);
  await page.getByRole('button', { name: 'Войти' }).click();
}

/** Новый изолированный участник (свой контекст и страница). */
async function newParticipant(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext();
  return ctx.newPage();
}

test('двое участников видят по две плитки', async ({ browser }) => {
  const a = await newParticipant(browser);
  const b = await newParticipant(browser);
  const url = await createRoom(a, 'Alice');
  await joinRoom(b, url, 'Bob');

  await expect(a.getByTestId('tile')).toHaveCount(2);
  await expect(b.getByTestId('tile')).toHaveCount(2);
});

test('сообщение чата видно всем', async ({ browser }) => {
  const a = await newParticipant(browser);
  const b = await newParticipant(browser);
  const url = await createRoom(a, 'Alice');
  await joinRoom(b, url, 'Bob');
  await expect(b.getByTestId('tile')).toHaveCount(2);

  await a.getByPlaceholder('Сообщение…').fill('привет всем');
  await a.getByRole('button', { name: 'Отправить' }).click();

  await expect(b.getByText('привет всем')).toBeVisible();
  await expect(a.getByText('привет всем')).toBeVisible();
});

test('тумблер микрофона меняет индикатор у других', async ({ browser }) => {
  const a = await newParticipant(browser);
  const b = await newParticipant(browser);
  const url = await createRoom(a, 'Alice');
  await joinRoom(b, url, 'Bob');
  await expect(b.getByTestId('tile')).toHaveCount(2);

  await a.getByRole('button', { name: 'Выключить микрофон' }).click();

  // У Bob в списке участников строка Alice показывает «микрофон выключен».
  const aliceRow = b.getByTestId('participant').filter({ hasText: 'Alice' });
  await expect(aliceRow.getByLabel('микрофон выключен')).toBeVisible();
});

test('пятый участник видит «Комната заполнена»', async ({ browser }) => {
  const a = await newParticipant(browser);
  const url = await createRoom(a, 'Alice');

  for (const name of ['Bob', 'Carol', 'Dave']) {
    const p = await newParticipant(browser);
    await joinRoom(p, url, name);
  }

  const e = await newParticipant(browser);
  await joinRoom(e, url, 'Eve');
  await expect(e.getByText('Комната заполнена')).toBeVisible();
});

test('выход участника убирает его плитку у остальных', async ({ browser }) => {
  const a = await newParticipant(browser);
  const b = await newParticipant(browser);
  const url = await createRoom(a, 'Alice');
  await joinRoom(b, url, 'Bob');
  await expect(a.getByTestId('tile')).toHaveCount(2);

  await b.getByRole('button', { name: 'Выйти' }).click();
  await expect(a.getByTestId('tile')).toHaveCount(1);
});

test('поздний участник видит историю чата', async ({ browser }) => {
  const a = await newParticipant(browser);
  const url = await createRoom(a, 'Alice');

  await a.getByPlaceholder('Сообщение…').fill('сообщение до входа Боба');
  await a.getByRole('button', { name: 'Отправить' }).click();
  await expect(a.getByText('сообщение до входа Боба')).toBeVisible();

  const b = await newParticipant(browser);
  await joinRoom(b, url, 'Bob');
  await expect(b.getByText('сообщение до входа Боба')).toBeVisible();
});
