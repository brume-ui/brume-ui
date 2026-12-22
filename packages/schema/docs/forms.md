# Brume 表單協定

表單頁是 `page.type === 'form'` 的 `PageEnvelope`（`FormPage`）。本文件說明前端與伺服器之間的約定，與後端實作無關。型別定義在 `schema/v0.json` 的 `$defs`；其他端點與狀態碼見 [protocol.md](./protocol.md)。

端點網址一律來自 schema：`page.submit.url`、`page.uploadUrl`、`ListPage.resource.*`、`ListPage.quickCreate.submitUrl`。前端不自行拼路徑，`{id}` 佔位字的值用 `encodeURIComponent` 編碼。

## 兩種呈現，同一份定義

表單可以是整頁（`presentation: 'page'`），也可以是列表上的彈窗（`'modal'`）。兩者取得的是同一份 `FormPage`：

- 整頁：一般的頁面導覽，打開新增或編輯頁的網址。
- 彈窗：`GET <新增或編輯頁的網址>`，帶標頭 `X-Brume-Form: 1`（常數 `FORM_HEADER`，值固定為 `'1'`）。回應是 `PageEnvelope`，`page.type === 'form'`。

網址來自 `ListPage.resource.createUrl` 與 `ListPage.resource.editUrl`（含 `{id}`），`resource.presentation` 決定列表上用哪一種。

