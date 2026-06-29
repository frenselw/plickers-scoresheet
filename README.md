# Plickers 成績統計工具

一個免安裝的靜態網頁工具，用來整理 Plickers 匯出的 scoresheet CSV。可一次載入多個 CSV，統計每位學生的答題次數、正確數與分數，並支援複製資料或匯出 Excel。

## 功能

- 拖曳或選取多個 Plickers CSV 檔案
- 自動排除 Guest 資料
- 依卡號、姓名、答題次數、分數或正確數排序
- 顯示單一檔案統計與多檔綜合統計
- 可切換顯示欄位：答題次數、分數、正確數
- 可複製表格資料或匯出 `.xlsx`
- CSV 處理在瀏覽器本機完成；頁面會從 jsDelivr 載入 Papa Parse 與 SheetJS，並使用 Subresource Integrity 驗證檔案內容

## 使用方式

1. 開啟 `index.html`
2. 將 Plickers 匯出的 CSV 檔案拖到頁面中，或點擊「選擇檔案」
3. 在「綜合統計」或各檔案分頁查看結果
4. 需要時使用「複製資料」或「導出 Excel」

也可以用本機伺服器預覽：

```bash
python -m http.server 8000
```

然後開啟 `http://localhost:8000`。

## CSV 格式

工具依照 Plickers scoresheet 的匯出格式讀取資料：

| CSV 欄位位置 | 讀取內容 |
| --- | --- |
| 第 1 欄 | 卡號 |
| 第 2 欄 | 學生姓名 |
| 第 4 欄 | 分數 |
| 第 5 欄 | 正確數 |
| 第 6 欄 | 答題次數 |

程式會從第 7 列開始讀取學生資料，並忽略姓名包含 `Guest` 的列。

## 專案結構

```text
.
├── index.html
├── css/
│   └── style.css
└── js/
    └── app.js
```

## 技術

- HTML / CSS / JavaScript
- [Papa Parse](https://www.papaparse.com/)：解析 CSV
- [SheetJS](https://sheetjs.com/)：匯出 Excel

## 部署

這是純前端靜態專案，可直接部署到 GitHub Pages、Netlify、Vercel 或任何靜態網站空間。部署時保留 `index.html`、`css/`、`js/` 的相對路徑即可。

## 授權

本專案採用 MIT License，詳見 `LICENSE`。
