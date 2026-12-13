# E2E 測試文件說明

## 概述

本目錄包含 End-to-End (E2E) 測試，用於驗證整個系統的業務邏輯和 API 行為。

## 測試文件

| 文件                        | 說明                                         | 測試數量 |
| --------------------------- | -------------------------------------------- | -------- |
| `helpers.ts`                | 測試輔助函數（mock 登入、API 請求包裝等）    | -        |
| `test-flow.test.ts`         | 揪團完整流程測試（vitest）                   | 1        |
| `concurrent-join.test.ts`   | 競態條件 - 並發參與測試                      | 2        |
| `capacity-check.test.ts`    | 一般活動報名與容量驗證                       | 3        |
| `review-validation.test.ts` | 審核驗證測試                                 | 7        |
| `review-permission.test.ts` | 評分權限驗證測試                             | 3        |

## 如何運行測試

在專案根目錄執行 `npm run test:e2e`，只跑 16 項 API 測試。完整的 98 項測試請用 [`npm run e2e`](../../README.md#e2e-測試)。

腳本會建立新的本機 D1、載入測試資料並啟動本機 Worker。Vitest 在 Node 中依序執行各測試檔案，透過 HTTP 呼叫這個 Worker。新增 API 測試時請使用 `helpers.ts` 匯出的 `BASE_URL` 或輔助函數，讓清理請求也走同一個暫存環境。

## 測試結果說明

### 1. 競態條件測試 (`concurrent-join.test.ts`)

目的：驗證多個用戶同時參與揪團不會產生重複記錄

測試場景：

- 並發參與揪團不應產生重複記錄
- 不同用戶同時參與應該都能成功

預期結果：第一個請求成功，其餘請求失敗並返回「您已經參與過此揪團」

### 2. 揪團容量驗證測試 (`capacity-check.test.ts`)

一般活動可同時保留多筆待審核報名，並驗證主揪不能報名自己的揪團、參加者不能重複報名。

買一送一的整合測試涵蓋同時核准、額滿阻擋、撤回後釋出名額，以及多件促銷的識別。

### 3. 審核驗證測試 (`review-validation.test.ts`)

目的：驗證審核邏輯正確工作

測試場景：

- 主揪可以批准參與者
- 主揪可以拒絕參與者
- 不能審核已完成的揪團
- 不能審核已取消的揪團
- 參與者不能審核其他參與者
- 不能使用無效的審核狀態
- 不能審核不存在的參與者

預期結果：所有權限檢查正確阻止不合法的操作

### 4. 評分權限驗證測試 (`review-permission.test.ts`)

目的：驗證評分權限檢查正常工作

測試場景：

- 完成揪團後，主揪與已核准的參加者可以互評，每個方向各一次，留言選填。
- 待審核及未報名的用戶無法互評，系統拒絕自評。
- 評分必須是 1 至 5 的整數，並提供揪團與評價對象。

預期結果：所有權限檢查正確阻止不合法的評分

## 測試輔助函數

`helpers.ts` 提供了以下函數：

- `mockLogin()` - Mock 登入獲取 token（使用標準化測試用戶）
- `createMatch()` - 創建揪團
- `joinMatch()` - 申請加入揪團
- `concurrentJoin()` - 並發參與揪團（用於競態條件測試）
- `reviewParticipant()` - 審核參與者
- `closeMatch()` - 關閉揪團
- `createReview()` - 創建評分

## 參考資料

- [Vitest 文檔](https://vitest.dev/)
- [@cloudflare/vitest-pool-workers 文檔](https://github.com/cloudflare/vitest-pool-workers)
- [Hono 測試文檔](https://hono.dev/docs/testing/)
- [OPTIMIZATION_REPORT.md](../../OPTIMIZATION_REPORT.md)
- [TEST_DATA_MANAGEMENT.md](../../docs/TEST_DATA_MANAGEMENT.md) - 測試資料管理方案
