import { expect, test, type Page } from '@playwright/test';
import { logout, mockLogin } from './helpers';

async function enter(page: Page, id: string) {
  await page.route('**/auth/mock', route => route.continue({ postData: JSON.stringify({ id }) }));
  await mockLogin(page, 'participant');
  await page.locator('.Vue-Toastification__toast').first().waitFor({ state: 'hidden' });
}

test('咖啡豆商店可預覽、取消、購買及替換，重新登入仍保留莊園裝飾', async ({ page }, info) => {
  test.setTimeout(75000);
  if (info.project.name === 'chromium') await page.setViewportSize({ width: 1280, height: 1020 });
  await enter(page, 'decor_owner');
  const home = page.locator('.farm-card .landscape');
  const journal = page.getByRole('dialog', { name: '莊園手記' });
  const button = (name: string | RegExp) => journal.getByRole('button', { name, exact: true });
  await page.getByRole('button', { name: /咖啡豆商店.*4 \/ 8/ }).click();
  await expect(journal.getByText('餘額 500 顆')).toBeVisible();
  await expect(journal.locator('.landscape [data-ornament="tabby"]')).toHaveCount(1);
  await expect(home.locator('[data-ornament="shiba"]')).toHaveCount(1);
  expect(await journal.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('shop.png'), scale: 'css' });
  await button('購買 · 20 顆').click();
  await button('取消').click();
  await expect(journal.getByText('餘額 500 顆')).toBeVisible();
  await button('購買 · 20 顆').click();
  await button('確認購買並擺放').click();
  await expect(journal.getByText('已購買並擺放')).toBeVisible();
  await expect(journal.getByText('餘額 480 顆')).toBeVisible();
  await button('關閉莊園手記').click();
  await expect(home.locator('[data-ornament="tabby"]')).toHaveCount(1);
  await expect(page.getByText('480', { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: info.outputPath('decor-home.png'), scale: 'css', fullPage: true });
  await page.getByRole('button', { name: /莊園裝飾.*擺放 4 件/ }).click();
  await button(/微笑柴犬/).click();
  await button('替換裝飾').click();
  await expect(journal.getByText('已擺放', { exact: true })).toBeVisible();
  await button('取下裝飾').click();
  await expect(journal.getByText('已取下，保留在收藏')).toBeVisible();
  await expect(home.locator('[data-ornament]')).toHaveCount(3);
  await button(/招福橘貓/).click();
  await button('擺放裝飾').click();
  await expect(journal.getByText('已擺放', { exact: true })).toBeVisible();
  await expect(journal.getByText('餘額 480 顆')).toBeVisible();
  await page.screenshot({ path: info.outputPath('decor.png'), scale: 'css' });
  await button('關閉莊園手記').click();
  await logout(page);
  await mockLogin(page, 'participant');
  await expect(home.locator('[data-ornament="tabby"]')).toHaveCount(1);
  await expect(home.locator('[data-ornament]')).toHaveCount(4);
  await expect(page.getByText('480', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /咖啡豆商店.*5 \/ 8/ })).toBeVisible();
});

test('莊園裝飾空收藏與餘額不足，首次收成後能購買', async ({ page }) => {
  await enter(page, 'decor_new');
  await page.goto('/?farm=decor');
  const journal = page.getByRole('dialog', { name: '莊園手記' });
  await journal.getByRole('button', { name: '逛咖啡豆商店' }).click();
  await expect(journal.getByText('還差 20 顆咖啡豆')).toBeVisible();
  await expect(journal.getByRole('button', { name: /購買/ })).toHaveCount(0);
  await journal.getByRole('button', { name: '回莊園賺豆' }).click();
  await page.getByRole('button', { name: '收成咖啡豆' }).click();
  await expect(page.getByText('20', { exact: true })).toBeVisible();
  await page.goto('/?farm=shop');
  await journal.getByRole('button', { name: '購買 · 20 顆' }).click();
  await journal.getByRole('button', { name: '確認購買並擺放' }).click();
  await expect(journal.getByText('餘額 0 顆')).toBeVisible();
  await journal.getByRole('button', { name: /田園風車/ }).click();
  await expect(journal.getByText('還差 240 顆咖啡豆')).toBeVisible();
  await journal.getByRole('button', { name: '關閉莊園手記' }).click();
  await expect(page.locator('.farm-card [data-ornament="mill"]')).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
});
