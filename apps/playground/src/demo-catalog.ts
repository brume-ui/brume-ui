import { CLOSURE_EXAMPLES } from './pages/coverage-closure-data';
import { FORM_EXAMPLES } from './pages/form-feature-data';
import { GRID_EXAMPLES } from './pages/grid-feature-data';
/** Only operable existing targets belong here; missing focused demos are tracked in docs/demo-coverage.md. */
export const DEMO_CATEGORIES = {
  controls: '基礎元件',
  form: '表單與關聯',
  grid: '列表與操作',
  overlays: '彈窗與回饋',
  data: '資料與圖表',
  layout: '應用版面',
  style: '字體與動態',
} as const;
export type DemoCategory = keyof typeof DEMO_CATEGORIES;
export interface DemoFeature {
  id: string;
  category: DemoCategory;
  title: string;
  summary: string;
  href: string;
  steps: string[];
  expected: string;
  persistence: 'memory' | 'database' | 'visual' | 'contract';
  sources: string[];
}
export const PERSISTENCE_LABELS: Record<DemoFeature['persistence'], string> = {
  memory: '記憶體示範：離開或重新整理後重置，未寫入資料庫。',
  database: '資料庫示範：成功儲存後可重新開啟核對。',
  visual: '外觀示範：比較呈現與互動狀態，沒有業務資料儲存。',
  contract: '契約說明：依來源與測試說明行為，不代表此頁執行後端操作。',
};
export const DEMO_FEATURES: DemoFeature[] = [
  ...CLOSURE_EXAMPLES.map((example) => ({
    id: example.id,
    category: example.id.startsWith('lifecycle.')
      ? ('form' as const)
      : example.id === 'style.tokens'
        ? ('style' as const)
        : ('controls' as const),
    title: example.title,
    summary: example.summary,
    href: `#/public-contracts?example=${example.id}`,
    steps: [
      example.fixture,
      example.id.startsWith('lifecycle.')
        ? '閱讀精確測試、輸入與結果；只在隔離後端執行列出的測試命令。'
        : '依下方實驗操作控制，核對可見狀態與來源；後端 host 需另外啟動。',
    ],
    expected: example.outcome,
    persistence: example.persistence,
    sources: example.evidence,
  })),
  {
    id: 'component.public-contracts',
    category: 'controls',
    title: '所有公開元件與契約',
    summary: '依聚焦選單操作公開元件、renderer、adapter、query 與後端契約。',
    href: '#/public-contracts',
    steps: ['選擇聚焦功能，依說明操作與核對來源測試。'],
    expected: '直接進入可操作元件；後端契約清楚列出測試而不模擬資料庫。',
    persistence: 'contract',
    sources: ['brume-ui:apps/playground/src/pages/public-contracts.tsx'],
  },
  ...(['root', 'row'] as const).map((scope) => ({
    id: `gift.${scope}-three-branches`,
    category: 'form' as const,
    title: scope === 'root' ? '根層三種贈品設定' : '門檻獨立三種贈品設定',
    summary: '以 radio 切換商品、優惠券與點數，核對驗證、草稿與完整儲存基準。',
    href: scope === 'root' ? '#/form-conditions' : '#/form-composition',
    steps: [
      '切換贈品類型為優惠券或點數，清空必填值再儲存，觀察目前分支錯誤。',
      '輸入優惠券代碼、金額與到期時間，或正整數點數；來回切換，確認儲存前草稿仍在。',
      '按載入無效贈品類型後儲存，觀察類型錯誤；選回任一合法類型即可修正。',
      scope === 'root'
        ? '改回商品並調整商品與數量；儲存後比較送出與已存值，再重設贈品草稿。'
        : '分別操作兩個 Thresholds 的類型與商品，排序、刪除及新增門檻，核對每列草稿與已存值。',
    ],
    expected:
      '只顯示並驗證目前分支；成功儲存採用完整基準，保留隱藏既存值並捨棄隱藏未存草稿。優惠券與點數僅為設定，沒有發放。',
    persistence: 'memory' as const,
    sources: [
      'brume-ui:apps/playground/src/pages/gift-demo.ts',
      'brume-ui:apps/playground/src/pages/form-conditions.tsx',
    ],
  })),
  ...(['three-branches', 'upgrade'] as const).map((scenario) => ({
    id: `gift.database-${scenario}`,
    category: 'form' as const,
    title: scenario === 'upgrade' ? '既有贈品資料安全升級' : '資料庫三種贈品設定',
    summary: '開啟 Laravel workbench 的關聯組合；需啟動獨立後端並先完成 README 的新增欄位升級。',
    href: 'http://127.0.0.1:8100/admin/compositions',
    steps:
      scenario === 'upgrade'
        ? [
            '依 Laravel README 的安全升級步驟備份既有資料庫與附件，只執行指定新增欄位 migration。',
            '開啟既有關聯組合，確認門檻為商品、原贈品與數量仍在，再切換優惠券或點數儲存。',
            '重新開啟相同組合，核對設定與既有商品；rollback 會刪除六個新增設定欄位，僅在隔離副本驗證。',
          ]
        : [
            '先依 Laravel README 完成安全升級，再開啟任一關聯組合；每個門檻可獨立選擇贈品類型。',
            '輸入優惠券代碼、兩位小數金額與到期時間，或正整數點數；切換分支核對儲存前草稿。',
            '排序兩個門檻，選擇儲存後繼續編輯並儲存，再重新開啟確認各列仍保有原值。',
            '新增門檻後先明確點選類型；成功儲存只更新目前分支，隱藏未存草稿會回到既存值。',
          ],
    expected:
      '成功儲存並重新開啟後，原商品、各門檻設定與排序保留；隱藏既存值不被覆寫。優惠券與點數僅為設定，沒有發放。',
    persistence: 'database' as const,
    sources: [
      'brume-laravel:workbench/app/Http/Controllers/CompositionController.php',
      'brume-laravel:tests/Feature/Form/CompositionUpgradeTest.php',
      'brume-laravel:README.md',
    ],
  })),
  ...GRID_EXAMPLES.map((example) => ({
    id: example.id,
    category: 'grid' as const,
    title: example.title,
    summary: `${example.title}：依步驟操作目標與核對真實結果證據。`,
    href: `#/grid-features?example=${example.id}`,
    steps: [...example.steps],
    expected: example.expected,
    persistence: example.backend ? ('contract' as const) : ('memory' as const),
    sources: example.backend
      ? [
          'brume-laravel:workbench/app/Http/Controllers/GridShowcaseController.php',
          'brume-laravel:tests/Feature/GridFocusedDemosTest.php',
        ]
      : ['brume-ui:apps/playground/src/pages/grid-feature-fixtures.ts'],
  })),
  {
    id: 'grid.focused',
    category: 'grid',
    title: '所有 Grid 聚焦範例',
    summary: '挑選顯示、編輯、篩選或操作，依說明核對結果。',
    href: '#/grid-features',
    steps: ['由選單挑選目標功能，依步驟核對結果與證據。'],
    expected: '直接進入初始可操作的聚焦欄位；後端條件另列契約說明。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/grid-features.tsx'],
  },
  ...(
    [
      {
        id: 'grid.ordering.list',
        title: '可拖曳排序的橫幅列表',
        summary: '45 筆橫幅、每頁 20 筆；拖曳握把排序，篩選時握把停用，並可開啟調整順序。',
        steps: [
          '拖曳任一橫幅的握把到新位置，放開後出現已調整順序通知；點復原還原。',
          '切到第 2 頁再拖曳，確認排序數字連續；點調整順序，把項目置頂或置底後儲存。',
          '開啟篩選並選已下架後套用，把滑鼠停在握把上查看停用原因；調整順序仍可使用。',
        ],
        expected:
          '拖曳後列的排序數字隨之更新並可復原；篩選中握把停用並說明原因；調整順序儲存的是全部 45 筆的順序。',
      },
      {
        id: 'grid.ordering.tree',
        title: '可拖曳排序的選單樹',
        summary: '兩層選單；拖曳握把換位，水平位移改變層級，可收合與展開，最多兩層。',
        steps: [
          '拖曳 品牌故事 到 商品 底下，觀察落點線的縮排隨水平位移改變。',
          '把有子項的 商品 往右拖到 會員專區 底下，確認超過兩層的位置沒有落點，商品 只能留在頂層。',
          '點項目前的箭頭收合與展開，或按全部收合、全部展開；重新整理後收合狀態保留。',
        ],
        expected:
          '落點線標出新位置與層級；成功移動出現可復原的通知；超過兩層的位置沒有落點線（伺服器仍會以 409 拒絕違規移動並還原順序）。',
      },
    ] as const
  ).map((example) => ({
    ...example,
    category: 'grid' as const,
    href: `#/grid-ordering?example=${example.id}`,
    steps: [...example.steps],
    persistence: 'memory' as const,
    sources: [
      'brume-ui:apps/playground/src/pages/grid-ordering-data.ts',
      'brume-ui:apps/playground/src/pages/grid-ordering.tsx',
    ],
  })),
  {
    id: 'grid.ordering.focused',
    category: 'grid',
    title: '所有 Grid 拖曳排序範例',
    summary: '挑選橫幅列表或選單樹，操作拖曳排序。',
    href: '#/grid-ordering',
    steps: ['由選單挑選範例，依步驟拖曳、復原並核對排序。'],
    expected: '直接進入可拖曳的列表；資料只在目前頁面記憶體。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/grid-ordering.tsx'],
  },
  ...FORM_EXAMPLES.map((example) => ({
    id: example.id,
    category: 'form' as const,
    title: example.title,
    summary: `${example.title}：操作公開表單欄位並核對草稿、請求與記憶體資料。`,
    href: `#/${example.route}?example=${example.id}`,
    steps: example.steps,
    expected: example.expected,
    persistence: 'memory' as const,
    sources: [
      'brume-ui:apps/playground/src/pages/form-feature-data.ts',
      'brume-ui:apps/playground/src/pages/form-feature-demo.tsx',
    ],
  })),
  ...(['form-fields', 'form-layouts', 'form-behaviors'] as const).map((route) => ({
    id: `form.focused.${route}`,
    category: 'form' as const,
    title: {
      'form-fields': '所有表單欄位',
      'form-layouts': '所有表單版型',
      'form-behaviors': '所有表單行為',
    }[route],
    summary: '選擇單一功能範例，操作表單並比較送出前後的記憶體值。',
    href: `#/${route}`,
    steps: ['由頁面選單選擇聚焦範例，依操作說明測試並重設資料。'],
    expected: '直接進入可操作範例；所有值僅保存在目前頁面記憶體。',
    persistence: 'memory' as const,
    sources: ['brume-ui:apps/playground/src/pages/form-feature-demo.tsx'],
  })),
  {
    id: 'component.structural-fields',
    category: 'controls',
    title: '結構欄位元件狀態',
    summary: '比較鍵值、清單、自動完成、核取樹、雙欄選單與可收合群組的各種狀態。',
    href: '#/structural-fields',
    steps: [
      '逐一操作每個元件的空白與已填寫範例：新增、刪除、調整順序、勾選、移動選項。',
      '比較錯誤、唯讀與停用範例，並用 Tab 與方向鍵確認每個元件都能只用鍵盤操作。',
    ],
    expected: '各元件在五種狀態下外觀清楚；錯誤訊息貼在出錯的儲存格旁；窄螢幕不出現橫向捲軸。',
    persistence: 'visual',
    sources: ['brume-ui:apps/playground/src/pages/structural-fields-demo.tsx'],
  },
  ...(
    [
      {
        id: 'page.widgets',
        title: '自訂頁面：所有節點與狀態',
        summary: '一頁自由排版：提示、卡片、分頁、表格、程式碼、下拉選單、各種視窗與兩個嵌入表單。',
        href: '#/page',
        steps: [
          '展開預設收合的卡片，收合與展開說明卡片，關閉可關閉的提示。',
          '把游標移到標示提示的文字上，或用 Tab 聚焦後再按 Esc；打開「更多」選單，用方向鍵略過分隔線與停用項目。',
          '依序打開靜態、延遲、空內容與載入失敗的視窗；失敗的視窗按「重試」，用 Esc 關閉後焦點回到按鈕。',
        ],
        expected:
          '每一種節點與狀態都可見；視窗開關後焦點回到觸發鈕；所有文字都以純文字顯示；390 px 沒有橫向捲軸。示範資料全是虛構。',
      },
      {
        id: 'page.tab-grid',
        title: '自訂頁面：分頁中的列表與網址',
        summary: '列表放在第二個分頁，篩選、排序與分頁寫在網址，分頁選取記在網址的 hash。',
        href: '#/page?at=%2Fadmin%2Fpage-demo%3Fpage%3D2%23tabs%3Dsecond',
        steps: [
          '頁面直接開在「訂單列表」分頁的第 2 頁；在「請求紀錄」確認沒有多餘請求。',
          '搜尋客戶、改排序，再按「重新載入此頁」；切換到其他分頁再切回。',
        ],
        expected:
          '重新載入後仍在同一分頁與同一頁資料；排序不會清掉 hash，切換分頁只換位址、不發請求也不新增瀏覽紀錄。',
      },
      {
        id: 'page.embedded-forms',
        title: '自訂頁面：兩個嵌入表單',
        summary: '同一頁兩個都有「名稱」欄位的表單，各自送出、各自顯示錯誤。',
        href: '#/page',
        steps: [
          '在「嵌入表單」分頁的兩個表單輸入內容；第一個表單的名稱填 error 後送出。',
          '改成有效名稱再送出，觀察頁面重新載入後只有被送出的表單重設。',
          '在「儲存後前往」卡片的「快速建立分類」輸入名稱後送出。',
        ],
        expected:
          '錯誤只出現在被送出的表單；另一個表單保留尚未儲存的輸入；頁面位址不變；單行輸入按 Enter 即可送出，重設後焦點回到第一個欄位；「快速建立分類」儲存後前往新分類的編輯位址，不重新載入。',
      },
      {
        id: 'page.lazy-dialogs',
        title: '自訂頁面：延遲視窗、表單視窗與表格視窗',
        summary: '視窗打開時才取內容；失敗時有重試；表格視窗可翻頁，翻頁失敗後仍能操作。',
        href: '#/page',
        steps: [
          '打開「發票清單」，按下一頁到第 3 頁（第一次會失敗），再按上一頁與重試。',
          '打開「延遲視窗（載入失敗）」按重試，關閉後再打開，確認重新請求。',
          '打開「延遲視窗（沒有回應）」等 3 秒（示範縮短的逾時），再按重試。',
        ],
        expected:
          '失敗與逾時都顯示錯誤與重試鈕，逾時會中止請求，視窗仍可關閉；翻頁按鈕在失敗後仍可使用；每次打開都重新請求。',
      },
    ] as const
  ).map((item) => ({
    ...item,
    steps: [...item.steps],
    category: 'layout' as const,
    persistence: 'memory' as const,
    sources: [
      'brume-ui:apps/playground/src/pages/page-demo.tsx; brume-ui:apps/playground/src/pages/page-demo-data.ts; brume-ui:apps/playground/src/pages/page-demo-mock.ts',
      'brume-ui:packages/schema/src/page-node.ts; brume-ui:packages/renderer/src/page/custom-page.tsx',
    ],
  })),
  ...(
    [
      {
        id: 'list-tools.toolbar',
        title: '列表工具：工具列的每一種工具',
        summary:
          '嵌在自訂頁面第二個分頁的列表；工具列依宣告順序放動作、下拉、連結按鈕、靜態與延遲視窗、表單視窗與表格視窗。',
        href: '#/list-tools',
        steps: [
          '切到「訂單列表」分頁，從左到右依序操作工具列；「更多工具」用方向鍵移動。',
          '在「更多工具」選「封存已退款訂單」確認，再選「通知客戶」填內容送出。',
          '打開「本月摘要」「新增標籤」「發票清單」，用 Esc 關閉後確認焦點回到按鈕。',
        ],
        expected:
          '動作確認與表單後出現成功通知，列表在同一頁重新載入，位址的查詢與分頁 hash 不變；視窗關閉後焦點回到觸發鈕。',
      },
      {
        id: 'list-tools.row-tools',
        title: '列表工具：列操作裡的連結與視窗',
        summary:
          '每一列的 ⋯ 選單與右鍵選單照 rowOrder 混排動作與工具；最多露出兩個按鈕；缺少網址的工具在那一列不出現。',
        href: '#/list-tools?at=%2Fadmin%2Flist-tools%23tabs%3Dsecond',
        steps: [
          '比較待付款、已付款與已退款的列：電子收據與編輯訂單只在部分列出現。',
          '從 ⋯ 選單打開「訂單紀錄」與「發票」，按 Esc 關閉，焦點回到 ⋯。',
          '在 ⋯ 選單選「編輯訂單」把狀態改成待付款後儲存。',
        ],
        expected:
          '視窗只在打開時才請求內容；關閉後焦點回到 ⋯ 或露出的按鈕；儲存後列表在原位重新載入，這一列仍帶著它的工具。',
      },
      {
        id: 'list-tools.embedded',
        title: '列表工具：篩選後第 3 頁的列表單',
        summary:
          '直接開在「已付款」篩選、依金額排序的第 3 頁；把唯一一列改成待付款後，列表留在有效的頁面。',
        href: '#/list-tools?at=%2Fadmin%2Flist-tools%3Ffilter%5Bstatus%5D%3Dpaid%26sort%3D-amount%26page%3D3%23tabs%3Dsecond',
        steps: [
          '頁面開在第 3 頁，只有一列；從這列的 ⋯ 選「編輯訂單」。',
          '把狀態改成「待付款」後儲存。',
        ],
        expected:
          '列表重新載入後顯示最後一頁（第 2 頁），位址的篩選、排序與 hash 不變；那一列已離開列表，焦點落在表格上而不是頁面開頭。',
      },
      {
        id: 'list-tools.layout',
        title: '列表工具：固定欄與複合表頭',
        summary:
          '固定前兩欄與狀態欄、兩組複合表頭，同時有樹狀欄、拖曳排序、行內編輯、勾選、列操作與展開列。',
        href: '#/list-layout',
        steps: [
          '把表格往右捲動，觀察單號、品名與狀態固定不動，邊緣出現細線與陰影。',
          '從「顯示欄位」隱藏品名與總計，再顯示回來；展開第一列的明細。',
          '修改第一列的小計，搜尋「無此單號」看沒有資料時的表頭；把視窗縮到 390 px。',
        ],
        expected:
          '固定欄位置隨隱藏與顯示重算，群組跨欄數跟著變；固定欄不會蓋住操作欄；390 px 時不固定、頁面沒有橫向捲軸；沒有資料與載入中時兩列表頭仍正確。',
      },
      {
        id: 'list-tools.unsafe',
        title: '列表工具：不安全的字串與網址',
        summary:
          '手寫 schema 的標題、欄名、群組名與工具名含 <script> 與 <img onerror>；工具列與列工具含 javascript: 與 //host 網址。',
        href: '#/list-unsafe',
        steps: [
          '查看標題、欄名與群組名，確認標記以文字顯示。',
          '比較工具列與每一列露出的「開啟」按鈕：不安全網址的按鈕不出現。',
          '打開「外站內容視窗」，確認顯示錯誤且沒有發出請求。',
        ],
        expected:
          '所有標記都當文字顯示、沒有執行；不安全網址既不成為連結也不發請求；只有站內網址的工具可用。',
      },
    ] as const
  ).map((item) => ({
    ...item,
    steps: [...item.steps],
    category: 'grid' as const,
    persistence: 'memory' as const,
    sources: [
      'brume-ui:apps/playground/src/pages/list-tools.tsx; brume-ui:apps/playground/src/pages/list-tools-data.ts; brume-ui:apps/playground/src/pages/list-tools-mock.ts',
      'brume-ui:packages/renderer/src/grid/tools; brume-ui:packages/react/src/components/data-table.tsx',
    ],
  })),
  ...(
    [
      {
        id: 'metrics.cards',
        title: '統計卡片：每一種圖與區間切換',
        summary:
          '伺服器宣告的統計卡片：數字、折線、長條、環圈與單環／三環進度；三張有區間切換器，一張在錯誤狀態，一張字串全是標記。',
        href: '#/metrics',
        steps: [
          '把「營收」切到「近 1 年」，只有這張卡片更新；看底部請求紀錄與目前位址。',
          '把「各通路營收」切到「會失敗的區間」：卡片退回原區間並出現錯誤通知。',
          '「退貨率」是錯誤狀態卡片，用鍵盤從區間選單選「近 30 天」讓它載入資料。',
        ],
        expected:
          '切換只請求並更新那一張卡片，位址用 replaceUrl 更新、沒有新增歷史紀錄；預設區間不寫進位址；失敗時區間與資料回到原樣；標記以文字顯示。',
      },
      {
        id: 'metrics.url',
        title: '統計卡片：位址上的區間與列表查詢',
        summary:
          '開在 metric[revenue]=30 與已付款篩選、第 2 頁、「訂單列表」分頁；切換卡片與列表翻頁互不蓋掉對方的查詢參數。',
        href: '#/metrics?at=%2Fadmin%2Fmetrics%3Ffilter%5Bstatus%5D%3Dpaid%26page%3D2%26metric%5Brevenue%5D%3D30%23tabs%3Dsecond',
        steps: [
          '在「訂單列表」分頁翻到第 3 頁，查看位址仍帶著 metric[revenue]=30。',
          '切回「統計」分頁，把「營收」切到預設的「近 7 天」，查看位址少了 metric[revenue]，篩選、頁碼與 hash 不變。',
          '按「重新載入此頁」，卡片停在位址所要的區間。',
        ],
        expected:
          '列表的篩選與頁碼和統計卡片的區間各自保留；預設區間不出現在位址；重新載入後卡片仍在位址要求的區間。',
      },
    ] as const
  ).map((item) => ({
    ...item,
    steps: [...item.steps],
    category: 'data' as const,
    persistence: 'memory' as const,
    sources: [
      'brume-ui:apps/playground/src/pages/metrics.tsx; brume-ui:apps/playground/src/pages/metrics-data.ts; brume-ui:apps/playground/src/pages/metrics-mock.ts',
      'brume-ui:packages/renderer/src/page/metric-node.tsx; brume-ui:packages/renderer/src/page/use-metric-range.ts',
    ],
  })),
  ...(
    [
      {
        id: 'form.steps',
        title: '分步表單：條件步驟與伺服器檢查',
        summary:
          '合作申請分成申請類型、公司資料、聯絡方式、確認四步；只有選「企業」才出現公司資料那一步，每次「下一步」都先請伺服器檢查這一步。',
        href: '#/step-form',
        steps: [
          '不填任何欄位按「下一步」，看到這一步的必填錯誤，步驟條沒有前進。',
          '選「企業」、聯絡人填 error 再按「下一步」：伺服器退回錯誤，停在申請類型。',
          '改好聯絡人往下走到公司資料，按「上一步」改選「個人」，看步驟條少了公司資料。',
          '走到最後一步按「送出申請」；電子郵件填 taken@example.test 會在送出時退回第一步。',
        ],
        expected:
          '只顯示目前這一步；步驟條只能跳回走過的步驟；通過的步驟自動存草稿；最後一步才出現送出與「儲存後」；送出被退回時跳到第一個有錯的步驟並標出每個有錯的步驟，值都保留；隱藏步驟的值不送出。',
      },
      {
        id: 'form.steps.edit',
        title: '分步表單：修改模式',
        summary: '修改既有的合作申請：步驟條可以跳到任何一步，每一步都有「儲存」。',
        href: '#/step-form?example=form.steps.edit',
        steps: ['直接點步驟條的「確認」，不經過中間的檢查。', '在任一步改備註或電話後按「儲存」。'],
        expected: '每一步都可點、都能儲存；直接點步驟條不會自動存草稿。',
      },
      {
        id: 'form.drafts',
        title: '分步表單：草稿的接續與捨棄',
        summary:
          '新增頁帶著一份 12/09 存的草稿：可以接著填（回到存檔那一步、附件名稱還在），或捨棄。',
        href: '#/step-form?example=form.drafts',
        steps: [
          '按「繼續填寫」，回到聯絡方式，往回看到公司資料與附件「營業登記證明.pdf」。',
          '重新載入此頁後按「捨棄草稿」，提示消失、欄位是空的。',
          '聯絡人填「草稿失敗」後按「存草稿」，看到失敗通知、畫面上的資料仍在。',
        ],
        expected:
          '提示寫出存檔時間與「密碼欄位不會存進草稿」；繼續填寫還原值與步驟；捨棄送出 DELETE；存草稿成功後離開不再詢問，直到下一次修改。',
      },
    ] as const
  ).map((item) => ({
    ...item,
    steps: [...item.steps],
    category: 'form' as const,
    persistence: 'memory' as const,
    sources: [
      'brume-ui:apps/playground/src/pages/step-form.tsx; brume-ui:apps/playground/src/pages/step-form-data.ts',
      'brume-ui:packages/renderer/src/form/use-steps.ts; brume-ui:packages/renderer/src/form/use-draft.ts; brume-ui:packages/react/src/components/stepper.tsx',
    ],
  })),
  {
    id: 'component.button',
    category: 'controls',
    title: '按鈕狀態',
    summary: '比較四種按鈕的尺寸、圖示、停用與載入狀態。',
    href: '#/button',
    steps: [
      '比較每一列按鈕的外觀，再用 Tab 移動焦點。',
      '試按停用與載入中的按鈕，觀察是否接受操作。',
    ],
    expected: '可操作按鈕能取得焦點；停用與載入狀態有明確外觀。',
    persistence: 'visual',
    sources: ['brume-ui:apps/playground/src/pages/controls.tsx'],
  },
  {
    id: 'component.icon-button',
    category: 'controls',
    title: '圖示按鈕',
    summary: '比較編輯、新增、刪除圖示與可讀標籤。',
    href: '#/icon-button',
    steps: ['用 Tab 移到編輯圖示，停留查看提示。', '比較新增停用狀態與其他按鈕。'],
    expected: '按鈕有中文標籤提示；停用狀態不能觸發。',
    persistence: 'visual',
    sources: ['brume-ui:apps/playground/src/pages/controls.tsx'],
  },
  {
    id: 'component.text-input',
    category: 'controls',
    title: '文字輸入狀態',
    summary: '查看一般、已填寫、停用與錯誤欄位。',
    href: '#/text-input',
    steps: ['在帳號欄位輸入文字。', '比較停用欄位與帶錯誤訊息的欄位。'],
    expected: '一般輸入保留目前文字；錯誤狀態顯示既有範例訊息。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/controls.tsx'],
  },
  {
    id: 'component.password',
    category: 'controls',
    title: '密碼顯示切換',
    summary: '操作密碼可見性與停用、錯誤狀態。',
    href: '#/password-input',
    steps: ['點一般密碼欄位旁的顯示密碼按鈕。', '再次點擊並比較停用欄位。'],
    expected: '密碼可在明文與遮罩間切換，沒有帳號儲存。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/controls.tsx'],
  },
  {
    id: 'component.field',
    category: 'controls',
    title: '欄位標籤與錯誤',
    summary: '比較必填星號、說明文字與靜態錯誤。',
    href: '#/field',
    steps: ['逐一聚焦名稱、必填與含說明的輸入欄位。', '查看最後一個欄位的錯誤文字。'],
    expected: '各欄位連結標籤、說明與既有錯誤；此頁不做送出驗證。',
    persistence: 'visual',
    sources: ['brume-ui:apps/playground/src/pages/controls.tsx'],
  },
  {
    id: 'component.select',
    category: 'controls',
    title: '下拉選單',
    summary: '切換角色並查看空值、停用與錯誤狀態。',
    href: '#/select',
    steps: ['打開角色選單，改選編輯。', '打開未選擇的選單，查看停用的檢視者選項。'],
    expected: '角色標籤隨選擇更新，停用選項不能選取。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/controls.tsx'],
  },
  {
    id: 'component.checkbox',
    category: 'controls',
    title: '核取狀態',
    summary: '操作受控核取方塊並比較停用狀態。',
    href: '#/checkbox',
    steps: ['點擊未勾選與已勾選的核取方塊。', '用空白鍵切換焦點所在的方塊。'],
    expected: '一般方塊可切換，停用方塊保持原狀。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/controls.tsx'],
  },
  {
    id: 'component.inputs',
    category: 'controls',
    title: '進階輸入元件',
    summary: '操作搜尋、遠端多選、日期、數字、標籤、附件與頁籤。',
    href: '#/inputs',
    steps: [
      '在搜尋輸入文字後按 Enter，查看送出文字。',
      '切換頁籤，或輸入售價後移開焦點查看精確字串。',
    ],
    expected: '搜尋結果與金額送出字串更新；附件只使用模擬上傳回應。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/inputs.tsx'],
  },
  {
    id: 'component.dialog',
    category: 'overlays',
    title: '彈窗與未儲存提醒',
    summary: '開啟不同尺寸彈窗，觀察放大與關閉確認。',
    href: '#/dialog',
    steps: ['開啟任一尺寸彈窗，再按 Escape 關閉。', '開啟未儲存變更彈窗並嘗試關閉。'],
    expected: '一般彈窗關閉並歸還焦點；有變更時先詢問。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/overlays.tsx'],
  },
  {
    id: 'component.confirm',
    category: 'overlays',
    title: '確認與取消',
    summary: '操作一般與危險確認，查看選擇結果。',
    href: '#/confirm',
    steps: ['點一般確認後取消，再點危險確認並確認。'],
    expected: '頁面結果依序顯示已取消與已確認；沒有刪除資料。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/overlays.tsx'],
  },
  {
    id: 'component.toast',
    category: 'overlays',
    title: '通知回饋',
    summary: '觸發四種通知並查看同一識別碼去重。',
    href: '#/toast',
    steps: ['依序點 success、error、info、warning。', '連點固定 id，觀察通知數量。'],
    expected: '出現對應通知，同一 id 不會堆疊重複通知。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/overlays.tsx'],
  },
  {
    id: 'component.menus',
    category: 'overlays',
    title: '選單與操作結果',
    summary: '操作更多選單、右鍵選單、開關與可移除篩選標籤。',
    href: '#/menus',
    steps: ['開啟任一商品的更多操作並選編輯。', '移除一個篩選標籤，並切換商品上架開關。'],
    expected: '最後操作文字更新；標籤移除；開關等待後更新。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/overlays.tsx'],
  },
  {
    id: 'component.data-table',
    category: 'data',
    title: '表格資料狀態',
    summary: '比較資料列、數字對齊、載入骨架與空資料。',
    href: '#/data-table',
    steps: ['比較有資料、載入中與空狀態三個表格。'],
    expected: '金額靠右排列；載入骨架與空資料說明分開呈現。',
    persistence: 'visual',
    sources: ['brume-ui:apps/playground/src/pages/data.tsx'],
  },
  {
    id: 'component.pagination',
    category: 'data',
    title: '分頁控制',
    summary: '操作十二頁範例並比較首頁、末頁邊界。',
    href: '#/pagination',
    steps: ['在第一組分頁點下一頁，再點任一頁碼。'],
    expected: '目前頁標記更新；邊界組的上一頁或下一頁停用。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/data.tsx'],
  },
  {
    id: 'component.empty-state',
    category: 'data',
    title: '空資料說明',
    summary: '比較帶圖示、動作與純文字的空狀態。',
    href: '#/empty-state',
    steps: ['查看兩種空資料說明與第一組的新增按鈕外觀。'],
    expected: '呈現不同空狀態排版；新增按鈕只是外觀範例。',
    persistence: 'visual',
    sources: ['brume-ui:apps/playground/src/pages/data.tsx'],
  },
  {
    id: 'component.skeleton',
    category: 'data',
    title: '載入骨架',
    summary: '查看不同寬度的載入骨架與減少動態偏好。',
    href: '#/skeleton',
    steps: ['查看三種寬度骨架；在系統啟用減少動態效果後比較。'],
    expected: '骨架寬度不同，減少動態效果時停止脈動。',
    persistence: 'visual',
    sources: ['brume-ui:apps/playground/src/pages/data.tsx'],
  },
  {
    id: 'form.stacked',
    category: 'form',
    title: '直向標籤表單',
    summary: '在完整欄位表單中編輯資料與測試前端驗證。',
    href: '#/form',
    steps: ['清空標題後按儲存，查看必填錯誤。', '輸入純文字標題並再次儲存。'],
    expected: '無效欄位顯示錯誤；有效資料在本頁記憶體儲存並顯示通知。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/form.tsx'],
  },
  {
    id: 'form.horizontal',
    category: 'form',
    title: '橫向標籤表單',
    summary: '比較相同欄位在橫向標籤與窄螢幕的配置。',
    href: '#/form-horizontal',
    steps: ['編輯備註並按儲存。', '縮小視窗比較標籤與欄位的排列。'],
    expected: '有效資料可在本頁儲存，窄螢幕重新排列欄位。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/form.tsx'],
  },
  {
    id: 'form.page',
    category: 'form',
    title: '獨立表單頁',
    summary: '操作頁面級儲存選單與未儲存變更提示。',
    href: '#/form-page',
    steps: ['修改備註，打開儲存選單查看儲存後去向。', '使用頁面返回操作，觀察未儲存提醒。'],
    expected: '顯示儲存後選項與離開提醒；部分去向以通知模擬，不代表真實站點導頁。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/form.tsx'],
  },
  {
    id: 'form.composition',
    category: 'form',
    title: '巢狀關聯組合',
    summary: '操作模型列、JSON 列、根層條件與門檻商品挑選。',
    href: '#/form-composition',
    steps: [
      '切換 Delivery required，觀察 Instructions 欄位。',
      '新增 Tier 與 Threshold，開啟 Gift picker 並選商品。',
    ],
    expected: '根層條件改變可見欄位；不同門檻保有自己的商品與數量草稿，沒有資料庫儲存。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/form-composition.tsx'],
  },
  {
    id: 'form.repeaters',
    category: 'form',
    title: '重複列與自訂地址',
    summary: '操作巢狀列、排序、地址錯誤與自訂列表顯示。',
    href: '#/form-repeaters',
    steps: ['新增 Group 與 Threshold 並調整排序。', '點 Show address error，修正地址欄位。'],
    expected: '各列保有獨立草稿；地址錯誤出現在對應欄位。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/form-repeaters.tsx'],
  },
  {
    id: 'form.remote-options',
    category: 'form',
    title: '遠端選項與關聯挑選',
    summary: '操作依賴選項、搜尋分頁、互斥與錯誤重試。',
    href: '#/form-relations',
    steps: [
      '切換 Category，搜尋並選擇 Product。',
      '勾選 Fail source requests 觸發錯誤，再取消勾選並重試。',
      '開啟關聯挑選，選商品後套用或取消，觀察已選值。',
    ],
    expected: '依賴條件改變候選項；錯誤可重試；取消不提交挑選草稿，所有請求由記憶體來源回答。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/form-relations.tsx'],
  },
  {
    id: 'form.dialog',
    category: 'form',
    title: '彈窗表單',
    summary: '開啟訂單彈窗，操作分段欄位與記錄切換。',
    href: '#/form-dialog',
    steps: ['點編輯訂單並修改備註。', '使用上一筆／下一筆導覽，或關閉時選擇保留變更。'],
    expected: '彈窗載入對應記錄；有修改時關閉會先詢問，資料僅存記憶體。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/form.tsx'],
  },
  {
    id: 'grid.orders',
    category: 'grid',
    title: '訂單列表操作',
    summary: '操作搜尋、篩選、排序、行內編輯、建立與批次操作。',
    href: '#/grid',
    steps: [
      '搜尋訂單編號或客戶並清除搜尋。',
      '點客戶欄位編輯後確認，或點訂單編號開啟表單。',
      '勾選資料列，查看批次操作；欄位選單可開啟預設隱藏欄位。',
    ],
    expected: '列表與行內編輯反映記憶體資料；離開此頁會重置；部分站外連結與檔案路徑是示意。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/grid.tsx'],
  },
  {
    id: 'grid.empty',
    category: 'grid',
    title: '空列表與新增',
    summary: '從沒有訂單的列表操作快速新增。',
    href: '#/grid-empty',
    steps: ['點快速新增，填客戶名稱後送出。'],
    expected: '新的訂單出現在同一列表；重新整理後回到空範例。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/grid.tsx'],
  },
  {
    id: 'component.error-page',
    category: 'data',
    title: '錯誤頁面',
    summary: '查看通過正式頁面渲染器的 404 回應。',
    href: '#/error-page',
    steps: ['查看找不到頁面的標題與狀態代碼。'],
    expected: '渲染 404 錯誤版面；沒有向伺服器發出失敗請求。',
    persistence: 'visual',
    sources: ['brume-ui:apps/playground/src/pages/grid.tsx'],
  },
  {
    id: 'component.app-shell',
    category: 'layout',
    title: '應用外殼入口',
    summary: '從此入口進入包含導覽、麵包屑與列表的外殼。',
    href: '#/app-shell',
    steps: ['點頁面中的 /#/shell 連結。'],
    expected: '進入完整外殼範例並保留上方設定列。',
    persistence: 'visual',
    sources: ['brume-ui:apps/playground/src/pages/layout.tsx'],
  },
  {
    id: 'component.page-header',
    category: 'layout',
    title: '頁面標題列',
    summary: '比較標題、說明與動作區域的配置。',
    href: '#/page-header',
    steps: ['比較純標題與包含說明、動作按鈕的標題列。'],
    expected: '呈現兩種排版；新增按鈕為外觀範例。',
    persistence: 'visual',
    sources: ['brume-ui:apps/playground/src/pages/layout.tsx'],
  },
  {
    id: 'component.card',
    category: 'layout',
    title: '卡片配置',
    summary: '比較標題、無標題與無內距的卡片。',
    href: '#/card',
    steps: ['比較三張卡片的標題區與內容內距。'],
    expected: '無內距版本由內容自行控制留白。',
    persistence: 'visual',
    sources: ['brume-ui:apps/playground/src/pages/layout.tsx'],
  },
  {
    id: 'style.fonts',
    category: 'style',
    title: '中文字體比較',
    summary: '比較不同中文字體在表單與介面中的呈現。',
    href: '#/fonts',
    steps: ['查看各欄中文字體，並使用上方設定列切換深淺色。'],
    expected: '相同內容呈現字體差異；此頁沒有資料儲存。',
    persistence: 'visual',
    sources: ['brume-ui:apps/playground/src/pages/fonts.tsx'],
  },
  {
    id: 'style.motion',
    category: 'style',
    title: '動態效果',
    summary: '操作數字與狀態切換並比較減少動態效果。',
    href: '#/motion',
    steps: ['操作頁面的數字更新與狀態按鈕。', '在系統啟用減少動態效果後再次操作。'],
    expected: '數字與狀態更新；動態效果遵循系統偏好。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/motion.tsx'],
  },
  {
    id: 'component.charts',
    category: 'data',
    title: '圖表與數字卡',
    summary: '操作圖例、鍵盤游標、數字更新與載入狀態。',
    href: '#/charts',
    steps: [
      '點新進 37 筆訂單，觀察訂單數變化。',
      '用 Tab 聚焦折線圖後按方向鍵，並點圖例切換數列。',
    ],
    expected: '數字卡更新；圖表提示隨鍵盤移動，圖例控制顯示數列。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/charts.tsx'],
  },
  {
    id: 'component.dashboard',
    category: 'data',
    title: '儀表板組合',
    summary: '查看數字卡與營收圖表在同一頁的組合。',
    href: '#/dashboard',
    steps: ['點重新整理，觀察載入狀態與恢復後的圖表。'],
    expected: '短暫顯示載入狀態後恢復固定示範資料，沒有查詢業務資料庫。',
    persistence: 'memory',
    sources: ['brume-ui:apps/playground/src/pages/charts.tsx'],
  },
  {
    id: 'component.shell',
    category: 'layout',
    title: '完整應用外殼',
    summary: '操作側欄、導覽模式、色彩與語系；名稱旁顯示 logo。',
    href: '#/shell',
    steps: [
      '用設定列切換語系、主題、側欄位置與強調色。',
      '縮小視窗並開啟導覽抽屜。',
      '按 ⌘K／Ctrl+K 或頂列的搜尋按鈕開啟指令面板，輸入「新增」後按 Enter。',
    ],
    expected: '外殼與列表依設定變更；導航連結以示範通知回應，偏好設定可能存於瀏覽器。',
    persistence: 'visual',
    sources: ['brume-ui:apps/playground/src/pages/shell.tsx'],
  },
];
export function getDemoFeature(id: string): DemoFeature | undefined {
  return DEMO_FEATURES.find((feature) => feature.id === id);
}
export function filterDemoFeatures(query: string, category: DemoCategory | 'all'): DemoFeature[] {
  const term = query.trim().toLocaleLowerCase();
  return DEMO_FEATURES.filter(
    (feature) =>
      (category === 'all' || feature.category === category) &&
      [feature.id, feature.title, feature.summary, feature.expected, ...feature.steps]
        .join(' ')
        .toLocaleLowerCase()
        .includes(term),
  );
}
