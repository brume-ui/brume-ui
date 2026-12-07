import type { FieldDef, PermissionAbility, PermissionCatalog } from '@brume-ui/brume-schema';

const ALL: PermissionAbility[] = [
  { key: 'view' },
  { key: 'create' },
  { key: 'update' },
  { key: 'delete' },
];
const resource = (key: string, label: string, abilities = ALL) => ({ key, label, abilities });

/** Invented tea shop back office: twelve resources, so the search box shows. */
export const PERMISSION_CATALOG: PermissionCatalog = {
  resources: [
    resource('orders', '訂單', [...ALL, { key: 'export' }, { key: 'refund', label: '退款' }]),
    resource('products', '商品', [...ALL, { key: 'export' }]),
    resource('categories', '商品分類'),
    resource('customers', '會員', [{ key: 'view' }, { key: 'update' }, { key: 'export' }]),
    resource('coupons', '優惠券'),
    resource('shipments', '出貨單', [{ key: 'view' }, { key: 'update' }]),
    resource('stores', '門市'),
    resource('articles', '文章'),
    resource('banners', '首頁橫幅'),
    resource('reports.sales', '銷售報表', [{ key: 'view' }, { key: 'export' }]),
    resource('settings.payment', '金流設定', [{ key: 'view' }, { key: 'update' }]),
    resource('brume.users', '管理員'),
  ],
};

export const permissionsField: Extract<FieldDef, { type: 'permissions' }> = {
  type: 'permissions',
  name: 'permissions',
  label: '權限',
  help: '勾選任何動作會一併勾選「檢視」；取消「檢視」會取消同一項目的其他動作。灰色的項目由系統固定。',
  catalog: PERMISSION_CATALOG,
  locked: ['brume.users.view', 'brume.users.update', 'orders.refund'],
};

export const PERMISSIONS_VALUE = [
  'orders.view',
  'orders.update',
  'products.view',
  'brume.users.view',
  // A name the catalog no longer has: kept in the value, never shown.
  'legacy.removed.view',
];

export const PERMISSIONS_GUIDE = {
  steps: [
    '在「訂單」勾選「修改」：「檢視」會一併勾選；再取消「檢視」，同一項目的其他動作都會取消。',
    '按「全選」勾選整個項目（部分勾選時顯示為半選），再按一次全部取消；「管理員」的檢視與修改，以及「訂單」的「退款」是固定的，不會被改動。',
    '在「搜尋資源」輸入「報表」或 settings 篩選項目；篩選只隱藏項目，不改變勾選結果。按「儲存後繼續編輯」核對送出的名稱清單。',
  ],
  expected:
    '送出值是權限名稱字串清單（依目錄順序，最後接目錄不認得的舊名稱，如 legacy.removed.view）；固定項目維持原狀態。',
};
