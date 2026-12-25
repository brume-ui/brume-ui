# brume-ui

Brume admin-panel UI kit (pnpm monorepo).

| Package                    | Purpose                                                          |
| -------------------------- | ---------------------------------------------------------------- |
| `@brume-ui/brume-tokens`   | Design tokens (CSS variables `--br-*`)                           |
| `@brume-ui/brume-react`    | React components (charts: [CHARTS.md](packages/react/CHARTS.md)) |
| `@brume-ui/brume-schema`   | Page schema (TypeBox)                                            |
| `@brume-ui/brume-renderer` | Schema renderer                                                  |
| `@brume-ui/brume-inertia`  | Inertia adapter                                                  |

Without Laravel/Inertia, use `createFetchAdapter` + `BrumeRemotePage` with any backend: see
[standalone use](docs/standalone.md).

## 0.1.0-alpha.56

Pin all installed Brume packages to `0.1.0-alpha.56` (schema `0.4.0`).
The batch bar now sticks to the bottom of the window instead of sitting above
the toolbar, so ticking a row no longer moves the list. On phones a row shows
only its ⋯ menu (exposed actions are inside it), opening the filters scrolls to
the panel, and text fields are 16px so iOS does not zoom in. Long popovers such
as the column menu scroll inside the window. After a row is deleted, focus moves
to the row that takes its place.
Date and datetime fields take two form tracks instead of one, to fit their
calendar button: a stacked form that placed several on one line may wrap.

## 0.1.0-alpha.55

Pin all installed Brume packages to `0.1.0-alpha.55` (schema `0.4.0`).
A button-styled `Link` (a page's or toolbar's `button()`) shows the Button
spinner from the start of its visit to its end and ignores presses in between.
When it only changes the current page's query, the scroll position stays.
`VisitOptions` gains optional `onStart` and `onFinish`; a custom adapter that
calls neither shows no spinner.

## 0.1.0-alpha.54

Pin all installed Brume packages to `0.1.0-alpha.54` (schema `0.4.0`).
An empty list shows its message on a card surface under the column headers,
with an icon: an inbox when the list has no rows, a search mark when a search
or filters hide every row. `EmptyState` takes `framed` for the card surface and
draws its icon in a tinted badge.

## 0.1.0-alpha.53

Pin all installed Brume packages to `0.1.0-alpha.53` (schema `0.4.0`).
AppShell shows a search button in the header that opens the command menu;
pass `commandButton={false}` to hide it. The calendar is a keyboard date grid
(arrow keys, Home/End, PageUp/PageDown), keeps the time of a datetime value and
disables days outside the other bound of a range. A remote tree loads through
the adapter and shows labels when read-only. Calendar, command menu and tree
dialog text follows all three locales. A row of narrow page columns re-flows in
containers under 56rem: widths 1-3 take half the row, wider columns the full
row, and under 28rem every column stacks.

## 0.1.0-alpha.52

Pin all installed Brume packages to `0.1.0-alpha.52` (schema `0.4.0`).
`listbox` accepts `remote` in place of `options`: the dual list pages and
searches the server's choices and keeps the selected order. Give a field one
or the other, never both.

## 0.1.0-alpha.51

In AppShell, press Command+K or Ctrl+K to search visible menu pages and
toolbar actions. Type to filter, move with the arrow keys and press Enter to
run an action. Escape closes the dialog. Supply extra commands through the
AppShell commands prop as an array of objects with key, title and run().
Enforce authorization on the server for every action.

Date and datetime ranges now offer a calendar for each bound. When using
RangeInput directly, enable the calendar prop. Empty bounds remain omitted.
Table rows highlight on hover. A paginated tree response returns
`{ options, hasMore }`. Keep each root and its descendants together on one page
so parent selection remains consistent. The renderer retains selections from
other pages when the user applies changes.

## Commands

```sh
pnpm install
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm test:e2e
```

Packages are published to npmjs.com under the `@brume-ui` scope (dist-tag `alpha` for prereleases),
by `.github/workflows/release.yml` on a `v*` tag push, using npm trusted publishing with provenance.


Custom frontends can pass the renderer's public `fields` and `displays` registrations directly to
`createBrumeApp`, alongside existing `components` and `pages`. A field opts into custom Grid inline
editing with `{ component: AddressField, inlineEditable: true }`; the default remains form-only.
See [Form contracts](packages/schema/docs/forms.md) and Playground `/#/form-composition` for nested
relations/JSON, dependent options, picker drafts and custom fields. Prepared alpha.14 artifacts
include these APIs and schema `0.4.0`; publication follows review and ordinary CI.

## 功能示範與試用範圍

Playground `/#/` 或 `/#/demos` 提供可搜尋功能目錄；`/#/public-contracts` 聚焦公開元件、renderer、adapter、query、schema 與設計 token。各情境都有操作、預期結果及來源。完整清單見 [demo coverage](docs/demo-coverage.md)。

- 記憶體示範只保留目前頁面資料；重新整理會重置。
- 外觀示範展示元件與樣式，沒有業務資料儲存。
- 後端契約列出實際 fixture、精確測試名稱與隔離執行命令，不把瀏覽器 memory 結果當作交易、權威值或附件清理證據。
- 資料庫贈品入口連到另外啟動的 Laravel Workbench；先依後端 README 備份並只套用新增欄位 migration，保留原資料與附件。

根層贈品：`/#/form-conditions`；門檻獨立贈品：`/#/form-composition`。優惠券與點數只有設定，沒有發放、兌換或帳本。S4 商品／分類／促銷產品驗收頁維持暫停；未來能力不計入已實作功能。

Coverage 的 READY 表示已有目標與來源證據，不代表遠端瀏覽器、MySQL 或 live 交付已通過。SQLite 與 MySQL 為目前驗收範圍；PostgreSQL 尚未驗證。遠端 CI、截圖審閱與原始試用 checkout 更新由 controller 執行。
