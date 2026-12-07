# Brume 權限（`permissions`）

角色與權限的協定只有兩塊：一份**權限目錄**（`PermissionCatalog`）和一個把它畫成矩陣的**表單欄位**（`permissions`）。型別定義在 `schema/v0.json` 的 `$defs.FieldDef`（`type: 'permissions'`）；目錄的手寫驗證是 `validatePermissionCatalog`。`schemaVersion` 維持 `0.4.0`（只增不改）；沒有這個欄位的表單，輸出與之前完全相同。

## 權限名稱

```
<資源 key>.<動作 key>      例：orders.view、shop.products.update、brume.roles.update
```

- 正規式（前後端一致）：`^[a-z][a-z0-9_-]*(\.[a-z][a-z0-9_-]*)+$`，匯出為 `PERMISSION_NAME`。至少兩段，全小寫，每段以字母開頭。
- 資源 key 可以含點（`shop.products`），動作 key 是名稱的最後一段，不含點（`^[a-z][a-z0-9_-]*$`）。
- `permissionName(resource, ability)` 組出完整名稱：`permissionName('shop.products', 'update')` → `'shop.products.update'`。
- 以 `brume.` 開頭的 key 保留給套件本身（`brume.users`、`brume.roles`）。

## 內建動作

`BUILT_IN_ABILITIES`，順序固定：`view`、`create`、`update`、`delete`、`export`。內建動作的 `label` 可以省略，由前端依語系翻譯；**非內建動作必須有 `label`**（例如 `refund`）。

## 目錄的形狀

```ts
PermissionAbility  = { key: string; label?: string }
PermissionResource = { key: string; label: string; abilities: PermissionAbility[] } // abilities 至少一項
PermissionCatalog  = { resources: PermissionResource[] }
```

JSON Schema 表達 key 的格式、`abilities` 至少一項。下面三條 JSON Schema 寫不出來，只有手寫的驗證層會檢查（`validateEnvelope` 內，以及 `validatePermissionCatalog`；`v0.json` 不檢查）。錯誤訊息是 `<JSON pointer>: <說明>`：

- 資源 key 不可重複（錯誤在第二個出現處的 `/resources/N/key`）。
- 同一個資源內動作 key 不可重複（`/resources/N/abilities/M/key`）。
- 非內建動作缺少 `label`（`/resources/N/abilities/M/label`）。

## `permissions` 欄位

```ts
{ type: 'permissions'; name; label; catalog: PermissionCatalog; locked?: string[] /* ...FieldBase */ }
```

- 值是完整權限名稱的 `string[]`，例如 `['orders.view', 'orders.update']`。
- `locked` 列出編輯者不可切換的名稱，每一項都必須符合 `PERMISSION_NAME`（目錄不含的名稱也合法，由伺服器決定如何處理）。
- 不是 `PlainFieldDef`：不能出現在 Action 輸入欄位、快速新增或 `upload.extra`。

範例：`fixtures/valid/form-permissions-full.json`。

## 伺服器省略、前端不判斷

權限的裁決只在伺服器。伺服器序列化頁面時，**沒有權限的節點（按鈕、欄位、選單項目、整個目錄資源）直接不輸出**；前端不持有「使用者有哪些權限」，也不拿權限名稱去決定要不要顯示什麼。`permissions` 欄位只是把伺服器給的目錄畫出來、把勾選結果送回去；送回的名稱一律由伺服器再檢查，前端的勾選狀態不構成授權。
