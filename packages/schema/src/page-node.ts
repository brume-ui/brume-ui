import { type TSchema, Type } from '@sinclair/typebox';
import { type ComponentRef, ComponentRefSchema } from './component-ref';
import { type FormPage, FormPageSchema } from './form/form-page';
import {
  type AlertNode,
  AlertNodeSchema,
  type CalloutNode,
  CalloutNodeSchema,
  type CodeNode,
  CodeNodeSchema,
  type MarkdownNode,
  MarkdownNodeSchema,
  type TableNode,
  TableNodeSchema,
} from './form/layout';
import { type MetricNode, MetricNodeSchema } from './metric';
import { type Tone, ToneSchema } from './protocol/display';

export const ButtonVariantSchema = Type.Union([
  Type.Literal('primary'),
  Type.Literal('secondary'),
  Type.Literal('outline'),
  Type.Literal('ghost'),
  Type.Literal('danger'),
]);
export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';

/** The button that opens a dropdown, modal or dialog. */
export const TriggerSchema = Type.Object({
  label: Type.String(),
  icon: Type.Optional(Type.String()),
  variant: Type.Optional(ButtonVariantSchema),
  tooltip: Type.Optional(Type.String()),
});
export type Trigger = { label: string; icon?: string; variant?: ButtonVariant; tooltip?: string };

export const DialogSizeSchema = Type.Union([
  Type.Literal('sm'),
  Type.Literal('md'),
  Type.Literal('lg'),
]);
export type DialogSize = 'sm' | 'md' | 'lg';
const ColumnWidthSchema = Type.Integer({ minimum: 1, maximum: 12 });

export type DropdownItem =
  | {
      type: 'link';
      label: string;
      href: string;
      newTab?: boolean;
      icon?: string;
      disabled?: boolean;
    }
  | { type: 'divider' };

type TabBase = { key: string; label: string; badge?: number; tooltip?: string };
/** A content tab holds `children`; a link tab navigates to `href`. */
export type TabDef = TabBase &
  ({ children: PageNode[]; href?: never } | { href: string; active?: boolean; children?: never });

export type ButtonNode = {
  type: 'button';
  label: string;
  href: string;
  newTab?: boolean;
  variant?: ButtonVariant;
  tooltip?: string;
  /** lucide icon name, kebab-case */
  icon?: string;
};
type DropdownNode = { type: 'dropdown'; trigger: Trigger; items: DropdownItem[] };
export type ModalNode = {
  type: 'modal';
  trigger: Trigger;
  title: string;
  size?: DialogSize;
  /** Exactly one of `children` / `lazyUrl` (hand-written rule). */
  children?: PageNode[];
  lazyUrl?: string;
};
export type DialogFormNode = {
  type: 'dialogForm';
  trigger: Trigger;
  url: string;
  size?: DialogSize;
};
export type DialogTableNode = {
  type: 'dialogTable';
  trigger: Trigger;
  title: string;
  url: string;
  size?: DialogSize;
};

/** What a card can carry in its title bar. */
export type ToolNode = ButtonNode | DropdownNode | ModalNode | DialogFormNode | DialogTableNode;

export type PageNode =
  | { type: 'row'; columns: { /** 1–12 */ width: number; children: PageNode[] }[] }
  | {
      type: 'card';
      title?: string;
      description?: string;
      tone?: Tone;
      collapsible?: boolean;
      /** Initial state only. */
      collapsed?: boolean;
      /** No inner padding (for tables). */
      flush?: boolean;
      tools?: ToolNode[];
      children: PageNode[];
    }
  | AlertNode
  | CalloutNode
  | { type: 'tabs'; key: string; tabs: TabDef[] }
  | TableNode
  | MarkdownNode
  | CodeNode
  | { type: 'text'; text: string; tooltip?: string }
  | DropdownNode
  | ModalNode
  | DialogFormNode
  | DialogTableNode
  /** Sanitised by the front end with the `brume.html` rules; the only way HTML enters a page. */
  | { type: 'html'; html: string }
  | ButtonNode
  | { type: 'divider'; label?: string }
  /** A statistic card; see `MetricNode`. */
  | MetricNode
  | ComponentRef
  /** Marks where `page.grid` is drawn; at most one per page. */
  | { type: 'grid' }
  /**
   * A full form, submitted by XHR to its own URL. After a successful save the page reloads, unless
   * `followAfter` is true: then it goes where `form.after.default` says (the standalone form page's
   * rule). A server `feedback.redirect` wins either way.
   */
  | { type: 'form'; form: FormPage; followAfter?: boolean };

