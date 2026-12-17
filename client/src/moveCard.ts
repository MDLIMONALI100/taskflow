import type { Column } from "./api";

/**
 * Returns new columns with `cardId` moved to `toColumnId` at `toIndex`.
 * Used for optimistic updates so the board reacts instantly while the
 * API request is in flight. Positions are renumbered 0..n in both columns.
 */
export function moveCard(columns: Column[], cardId: string, toColumnId: string, toIndex: number): Column[] {
  const from = columns.find((c) => c.cards.some((card) => card.id === cardId));
  if (!from || !columns.some((c) => c.id === toColumnId)) return columns;
  const card = from.cards.find((c) => c.id === cardId)!;

  return columns.map((col) => {
    let cards = col.cards.filter((c) => c.id !== cardId);
    if (col.id === toColumnId) {
      const at = Math.min(Math.max(toIndex, 0), cards.length);
      cards = [...cards.slice(0, at), { ...card, columnId: toColumnId }, ...cards.slice(at)];
    }
    if (col.id !== from.id && col.id !== toColumnId) return col;
    return { ...col, cards: cards.map((c, position) => ({ ...c, position })) };
  });
}
