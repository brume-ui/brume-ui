import {
  Alert,
  Callout,
  CodeBlock,
  MarkdownView,
  StaticTable,
  type StaticTableProps,
} from '@brume-ui/brume-react';
import type {
  AlertNode,
  CalloutNode,
  CodeNode,
  MarkdownNode,
  TableCell,
  TableNode,
} from '@brume-ui/brume-schema';
import { isButtonHref } from './safe-href';

export type DisplayNodeDef = AlertNode | CalloutNode | MarkdownNode | CodeNode | TableNode;

/** Blank lines separate paragraphs; every one is a text node, never markup. */
function Paragraphs({ text }: { text: string }) {
  return text.split(/\n{2,}/).map((part, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: paragraphs have no id
    <p key={i}>{part}</p>
  ));
}

/** A link cell whose URL fails the button-link rule is shown as its text. */
function safeCell(cell: TableCell | undefined): TableCell | undefined {
  if (cell !== undefined && typeof cell !== 'string' && cell.type === 'link')
    return isButtonHref(cell.href) ? cell : cell.text;
  return cell;
}

/**
 * The five display nodes a page body and a form layout share (same shapes). Strings are plain text;
 * Markdown goes through the Markdown renderer.
 */
export function DisplayNode({ node }: { node: DisplayNodeDef }) {
  switch (node.type) {
    case 'alert':
      return (
        <Alert tone={node.tone} title={node.title} dismissible={node.dismissible}>
          <Paragraphs text={node.text} />
        </Alert>
      );
    case 'callout':
      return (
        <Callout tone={node.tone} title={node.title}>
          <Paragraphs text={node.text} />
        </Callout>
      );
    case 'markdown':
      return <MarkdownView value={node.text} />;
    case 'code':
      return <CodeBlock code={node.code} language={node.language} lineNumbers={node.lineNumbers} />;
    case 'table': {
      const rows: StaticTableProps['rows'] = node.rows.map((row) =>
        Object.fromEntries(Object.entries(row).map(([key, cell]) => [key, safeCell(cell)])),
      );
      return (
        <StaticTable columns={node.columns} rows={rows} empty={node.empty} striped={node.striped} />
      );
    }
  }
}