const DropdownLinkItemSchema = Type.Object({
  type: Type.Literal('link'),
  label: Type.String(),
  href: Type.String(),
  newTab: Type.Optional(Type.Boolean()),
  icon: Type.Optional(Type.String()),
  disabled: Type.Optional(Type.Boolean()),
});
export const DropdownDividerItemSchema = Type.Object({ type: Type.Literal('divider') });
export { DropdownLinkItemSchema };

/**
 * The five widget nodes a card title bar and a Grid toolbar share. `child` stands for `PageNode`
 * (modal children): the recursive closure below passes `This`, `list.ts` passes `PageNodeSchema`.
 */
export function nodeShapes(child: TSchema) {
  const buttonNode = Type.Object({
    type: Type.Literal('button'),
    label: Type.String(),
    href: Type.String(),
    newTab: Type.Optional(Type.Boolean()),
    variant: Type.Optional(ButtonVariantSchema),
    tooltip: Type.Optional(Type.String()),
    icon: Type.Optional(Type.String()),
  });
  const dropdownNode = Type.Object({
    type: Type.Literal('dropdown'),
    trigger: TriggerSchema,
    items: Type.Array(Type.Union([DropdownLinkItemSchema, DropdownDividerItemSchema])),
  });
  const modalNode = Type.Object({
    type: Type.Literal('modal'),
    trigger: TriggerSchema,
    title: Type.String(),
    size: Type.Optional(DialogSizeSchema),
    children: Type.Optional(Type.Array(child)),
    lazyUrl: Type.Optional(Type.String()),
  });
  const dialogFormNode = Type.Object({
    type: Type.Literal('dialogForm'),
    trigger: TriggerSchema,
    url: Type.String(),
    size: Type.Optional(DialogSizeSchema),
  });
  const dialogTableNode = Type.Object({
    type: Type.Literal('dialogTable'),
    trigger: TriggerSchema,
    title: Type.String(),
    url: Type.String(),
    size: Type.Optional(DialogSizeSchema),
  });
  return { buttonNode, dropdownNode, modalNode, dialogFormNode, dialogTableNode };
}

/** Recursive: refers to itself by `$id`, emitted as `#/$defs/PageNode`. */
export const PageNodeRaw = Type.Recursive(
  (This) => {
    const { buttonNode, dropdownNode, modalNode, dialogFormNode, dialogTableNode } =
      nodeShapes(This);
    const tabBase = {
      key: Type.String(),
      label: Type.String(),
      badge: Type.Optional(Type.Integer()),
      tooltip: Type.Optional(Type.String()),
    };
    return Type.Union([
      Type.Object({
        type: Type.Literal('row'),
        columns: Type.Array(Type.Object({ width: ColumnWidthSchema, children: Type.Array(This) }), {
          minItems: 1,
          maxItems: 12,
        }),
      }),
      Type.Object({
        type: Type.Literal('card'),
        title: Type.Optional(Type.String()),
        description: Type.Optional(Type.String()),
        tone: Type.Optional(ToneSchema),
        collapsible: Type.Optional(Type.Boolean()),
        collapsed: Type.Optional(Type.Boolean()),
        flush: Type.Optional(Type.Boolean()),
        tools: Type.Optional(
          Type.Array(
            Type.Union([buttonNode, dropdownNode, modalNode, dialogFormNode, dialogTableNode]),
          ),
        ),
        children: Type.Array(This),
      }),
      AlertNodeSchema,
      CalloutNodeSchema,
      Type.Object({
        type: Type.Literal('tabs'),
        key: Type.String(),
        tabs: Type.Array(
          Type.Union([
            Type.Object({ ...tabBase, children: Type.Array(This) }),
            Type.Object({ ...tabBase, href: Type.String(), active: Type.Optional(Type.Boolean()) }),
          ]),
          { minItems: 1 },
        ),
      }),
      TableNodeSchema,
      MarkdownNodeSchema,
      CodeNodeSchema,
      Type.Object({
        type: Type.Literal('text'),
        text: Type.String(),
        tooltip: Type.Optional(Type.String()),
      }),
      dropdownNode,
      modalNode,
      dialogFormNode,
      dialogTableNode,
      Type.Object({ type: Type.Literal('html'), html: Type.String() }),
      buttonNode,
      Type.Object({ type: Type.Literal('divider'), label: Type.Optional(Type.String()) }),
      MetricNodeSchema,
      ComponentRefSchema,
      Type.Object({ type: Type.Literal('grid') }),
      Type.Object({
        type: Type.Literal('form'),
        form: FormPageSchema,
        followAfter: Type.Optional(Type.Boolean()),
      }),
    ]);
  },
  { $id: 'PageNode' },
);

export const PageNodeSchema = PageNodeRaw as unknown as TSchema & { static: PageNode };
