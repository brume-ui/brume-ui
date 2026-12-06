import {
  Card,
  DropdownButton,
  type DropdownButtonItem,
  FormDivider,
  FormHtml,
  Link,
  PageGrid,
  resolveIcon,
  type TabItem,
  Tabs,
  Tooltip,
  useBrume,
} from '@brume-ui/brume-react';
import type {
  DropdownItem,
  EmbeddedList,
  PageNode,
  TabDef,
  ToolNode,
} from '@brume-ui/brume-schema';
import { createContext, type ReactNode, useContext, useState } from 'react';
import { ComponentSlot } from '../component-slot';
import { ListBody } from '../list-page';
import { DialogFormNode } from './dialog-form-node';
import { DialogTableNode } from './dialog-table-node';
import { DisplayNode } from './display-nodes';
import { EmbeddedForm } from './embedded-form';
import { MetricNodeView } from './metric-node';
import { ModalNode } from './modal-node';
import { NotAvailable } from './not-available';
import { checkedHref, isButtonHref } from './safe-href';
import { useTabHash } from './tab-hash';
import { UnknownNode } from './unknown-node';

export interface PageNodeContext {
  /** Inside a modal: a Grid has no place there. */
  inModal: boolean;
}

/** The list schema of the page's one embedded Grid; set by `CustomPageView`. */
export const PageGridContext = createContext<EmbeddedList | undefined>(undefined);

/** Whether the grid node sits anywhere inside `nodes` (rows, cards, content tabs). */
function holdsGrid(nodes: PageNode[]): boolean {
  return nodes.some((node) => {
    switch (node.type) {
      case 'grid':
        return true;
      case 'row':
        return node.columns.some((column) => holdsGrid(column.children));
      case 'card':
        return holdsGrid(node.children);
      case 'tabs':
        return node.tabs.some((tab) => tab.children !== undefined && holdsGrid(tab.children));
      default:
        return false;
    }
  });
}

/** A dropdown's link item for `DropdownButton`; an unsafe URL leaves a dead, disabled item. */
export function dropdownLinkItem(
  item: Exclude<DropdownItem, { type: 'divider' }>,
): DropdownButtonItem {
  return {
    ...item,
    href: checkedHref(item.href),
    disabled: item.disabled === true || !isButtonHref(item.href),
    icon: item.icon ? resolveIcon(item.icon) : undefined,
  };
}

function withTooltip(text: string | undefined, element: ReactNode) {
  return text ? <Tooltip text={text}>{element as never}</Tooltip> : element;
}

function PageTabs({
  node,
  context,
}: {
  node: Extract<PageNode, { type: 'tabs' }>;
  context: PageNodeContext;
}) {
  const { t } = useBrume();
  const contentKeys = node.tabs.filter((tab) => tab.children !== undefined).map((tab) => tab.key);
  const [selected, select] = useTabHash(node.key, contentKeys);
  const activeLink = node.tabs.find((tab) => tab.href !== undefined && tab.active === true);
  // A link tab the schema marks active is the current one; no content tab shows then.
  const value = activeLink?.key ?? selected;
  const shown = activeLink ? undefined : selected;
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  if (shown !== undefined && !seen.has(shown)) setSeen(new Set([...seen, shown]));

  const items: TabItem[] = node.tabs.map((tab: TabDef) => ({
    key: tab.key,
    label: tab.label,
    badge: tab.badge,
    tooltip: tab.tooltip,
    ...(tab.href !== undefined ? { href: checkedHref(tab.href) } : {}),
  }));
  const byKey = new Map(node.tabs.map((tab) => [tab.key, tab]));
  return (
    <Tabs items={items} value={value} onValueChange={select} label={t('renderer.page.tabs')}>
      {(key) => {
        const children = byKey.get(key)?.children;
        if (!children) return null;
        // The tab holding the Grid mounts on selection and unmounts when left: it reads the URL
        // afresh each time. Any other tab mounts on first show and then stays.
        const mounted = holdsGrid(children) ? key === shown : key === shown || seen.has(key);
        return mounted ? <PageNodes nodes={children} context={context} /> : null;
      }}
    </Tabs>
  );
}

