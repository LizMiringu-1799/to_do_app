import crypto from 'node:crypto';
import { Router } from 'express';
import type { DbClient } from '../db.js';
import {
  createItemSchema,
  formatZodError,
  listNameSchema,
  reorderItemsSchema,
  updateItemSchema,
} from '../validation.js';

interface ListRow {
  id: string;
  name: string;
  position: number;
  created_at: string;
  updated_at: string;
  open_count: number | string;
  total_count: number | string;
}

interface ItemRow {
  id: string;
  list_id: string;
  text: string;
  is_done: number | boolean;
  due_date: string | null;
  position: number;
  created_at: string;
  updated_at: string;
}

function serializeList(row: ListRow) {
  return {
    id: row.id,
    name: row.name,
    position: Number(row.position),
    openCount: Number(row.open_count),
    totalCount: Number(row.total_count),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function serializeItem(row: ItemRow) {
  return {
    id: row.id,
    listId: row.list_id,
    text: row.text,
    isDone: Boolean(row.is_done),
    dueDate: row.due_date,
    position: Number(row.position),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function fetchOwnedListWithCounts(
  db: DbClient,
  userId: string,
  listId: string,
) {
  return db.get<ListRow>(
    `SELECT
       l.id,
       l.name,
       l.position,
       l.created_at,
       l.updated_at,
       COALESCE(SUM(CASE WHEN i.id IS NOT NULL AND i.is_done = 0 THEN 1 ELSE 0 END), 0) AS open_count,
       COUNT(i.id) AS total_count
     FROM lists l
     LEFT JOIN items i ON i.list_id = l.id AND i.user_id = l.user_id
     WHERE l.id = ? AND l.user_id = ?
     GROUP BY l.id, l.name, l.position, l.created_at, l.updated_at`,
    [listId, userId],
  );
}

export function createListsRouter(db: DbClient): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const rows = await db.all<ListRow>(
        `SELECT
           l.id,
           l.name,
           l.position,
           l.created_at,
           l.updated_at,
           COALESCE(SUM(CASE WHEN i.id IS NOT NULL AND i.is_done = 0 THEN 1 ELSE 0 END), 0) AS open_count,
           COUNT(i.id) AS total_count
         FROM lists l
         LEFT JOIN items i ON i.list_id = l.id AND i.user_id = l.user_id
         WHERE l.user_id = ?
         GROUP BY l.id, l.name, l.position, l.created_at, l.updated_at
         ORDER BY l.position ASC, l.created_at ASC`,
        [userId],
      );

      res.status(200).json({ lists: rows.map(serializeList) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = listNameSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }

      const userId = req.user!.id;
      const listId = crypto.randomUUID();
      const now = new Date().toISOString();

      const maxPosRow = await db.get<{ max_pos: number | string | null }>(
        `SELECT MAX(position) AS max_pos FROM lists WHERE user_id = ?`,
        [userId],
      );
      const nextPos =
        maxPosRow && maxPosRow.max_pos !== null
          ? Number(maxPosRow.max_pos) + 1
          : 0;

      await db.run(
        `INSERT INTO lists (id, user_id, name, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [listId, userId, parsed.data.name, nextPos, now, now],
      );

      res.status(201).json({
        list: {
          id: listId,
          name: parsed.data.name,
          position: nextPos,
          openCount: 0,
          totalCount: 0,
          createdAt: now,
          updatedAt: now,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:listId', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const { listId } = req.params;

      const listRow = await fetchOwnedListWithCounts(db, userId, listId);
      if (!listRow) {
        res.status(404).json({
          error: { code: 'not_found', message: 'List not found.' },
        });
        return;
      }

      const itemRows = await db.all<ItemRow>(
        `SELECT id, list_id, text, is_done, due_date, position, created_at, updated_at
         FROM items
         WHERE list_id = ? AND user_id = ?
         ORDER BY is_done ASC, position ASC, created_at ASC`,
        [listId, userId],
      );

      res.status(200).json({
        list: serializeList(listRow),
        items: itemRows.map(serializeItem),
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:listId', async (req, res, next) => {
    try {
      const parsed = listNameSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }

      const userId = req.user!.id;
      const { listId } = req.params;
      const now = new Date().toISOString();

      const result = await db.run(
        `UPDATE lists SET name = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
        [parsed.data.name, now, listId, userId],
      );

      if (result.changes === 0) {
        res.status(404).json({
          error: { code: 'not_found', message: 'List not found.' },
        });
        return;
      }

      const updated = await fetchOwnedListWithCounts(db, userId, listId);
      res.status(200).json({ list: serializeList(updated!) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:listId', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const { listId } = req.params;

      const result = await db.run(
        `DELETE FROM lists WHERE id = ? AND user_id = ?`,
        [listId, userId],
      );

      if (result.changes === 0) {
        res.status(404).json({
          error: { code: 'not_found', message: 'List not found.' },
        });
        return;
      }

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.post('/:listId/items', async (req, res, next) => {
    try {
      const parsed = createItemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }

      const userId = req.user!.id;
      const { listId } = req.params;

      const listExists = await db.get<{ id: string }>(
        `SELECT id FROM lists WHERE id = ? AND user_id = ?`,
        [listId, userId],
      );
      if (!listExists) {
        res.status(404).json({
          error: { code: 'not_found', message: 'List not found.' },
        });
        return;
      }

      const maxPosRow = await db.get<{ max_pos: number | string | null }>(
        `SELECT MAX(position) AS max_pos FROM items WHERE list_id = ? AND user_id = ? AND is_done = 0`,
        [listId, userId],
      );
      const nextPos =
        maxPosRow && maxPosRow.max_pos !== null
          ? Number(maxPosRow.max_pos) + 1
          : 0;

      const itemId = crypto.randomUUID();
      const now = new Date().toISOString();
      const dueDate = parsed.data.dueDate ?? null;

      await db.run(
        `INSERT INTO items (id, list_id, user_id, text, is_done, due_date, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)`,
        [itemId, listId, userId, parsed.data.text, dueDate, nextPos, now, now],
      );

      res.status(201).json({
        item: {
          id: itemId,
          listId,
          text: parsed.data.text,
          isDone: false,
          dueDate,
          position: nextPos,
          createdAt: now,
          updatedAt: now,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Register reorder before /:itemId so Express never treats "reorder" as an item ID.
  router.put('/:listId/items/reorder', async (req, res, next) => {
    try {
      const parsed = reorderItemsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }

      const userId = req.user!.id;
      const { listId } = req.params;
      const { itemIds } = parsed.data;

      const listExists = await db.get<{ id: string }>(
        `SELECT id FROM lists WHERE id = ? AND user_id = ?`,
        [listId, userId],
      );
      if (!listExists) {
        res.status(404).json({
          error: { code: 'not_found', message: 'List not found.' },
        });
        return;
      }

      const existingItems = await db.all<{ id: string; is_done: number | boolean }>(
        `SELECT id, is_done FROM items WHERE list_id = ? AND user_id = ?`,
        [listId, userId],
      );
      const existingMap = new Map(
        existingItems.map((item) => [item.id, Boolean(item.is_done)]),
      );

      for (const id of itemIds) {
        if (!existingMap.has(id)) {
          res.status(400).json({
            error: {
              code: 'invalid_items',
              message: 'One or more items do not belong to this list.',
            },
          });
          return;
        }
      }

      const targetGroup = existingMap.get(itemIds[0]);
      const allSameGroup = itemIds.every((id) => existingMap.get(id) === targetGroup);
      if (!allSameGroup) {
        res.status(400).json({
          error: {
            code: 'invalid_order',
            message: 'Items must be reordered within the same group (open or completed).',
          },
        });
        return;
      }

      const groupCount = existingItems.filter(
        (item) => Boolean(item.is_done) === targetGroup,
      ).length;
      if (itemIds.length !== groupCount) {
        res.status(400).json({
          error: {
            code: 'incomplete_order',
            message: 'Include all items in the group when reordering.',
          },
        });
        return;
      }

      const now = new Date().toISOString();
      await db.transaction(async (tx) => {
        for (let i = 0; i < itemIds.length; i++) {
          await tx.run(
            `UPDATE items SET position = ?, updated_at = ?
             WHERE id = ? AND list_id = ? AND user_id = ?`,
            [i, now, itemIds[i], listId, userId],
          );
        }
      });

      const updatedRows = await db.all<ItemRow>(
        `SELECT id, list_id, text, is_done, due_date, position, created_at, updated_at
         FROM items
         WHERE list_id = ? AND user_id = ?
         ORDER BY is_done ASC, position ASC, created_at ASC`,
        [listId, userId],
      );

      res.status(200).json({ items: updatedRows.map(serializeItem) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:listId/items/:itemId', async (req, res, next) => {
    try {
      const parsed = updateItemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }

      const userId = req.user!.id;
      const { listId, itemId } = req.params;

      const existing = await db.get<ItemRow>(
        `SELECT id, list_id, text, is_done, due_date, position, created_at, updated_at
         FROM items
         WHERE id = ? AND list_id = ? AND user_id = ?`,
        [itemId, listId, userId],
      );

      if (!existing) {
        res.status(404).json({
          error: { code: 'not_found', message: 'Item not found.' },
        });
        return;
      }

      const nextText = parsed.data.text ?? existing.text;
      const nextIsDone =
        parsed.data.isDone !== undefined
          ? parsed.data.isDone
          : Boolean(existing.is_done);
      const nextDueDate =
        parsed.data.dueDate !== undefined
          ? parsed.data.dueDate
          : existing.due_date;

      let nextPosition = Number(existing.position);
      if (nextIsDone !== Boolean(existing.is_done)) {
        const targetDoneInt = nextIsDone ? 1 : 0;
        const maxPosRow = await db.get<{ max_pos: number | string | null }>(
          `SELECT MAX(position) AS max_pos FROM items WHERE list_id = ? AND user_id = ? AND is_done = ?`,
          [listId, userId, targetDoneInt],
        );
        nextPosition =
          maxPosRow && maxPosRow.max_pos !== null
            ? Number(maxPosRow.max_pos) + 1
            : 0;
      }

      const now = new Date().toISOString();
      await db.run(
        `UPDATE items
         SET text = ?, is_done = ?, due_date = ?, position = ?, updated_at = ?
         WHERE id = ? AND list_id = ? AND user_id = ?`,
        [
          nextText,
          nextIsDone ? 1 : 0,
          nextDueDate,
          nextPosition,
          now,
          itemId,
          listId,
          userId,
        ],
      );

      res.status(200).json({
        item: {
          id: existing.id,
          listId: existing.list_id,
          text: nextText,
          isDone: nextIsDone,
          dueDate: nextDueDate,
          position: nextPosition,
          createdAt: existing.created_at,
          updatedAt: now,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:listId/items/:itemId', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const { listId, itemId } = req.params;

      const result = await db.run(
        `DELETE FROM items WHERE id = ? AND list_id = ? AND user_id = ?`,
        [itemId, listId, userId],
      );

      if (result.changes === 0) {
        res.status(404).json({
          error: { code: 'not_found', message: 'Item not found.' },
        });
        return;
      }

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
