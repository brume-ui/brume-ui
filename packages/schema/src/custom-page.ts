import { type Static, Type } from '@sinclair/typebox';
import { ListPageSchema } from './list';
import { type PageNode, PageNodeSchema } from './page-node';

/** A list page without its page frame: the title comes from the enclosing `CustomPage`. */
export const EmbeddedListSchema = Type.Omit(ListPageSchema, ['type']);
export type EmbeddedList = Omit<Static<typeof ListPageSchema>, 'type'>;

/**
 * A page laid out freely with widget nodes. At most one `grid` node marks where `grid` (the list
 * schema of the one embedded Grid) is drawn; the Grid keeps owning the page URL.
 */
export const CustomPageSchema = Type.Object({
  type: Type.Literal('page'),
  title: Type.String(),
  description: Type.Optional(Type.String()),
  body: Type.Array(PageNodeSchema),
  grid: Type.Optional(EmbeddedListSchema),
});
export type CustomPage = {
  type: 'page';
  title: string;
  description?: string;
  body: PageNode[];
  grid?: EmbeddedList;
};
