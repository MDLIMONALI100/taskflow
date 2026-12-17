import { asc, desc, eq, inArray, max } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { getOwnedBoard, getOwnedCard, getOwnedColumn } from "../access.js";
import { currentUser } from "../auth.js";
import type { Db } from "../db/index.js";
import { boards, cards, columns } from "../db/schema.js";
import { HttpError } from "../errors.js";

const DEFAULT_COLUMNS = ["To do", "In progress", "Done"];

const title = z.string().trim().min(1).max(120);
const boardInput = z.object({ title });
const columnInput = z.object({ title });
const columnPatch = z.object({ title: title.optional(), position: z.number().int().min(0).optional() });
const cardInput = z.object({ title: z.string().trim().min(1).max(200), description: z.string().max(5000).optional() });
const cardPatch = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(5000).optional(),
  columnId: z.string().uuid().optional(),
  position: z.number().int().min(0).optional(),
});

/** Moves `id` to `index` within `ids` (clamped), returning a new array. */
function placeAt<T>(ids: T[], id: T, index: number): T[] {
  const rest = ids.filter((x) => x !== id);
  const at = Math.min(Math.max(index, 0), rest.length);
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

export function boardsRouter(db: Db): Router {
  const router = Router();

  // ---- Boards ----------------------------------------------------------

  router.get("/boards", async (req, res) => {
    const rows = await db
      .select()
      .from(boards)
      .where(eq(boards.ownerId, currentUser(req).id))
      .orderBy(desc(boards.createdAt));
    res.json({ boards: rows });
  });

  router.post("/boards", async (req, res) => {
    const input = boardInput.parse(req.body);
    const board = await db.transaction(async (tx) => {
      const [created] = await tx.insert(boards).values({ title: input.title, ownerId: currentUser(req).id }).returning();
      await tx.insert(columns).values(DEFAULT_COLUMNS.map((t, position) => ({ boardId: created.id, title: t, position })));
      return created;
    });
    res.status(201).json({ board });
  });

  router.get("/boards/:id", async (req, res) => {
    const board = await getOwnedBoard(db, req.params.id, currentUser(req).id);
    const cols = await db.select().from(columns).where(eq(columns.boardId, board.id)).orderBy(asc(columns.position));
    const colIds = cols.map((c) => c.id);
    const allCards = colIds.length
      ? await db.select().from(cards).where(inArray(cards.columnId, colIds)).orderBy(asc(cards.position))
      : [];
    res.json({
      board: {
        ...board,
        columns: cols.map((c) => ({ ...c, cards: allCards.filter((card) => card.columnId === c.id) })),
      },
    });
  });

  router.patch("/boards/:id", async (req, res) => {
    const input = boardInput.parse(req.body);
    const board = await getOwnedBoard(db, req.params.id, currentUser(req).id);
    const [updated] = await db.update(boards).set({ title: input.title }).where(eq(boards.id, board.id)).returning();
    res.json({ board: updated });
  });

  router.delete("/boards/:id", async (req, res) => {
    const board = await getOwnedBoard(db, req.params.id, currentUser(req).id);
    await db.delete(boards).where(eq(boards.id, board.id));
    res.status(204).end();
  });

  // ---- Columns ---------------------------------------------------------

  router.post("/boards/:id/columns", async (req, res) => {
    const input = columnInput.parse(req.body);
    const board = await getOwnedBoard(db, req.params.id, currentUser(req).id);
    const [{ top }] = await db.select({ top: max(columns.position) }).from(columns).where(eq(columns.boardId, board.id));
    const [column] = await db
      .insert(columns)
      .values({ boardId: board.id, title: input.title, position: (top ?? -1) + 1 })
      .returning();
    res.status(201).json({ column: { ...column, cards: [] } });
  });

  router.patch("/columns/:id", async (req, res) => {
    const input = columnPatch.parse(req.body);
    const column = await getOwnedColumn(db, req.params.id, currentUser(req).id);
    const updated = await db.transaction(async (tx) => {
      if (input.title !== undefined) {
        await tx.update(columns).set({ title: input.title }).where(eq(columns.id, column.id));
      }
      if (input.position !== undefined) {
        const siblings = await tx
          .select({ id: columns.id })
          .from(columns)
          .where(eq(columns.boardId, column.boardId))
          .orderBy(asc(columns.position));
        const order = placeAt(siblings.map((s) => s.id), column.id, input.position);
        for (const [position, id] of order.entries()) {
          await tx.update(columns).set({ position }).where(eq(columns.id, id));
        }
      }
      const [row] = await tx.select().from(columns).where(eq(columns.id, column.id));
      return row;
    });
    res.json({ column: updated });
  });

  router.delete("/columns/:id", async (req, res) => {
    const column = await getOwnedColumn(db, req.params.id, currentUser(req).id);
    await db.delete(columns).where(eq(columns.id, column.id));
    res.status(204).end();
  });

  // ---- Cards -----------------------------------------------------------

  router.post("/columns/:id/cards", async (req, res) => {
    const input = cardInput.parse(req.body);
    const column = await getOwnedColumn(db, req.params.id, currentUser(req).id);
    const [{ top }] = await db.select({ top: max(cards.position) }).from(cards).where(eq(cards.columnId, column.id));
    const [card] = await db
      .insert(cards)
      .values({
        columnId: column.id,
        title: input.title,
        description: input.description ?? "",
        position: (top ?? -1) + 1,
      })
      .returning();
    res.status(201).json({ card });
  });

  router.patch("/cards/:id", async (req, res) => {
    const input = cardPatch.parse(req.body);
    const userId = currentUser(req).id;
    const { card, boardId } = await getOwnedCard(db, req.params.id, userId);

    const targetColumnId = input.columnId ?? card.columnId;
    if (targetColumnId !== card.columnId) {
      const target = await getOwnedColumn(db, targetColumnId, userId);
      if (target.boardId !== boardId) throw new HttpError(400, "Cards can only move within the same board");
    }

    const updated = await db.transaction(async (tx) => {
      const fields: Partial<typeof cards.$inferInsert> = {};
      if (input.title !== undefined) fields.title = input.title;
      if (input.description !== undefined) fields.description = input.description;
      if (Object.keys(fields).length) await tx.update(cards).set(fields).where(eq(cards.id, card.id));

      const moving = input.columnId !== undefined || input.position !== undefined;
      if (moving) {
        const siblings = await tx
          .select({ id: cards.id })
          .from(cards)
          .where(eq(cards.columnId, targetColumnId))
          .orderBy(asc(cards.position));
        const order = placeAt(siblings.map((s) => s.id), card.id, input.position ?? siblings.length);
        for (const [position, id] of order.entries()) {
          await tx.update(cards).set({ position, columnId: targetColumnId }).where(eq(cards.id, id));
        }
        if (targetColumnId !== card.columnId) {
          // Close the gap left in the source column.
          const left = await tx
            .select({ id: cards.id })
            .from(cards)
            .where(eq(cards.columnId, card.columnId))
            .orderBy(asc(cards.position));
          for (const [position, { id }] of left.entries()) {
            await tx.update(cards).set({ position }).where(eq(cards.id, id));
          }
        }
      }
      const [row] = await tx.select().from(cards).where(eq(cards.id, card.id));
      return row;
    });
    res.json({ card: updated });
  });

  router.delete("/cards/:id", async (req, res) => {
    const { card } = await getOwnedCard(db, req.params.id, currentUser(req).id);
    await db.delete(cards).where(eq(cards.id, card.id));
    res.status(204).end();
  });

  return router;
}
