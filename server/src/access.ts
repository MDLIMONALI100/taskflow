import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db/index.js";
import { boards, cards, columns } from "./db/schema.js";
import { notFound } from "./errors.js";

const uuid = z.string().uuid();

/** Treat malformed ids as "not found" instead of letting Postgres throw. */
function checkId(id: string, what: string): string {
  if (!uuid.safeParse(id).success) throw notFound(what);
  return id;
}

// Every lookup is scoped to the owner, so users can never read or change
// another user's data, and a foreign id looks exactly like a missing one.

export async function getOwnedBoard(db: Db, boardId: string, userId: string) {
  const [board] = await db
    .select()
    .from(boards)
    .where(and(eq(boards.id, checkId(boardId, "Board")), eq(boards.ownerId, userId)));
  if (!board) throw notFound("Board");
  return board;
}

export async function getOwnedColumn(db: Db, columnId: string, userId: string) {
  const [row] = await db
    .select({ column: columns })
    .from(columns)
    .innerJoin(boards, eq(columns.boardId, boards.id))
    .where(and(eq(columns.id, checkId(columnId, "Column")), eq(boards.ownerId, userId)));
  if (!row) throw notFound("Column");
  return row.column;
}

export async function getOwnedCard(db: Db, cardId: string, userId: string) {
  const [row] = await db
    .select({ card: cards, boardId: columns.boardId })
    .from(cards)
    .innerJoin(columns, eq(cards.columnId, columns.id))
    .innerJoin(boards, eq(columns.boardId, boards.id))
    .where(and(eq(cards.id, checkId(cardId, "Card")), eq(boards.ownerId, userId)));
  if (!row) throw notFound("Card");
  return row;
}
