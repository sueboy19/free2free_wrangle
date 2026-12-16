import { test, expect } from '@playwright/test';
import { mockLogin } from './helpers';

test('咖啡莊園僅登入後顯示，收成、每日任務與升級會保留', async ({ page }, info) => {
  const farm = page.getByRole('region', { name: '我的咖啡莊園' });
  await page.goto('/');
  await expect(page.getByRole('link', { name: '看咖啡優惠' })).toBeVisible();
  await expect(farm).toHaveCount(0);

  await mockLogin(page, 'organizer');
  await expect(farm.getByText('Lv.1', { exact: true })).toBeVisible();
  await expect(farm.getByText('0 / 3 完成')).toBeVisible();
  await expect(farm.getByRole('button', { name: /升級莊園/ })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.locator('.Vue-Toastification__toast').first().waitFor({ state: 'hidden' });
  await page.screenshot({ path: info.outputPath('farm.png'), scale: 'css', fullPage: true });
  await farm.getByRole('button', { name: '莊園說明與升級費用' }).click();
  const guide = page.getByRole('dialog');
  await expect(guide).toContainText('最多累積 24 小時');
  await expect(guide).toContainText('還差 30 顆');
  await guide.getByRole('button', { name: '關閉說明' }).click();

  await farm.getByRole('button', { name: '簽到', exact: true }).click();
  await expect(farm.getByText('1 / 3 完成')).toBeVisible();
  await farm.getByRole('button', { name: '收成咖啡豆' }).click();
  await expect(farm.getByText('2 / 3 完成')).toBeVisible();
  await expect(farm.getByRole('button', { name: /後收成/ })).toBeDisabled();
  await farm.getByRole('button', { name: '升級莊園 · 30 顆' }).click();
  await expect(farm.getByText('Lv.2', { exact: true })).toBeVisible();
  await farm.getByRole('button', { name: '去看看' }).click();
  await expect(page.getByRole('heading', { name: '咖啡優惠', exact: true })).toBeInViewport();
  await expect(farm.getByText('3 / 3 完成')).toBeVisible();

  await page.reload();
  await expect(farm.getByText('Lv.2', { exact: true })).toBeVisible();
  await expect(farm.getByText('每小時 8 顆 · 上限 192 顆')).toBeVisible();
  await expect(farm.getByText('10', { exact: true })).toBeVisible();
  await expect(farm.getByText('已完成')).toHaveCount(3);
});

test('莊園暫時無法載入時仍能瀏覽揪團與重試', async ({ page }) => {
  await page.route('**/farm', route => route.fulfill({ status: 503, json: { error: '暫時無法使用' } }), { times: 1 });
  await mockLogin(page, 'participant');
  await expect(page.getByRole('link', { name: '瀏覽揪團', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '重新載入莊園' }).click();
  await expect(page.getByText('Lv.1', { exact: true })).toBeVisible();
});

test('莊園手記可領獎、展示成就、查看咖啡圖鑑，重新整理保留進度', async ({ page }, info) => {
  if (info.project.name === 'chromium') await page.setViewportSize({ width: 1280, height: 1080 });
  await page.route('**/auth/mock', route => route.continue({ postData: JSON.stringify({ id: 'farm_visitor' }) }));
  await mockLogin(page, 'participant');
  const farm = page.getByRole('region', { name: '我的咖啡莊園' });
  const journal = page.getByRole('dialog', { name: '莊園手記' });
  await expect(farm.getByRole('button', { name: /揪團獎勵.*850/ })).toBeVisible();
  await page.locator('.Vue-Toastification__toast').first().waitFor({ state: 'hidden' });
  await page.screenshot({ path: info.outputPath('journal-home.png'), fullPage: true, scale: 'css' });
  await farm.getByRole('button', { name: /揪團獎勵/ }).click();
  await expect(journal.getByText('共完成 7 團')).toBeVisible();
  await page.screenshot({ path: info.outputPath('rewards.png'), scale: 'css' });
  await journal.getByRole('button', { name: '全部領取' }).click();
  await expect(journal.getByText('已入帳 850 顆咖啡豆')).toBeVisible();
  await expect(journal.getByRole('button', { name: '暫無可領獎勵' })).toBeDisabled();
  await journal.getByRole('button', { name: '成就稱號' }).click();
  await expect(journal.getByText('已解鎖 2 / 8 項')).toBeVisible();
  const title = journal.getByRole('listitem').filter({ hasText: '第一口咖啡' });
  await title.getByRole('button', { name: '展示稱號' }).click();
  await expect(title.getByText('展示中 · 取下稱號')).toBeVisible();
  await page.screenshot({ path: info.outputPath('achievements.png'), scale: 'css' });
  await journal.getByRole('button', { name: '咖啡圖鑑' }).click();
  await expect(journal.getByText('金冠杯 · 共 5 團')).toBeVisible();
  await expect(journal.getByText('已收集 3 / 7 個品牌')).toBeVisible();
  expect(await journal.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('brands.png'), scale: 'css' });
  await journal.getByRole('button', { name: '關閉莊園手記' }).click();
  await page.goto('/matches/2');
  await page.getByRole('link', { name: '查看莊園獎勵' }).click();
  await expect(journal.getByText('已領取', { exact: true })).toHaveCount(5);
  await journal.getByRole('button', { name: '關閉莊園手記' }).click();
  await expect(farm.getByText('850', { exact: true })).toBeVisible();
  await expect(farm.getByRole('button', { name: /成就稱號.*第一口咖啡/ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});
