# 已核對門市匯入檔

## 便利商店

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

## 飲料店

`beverage-store-catalog.sql` 是 2026-12-08 的臺灣飲料店門市快照，涵蓋 21 個縣市、273 個行政區，共 **2,401 筆**。店名與地址以品牌門市據點為準，其中 570 筆也能依地址對上[經濟部飲料店業開放資料](https://data.gov.tw/dataset/32685)的核准設立紀錄。公司或加盟業者的登記地址可能與實際店址不同。

| 品牌 | 門市數 | 門市來源 |
| --- | ---: | --- |
| 清心福全 | 873 | [官網門市查詢](https://www.chingshin.tw/store.php) |
| 可不可熟成茶行 | 259 | [官網門市據點](https://kebuke.com/store/) |
| 麻古茶坊 | 365 | [官網分店](https://macutea.com.tw/shop.php) |
| 迷客夏 | 335 | [官網臺灣門市](https://www.milksha.com/store_detail.php?uID=1) |
| 龜記茗品 | 131 | [官網門市據點](https://www.guiji-group.com/location) |
| 茶之魔手 | 438 | [官網服務據點](https://www.teamagichand.com.tw/store/) |

快照涵蓋上述六個品牌，篩除重複門市、兩個標示特殊的廠區門市及四個行政區無法確認的地址。匯入欄位、重複匯入及既有門市處理方式與便利商店快照相同。先套用遷移 `0010`，再獨立匯入這份快照。

```powershell
npx wrangler d1 migrations apply free2free-db --local --persist-to .wrangler/store-catalog-local
npx wrangler d1 execute free2free-db --local --persist-to .wrangler/store-catalog-local --file data/beverage-store-catalog.sql
```

正式站使用前，確認 D1 遷移 `0010` 已套用，再匯入資料並部署支援飲料店品牌的後端與前端。

```powershell
npx wrangler d1 execute free2free-db --remote --env production --file data/beverage-store-catalog.sql
```

## 50 嵐與 CoCo 都可

`50lan-coco-store-catalog.sql` 是 2026-12-08 核對的門市快照，涵蓋 18 個縣市與 173 個行政區，共 **770 筆**。店名和門牌取自下列品牌點餐頁，縣市和行政區按[國土測繪中心行政區資料](https://data.gov.tw/dataset/102011)整理。新竹清大店和新竹東門店的點餐地址省略行政區，依[經濟部飲料店業開放資料](https://data.gov.tw/dataset/32685)的同門牌登記補上東區。

| 品牌 | 門市數 | 點餐頁來源 |
| --- | ---: | --- |
| 50 嵐 | 417 | [你訂北區與高屏臺 287 筆](https://order.nidin.shop/brand/50lantea)、[快一點中區 130 筆](https://order.quickclick.cc/tw/portals/50lan/) |
| CoCo 都可 | 353 | [CoCo 都可品牌點餐頁](https://order.nidin.shop/brand/cocotea) |

快照以官方點餐頁可核對名址的門市為準。50 嵐中區有 18 筆點餐頁標為不可用，這次略過。50 嵐臺南區未取得可逐筆核對的官方清單。資料整理時按品牌和正規化門牌檢查重複，SQL 以品牌、縣市、行政區、店名和地址五欄判斷是否已收錄。

先套用遷移 `0011`，再獨立匯入本檔。在本機驗證可執行：

```powershell
npx wrangler d1 migrations apply free2free-db --local --persist-to .wrangler/store-catalog-local
npx wrangler d1 execute free2free-db --local --persist-to .wrangler/store-catalog-local --file data/50lan-coco-store-catalog.sql
```