彈窗的請求和其他 API 請求一樣帶 `Accept: application/json`（見 [protocol.md 的請求](./protocol.md#請求)）。回應：

| 狀態碼 | 回應                                           |
| ------ | ---------------------------------------------- |
| 200    | JSON 的 `PageEnvelope`，`page.type === 'form'` |
| 401    | 未登入，`ErrorResponse`                        |
| 403    | 不允許，`ErrorResponse`                        |
| 404    | 編輯的資料不在範圍內，`ErrorResponse`          |

同一個網址會依標頭回傳不同的內容，所以伺服器在**兩種**回應上都要帶 `Vary: X-Brume-Form`：帶標頭的 JSON 回應，以及不帶標頭的一般頁面回應，避免快取混用。

## 值與路徑

表單的值（`FormPage.values`、`FormSubmitRequest.values`）是一個巢狀物件：

- 欄位的 `name` 是相對於所在容器的鍵。`embeds` 節點會加一層前綴，它底下的值是 `name` 底下的物件。
- 路徑用點分隔，陣列索引是數字段，與 Laravel 的驗證鍵相同：`meta.color`、`images.2.extra.link`、`conditions.1.actions.0.freebies.3.given_limit`。

線上的值格式：

| 欄位                                                   | 值                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------- |
| `text`、`textarea`、`email`、`url`、`mobile`、`hidden` | string（空值為 `''`）                                         |
| `display`                                              | 只供顯示；前端不送，伺服器收到也忽略                          |
| `date`                                                 | `YYYY-MM-DD`                                                  |
| `datetime`                                             | `YYYY-MM-DDTHH:mm`（與原生 `datetime-local` 相同）            |
| `dateRange`、`datetimeRange`                           | `{ start?, end? }`，各自用上面的格式                          |
| `number`                                               | JSON number 或 `null`                                         |
| `decimal`、`currency`                                  | 固定小數位數的字串（例如 `"1280.50"`）或 `null`，避免浮點誤差 |
| `switch`                                               | boolean                                                       |
| `select`、`radio`                                      | string 或 `null`                                              |
| `multipleSelect`、`checkbox`、`tags`                   | `string[]`                                                    |
| `upload`（單檔）                                       | `UploadValue \| null`                                         |
| `upload`（多檔）                                       | `UploadValue[]`，陣列順序就是排序                             |
| `richText`                                             | HTML 字串或 `null`（空文件一律是 `null`）                     |
| `color`                                                | 小寫 `#rrggbb`（`alpha: true` 時也可是 `#rrggbbaa`）或 `null` |
| `tel`                                                  | 去除前後空白的字串或 `null`，依輸入原樣保存                   |
| `ip`                                                   | 去除前後空白的 IPv4 或 IPv6 字串，或 `null`                   |
| `rate`                                                 | 與 `decimal` 相同的未分組小數字串，或 `null`                  |
| `slider`                                               | 數字，落在 `min + k·step`                                     |
| `icon`                                                 | kebab-case 的 lucide 圖示名稱，或 `null`                      |
| `time`                                                 | `HH:mm`（`seconds: true` 時為 `HH:mm:ss`）或 `null`           |
| `range`                                                | `{ start?, end? }`，各為未分組小數字串，對應兩欄              |
| `timeRange`                                            | `{ start?, end? }`，各為 `time` 值，對應兩欄                  |
| `markdown`                                             | Markdown 原文字串或 `null`（trim 後為空一律是 `null`）        |
| `map`                                                  | `{ lat?: string, lng?: string }`，十進位字串，對應兩欄        |
| `keyValue`                                             | `{ key: string, value: string }[]`，保序的配對（不是物件）    |
| `list`                                                 | `string[]`，順序保留，可重複                                  |
| `autocomplete`                                         | string 或 `null`，與 `text` 相同；建議不限制輸入值            |
| `tree`                                                 | `string[]`，節點 id，依樹的深度優先順序                       |
| `permissions`                                          | `string[]`，完整權限名稱，見 permissions.md                   |
| `multipleSelect`（`appearance: 'listbox'`）            | `string[]`，與一般 `multipleSelect` 相同                      |
| `captcha`                                              | 使用者輸入的字串；不屬於儲存的屬性，只由伺服器驗證            |
| `embeds`                                               | 物件                                                          |
| `password`                                             | 載入時一律是 `''`；送出 `''` 表示不修改                       |

## 送出

`page.submit.method` 為 `post`（新增）或 `put`（更新），對 `page.submit.url` 送出 `FormSubmitRequest`：

```json
{
  "values": { "title": "春季特賣", "meta": { "color": "#ff0000" } },
  "after": "edit"
}
```

`after` 是使用者在「儲存後」選單選的去向，取自 `page.after.options`。

| 狀態碼 | 意義                          |
| ------ | ----------------------------- |
| 200    | 成功，回 `FormSubmitResponse` |
| 401    | 未登入                        |
| 403    | 不允許                        |
| 404    | 編輯的資料不在範圍內          |
| 419    | CSRF 逾時                     |
| 422    | 驗證錯誤，`ErrorResponse`     |

422 的 `ErrorResponse.errors` 的鍵是值的路徑，相對於 `values` 的根，不加 `values.` 前綴：

```json
{
  "message": "有 2 個欄位需要修正",
  "errors": {
    "meta.color": ["顏色格式不正確。"],
    "images.2.extra.link": ["連結格式不正確。"]
  }
}
```

前端把每個鍵對應到欄位，顯示在欄位下方。找不到對應欄位的鍵（例如伺服器 hook 丟出的 `total`）不能丟掉，由前端放進表單頂端的錯誤摘要。

### 伺服器如何處理送出的值

前端會把整個值物件送回，所以伺服器必須自己決定哪些鍵可以寫入：

- 只寫入表單宣告過、可編輯的欄位。沒有宣告的鍵、`readOnly` 欄位、`display` 欄位一律忽略，不寫入，也不回錯誤。
- `password` 送出 `''` 表示不修改（新增時即為不設定），不寫入；需要必填時由 `required` 規則處理。

載入時（`FormPage.values`）：

- 只輸出宣告過的欄位。
- 欄位對應到不可公開的屬性（例如 Laravel model 的 `$hidden`）時輸出 `null`，除非欄位宣告了取值的 closure（例如 `value()`），此時輸出 closure 的結果。
- `password` 一律輸出 `''`。

### 儲存後去向

成功時回 `FormSubmitResponse`：

```json
{
  "id": 12,
  "feedback": { "toast": { "type": "success", "message": "已新增訂單" } },
  "urls": {
    "list": "/admin/orders",
    "edit": "/admin/orders/12/edit",
    "create": "/admin/orders/create"
  }
}
```

前端依使用者選的 `after` 和 `urls` 決定下一步：`list` 回到列表、`edit` 繼續編輯這筆、`create` 繼續新增、`view` 查看。

- `urls.edit` 一定存在。`page.after.options` 裡的每個選項，伺服器都必須在 `urls` 提供對應的網址（`after: 'list'` 要有 `urls.list`，以此類推）。
- 對應的網址不存在時（伺服器的錯誤），前端退回 `urls.edit`。
- `feedback.redirect` 存在時以它為準，不看 `after`。

成功 toast：`feedback.toast` 存在時顯示它，**取代**前端預設的「已新增{name}」（新增）或「已儲存變更」（編輯），不會出現兩個 toast；不存在時顯示預設的。`feedback` 的其他欄位照 [protocol.md 的回饋](./protocol.md#回饋feedback) 處理。

## 上傳生命週期

`page.uploadUrl` 由伺服器依表單產生：它識別這個表單，編輯時也識別這筆資料（例如 `/admin/orders/12/_brume/upload`）。上傳請求帶檔案、欄位路徑及 row context，表單與資料由網址決定；0.4.0 的巢狀 context 規則見下節。

1. 使用者選了檔案，前端立即 `POST page.uploadUrl`，multipart 帶 `file`（檔案）和 `field`（欄位的完整值路徑，例如 `images` 或 `gallery.cover`）。參數名稱定義在 `UPLOAD_PARAMS`。一次一個檔案。伺服器回 `UploadTempResponse`。
2. 伺服器把 token 綁定到：上傳的使用者、`uploadUrl` 識別的表單（編輯時含這筆資料）、`field` 的 canonical binding 及 verified row-key chain（巢狀 row 規則見下節）。
3. 送出表單時：
   - 新檔案以 `{ token, extra }` 送出。
   - 舊檔案以載入時拿到的 `{ path, url, extra }` 原樣送回。
4. 伺服器在送出時檢查每個 token：使用者、表單（與資料）、欄位路徑都要與這次送出相符，而且還沒過 `expiresAt`。通過後把暫存檔歸檔。
5. 伺服器只接受這筆資料這個欄位目前存著的 `path`，並刪除原本有、但這次沒有送回的舊檔。刪除的路徑只來自伺服器自己的資料，不使用客戶端傳來的路徑。
6. 過了 `expiresAt` 還沒被歸檔的暫存檔會被清除。

多檔上傳的陣列順序就是排序。`UploadValue` 的兩種形狀互斥：不允許其他屬性，所以同時帶 `token` 與 `path` 的值不合法。

### 上傳的錯誤

上傳端點（`POST page.uploadUrl`）：

| 狀況                                     | 回應                                                       |
| ---------------------------------------- | ---------------------------------------------------------- |
| 檔案格式不在欄位的 `accept` 內           | 422，鍵 `file`                                             |
| 檔案超過欄位的 `maxSize`                 | 422，鍵 `file`                                             |
| 請求超過伺服器或代理的大小上限           | 413（body 可能不是 JSON），前端當成檔案超過 `maxSize` 處理 |
| `field` 不是這個表單宣告過的 upload 欄位 | 422，鍵 `field`                                            |

送出表單時（`page.submit.url`），鍵是值的路徑：

| 狀況                                                    | 422 的鍵                                        |
| ------------------------------------------------------- | ----------------------------------------------- |
| 檔案數超過 `maxFiles`                                   | 欄位路徑，例如 `images`                         |
| token 無效、過期，或屬於別的使用者、表單、資料、欄位    | 那個值的路徑：多檔為 `images.2`，單檔為 `cover` |
| `path` 不是這筆資料這個欄位目前存著的檔案（偽造的路徑） | 同上                                            |
| `extra` 的欄位驗證失敗                                  | `images.2.extra.link`                           |

這些情況都不會移動或刪除任何檔案。

## 富文字欄位（`richText`）

`{ type: 'richText', height?, contentCss?, images? }`，值是 HTML 字串或 `null`。

- `height`：編輯區高度（px），整數 120–2000，省略時 renderer 預設 500。
- `contentCss`：編輯 iframe 與唯讀檢視（RichTextView）載入的樣式表網址。
- `images`：`{ accept: string[], maxSize }`（`maxSize` 單位 bytes）。省略表示不開放圖片貼上／拖放上傳；網址插入不受影響。
- 空文件（`<p><br></p>`、`<p>&nbsp;</p>`、只有空白）送出時一律是 `null`，`required` 在前端與伺服器都以 `null` 判斷。
- HTML 由伺服器清理：每次寫入與每次送給瀏覽器前都要處理，前端不信任載入的值。
- 圖片上傳打 `page.uploadUrl`（參數同 `UPLOAD_PARAMS`，`field` 為這個欄位的值路徑），成功回 `RichTextImageResponse`（`{ url, name? }`），`url` 直接寫進 `<img src>`。非圖片、SVG、超過 `maxSize`，或 `field` 不是宣告過 `images` 的 richText 欄位，回 422，不寫入任何檔案。
- richText 不是 `PlainFieldDef`，所以不能出現在 Action 輸入欄位、快速新增或 `upload.extra`。

## Markdown 欄位（`markdown`）

`{ type: 'markdown', height?, maxLength?, images? }`，值是 Markdown 原文字串或 `null`。

- `height`：編輯區高度（px），整數 120–2000。`maxLength`：整數 1–65,535，省略時上限就是 65,535；長度以正規化後的 code point 計（不是 UTF-16 單位），瀏覽器與伺服器必須算出相同的數字。
- 儲存的是原文：換行正規化為 `\n`，之後只要 JS trim 後為空就是 `null`；文字本身不 trim、不改寫。非法 UTF-8 回 422。
- 渲染：CommonMark + GFM（表格、刪除線、任務清單、自動連結）。原始 HTML 一律當文字顯示，不會被渲染；連結與圖片只保留 `http:`、`https:`、`mailto:` 與相對網址；連結以 `rel="noopener noreferrer" target="_blank"` 開啟。預覽與唯讀檢視用同一個 renderer，輸出只來自 parser，所以不需要 iframe 或 sanitiser。伺服器只存文字、不渲染；host 自己的頁面請用 `Str::markdown($text, ['html_input' => 'escape', 'allow_unsafe_links' => false])`。
- `images`：`{ accept: string[], maxSize }`（bytes），格式與 `richText` 完全相同。省略表示不開放圖片；宣告後，工具列按鈕、貼上與拖放都打 `page.uploadUrl`（參數同 `UPLOAD_PARAMS`），成功回 `RichTextImageResponse`，並在游標處插入 `![name](url)`。接受 jpeg／png／gif／webp，不接受 SVG；預設目錄 `brume/{formId}/markdown`，所以要有 `Form::id()`。與 `richText` 相同，圖片永久保存、不清理。
- 不是 `PlainFieldDef`：不能出現在 Action 輸入欄位、快速新增、`upload.extra` 或 `layout: 'table'` 的 repeater 欄。可放進 stack 版面的 JSON repeater 列與 relation 列。
- 作為條件運算元：行為與 `textarea` 相同。

## 地圖欄位（`map`）

`{ type: 'map', provider, height?, zoom?, center?, tiles?, google?, search? }`，值是 `{ lat?: string, lng?: string }`。

- 值：純十進位字串（可有正負號、整數位、最多 7 位小數；不可有指數或空白）。兩者皆空 = 空值；只空一個，錯誤落在空的那個。`lat` 在 ±90、`lng` 在 ±180（含端點）。錯誤路徑 `name.lat`／`name.lng`；字串以外的型別或陣列是欄位形狀錯誤（路徑 `name`）。座標字串的內容由 renderer 與伺服器驗證，不在這份 schema 內。兩個欄位只在 PHP 端命名（線上不出現），與 `range` 相同。讀取時小數尾端的 0 會去掉（`25.0339000` 讀成 `25.0339`），未改動就儲存不得把 model 標為 dirty（以數值比較）。
- `provider`：`'leaflet'` 或 `'google'`，必填。`height`：整數 160–800（預設 320）。`zoom`：整數 1–20（預設 15）。`center`：`{ lat, lng }` 數字，`lat` ±90、`lng` ±180，沒有值時顯示的位置（預設台北 25.0339, 121.5645）。
- `tiles`（Leaflet）：`{ url, attribution, maxZoom? }`，`maxZoom` 整數 1–22。`google`：`{ key, mapId? }`，`provider` 為 `'google'` 時必填。`search: { url? }`：Leaflet 需要 `url` 才會顯示搜尋；Google 忽略。
- 地名搜尋協定見 [protocol.md](./protocol.md#地名搜尋geocode)。瀏覽器從不直接呼叫 Nominatim，只在按 Enter 或搜尋鈕時送出請求，不會每個按鍵一次。
- 座標輸入永遠可用：地圖 chunk、圖磚或 Google 載入失敗時，欄位顯示簡短提示，兩個輸入框仍然能輸入、驗證與儲存。
- 不是 `PlainFieldDef`：不能出現在 Action 輸入欄位、快速新增、`upload.extra` 或 `layout: 'table'` 的 repeater 欄。可放進 stack 版面的 JSON repeater 列與 relation 列。
- 作為條件運算元：**只支援 `empty`**，其他運算子是宣告錯誤。
- 外部請求：Leaflet 會向圖磚主機載入圖磚、Google 會向 Google 主機載入腳本與圖磚，對方因此看得到管理者的 IP 與瀏覽的範圍；host 的 CSP 必須允許這些來源（見各 README）。

### 這兩個欄位由哪一層拒絕什麼

| 規則                                                                                                                                                                             | 由誰拒絕                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `markdown` 的 `height` 120–2000、`maxLength` 1–65,535、`images` 形狀；`map` 的 `height`、`zoom`、`center` 範圍、`tiles.maxZoom`、`provider` 值、`provider: 'google'` 缺 `google` | JSON Schema（`schema/v0.json`）與 TypeBox 驗證（`map` 以兩個分支表達 google 必填）   |
| 兩者出現在 Action 輸入欄位、快速新增或 `upload.extra`                                                                                                                            | JSON Schema 與 TypeBox 驗證（它們不是 `PlainFieldDef`）                              |
| 兩者作為 `layout: 'table'` repeater 的欄；`map` 上 `empty` 以外的條件運算子                                                                                                      | 宣告檢查（伺服器 `DeclarationRegistry` 與 renderer 的宣告檢查），不在 JSON Schema 內 |
| 值的內容：Markdown 長度與換行、座標字串格式與範圍                                                                                                                                | 伺服器與 renderer 的值驗證，不在 JSON Schema 內                                      |

## 色彩、電話欄位與 `html` 節點

- `{ type: 'color', alpha?, swatches? }`：`swatches` 最多 24 個，每個須符合 `^#[0-9a-f]{6}(?:[0-9a-f]{2})?$`（小寫，不接受縮寫）。
- `{ type: 'tel' }`：沒有額外屬性；格式由 `rules` 或伺服器的 pattern 決定。
- `color` 與 `tel` 是 `PlainFieldDef`，可用於 Action 輸入欄位、快速新增與 `upload.extra`。
- `{ type: 'ip', version?: 4 | 6 }`、`{ type: 'rate', decimals, min?, max? }`、`{ type: 'slider', min, max, step }`（`step > 0`）、`{ type: 'icon', icons? }`（最多 200 個 kebab-case 名稱）、`{ type: 'time', seconds? }`、`{ type: 'range', decimals }`、`{ type: 'timeRange', seconds? }` 都是 `PlainFieldDef`，可用於 Action 輸入欄位、快速新增與 `upload.extra`。
- `{ type: 'captcha', src }` 只能用在表單頁（不是 `PlainFieldDef`）：`src` 是驗證碼圖片網址，每次重新載入會附上防快取參數。
- `{ type: 'button', label, href, newTab?, variant? }`（`variant` 為 `primary` 或 `secondary`）是沒有值也沒有 `children` 的版型節點，與 `html` 同樣不能放進 `row`。
- `{ type: 'html', html, label? }` 是版型節點，沒有值，也沒有 `children`。`html` 由前端以白名單淨化後顯示。它不是欄位節點，所以不能放進 `row`。

## 結構欄位與版型節點

- `{ type: 'keyValue', keyLabel?, valueLabel?, max? }`：值是 `{ key, value }[]`，用陣列而不是物件，傳輸時順序才不會丟，空值也不會在 `{}` 與 `[]` 之間漂移。最多 200 組（`max` 可再調低），key 最長 255 字、value 最長 65,535 字。**儲存**時是單一 `array`／`json` cast 屬性裡的 JSON 物件 `{ "k": "v" }`（與 Dcat 相容），空值存 `{}`。順序只在文字型欄位（`text` 等，搭配 `array`／`json` cast）裡保留；原生 JSON 欄位（MySQL `json`、PostgreSQL `jsonb`）會依資料庫自己的順序回傳 key，與 Dcat 相同。讀取接受物件、清單（key 變成 `"0"`、`"1"`…）、`[]` 與 `null`。key 會去除前後空白、不可為空、不可重複（無論有沒有宣告規則）；value 一律是字串，空值保留為 `""`。看起來像數字的 key（`"1"`）仍是 key，儲存的 JSON 永遠是物件。
- `{ type: 'list', min?, max?, maxLength?, sortable? }`：值是 `string[]`，順序保留、可重複，最多 500 項。**儲存**為 JSON 清單。只含空白的項目在儲存時（瀏覽器與伺服器）丟棄；`min`／`max` 計算保留下來的項目，`maxLength` 限制每一項（預設 255）。`min > max` 是宣告階段的錯誤，不是 schema 的錯誤。
- `{ type: 'autocomplete', options?, remote?, minLength?, maxLength? }`：值是 `string | null`，與 `text` 相同（空白 → `null`）。建議永遠不限制輸入值：沒有符合的文字照輸入儲存。靜態 `options` 是 `string[]`（最多 500 項），屬於 `PlainFieldDef`（排在 `plainFields` 最後）；`remote` 變體不是。`options` 與 `remote` 擇一。
- `{ type: 'permissions', catalog, locked? }`：權限矩陣，值是完整權限名稱的 `string[]`。`catalog` 的形狀、名稱規則與「伺服器省略、前端不判斷」的原則見 [permissions.md](./permissions.md)。不是 `PlainFieldDef`，不能出現在 Action 輸入欄位、快速新增或 `upload.extra`。
- `{ type: 'tree', options, mode, expanded? }`：`options` 是攤平、深度優先的 `{ value, label, depth, disabled? }[]`，`depth` 0 為根，最多 2,000 個節點、深度最多 20。值是節點 id 的 `string[]`。`mode: 'leaves'`（預設行為：父子連動，只儲存葉節點，與 Dcat 預設相同）、`'all'`（連動，每個完全勾選的節點都儲存，包含父節點）、`'independent'`（不連動，恰為勾選的節點）。伺服器每次寫入與讀取都會正規化到欄位的 mode：`leaves` 下儲存的父節點 id 展開為其葉節點；`all` 下葉節點全部在內的父節點會補上；讀取時未知 id 丟棄，寫入時未知 id 拒絕。儲存順序是樹的深度優先順序。
- `multipleSelect` 的 `appearance: 'listbox'`：以清單框呈現，值仍是 `string[]`；靜態 `options` 與遠端 `remote` 擇一。遠端左欄搜尋分頁，右欄依選取順序回填標籤。全選只加入目前已載入的可選項目。
- `repeater` 的 `layout?: 'stack' | 'table'`：省略時為 `'stack'`。`'table'` 只允許欄位節點作為直接子節點（不可有 `section`、`row`、`columns`、`block`、`embeds`、`fieldset`、`group`，也不可在欄內放 repeater／relation／upload／richText／keyValue／list／tree／custom，或 `appearance: 'listbox'` 的 `multipleSelect`）。這條規則由宣告檢查（伺服器與 renderer）強制，不在 JSON Schema 內。
- `{ type: 'fieldset', key, title, collapsed? }`：可收合的欄位群組，只是版型，值路徑不變；`collapsed` 只是初始狀態。收合不會丟值，也不會略過驗證。不能放進 `row`。
- `{ type: 'group', showWhen, children }`：**只做呈現**的條件群組，`showWhen` 必填。群組內每個欄位也必須帶同一個 `showWhen`；consumer 不可只靠 `group` 判斷欄位是否啟用（伺服器的啟用判斷、驗證與寫入只看欄位自己的 `showWhen`）。不能放進 `row`。
- `keyValue`、`list`、`tree` 與 listbox 外觀的 `multipleSelect` 都不是 `PlainFieldDef`，不能出現在 Action 輸入欄位、快速新增或 `upload.extra`。
- 作為條件運算元（`showWhen`／`enableWhen` 的目標）：`autocomplete` 的行為與 `text` 相同；`keyValue`、`list`、`tree` **只支援 `empty`**，對它們使用其他運算子是宣告錯誤（伺服器與 renderer 都會拒絕）。

### 結構欄位的正規化與驗證（瀏覽器與伺服器必須完全一致）

送出前先正規化、再驗證；錯誤路徑用**正規化之後**的索引（伺服器看到的也是這份）。

- 「空白」在整個專案只有一種定義：JavaScript `String.prototype.trim()` 的空白（Unicode `White_Space` 加上 U+FEFF，不含 U+0085）；伺服器以 `Field::jsTrim` 對應。字元長度以 Unicode code point 計。
- `keyValue`：每列的 key 先去除前後空白；key 與 value 都是空字串的列**靜默丟棄**（不是錯誤，所以結尾多一列空白不會擋住儲存）。之後依序檢查：`required` 規則（`null`、`undefined`、空陣列或丟棄後為空都算失敗；失敗時只回這一個欄位錯誤，其餘檢查略過）→ 組數超過 `min(max ?? 200, 200)`（欄位本身的錯誤，路徑 `name`）→ 逐列：key 為空（`name.N.key`）、key 超過 255 字（`name.N.key`）、key 與前面某列相同（逐字比較、區分大小寫、trim 之後；錯誤在**第二個及之後**出現的那列，`name.N.key`；已因長度出錯的 key 仍算「已出現」；同一格只報第一個錯）→ value 超過 65,535 字（`name.N.value`）。value 不 trim，空字串保留。
- `list`：項目**不** trim，但只含空白的項目在 `min`／`max`／送出前丟棄。依序：`required` 規則（`null`、`undefined`、空陣列或丟棄後為空都算失敗；失敗時只回這一個欄位錯誤，其餘檢查略過）→ 項目數少於 `min`（欄位錯誤，路徑 `name`；`min` 對空清單也成立）→ 項目數超過 `min(max ?? 500, 500)`（欄位錯誤）→ 逐項超過 `maxLength`（預設 255）（`name.N`）。非字串項目是形狀錯誤（欄位錯誤）。
- `tree`：以欄位的 `mode` 正規化（寫入時未知 id 在瀏覽器端直接丟棄，伺服器則拒絕直接 POST 的未知 id）；`required` 指正規化後至少一個 id（`null`、`undefined`、空陣列或正規化後為空都算失敗；失敗時只回這一個欄位錯誤）。
- `autocomplete`：等同 `text`（`''` 存為 `null`；`minLength`／`maxLength`／規則同 `text`）。
- 條件：`empty` 套用在 `keyValue`／`list`／`tree` 時，看的是正規化後的值（只有空白列／項目、只有未知 id = 空）；`null`、`undefined` 與 `[]` 都是「空」。形狀錯誤的值（字串、數字、非陣列物件、非配對列、非字串項目）不會正規化：伺服器對該欄位回 422；整個值不是陣列時，依賴它的條件保守地視為成立，陣列裡個別項目形狀錯誤時，條件直接以原始值判斷。瀏覽器端不另外檢查形狀。共用 fixture：`fixtures/conditions/evaluation.json`。
- 隱藏、停用或唯讀的欄位不正規化也不驗證，草稿原樣保留（與既有的隱藏欄位語意相同）。

### 哪一層拒絕什麼

| 規則                                                                                                                                                                                                                                                                                    | 拒絕的層                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 欄位形狀、`mode` 值、`tree` 超過 2,000 節點或深度超過 20、`autocomplete` 超過 500 項、`keyValue.max > 200`、`list.max > 500`、`listbox` 同時提供 `options` 與 `remote`、`fieldset`／`group` 放進 `row`、`group` 缺 `showWhen`、結構欄位出現在 Action 輸入欄位／快速新增／`upload.extra` | JSON Schema（`schema/v0.json`）與 TypeBox 驗證                                       |
| `tree` 第一個節點 `depth` 不是 0、`depth` 比前一個節點多超過 1、`value` 重複                                                                                                                                                                                                            | 只有手寫驗證（`validateEnvelope` 內的 `findTreeOptionErrors`），JSON Schema 表達不了 |
| `list` 的 `min > max`、`repeater` `layout: 'table'` 的子節點限制、`keyValue`／`list`／`tree` 上 `empty` 以外的條件運算子                                                                                                                                                                | 宣告檢查（伺服器 `DeclarationRegistry` 與 renderer 的宣告檢查）                      |

## 步驟與草稿

`form.sections` 除了 `'stack'`、`'tabs'`，還可以是 `'steps'`：每個頂層 `section` 是一個步驟，只用於整頁表單。`form.drafts: true` 允許存草稿，只在 `steps` 時送出。`section` 節點可帶 `showWhen`；條件不成立時整個步驟連同它的欄位都不顯示、不驗證，已存的值保留，也不寫入新值。

```json
{
  "form": {
    "layout": "stacked",
    "sections": "steps",
    "drafts": true,
    "nodes": [
      { "type": "section", "key": "type", "title": "類型", "children": [] },
      {
        "type": "section",
        "key": "company",
        "title": "公司資料",
        "showWhen": {
          "op": "eq",
          "field": { "scope": "root", "path": "kind" },
          "value": "company"
        },
        "children": []
      }
    ]
  },
  "stepUrl": "/admin/customers/_brume/step",
  "draftUrl": "/admin/customers/_brume/draft",
  "draft": null
}
```

`FormPage.stepUrl` 在有 `steps` 時送出，`draftUrl` 在有 `drafts` 時送出。`draft` 是目前使用者的 `FormDraft`（`step`、`values`、`savedAt`、`recordChangedSince`、`uploads`），沒有草稿時為 `null`；`uploads` 的值同 `UploadTempResponse`，用來還原上傳預覽。密碼欄位不會存進草稿。

| 請求              | 本文               | 成功              | 失敗                |
| ----------------- | ------------------ | ----------------- | ------------------- |
| `POST stepUrl`    | `{ values, step }` | `204`             | `422 ErrorResponse` |
| `PUT draftUrl`    | `{ values, step }` | `200 { savedAt }` | `422 ErrorResponse` |
| `DELETE draftUrl` | 無                 | `204`             |                     |

步驟驗證規則：伺服器只驗證該步驟可見欄位，錯誤鍵同最終送出；最終送出仍驗證全部欄位。未知或被條件隱藏的 `step` 回 `422`，錯誤鍵為 `step`。存草稿不驗證欄位。

## 前端驗證（`ClientRule`）

伺服器是唯一的權威。前端只先檢查 `FieldDef.rules` 裡的子集，`message` 由伺服器以與 422 同一套翻譯產生。

- 空值只由 `required` 處理。其他規則遇到空值（`null`、`''`、空陣列）直接通過。
- `minLength`、`maxLength`：以 Unicode code point 計算長度（`[...value].length`），`value` 為 ≥ 0 的整數。
- `min`、`max`：用在數值上；`decimal`、`currency` 的字串先轉成數值再比較。
- `maxFiles`：用在多檔上傳，比較陣列長度，`value` 為 ≥ 0 的整數。
- `pattern`：以 `new RegExp(pattern, 'u')` 比對整個值。伺服器產生時已包含 `^…$`，前端不另外加。
- `integer`、`numeric`：格式檢查。
- `email`、`url`：前端只做寬鬆的格式檢查，僅供即時提示；結果可能與伺服器不同，以伺服器的 422 為準。

## Action 的輸入欄位

`ActionDef.form` 讓 Action 在執行前開一個彈窗收集輸入：

```json
{
  "key": "reassign",
  "label": "轉派",
  "form": {
    "title": "轉派訂單",
    "submitLabel": "轉派",
    "fields": [{ "type": "textarea", "name": "reason", "label": "原因" }]
  }
}
```

收集到的值放在 `ActionRequest.input`，與 `target`、`ids` 一起送到 `endpoints.action`。值的格式與路徑規則同表單。422 的鍵是 `input` 內的值路徑，不加 `input.` 前綴（上例為 `reason`）。欄位限靜態扁平 `PlainFieldDef`，不接受 remote、relation、repeater、custom 、upload 或 richText。

## 快速新增

`ListPage.quickCreate` 在列表上提供一列精簡的新增：

```json
{
  "label": "快速新增",
  "submitUrl": "/admin/orders",
  "fields": [{ "type": "text", "name": "customer", "label": "客戶" }]
}
```

送出方式與表單相同：`POST submitUrl`，請求是 `FormSubmitRequest`，成功回 `FormSubmitResponse`，422 的鍵規則與值的處理也相同。欄位限靜態扁平 `PlainFieldDef`，不接受 remote、relation、repeater、custom 、upload 或 richText。

- 請求不帶 `after`，只有 `{ values }`。
- 正常儲存回應仍然要帶 `id` 和 `urls.edit`（schema 要求）。前端不依 `urls` 導向。取消分支見下節，不清空欄位或執行成功後的列表重整。
- 成功後前端清空快速新增的欄位並重新整理列表。`feedback` 照一般規則處理：有 `toast` 就顯示，有 `redirect` 就導向。

### Hook 取消送出

submitted/saving hook 可以中止儲存，回 HTTP 200：
`{ "cancelled": true, "feedback": { "toast": { "type": "info", "message": "Not saved" } } }`。
這個分支不需要資料 id 或成功後的 URLs。前端套用 feedback，保留欄位值與未儲存狀態，
不執行 `onSaved` 或使用者選的儲存後去向。明確提供且安全的 `feedback.redirect` 仍會導向。
正常儲存回應另有 `FormSubmitSuccess` 型別；成功回呼使用這個型別，而非整個回應聯集。

## 0.4.0 遞迴表單協定

本節定義已實作的遞迴 wire contract；公開 runtime 由 renderer/react 提供，實際套件發布另經 release gates。
`schemaVersion` 為 `0.4.0`，套件版本另依 release 流程更新。

`FieldDef` 新增下列欄位。所有欄位沿用 `FieldBase`（`name`、`label`、`rules` 等）：

| type       | 宣告                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------- |
| `relation` | `multiple:boolean`、`remote:RemoteOptions`、`fields?:FormNode[]`、`excludeSelectedIn?:ExclusionPath[]`                    |
| `repeater` | `mode` 為 `json`／`relation`、`nodes:FormNode[]`、`min?:number`、`max?:number`、`distinct?:string[]`、`sortable?:boolean` |
| `custom`   | `component:ComponentRef`、`displayOnly?:boolean`                                                                          |

`nodes` 與 `fields` 均引用同一個 `#/$defs/FormNode`；任意宣告深度都使用同一種結構。
relation 的 fields 放在選取物件的同一層，沒有額外 `extra` envelope。
單選值是 `null` 或 `{id:string,...declaredSelectionFields}`；多選值是有順序的此類物件陣列（`RelationValue`）。
`RelationItem` 表示一個 `{id:string,...declaredSelectionFields}`；`RelationValue` 表示整個欄位的 wire value，為 `null | RelationItem | RelationItem[]`。
picker 的 selection-facing props 使用 `value:RelationItem[]`、`onChange(next:RelationItem[]):void`，
以及 `renderSelection?(item, index, onChange, draft, getDraft, getDraftIdentity):ReactNode`。
picker entry 與 renderSelection 的 draft callback 都接一個 RelationItem，因此可直接取用 `item.id`，
並在型別檢查後使用 flattened extras；不能把 null 或選取陣列當成一個 entry。
`RelationValue[]` 是整個欄位值的陣列，會容許 null／巢狀陣列，不適合作為 picker entries。
單選 picker 內部也用長度 0／1 的陣列；renderer 在邊界把 null／單一物件轉成該陣列，commit 時轉回 `items[0] ?? null`。
多選維持有順序的 RelationItem[]。renderSelection 的第三個參數只修改 picker draft；取消捨棄 draft，commit 才呼叫外部 onChange，不能提前改 FormApi。
第四個參數 `draft:readonly RelationItem[]` 是目前 render 的草稿；第五個 `getDraft():readonly RelationItem[]` 讀取當下選取草稿。
第六個 `getDraftIdentity(id:string):number | undefined` 回傳該選取項目的私有 opaque generation；移除再加入／替換會更新，普通編輯與排序不變。
兩個 accessor 均綁定原選取項目與開啟 session；關閉、過期、unmount 後 getDraft 回空陣列、getDraftIdentity 回 undefined，不能讀取下一次 session。
較短 arity callback 保持相容。這些私有身分只用於 stale reply fencing，不得放進 wire 或儲存值。

`id` 是選取來源的身分，不是中介 child 的身分，標籤由搜尋／hydration 回覆提供。
關聯／資料表／association 名稱保留在伺服器宣告，不放進 schema。
伺服器透過權威 parent relation 及 selectable query 驗證既有 ID，重複／外來 ID 必須在修改之前拒絕。
不同 relation mode 的儲存策略由伺服器宣告決定，不能把所有關聯一律刪除重建。

custom 的完整形狀例如：

```json
{
  "type": "custom",
  "name": "total",
  "label": "Total",
  "component": {
    "type": "component",
    "name": "Calculator",
    "props": { "rate": 2 }
  },
  "displayOnly": true
}
```

可寫 custom 使用既有 renderer `FieldProps` 的 `def/value/onChange/onBlur/errors/path/form` 契約；
`errors` 相對於欄位，`path` 是完整數字路徑。另帶 `rowContext` 與既有 FormApi；不能建立另一套 value 介面。
`displayOnly:true` 可以有元件內部互動狀態，但不能呼叫 FormApi.setValue，也不寫入 model。
Grid custom inline editor 是 `{type:'custom',component:ComponentRef,rules?:ClientRule[]}`，使用一般 cell 更新端點與宣告規則。
custom display 沿用 `DisplaySchema` 既有的 ComponentRef alternative，沒有新的 custom display envelope。
既有 ComponentSlot registrations 仍接收 declaration props 與 `context:{row,column}`；display registry 維持此契約。

### 條件與路徑

FieldBase 的 `showWhen?:Condition` 與 `enableWhen?:Condition` 是 JSON AST，不能放 JavaScript／PHP expression：

```json
{
  "op": "all",
  "conditions": [
    {
      "op": "eq",
      "field": { "scope": "root", "path": "active" },
      "value": true
    },
    {
      "op": "not",
      "condition": {
        "op": "empty",
        "field": { "scope": "row", "path": "code" }
      }
    }
  ]
}
```

- `ConditionPath` 為 `{scope:'root'|'row',path:string}`。scalar 路徑由安全的 named／numeric 點分段構成；不允許空段、parent traversal、prototype 名稱及 `*`。
- `eq`／`ne` 使用 `value:JsonPrimitive`；`in` 使用 `values:JsonPrimitive[]`；`empty` 只有 `field`。
- `all`／`any` 使用 `conditions:Condition[]`；`not` 使用 `condition:Condition`。`all([])=true`，`any([])=false`。
- equality 是嚴格型別比較；`empty` 是 null／undefined／空字串／空陣列，false 與 0 不是空值。依欄位型別 canonicalize，不能把產品代碼 `"001"` 一律轉成數字。
- row 路徑相對於所在 repeater row 或選取物件，不能從 numeric segments 猜 origin。未知宣告路徑或 activity dependency cycle 必須在宣告階段拒絕。
- 隱藏或條件停用欄位保留 browser draft，但不參與 client 驗證或 server writes；原有儲存值不變。條件與遠端依賴共用 effective values：active 欄位使用目前輸入，inactive／readonly 欄位使用原始 owner snapshot 或 server 宣告的新 owner default；伺服器依同樣權威規則重新判斷，visibility 不提供授權。
- 無效的 controlling value 要先得到自己的驗證錯誤，不能靠它隱藏 dependent requirement。inactive server errors 留在內部；重新啟用且值未變時恢復。未對應宣告的 server errors 仍是 blocking summary entries。

`excludeSelectedIn?:ExclusionPath[]`（form-only remote choices／relation）使用相同 explicit scope，另外允許 wildcard：
`{scope:'root',path:'choices.*.product'}` 展開所有現有 row，忽略目前欄位自己的 resolved path。
scalar／array choice values 都以字串 identity 排除；重複或自己排除不能抹掉目前選值。
exclusion dependencies 不是 activity dependencies；對稱排除宣告不構成 activity cycle。

### 遠端選項

靜態 `select`／`multipleSelect` 仍要求 `options`。form-only 遠端變體使用 `remote:RemoteOptions` 取代 options：
`{url:string,dependsOn?:Record<string,ConditionPath>}`，沿用一般選項的 presentation flags。
GET 透過 adapter 使用宣告的 url；dependency 值放在獨立 JSON `depends` 參數，不能混入 `q`、`page`、`per_page`、`value[]`、`section`。
伺服器只接受宣告過的 dependency 名稱，重算 authoritative readonly dependencies，root record 由 scoped route binding 決定。
回覆沿用 `OptionsResponse`／`PickerSearchResponse` 的 labels、group/depth、columns、sections 與 pagination。
hydration 也要使用相同來源範圍；不可用全域查詢找回外來 label。未回傳的 ID 維持 unresolved 並提供可存取的 unavailable indication，不能當成合法新選項寫入。
遠端回覆須依 endpoint、dependencies、stable row identity 與 request generation fencing；remove/reset 後晚到的回覆不能還原 row。

Grid FilterInput 的 `{type:'selectTable'}`／`{type:'multipleSelectTable'}` 使用既有 Grid options endpoint，source 是 filter declaration key。
它們沿用 PickerSearchResponse，沒有第二個 URL 或 client model identifier；URL filter value 仍為字串或字串陣列，不是 RelationValue。

`PlainFieldDef` 明列靜態扁平 variants，只供 Action、quick-create 與 upload.extra。
這些位置不接受 remote、relation、repeater、custom、upload 或 richText，不能因 FieldDef 擴充而自動放寬。

### Row identity 與 upload context

每個 repeater row 用一個保留物件 `_brume:{key:string,id?:string}`（`RowIdentity`）。
既有 relation row 的 key 由 scoped record 決定；新 row 使用 client UUID，沒有 id。
JSON mode 不接受 relation id；既有純 JSON rows 在 readback 時，以權威 root／field／index context 產生 deterministic synthetic key，
第一次儲存後保留 metadata，後續讀取不可每次產生不同隨機 key。
重複 key／id 由 graph validation 拒絕。`_brume` 禁止作為 declared field name；metadata 不可 mass assign。
key 是已授權 root／field 之內的 identity hint，不是 filesystem path 或 authorization token。

multipart 新增 `rowContext`（`UPLOAD_PARAMS.rowContext`），值是 JSON-encoded `RowContext`，由外往內依序列出 `{path,key,id?}`：

```json
[
  { "path": "groups", "key": "group-17", "id": "17" },
  { "path": "groups.*.items", "key": "new-item-uuid" }
]
```

`path` 是依宣告決定的 canonical repeater template path；`*` 表示 row position，與 scalar condition／dependency 路徑不同。
沒有 row 時使用空陣列。原有 `field` 仍是數字值路徑，例如 `groups.0.items.2.files`，供錯誤定位，不能拿 index 當 upload ownership。
伺服器逐層透過 parent 驗證 relation id，從宣告推導 canonical field binding；token 綁 user、form、root record、canonical field 與 verified row-key chain。
排序或移除時 upload ownership 隨 stable identity；舊 generation 的回覆不得寫到新的 numeric index。
最終歸檔 context 從已驗證的 submitted graph 推導，不能信任旁送的 arbitrary context。
selected-item extras 的 row context 以 declaration 內 selected id 推導 stable key，不能混淆為 intermediary child id；remove/reselect 必須換 request generation。

數字 `field` 與 stable context 的合法性、mode-specific identity、重複身分、source scope、dependency cycles 與 graph persistence
需要 runtime／server 檢查；JSON Schema 只描述 wire 結構，不能提供這些授權保證。

Form-only remote choices include `tags` with `max` and `maxLength`. Remote Tags supply suggestions;
they retain normal free-text entry. Missing source labels never delete draft values. Applications
must validate configured tag rules and exclusions on persistence; remote suggestions alone do not
make Tags source-only. Select/multipleSelect and relation IDs must remain in the declared source
scope; omitted hydration IDs are visibly unavailable and must not receive a global label fallback.

Static Form `select`, `multipleSelect`, `radio`, `checkbox`, and `tags` may declare `excludeSelectedIn`
without a remote endpoint. Remote `select`, `multipleSelect`, `tags`, and `relation` share the same
exclusion declaration. Root/row safe paths are allowed; only exclusions permit `*` to expand current
declared rows. Exclusions flatten scalar/array values to string identities after the same field
canonicalization used by conditions; declared relation values contribute selected `id` values.
The current resolved field is skipped, current selections remain removable, and other sibling
choices are disabled/filtered. Tags reject excluded exact values through typing, paste, and suggestions.
Symmetric exclusions are allowed and do not create activity cycles. Flat Action, quick-create and
upload-extra `PlainFieldDef` inputs still reject both `remote` and `excludeSelectedIn`.

### Resolved row capabilities

`FormDef.rowFields?` is a server presentation snapshot outside writable `values`:

```json
[
  {
    "row": [{ "path": "items", "key": "record:17", "id": "17" }],
    "fields": { "quantity": { "readOnly": true, "rules": [] } }
  }
]
```

Each entry matches the exact ordered canonical `RowContext`, never a numeric array index. Field
keys are safe paths relative to that row, including embeds and nested repeater/picker containers.
Descendant rows have their own contexts. A matching capability replaces that template field's
`readOnly` and `rules`; `rules: []` explicitly clears template rules. Parent readonly/disabled
restrictions still apply. Rendering, validation, conditions and picker overlay drafts consume the
same effective declaration. Duplicate contexts and unsafe relative paths are configuration errors.

Servers emit entries for all initial authoritative related-row instances, evaluating callbacks on
the scoped related model. New relation rows use null-context template semantics. JSON row callbacks
use the original nullable root Form record, including JSON nested inside relations. Missing snapshots
for client-new rows use templates. Existing initial rows missing required overrides are a serializer
bug, not a new client authorization signal. Reusing a real selected id may reuse its original
snapshot; async request lifetime fencing remains separate. The server resolves and reevaluates the
actual models before persistence and never trusts this metadata from submitted data.

Raw decimal/currency field validity requires digits before the decimal point and the declared scale.
A leading plus and a trailing decimal point are accepted and canonicalized for comparison; `.5`,
trailing whitespace/newlines and overprecision remain invalid. The standalone `canonicalDecimal`
rounding utility retains its wider input contract. Server-emitted pattern rules carry the translated
format message; condition evaluation keeps invalid controllers conservative.

### Options、nested uploads 與來源實例

搜尋／hydration 的公開參數為 `q`, `page`, `per_page`, `value[]`, `section`, JSON `depends`,
JSON `rowContext`，以及選用的 JSON `dependencyContexts`、`ancestorSources`。
`dependencyContexts` 為已宣告 dependency 名稱 → target RowContext 的 map；跨列／numeric target
需要精確身分，缺少可辨識 context 時 server 回 422，不會猜測儲存位置或信任 readonly draft 值。
`ancestorSources` 是 `{path, rowContext, depends, dependencyContexts?}` 陣列；canonical picker path +
該 picker 之前的 ordered owner prefix 決定唯一實例。同一 template 在不同外層列可有不同實例。
共享的無環實例可重用，實際 cycle、重複／不可達實例、未知名稱或 foreign chain 均拒絕。

巢狀暫存上傳 multipart 保留 numeric `field`，另傳 JSON `rowContext` 與同一格式的選用
`ancestorSources`。token 綁定 canonical upload template + exact verified row chain；numeric index
只是位置，移動列不會轉移檔案身分。新增 picker owner 必須先通過宣告 source query 才能讀寫後代。
搜尋、hydration、upload 的回覆均以目前 endpoint、依賴值、祖先來源、owner/reset/lifetime fence；
移除重建相同 public key 不能接受舊回覆。私有 generation 不會送到 server。

### Custom registry 與整合範例

`createRegistry({mode:'vite', fields:{TaiwanAddress:{component:AddressField, inlineEditable:true}},
 displays:{TaiwanAddress:AddressDisplay}})` 與 `createBrumeApp` 的 `fields`/`displays` 使用同一套型別。
inline eligibility 需要明確 opt-in；`components` 的既有 ComponentSlot 用法不變。
Playground `/#/form-composition` 組合 JSON→JSON、model-owned relation→relation→picker、
條件必填、dependent hydration、自訂值與 Grid 單／多選 table filters；focused routes 保留各種
延遲、取消、paging、reorder、source failure/retry 案例。Grid filters 儲存 scalar ID／ID[]，不是
relation selection objects。Laravel 的 `/admin/compositions` 則以公開 DSL 與真實 Resource 端點
驗證同一組合，不需 workbench AJAX 或 relation-saving hook。

`FieldBase.defaultValue?: unknown` carries the normalized server value for a genuinely new owner.
A newly added repeater row (relation or JSON, at any depth) starts with its template's defaults,
and so does each opening of an action's input dialog (`ActionDef.form`): the defaults are shown and
posted in `input` when left alone; servers do not add them to `input` themselves;
defaults never overwrite an existing row or a retained browser draft. `false`, `0`, `""`, and mapped object/list
values are preserved; an absent property means null unless the field is a collection. Existing
snapshot null is authoritative and never replaced with a non-null default. JSON row declarations use
missing-JSON-property semantics (`valueFromJson([])`), which can differ from new-model defaults for
mapped fields. Existing row values follow stable identity across moves/removals; explicit reset
replaces the authority baseline. Containers also project effective child values for whole-collection
dependencies and restore authoritative membership/order when inactive.

A Form relation declaration may set `hydrateAuthority: true` when its generated endpoint supplies
selected-owner `authority` snapshots (see protocol.md). Newly selected existing source extras cannot
be inferred from an empty draft. The renderer fetches their declared public snapshot separately,
blocks dependent unknown authority and commit until ready, and retains all drafts unchanged.
Snapshots and resolved row capabilities are scoped by owner/source/lifetime/reset, not numeric row
position. Source-owned BelongsTo/direct HasMany storage remains distinct from intermediary/pivot
storage and nullable new-association evaluation callbacks.
