import { expect, test, type Page } from '@playwright/test';
import { mockLogin } from './helpers';

async function enter(page: Page) {
  await page.route('**/auth/mock', route => route.continue({ postData: JSON.stringify({ id: 'festival_grower' }) }));
  await mockLogin(page, 'participant');
  await page.locator('.Vue-Toastification__toast').first().waitFor({ state: 'hidden' });
}

test('莊園排行榜可切換範圍及等級，僅好友能看到名字', async ({ page }, info) => {
  if (info.project.name === 'chromium') await page.setViewportSize({ width: 1280, height: 950 });
  await enter(page);
  const journal = page.getByRole('region', { name: '莊園排行榜' });
  const open = page.getByRole('button', { name: /莊園排行榜.*本週 118 顆/ });
  await expect(open).toBeVisible();
  await page.screenshot({ path: info.outputPath('festival-home.png'), fullPage: true, scale: 'css' });
  await open.click();
  await expect(journal.getByText('第 3 名', { exact: true })).toBeVisible();
  await expect(journal).not.toContainText('小秋');
  await expect(journal).not.toContainText('小冬');
  expect(await journal.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('board.png'), scale: 'css' });
  await journal.getByRole('button', { name: '好友榜' }).click();
  await expect(journal.getByText('第 1 名', { exact: true })).toBeVisible();
  await expect(journal.getByText('小秋')).toBeVisible();
  await expect(journal.getByRole('listitem')).toHaveCount(2);
  await journal.getByRole('button', { name: '莊園等級' }).click();
  await expect(journal.getByText('Lv.3')).toBeVisible();
  await page.route('**/farm/leaderboard?*', r => r.fulfill({ status: 503, json: {} }), { times: 1 });
  await journal.getByRole('button', { name: '全站榜' }).click();
  await expect(journal.getByRole('alert')).toContainText('無法載入排行榜');
  await journal.getByRole('button', { name: '更新', exact: true }).click();
  await expect(journal.getByText('Lv.6')).toBeVisible();
});

test('限時活動可從首頁領獎、更新餘額，重整後不會重領', async ({ page }, info) => {
  if (info.project.name === 'chromium') await page.setViewportSize({ width: 1280, height: 950 });
  await enter(page);
  const journal = page.getByRole('dialog', { name: '莊園手記' });
  await page.getByRole('button', { name: /限時活動.*30 顆待領/ }).click();
  await expect(journal.getByText(/剩餘/)).toBeVisible();
  await expect(journal.getByText(/下週預告/)).toBeVisible();
  expect(await journal.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('festival.png'), scale: 'css' });
  await journal.getByRole('button', { name: /領取活動獎勵.*30/ }).click();
  await expect(journal.getByText('已入帳 30 顆咖啡豆')).toBeVisible();
  await journal.getByRole('button', { name: '關閉莊園手記' }).click();
  await expect(page.getByText('30', { exact: true })).toBeVisible();
  await page.goto('/?farm=event');
  await expect(journal.getByText('已領取', { exact: true })).toBeVisible();
  await expect(journal.getByRole('button', { name: /領取活動獎勵/ })).toHaveCount(0);
  await journal.getByRole('button', { name: '莊園排行榜' }).click();
  await expect(journal.getByText('118 顆').first()).toBeVisible();
  await journal.getByRole('button', { name: '關閉莊園手記' }).click();
  await expect(page).toHaveURL(/\/$/);
});
