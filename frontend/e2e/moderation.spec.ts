import { test, expect } from '@playwright/test';

test('團員回報、管理者隱藏及恢復評價，雙方可查看處理通知', async ({ page }) => {
  test.setTimeout(60_000);
  const matchId = 955;
  const title = '爭議流程測試揪團';
  const privateReason = '這段回報內容僅供管理者審查';
  const original = { id: 81, score: 2, comment: '待審查的原始評價' };
  let role = 2;
  let reviewCaseId = 0;
  let disputeCaseId = 0;
  let hidden = false;
  const created_at = '2026-12-09 01:25:00';
  const history: { id: number; action: string; note: string; created_at: string; admin_name: string; review_id: number }[] = [];
  const read = new Set<string>();

  await page.addInitScript(() => {
    const id = Number(sessionStorage.getItem('moderation-viewer') || 2);
    sessionStorage.setItem('auth_token', `moderation-${id}`);
    sessionStorage.setItem('user', JSON.stringify({ id, name: ['','測試主揪','測試團員','測試管理員'][id], is_admin: id === 3 }));
  });

  async function switchRole(viewer: number, path: string) {
    role = viewer;
    await page.evaluate((id) => sessionStorage.setItem('moderation-viewer', String(id)), role);
    await page.goto(path);
  }

  await page.route(`**/matches/${matchId}`, (route) => {
    if (route.request().isNavigationRequest()) return route.continue();
    const isGuest = role === 2;
    const partner = isGuest ? { id: 1, name: '測試主揪' } : { id: 2, name: '測試團員' };
    const review = hidden ? { id: original.id, hidden } : { ...original, hidden };
    return route.fulfill({ json: { data: {
      id: matchId, status: 'completed', organizer_id: 1, organizer_name: '測試主揪',
      match_time: '2020-05-08T04:20:00.000Z', participation_status: isGuest ? 'approved' : null,
      activity: { title }, review_partners: [{ ...partner, sent: isGuest ? null : review, received: isGuest ? review : null }],
      dispute_partners: [partner],
    } } });
  });
  await page.route(`**/matches/${matchId}/disputes`, (route) => {
    expect(route.request().headers().authorization).toBe('Bearer moderation-2');
    expect(route.request().postDataJSON()).toEqual({ counterpart_id: 1, reason: '集合時間有爭議' });
    disputeCaseId = 92;
    return route.fulfill({ status: 201, json: { data: { id: disputeCaseId } } });
  });
  await page.route('**/reviews/81/report', (route) => {
    expect(route.request().headers().authorization).toBe('Bearer moderation-2');
    expect(route.request().postDataJSON()).toEqual({ reason: privateReason });
    reviewCaseId = 91;
    return route.fulfill({ status: 201, json: { data: { id: reviewCaseId } } });
  });
  await page.route('**/admin/security', r => r.fulfill({ json: { data: [] } }));
  await page.route('**/admin/activities', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/admin/locations', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/admin/moderation/cases?*', (route) => {
    const status = new URL(route.request().url()).searchParams.get('status');
    const reviewStatus = history.length > 0 ? 'resolved' : 'open';
    const cases = [
      { id: reviewCaseId, kind: 'review', status: reviewStatus, match_title: title, created_at },
      { id: disputeCaseId, kind: 'dispute', status: 'open', match_title: title, created_at },
    ].filter((record) => record.id && record.status === status);
    return route.fulfill({ json: { data: cases, next_before: null } });
  });
  await page.route('**/admin/moderation/cases/91', (route) => route.fulfill({ json: { data: {
    id: 91, kind: 'review', status: history.length > 0 ? 'resolved' : 'open', match_id: matchId,
    match_status: 'completed', match_title: title, organizer_id: 1, reporter_id: 2, reporter_name: '測試團員',
    counterpart_id: 1, counterpart_name: '測試主揪', reporter_participation: 'approved', reason: privateReason,
    version: history.length, history, reviews: [{ ...original, hidden: Number(hidden), reviewer_name: '測試主揪', reviewee_name: '測試團員' }],
  } } }));
  await page.route('**/admin/moderation/cases/91/actions', (route) => {
    expect(route.request().headers().authorization).toBe('Bearer moderation-3');
    const { action, note, version, review_id } = route.request().postDataJSON();
    expect(version).toBe(history.length);
    expect(review_id).toBe(81);
    expect(action).toBe(hidden ? 'restore' : 'hide');
    hidden = action === 'hide';
    history.unshift({ id: history.length + 1, action, note, review_id, created_at, admin_name: '測試管理員' });
    return route.fulfill({ status: 201, json: { success: true } });
  });
  await page.route('**/notifications', (route) => {
    if (route.request().isNavigationRequest()) return route.continue();
    expect(route.request().headers().authorization).toBe(`Bearer moderation-${role}`);
    return route.fulfill({ json: { data: history.map(({ id, note, action }) => ({
      id, note, action, kind: 'review', match_id: matchId, match_title: title, created_at, is_read: Number(read.has(`${role}-${id}`)),
    })), next_before: null } });
  });
  await page.route('**/notifications/1/read', (route) => {
    expect(route.request().method()).toBe('PUT');
    read.add(`${role}-1`);
    return route.fulfill({ json: { success: true } });
  });
  await page.route(`**/matches/${matchId}/participants`, (route) => route.fulfill({ json: { data: [] } }));

  await page.goto(`/matches/${matchId}`);
  await page.getByRole('button', { name: '檢舉', exact: true }).click();
  const report = page.getByRole('dialog', { name: '檢舉評價' });
  await expect(report.getByRole('button', { name: '送出回報' })).toBeDisabled();
  await report.getByLabel('檢舉原因').fill(privateReason);
  await report.getByRole('button', { name: '送出回報' }).click();
  await expect(report.getByRole('status')).toContainText('案件 #91');
  await report.getByRole('button', { name: '關閉' }).click();
  await page.getByRole('button', { name: '回報爭議' }).click();
  const dispute = page.getByRole('dialog', { name: '回報爭議' });
  await expect(dispute.getByText('回報對象：測試主揪')).toBeVisible();
  await dispute.getByLabel('爭議說明').fill('集合時間有爭議');
  await dispute.getByRole('button', { name: '送出回報' }).click();
  await expect(dispute.getByRole('status')).toContainText('案件 #92');

  await switchRole(3, '/admin');
  await page.getByRole('button', { name: '爭議與檢舉' }).click();
  await expect(page.getByRole('button', { name: /揪團爭議 #92/ })).toBeVisible();
  await page.getByRole('button', { name: /評價檢舉 #91/ }).click();
  await expect(page.getByText(privateReason, { exact: true })).toBeVisible();
  await expect(page.getByText(original.comment, { exact: true })).toBeVisible();
  await page.getByLabel('處理方式').selectOption({ label: '隱藏評價' });
  await page.getByLabel('處理說明（雙方可見）').fill('已完成審查，評價暫時隱藏');
  await page.getByRole('button', { name: '儲存並通知雙方' }).click();
  await expect(page.getByText('已儲存處理紀錄，並送出站內通知給雙方。')).toBeVisible();
  await expect(page.getByText(original.comment, { exact: true })).toBeVisible();

  await switchRole(2, `/matches/${matchId}`);
  await expect(page.getByText('此評價已隱藏', { exact: true })).toBeVisible();
  await expect(page.getByText(original.comment, { exact: true })).toHaveCount(0);
  await page.goto('/notifications');
  await expect(page.getByText('已完成審查，評價暫時隱藏')).toBeVisible();
  await expect(page.getByText(privateReason)).toHaveCount(0);
  await page.getByRole('button', { name: '標為已讀' }).click();
  await expect(page.getByText('未讀', { exact: true })).toHaveCount(0);

  await switchRole(3, '/admin');
  await page.getByRole('button', { name: '爭議與檢舉' }).click();
  await page.getByLabel('案件狀態').selectOption('resolved');
  await page.getByRole('button', { name: /評價檢舉 #91/ }).click();
  await page.getByLabel('處理方式').selectOption({ label: '恢復評價' });
  await page.getByLabel('處理說明（雙方可見）').fill('複查後恢復原評價');
  await page.getByRole('button', { name: '儲存並通知雙方' }).click();
  await expect(page.getByText('複查後恢復原評價', { exact: true })).toBeVisible();

  await switchRole(1, '/notifications');
  await expect(page.getByText('複查後恢復原評價')).toBeVisible();
  await expect(page.getByText('已完成審查，評價暫時隱藏')).toBeVisible();
  await expect(page.getByText('未讀', { exact: true })).toHaveCount(2);
  await page.goto(`/matches/${matchId}`);
  await expect(page.getByText(original.comment, { exact: true })).toBeVisible();
});
