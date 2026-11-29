import type { FieldDef, FormDef, FormNode, FormPage } from '@brume-ui/brume-schema';

// Not imported from form-feature-data: that module imports this one.
const node = (field: FieldDef): FormNode => ({ type: 'field', field });

/** The geocoder route of the memory adapter (the browser never calls a real geocoder). */
export const GEOCODE_URL = '/demo/focused/geocode';
/** Magic queries that drive the three failure replies of the mock geocoder. */
export const GEOCODE_QUERIES = {
  empty: '查無此地',
  throttled: '太頻繁',
  upstream: '上游故障',
} as const;

/** 山嵐茶行 (invented shop) near Taipei Main Station. */
export const SHOP_POINT = { lat: '25.0478', lng: '121.517' };

export const storeField: Extract<FieldDef, { type: 'map' }> = {
  type: 'map',
  name: 'store',
  label: '門市位置',
  help: '點地圖、拖曳標記、搜尋地址或直接輸入座標。',
  provider: 'leaflet',
  height: 320,
  zoom: 15,
  search: { url: GEOCODE_URL },
};

export function buildMapFixture(): { form: FormDef; values: Record<string, unknown> } {
  return {
    form: {
      layout: 'stacked',
      nodes: [
        node(storeField),
        node({
          type: 'map',
          name: 'warehouse',
          label: '倉庫位置（空白，自訂中心）',
          help: '未設定時地圖停在高雄，縮放 12。',
          provider: 'leaflet',
          height: 240,
          zoom: 12,
          center: { lat: 22.6273, lng: 120.3014 },
        }),
        node({
          type: 'map',
          name: 'published',
          label: '已發布位置（唯讀）',
          provider: 'leaflet',
          height: 200,
          readOnly: true,
        }),
        node({
          type: 'map',
          name: 'required',
          label: '必填位置',
          help: '按「清除」後儲存會被必填擋下。',
          provider: 'leaflet',
          height: 200,
          required: true,
          rules: [{ rule: 'required', message: '請設定位置。' }],
        }),
      ],
    },
    values: {
      store: { ...SHOP_POINT },
      warehouse: null,
      published: { lat: '25.034', lng: '121.5645' },
      required: { lat: '25.0339', lng: '121.5645' },
    },
  };
}

/** The same field inside a form dialog: the map must lay out at full size when the dialog opens. */
export function buildMapDialogPage(): FormPage {
  return {
    type: 'form',
    title: '在彈窗中編輯',
    name: '門市位置',
    formId: 'form.field.map.modal',
    mode: 'edit',
    record: { id: '42' },
    form: {
      layout: 'stacked',
      nodes: [node({ ...storeField, label: '彈窗門市位置', height: 300 })],
    },
    // A different spot from the page's maps, so the dialog's tiles are tiles nobody has fetched yet.
    values: { store: { lat: '25.0875', lng: '121.5245' } },
    submit: { method: 'put', url: '/demo/focused/save', label: '儲存' },
    after: { options: ['edit', 'list'], default: 'edit' },
    presentation: 'modal',
    size: 'lg',
  };
}
