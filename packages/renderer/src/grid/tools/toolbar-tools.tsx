import { DropdownButton, type DropdownButtonItem, resolveIcon } from '@brume-ui/brume-react';
import type { ActionDef, GridDropdownNode, GridToolNode } from '@brume-ui/brume-schema';
import { dropdownLinkItem, PageNodeView } from '../../page/page-nodes';
import { useActionRunner } from '../actions/run-action';
import { useGrid } from '../grid-context';
import { ToolActionButton } from '../toolbar';

const ON_PAGE = { inModal: false } as const;

/**
 * The Grid's `toolbar`, in its declared order: tool actions, and the page's link button, dropdown,
 * modal, dialog form and dialog table drawn by the same components as on a page (so a dialog form
 * saved here reloads the list in place). A page without `toolbar` draws `ToolActions` instead.
 */
export function ToolbarTools({ tools }: { tools: GridToolNode[] }) {
  return tools.map((tool, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: tools have no id and keep their order
    <ToolbarTool key={i} tool={tool} />
  ));
}

function ToolbarTool({ tool }: { tool: GridToolNode }) {
  const { page } = useGrid();
  switch (tool.type) {
    case 'action': {
      const def = page.actions.tools.find((a) => a.key === tool.key);
      return def ? <ToolActionButton def={def} /> : null;
    }
    case 'dropdown':
      return <ToolDropdown node={tool} />;
    default:
      return <PageNodeView node={tool} context={ON_PAGE} />;
  }
}

/** A page dropdown whose items may also be tool actions (run like their buttons would be). */
function ToolDropdown({ node }: { node: GridDropdownNode }) {
  const { page } = useGrid();
  const { run, isRunning } = useActionRunner();
  const items: DropdownButtonItem[] = [];
  for (const item of node.items) {
    if (item.type === 'divider') items.push(item);
    else if (item.type === 'link') items.push(dropdownLinkItem(item));
    else {
      const def: ActionDef | undefined = page.actions.tools.find((a) => a.key === item.key);
      if (!def || !run) continue;
      items.push({
        type: 'action',
        label: def.label,
        icon: def.icon ? resolveIcon(def.icon) : undefined,
        tone: def.tone,
        disabled: isRunning(def, 'tool', []) || undefined,
        onSelect: () => void run(def, 'tool', []),
      });
    }
  }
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
