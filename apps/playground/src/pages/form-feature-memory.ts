import { createMemoryAdapter, type HttpRequest, type HttpResponse } from '@brume-ui/brume-react';
import { collectValueFields, getAt, setAt } from '@brume-ui/brume-renderer';
import type {
  FormSubmitRequest,
  GeocodeResponse,
  PickerSearchResponse,
  RichTextImageResponse,
} from '@brume-ui/brume-schema';
import type { buildFocusedFixture } from './form-feature-fixtures';
import { GEOCODE_QUERIES, GEOCODE_URL } from './map-demo-data';
import { CAPTCHA_ANSWER } from './small-fields-data';
export type Reply = 'success' | 'server422' | 'cancel' | 'network';

/** Root branches of the remote tree demo, paged two at a time like the server's `searchTree`. */
export const REGION_BRANCHES: [string, string, [string, string][]][] = [
  [
    'north',
    '北部',
    [
      ['taipei', '臺北'],
      ['newtaipei', '新北'],
      ['keelung', '基隆'],
    ],
  ],
  [
    'central',
    '中部',
    [
      ['taichung', '臺中'],
      ['changhua', '彰化'],
    ],
  ],
  [
    'south',
    '南部',
    [
      ['tainan', '臺南'],
      ['kaohsiung', '高雄'],
    ],
  ],
  [
    'east',
    '東部',
    [
      ['hualien', '花蓮'],
      ['taitung', '臺東'],
    ],
  ],
  [
    'islands',
    '離島',
    [
      ['penghu', '澎湖'],
      ['kinmen', '金門'],
    ],
  ],
];
const REGION_PAGE_SIZE = 2;
/** Whole root branches only, so a checked parent always stands for a complete subtree. */
export function searchRegionTree(query: unknown, page: unknown) {
  const q = typeof query === 'string' ? query.trim().toLowerCase() : '';
  const branches = REGION_BRANCHES.filter(
    ([, label, children]) =>
      !q || label.toLowerCase().includes(q) || children.some(([, name]) => name.includes(q)),
  );
  const index = Math.max(1, Number(page ?? 1) || 1);
  return {
    options: branches
      .slice((index - 1) * REGION_PAGE_SIZE, index * REGION_PAGE_SIZE)
      .flatMap(([value, label, children]) => [
        { value, label, depth: 0 },
        ...children.map(([id, name]) => ({ value: id, label: name, depth: 1 })),
      ]),
    hasMore: branches.length > index * REGION_PAGE_SIZE,
  };
}
export interface Store {
  saved: Record<string, unknown>;
  wire: Record<string, unknown>;
  requests: number;
  uploads: number;
  aborted: number;
  /** Geocoder requests answered by the mock (the map demo). */
  geocodes?: number;
  hydrateBatches: number[];
  pendingOptions: number;
  currentId: string;
  nextId: number;
  feedback?: string;
  revision: number;
  listeners: Set<() => void>;
}
export function createFocusedAdapter(
  exampleId: string,
  fixture: ReturnType<typeof buildFocusedFixture>,
  controls: { current: { reply: Reply; slow: boolean; uploadFailure: boolean } },
  store: { current: Store },
  changed: () => void,
) {
  return createMemoryAdapter('/demo/focused/edit', {
    respond: async (req: HttpRequest): Promise<HttpResponse> => {
      const current = controls.current;
      if (req.method === 'get' && req.url === '/demo/focused/stored')
        return { status: 200, data: structuredClone(store.current.saved) };
      if (req.method === 'get' && req.url === GEOCODE_URL) {
        store.current.geocodes = (store.current.geocodes ?? 0) + 1;
        changed();
        return geocode(String(req.query?.q ?? ''));
      }
      if (req.method === 'get' && req.url === '/demo/focused/tree') {
        store.current.pendingOptions++;
        changed();
        await delay(current.slow ? 1400 : 30);
        store.current.pendingOptions--;
        changed();
        return { status: 200, data: searchRegionTree(req.query?.q, req.query?.page) };
      }
      if (req.method === 'get' && req.url === '/demo/focused/options') {
        store.current.pendingOptions++;
        changed();
        const ids = req.query?.value;
        const batch = Array.isArray(ids) ? ids.map(String) : undefined;
        if (batch) {
          store.current.hydrateBatches.push(batch.length);
          changed();
        }
        // Deliberately finish late even after abort. The renderer owns response lifetime checks.
        await delay(current.slow ? 1400 : 30);
        store.current.pendingOptions--;
        changed();
        if (batch && batch.length > 100)
          return { status: 422, data: { message: '每次最多解析100項。' } };
        const q = String(req.query?.q ?? '').toLowerCase();
        const page = Number(req.query?.page ?? 1);
        const all = Array.from({ length: 110 }, (_, i) => ({
          value: String(i + 1),
          label: `商品 ${i + 1}`,
          authority: {
            values: { note: `商品 ${i + 1} 權威備註`, locked: `權威 ${i + 1}` },
            rowFields: [
              {
                row: [{ path: 'selection', key: String(i + 1), id: String(i + 1) }],
                fields: {
                  note: {
                    readOnly: i === 0,
                    rules: [{ rule: 'required' as const, message: '商品備註必填。' }],
                  },
                  locked: { readOnly: true, rules: [] },
                },
              },
            ],
          },
        }));
        const filtered = all.filter((item) =>
          batch ? batch.includes(item.value) : item.label.toLowerCase().includes(q),
        );
        const data: PickerSearchResponse = {
          data: batch ? filtered : filtered.slice((page - 1) * 10, page * 10),
          pagination: {
            page,
            perPage: batch?.length || 10,
            hasMore: !batch && filtered.length > page * 10,
          },
        };
        return { status: 200, data };
      }
      if (
        req.method === 'post' &&
        req.url === '/demo/focused/upload' &&
        req.body instanceof FormData
      ) {
        const uploadSequence = ++store.current.uploads;
        changed();
        let counted = false;
        const aborted = () => {
          if (!counted) {
            counted = true;
            store.current.aborted++;
            changed();
          }
        };
        req.signal?.addEventListener('abort', aborted, { once: true });
        await delay(current.slow ? 1400 : 120);
        req.signal?.removeEventListener('abort', aborted);
        if (req.signal?.aborted) {
          aborted();
          return { status: 0, data: { message: '已取消上傳。' } };
        }
        const file = req.body.get('file');
        if (exampleId === 'form.field.richText' || exampleId === 'form.field.markdown') {
          // Editor images (richText, markdown): the server rejects with a field error (422) or answers RichTextImageResponse.
          // A pasted/dropped file comes from the editing iframe's realm: `instanceof File` is false there.
          if (current.uploadFailure || typeof file === 'string' || !file)
            return {
              status: 422,
              data: {
                message: '圖片未通過檢查。',
                errors: { file: ['模擬伺服器拒絕：圖片未通過檢查，請換一張。'] },
              },
            };
          const image: RichTextImageResponse = {
            url: `/demo/rich-text/uploaded.svg?upload=${uploadSequence}`,
            name: file.name,
          };
          return { status: 200, data: image };
        }
        if (current.uploadFailure)
          return { status: 503, data: { message: '模擬上傳失敗，請移除後重選。' } };
        if (!(file instanceof File)) return { status: 422, data: { message: '缺少檔案。' } };
        return {
          status: 200,
          data: {
            token: `focused-${uploadSequence}-${file.name}`,
            name: file.name,
            size: file.size,
            mime: file.type,
            ...(file.type.startsWith('image/') ? { previewUrl: '/demo/order-package.svg' } : {}),
            expiresAt: '2099-01-01T00:00:00Z',
          },
        };
      }
      if (req.url === '/demo/focused/save') {
        const { values } = req.body as FormSubmitRequest;
        store.current.wire = structuredClone(values);
        store.current.requests++;
        changed();
        await delay(current.slow ? 1400 : 80);
        if (current.reply === 'network') throw new Error('模擬網路中斷');
        if (current.reply === 'cancel') {
          store.current.feedback = '已取消；草稿仍在。';
          changed();
          return {
            status: 200,
            data: {
              cancelled: true,
              feedback: { toast: { type: 'info', message: '已取消；草稿仍在。' } },
            },
          };
        }
        if (
          exampleId === 'form.field.captcha' &&
          (values as Record<string, unknown>).code !== CAPTCHA_ANSWER
        )
          return { status: 422, data: { errors: { code: ['驗證碼不正確。'] } } };
        if (current.reply === 'server422')
          return {
            status: 422,
            data: {
              errors: {
                [exampleId === 'form.behavior.client-rule-message' ? 'required' : 'name']: [
                  '此名稱已被使用。',
                ],
              },
            },
          };
        let accepted = structuredClone(values);
        if (
          exampleId.startsWith('form.condition.') ||
          [
            'form.behavior.enable-when',
            'form.behavior.conditions-row',
            'form.behavior.condition-invalid-control',
            // A hidden group branch is ignored by the server: only active fields are accepted.
            'form.layout.group',
          ].includes(exampleId)
        )
          accepted = acceptConditionalDraft(
            fixture,
            values,
            Object.keys(store.current.saved).length ? store.current.saved : fixture.values,
          );
        // The captcha answer is checked and dropped; it is never part of the saved attributes.
        if (exampleId === 'form.field.captcha') delete accepted.code;
        if (typeof accepted.name === 'string') accepted.name = accepted.name.trim();
        if (exampleId === 'form.behavior.readonly-disabled')
          for (const key of ['readonly', 'disabled', 'display'])
            accepted[key] = fixture.values[key];
        if (exampleId.includes('custom')) delete accepted.display;
        if (exampleId === 'form.behavior.default-value')
          accepted = acceptConditionalDraft(
            fixture,
            values,
            Object.keys(store.current.saved).length ? store.current.saved : fixture.values,
          );
        if (req.method === 'post') store.current.currentId = String(store.current.nextId++);
        store.current.saved = accepted;
        delete store.current.feedback;
        return {
          status: 200,
          data: {
            id: store.current.currentId,
            urls: {
              list: '/demo/focused/list',
              edit: '/demo/focused/edit',
              create: '/demo/focused/create',
              view: '/demo/focused/view',
            },
          },
        };
      }
      return { status: 404, data: { message: '示範端點不存在。' } };
    },
  });
}
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Local acceptance fixture only: inactive declarations use the last stored snapshot, not hidden drafts. */
export function acceptConditionalDraft(
  fixture: ReturnType<typeof buildFocusedFixture>,
  values: Record<string, unknown>,
  baseline: Record<string, unknown>,
) {
  const ownerKey = (field: ReturnType<typeof collectValueFields>[number]) =>
    JSON.stringify([
      field.templatePath,
      field.rowContext.map(({ path, key, id }) => [path, key, id ?? null]),
    ]);
  const storedFields = new Map(
    collectValueFields(fixture.form.nodes, baseline, undefined, fixture.form.rowFields).map(
      (field) => [ownerKey(field), { value: getAt(baseline, field.path) }],
    ),
  );
  const fields = collectValueFields(
    fixture.form.nodes,
    values,
    undefined,
    fixture.form.rowFields,
    (field) => {
      const stored = storedFields.get(ownerKey(field));
      // Presence of the complete owner context is independent of its value (including null).
      if (stored) return { known: true, value: stored.value };
      const value = Object.hasOwn(field.def, 'defaultValue')
        ? field.def.defaultValue
        : field.def.type === 'repeater' || (field.def.type === 'relation' && field.def.multiple)
          ? []
          : null;
      return { known: true, value };
    },
  );
  let accepted: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.rowContext.length) continue;
    const value = field.effectiveValue;
    if (value !== undefined) accepted = setAt(accepted, field.path, structuredClone(value));
  }
  return accepted;
}

/**
 * The mock geocoder (`GeocodeResponse`): fixed Taipei places for a normal query, and one magic query
 * per failure the field must survive (no results, 429, 502). A query outside 2–200 characters is a 422.
 */
function geocode(q: string): HttpResponse {
  const query = q.trim();
  if ([...query].length < 2 || [...query].length > 200)
    return { status: 422, data: { message: '搜尋字詞需為 2 到 200 個字。' } };
  if (query === GEOCODE_QUERIES.throttled)
    return { status: 429, data: { message: '搜尋太頻繁。' } };
  if (query === GEOCODE_QUERIES.upstream)
    return { status: 502, data: { message: '地圖服務暫時無法使用。' } };
  const results: GeocodeResponse['results'] =
    query === GEOCODE_QUERIES.empty
      ? []
      : [
          { label: `${query}・台北車站（臺北市中正區）`, lat: '25.0478', lng: '121.517' },
          { label: `${query}・西門町（臺北市萬華區）`, lat: '25.0421', lng: '121.5081' },
          { label: `${query}・松山文創園區（臺北市信義區）`, lat: '25.0439', lng: '121.5606' },
        ];
  return { status: 200, data: { results } };
}
