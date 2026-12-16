import { expect, test, type Page } from '@playwright/test';
import { createMatch, mockLogin } from './helpers';

async function signIn(page: Page, id: string) {
  await page.route('**/auth/mock', route => route.continue({ postData: JSON.stringify({ id }) }));
  await mockLogin(page, 'participant');
}

test('有效開團需雙方確認，領取主揪專屬裝飾並在列表展示信用', async ({ page, browser, baseURL }, info) => {
  test.setTimeout(75000);
  const guest = await browser.newPage({ baseURL, viewport: page.viewportSize() });
  const reviews = (p: Page) => p.getByRole('heading', { name: '揪團互評' });
  try {
    await signIn(page, 'host_hero');
    await expect(page.getByText('再成功 1 團，解鎖皇冠橘貓')).toBeVisible();
    await page.getByRole('link', { name: '有揪團待確認' }).click();
    await page.getByRole('button', { name: '完成揪團', exact: true }).click();
    await page.getByRole('button', { name: '確認完成揪團' }).click();
    await expect(page.getByText('等待核准夥伴確認見面。')).toBeVisible();
    await expect(reviews(page)).toHaveCount(0);

    await signIn(guest, 'host_guest');
    await guest.goto('/my-matches');
    await guest.getByRole('tab', { name: /我參與的/ }).click();
    await guest.getByRole('link', { name: '確認見面' }).click();
    await guest.getByRole('button', { name: '我已見面' }).click();
    await guest.getByRole('button', { name: '確認完成揪團' }).click();
    await expect(reviews(guest)).toBeVisible();

    await page.reload();
    await expect(reviews(page)).toBeVisible();
    await expect(page.getByText('有效開團 3 次')).toBeVisible();
    await page.locator('#confirm-meeting').scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('confirmed.png'), animations: 'disabled' });
    await page.getByRole('link', { name: '查看莊園獎勵' }).click();
    const journal = page.getByRole('dialog', { name: '莊園手記' });
    await expect(journal).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(journal).toBeHidden();
    await page.getByRole('link', { name: '領取皇冠橘貓' }).click();
    await journal.getByRole('button', { name: '全部領取' }).click();
    await expect(journal.getByText('已入帳 1,580 顆咖啡豆')).toBeVisible();
    await journal.getByText('咖啡豆收支明細').click();
    await expect(journal.getByText('+1580', { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('host-rewards.png'), animations: 'disabled' });
    await journal.getByRole('button', { name: '擺放主揪限定裝飾' }).click();
    await journal.getByRole('button', { name: '擺放裝飾' }).click();
    await expect(page.locator('.farm-card [data-ornament="crownCat"]')).toHaveCount(1);
    await expect(page.getByText('再成功 7 團，解鎖焦糖金瓦')).toBeVisible();

    await createMatch(page, '羽毛球雙打 - 台北車站', '2099-11-20T12:00');
    const url = new URL(page.url()).pathname;
    await page.goto('/matches');
    const card = page.locator('article').filter({ has: page.locator('a[href="' + url + '"]') });
    await expect(card.getByText('有效開團 3 次')).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('host-list.png'), animations: 'disabled' });
  } finally {
    await guest.close();
  }
});
