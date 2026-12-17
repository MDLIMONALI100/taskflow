import { describe, expect, it } from "vitest";
import type { Card, Column } from "./api";
import { moveCard } from "./moveCard";

const card = (id: string, columnId: string, position: number): Card => ({
  id,
  columnId,
  title: id,
  description: "",
  position,
});

const board = (): Column[] => [
  { id: "todo", boardId: "b", title: "To do", position: 0, cards: [card("a", "todo", 0), card("b", "todo", 1), card("c", "todo", 2)] },
  { id: "done", boardId: "b", title: "Done", position: 1, cards: [card("d", "done", 0)] },
];

const ids = (cols: Column[], i: number) => cols[i].cards.map((c) => c.id);

describe("moveCard", () => {
  it("reorders within a column", () => {
    const result = moveCard(board(), "c", "todo", 0);
    expect(ids(result, 0)).toEqual(["c", "a", "b"]);
    expect(result[0].cards.map((c) => c.position)).toEqual([0, 1, 2]);
  });

  it("moves across columns and renumbers both", () => {
    const result = moveCard(board(), "a", "done", 1);
    expect(ids(result, 0)).toEqual(["b", "c"]);
    expect(ids(result, 1)).toEqual(["d", "a"]);
    expect(result[1].cards[1]).toMatchObject({ columnId: "done", position: 1 });
    expect(result[0].cards.map((c) => c.position)).toEqual([0, 1]);
  });

  it("clamps out-of-range indexes", () => {
    expect(ids(moveCard(board(), "a", "todo", 99), 0)).toEqual(["b", "c", "a"]);
    expect(ids(moveCard(board(), "c", "todo", -5), 0)).toEqual(["c", "a", "b"]);
  });

  it("ignores unknown cards or columns", () => {
    const cols = board();
    expect(moveCard(cols, "zzz", "done", 0)).toBe(cols);
    expect(moveCard(cols, "a", "nope", 0)).toBe(cols);
  });
});
