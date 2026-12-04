# Brume 自訂頁面（`page`）

`page.type === 'page'` 的 `PageEnvelope`（`CustomPage`）是第五種頁面：用列與欄自由排版，裡面放任意數量的 widget 節點與表單，以及**最多一個 Grid**。型別定義在 `schema/v0.json` 的 `$defs`（`PageEnvelope`、`PageNode`）；延遲載入的內容見 [protocol.md 的片段](./protocol.md#片段fragment)。

```ts
CustomPage = {
  type: 'page';
  title: string;
  description?: string;
  body: PageNode[];
  grid?: EmbeddedList; // ListPage 去掉 `type`
}
```

`PageNode` 沿用 `schema/v0.json` 的遞迴 `$defs/PageNode`。`schemaVersion` 維持 `0.4.0`（只增不改）。

## 規則的兩層

JSON Schema（`schema/v0.json`）只表達形狀。下面「跨節點規則」JSON Schema 寫不出來，只有手寫的驗證層（`validateEnvelope` 內的 `validatePageRules`，和 `validateFragmentResponse`）會檢查；錯誤訊息是 `<JSON pointer>: <說明>`。

## 節點

所有字串一律當純文字顯示。HTML 只能走 `html` 節點（前端依 `brume.html` 設定淨化），Markdown 走 Markdown 轉換模組（原始 HTML 當文字）。所有網址（`href`、`url`、`lazyUrl`）都要通過前端與 PHP 同一份白名單，不安全的網址不會被跟隨。

`Tone` 為 `neutral | accent | success | warning | danger | info`。`ButtonVariant` 為 `primary | secondary | outline | ghost | danger`。`Trigger` 是開啟下拉、視窗的按鈕：`{ label, icon?, variant?, tooltip? }`。

| 節點          | 欄位                                                                                                                                          | 說明                                                                                            |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `row`         | `columns: { width: 1–12; children: PageNode[] }[]`（1–12 欄）                                                                                 | 一列。窄於 `md` 時各欄疊成單欄。欄裡可再放列，最深 4 層                                         |
| `card`        | `title?`、`description?`、`tone?`、`collapsible?`、`collapsed?`（只是初始狀態）、`flush?`（去內距，放表格）、`tools?: ToolNode[]`、`children` | 卡片。`tools` 放在標題列右側，只能是 `button`、`dropdown`、`modal`、`dialogForm`、`dialogTable` |
| `alert`       | `tone`、`title?`、`text`、`dismissible?`                                                                                                      | 提示。`dismissible` 只在當次瀏覽有效                                                            |
| `callout`     | `tone`、`title?`、`text`                                                                                                                      | 較輕的提示（左側色條）                                                                          |
| `tabs`        | `key`、`tabs: TabDef[]`（至少 1 個）                                                                                                          | 分頁。選取狀態記在網址 hash：`#<tabs.key>=<tab.key>`，多組以 `&` 連接                           |
| `table`       | `columns: { key, label, align?: start｜center｜end, tooltip? }[]`、`rows: Record<key, TableCell>[]`、`empty?`、`striped?`                     | 靜態表格，不排序、不分頁                                                                        |
| `markdown`    | `text`                                                                                                                                        | Markdown 原文                                                                                   |
| `code`        | `code`、`language?`、`lineNumbers?`                                                                                                           | 等寬程式碼區塊，不上色                                                                          |
| `text`        | `text`、`tooltip?`                                                                                                                            | 行內文字，可帶提示                                                                              |
| `dropdown`    | `trigger`、`items: ({ type: 'link'; label; href; newTab?; icon?; disabled? } ｜ { type: 'divider' })[]`                                       | 下拉選單，只有連結                                                                              |
| `modal`       | `trigger`、`title`、`size?: sm｜md｜lg`、`children?: PageNode[]`、`lazyUrl?`                                                                  | 視窗。`children`（靜態）與 `lazyUrl`（打開時取 `FragmentResponse`）擇一                         |
| `dialogForm`  | `trigger`、`url`、`size?`                                                                                                                     | 視窗內的表單：`url` 回傳表單（沿用彈窗表單的載入與送出）                                        |
| `dialogTable` | `trigger`、`title`、`url`、`size?`                                                                                                            | 視窗內延遲載入的表格：`url` 回傳 `FragmentResponse`，帶 `?page=N` 翻頁                          |
| `html`        | `html`                                                                                                                                        | 經淨化的 HTML                                                                                   |
| `button`      | `label`、`href`、`newTab?`、`variant?`、`tooltip?`                                                                                            | 連結按鈕                                                                                        |
| `divider`     | `label?`                                                                                                                                      | 分隔線                                                                                          |
| `component`   | `name`、`props?`                                                                                                                              | 自訂元件參照（同 `ComponentRef`）                                                               |
| `grid`        | —                                                                                                                                             | 標出嵌入 Grid 的位置，Grid 的 schema 在 `page.grid`                                             |
| `form`        | `form: FormPage`、`followAfter?: boolean`                                                                                                     | 內嵌的完整表單，送出走表單自己的 `submit.url`（XHR／JSON）；儲存後見下方                        |

內嵌 `form` 儲存成功後：

- 伺服器回了 `feedback.redirect`（且通過網址白名單）：前往該網址。
- 否則 `followAfter: true`：照 `form.after.default` 前往，規則與獨立表單頁相同（`list` 用 `urls.list`，沒有就用 `form.listUrl`；其他用 `urls[after]`）。目標就是目前頁面（路徑加查詢字串相同）時改為重新載入。
- 否則（沒有 `followAfter`，或目標缺少、不安全）：重新載入頁面的 envelope，這張表單從新 schema 重來，其他表單保留輸入。

`TabDef` = `{ key, label, badge?: number, tooltip? }` 加上下面其中一種：

- 內容分頁：`children: PageNode[]`。
- 連結分頁：`href`、`active?`。

`TableCell` = `string`，或 `{ type: 'badge'; text; tone? }`，或 `{ type: 'link'; text; href; newTab? }`。

### 表單內的顯示節點

`alert`、`callout`、`markdown`、`code`、`table` 與上面同形，也是 `FormNode`：凡是能放 `FormNode` 子節點的地方（`section`、`columns`、`block`、`fieldset`、`group`、`embeds`）都能放。`row` 仍然只收欄位。這些節點沒有值，也不參與驗證與條件。

## 跨節點規則

每一條都有 `fixtures/invalid-semantic/page-*.json`，由 `schema.test.ts` 逐條驗證訊息。

1. **至多一個 `grid` 節點。**
2. **`grid` 節點與 `page.grid` 成對**：有 `grid` 節點就要有 `page.grid`；有 `page.grid` 就要有 `grid` 節點。
3. **`grid`、`form` 不可在 `modal` 裡**（不論靜態內容放多深，也含 card 工具列的 `modal`）。要視窗表單請用 `dialogForm`。
4. **`form` 的 `formId`（`form.formId`）整頁不可重複。**
5. **同一個 `tabs` 內的分頁 `key` 不可重複**；**整頁的 `tabs.key` 不可重複。**
6. **表格列的鍵必須在 `columns` 的 `key` 內**（缺的儲存格當空白）。
7. **列最多巢狀 4 層**：欄裡的列算一層，經過 card、tabs、modal 的子節點仍累計；4 層合法，5 層不合法。
8. **`modal` 的 `children` 與 `lazyUrl` 恰有一個。**
9. **內容分頁不可同時有 `children` 與 `href`。**
10. **內嵌表單的 `tree` 欄位選項**照一般表單的規則檢查。

另外，`FragmentResponse` 裡的節點不可含 `grid`、`form`、延遲的 `modal`（有 `lazyUrl`）或 `dialogTable`（含 card 工具列裡的）：見 [protocol.md](./protocol.md#片段fragment)。這條只由 `validateFragmentResponse` 檢查。

這些規則只走**宣告的位置**，不會檢查資料。`validatePageRules(page)` 的輸入是 `PageEnvelope.page`，非 `page` 類型回傳空陣列。