function CardNode({
  node,
  context,
}: {
  node: Extract<PageNode, { type: 'card' }>;
  context: PageNodeContext;
}) {
  return (
    <Card
      title={node.title}
      description={node.description}
      tone={node.tone}
      collapsible={node.collapsible}
      defaultCollapsed={node.collapsed}
      flush={node.flush}
      tools={
        node.tools?.length
          ? node.tools.map((tool, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: tools have no id
              <ToolView key={i} tool={tool} context={context} />
            ))
          : undefined
      }
    >
      <PageNodes nodes={node.children} context={context} />
    </Card>
  );
}

function ToolView({ tool, context }: { tool: ToolNode; context: PageNodeContext }) {
  return <PageNodeView node={tool} context={context} />;
}

function GridNode({ context }: { context: PageNodeContext }) {
  const grid = useContext(PageGridContext);
  if (!grid || context.inModal) return <NotAvailable />;
  return <ListBody page={grid} embedded />;
}

/** One node. Unknown types get a notice of their own; the siblings are unaffected. */
export function PageNodeView({ node, context }: { node: PageNode; context: PageNodeContext }) {
  switch (node.type) {
    case 'row':
      return (
        <PageGrid
          columns={node.columns.map((column) => ({
            width: column.width,
            children: <PageNodes nodes={column.children} context={context} />,
          }))}
        />
      );
    case 'card':
      return <CardNode node={node} context={context} />;
    case 'alert':
    case 'callout':
    case 'markdown':
    case 'code':
    case 'table':
      return <DisplayNode node={node} />;
    case 'tabs':
      return <PageTabs node={node} context={context} />;
    case 'text':
      return node.tooltip ? (
        <Tooltip text={node.tooltip}>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a tooltip target must take keyboard focus */}
          <span tabIndex={0}>{node.text}</span>
        </Tooltip>
      ) : (
        <span>{node.text}</span>
      );
    case 'dropdown': {
      const items: DropdownButtonItem[] = node.items.map((item) =>
        item.type === 'divider' ? item : dropdownLinkItem(item),
      );
      return (
        <DropdownButton
          label={node.trigger.label}
          icon={node.trigger.icon ? resolveIcon(node.trigger.icon) : undefined}
          variant={node.trigger.variant}
          tooltip={node.trigger.tooltip}
          items={items}
        />
      );
    }
    case 'modal':
      return <ModalNode node={node} />;
    case 'dialogForm':
      return <DialogFormNode node={node} />;
    case 'dialogTable':
      return <DialogTableNode node={node} />;
    case 'form':
      // A form belongs to the page body, never to a modal or a fragment.
      return context.inModal ? (
        <NotAvailable />
      ) : (
        <EmbeddedForm form={node.form} followAfter={node.followAfter === true} />
      );
    case 'html':
      return <FormHtml html={node.html} />;
    case 'button':
      // Never a javascript: link; an unsafe href renders nothing rather than a dead button.
      return isButtonHref(node.href)
        ? withTooltip(
            node.tooltip,
            <Link
              href={node.href}
              variant="button"
              size="md"
              buttonVariant={node.variant ?? 'primary'}
              external={node.newTab}
              iconStart={node.icon ? resolveIcon(node.icon) : undefined}
            >
              {node.label}
            </Link>,
          )
        : null;
    case 'divider':
      return <FormDivider label={node.label} />;
    case 'metric':
      return <MetricNodeView node={node} />;
    case 'component':
      return <ComponentSlot ref={node} />;
    case 'grid':
      return <GridNode context={context} />;
    default:
      return <UnknownNode type={String((node as { type?: unknown }).type)} />;
  }
}

export function PageNodes({ nodes, context }: { nodes: PageNode[]; context: PageNodeContext }) {
  return (
    <div className="br:flex br:min-w-0 br:flex-col br:gap-4">
      {nodes.map((node, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: nodes have no id and keep their order
        <PageNodeView key={i} node={node} context={context} />
      ))}
    </div>
  );
}
