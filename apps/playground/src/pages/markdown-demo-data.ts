import type { FieldDef, FormDef, FormNode } from '@brume-ui/brume-schema';

// Not imported from form-feature-data: that module imports this one.
const node = (field: FieldDef): FormNode => ({ type: 'field', field });

/** The made-up shop 「山嵐茶行」: invented copy, no customer content. */
export const MARKDOWN_SAMPLE = `# 高山烏龍茶禮盒

山嵐茶行每季只做一批，**手採、手揉**，不加香料。

## 規格

| 品項 | 容量 | 價格 |
| --- | --- | --- |
| 茶葉罐 | 150 g | NT$ 680 |
| 禮盒組 | 2 罐 | NT$ 1,280 |

## 出貨前檢查

- [x] 茶葉裝罐
- [x] 封口檢查
- [ ] 外盒貼標

~~舊版包裝~~ 已停用；說明見 [出貨須知](/help/shipping)。
`;

/** Read-only view: ordinary text, then the hostile inputs the renderer must show as text or drop. */
export const PUBLISHED_SAMPLE = `## 已發布

- 本品由山嵐茶行出貨
- 付款後三個工作天內寄出

### 安全示範（以下都不會執行）

<script>window.__xss = 1</script>

<img src=x onerror="window.__xss = 1">

[惡意連結](javascript:alert(1))

![惡意圖片](data:text/html,<script>window.__xss=1</script>)

<vbscript:msgbox(1)>

[實體編碼連結](&#106;avascript&#58;alert(1))
`;

const images = {
  accept: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'],
  maxSize: 2 * 1024 * 1024,
};

export const markdownField: FieldDef = {
  type: 'markdown',
  name: 'description',
  label: '商品說明',
  help: '支援 CommonMark 與表格、待辦清單；原始 HTML 會顯示為文字。',
  height: 280,
  maxLength: 2000,
};

export function buildMarkdownFixture(): { form: FormDef; values: Record<string, unknown> } {
  return {
    form: {
      layout: 'stacked',
      nodes: [
        node(markdownField),
        node({
          type: 'markdown',
          name: 'story',
          label: '品牌故事（可貼圖）',
          help: '可貼上或拖放 PNG／JPEG／GIF／WebP 圖片（2 MB 內）。',
          height: 220,
          images,
        }),
        node({
          type: 'markdown',
          name: 'published',
          label: '已發布說明（唯讀）',
          readOnly: true,
        }),
        node({
          type: 'repeater',
          name: 'sections',
          label: '補充段落',
          mode: 'json',
          nodes: [node({ type: 'markdown', name: 'body', label: '段落內容', height: 160 })],
        }),
      ],
    },
    values: {
      description: MARKDOWN_SAMPLE,
      story: '三代人的茶山，從**海拔 1,200 公尺**開始。',
      published: PUBLISHED_SAMPLE,
      sections: [
        { _brume: { key: 's1' }, body: '第一段：**出貨說明**，付款後三個工作天內出貨。' },
        { _brume: { key: 's2' }, body: '第二段：*保存方式*，請置於陰涼處。' },
      ],
    },
  };
}
