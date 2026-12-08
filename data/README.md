# 已核對門市匯入檔

`meeting-store-catalog.sql` 是 2026-12-08 的正式站門市快照，包含 7-ELEVEN 7,421 筆、全家 4,548 筆，共 11,969 筆。資料來源為[政府資料開放平臺](https://data.gov.tw/dataset/32086)、[7-ELEVEN 門市查詢](https://emap.pcsc.com.tw/)及[全家店舖查詢](https://www.family.com.tw/Marketing/StoreMap/)。

檔案包含品牌、縣市、行政區、店名和地址。這五個欄位完全相同的既有門市會跳過，重複匯入同一份快照不會新增重複資料。門市搬遷或更名時，請依最新來源核對再更新既有資料。

在儲存庫根目錄執行下列指令，可在獨立的本機 D1 建立資料表並匯入。

```powershell
npx wrangler d1 migrations apply free2free-db --local --persist-to .wrangler/store-catalog-local
npx wrangler d1 execute free2free-db --local --persist-to .wrangler/store-catalog-local --file data/meeting-store-catalog.sql
```

需要匯入正式站時，先確認正式 D1 已有遷移 `0009` 建立的門市資料表和唯一索引，再執行下列指令。

```powershell
npx wrangler d1 execute free2free-db --remote --env production --file data/meeting-store-catalog.sql
```
