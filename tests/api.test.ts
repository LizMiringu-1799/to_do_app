// @vitest-environment node
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { createSqliteDb, type DbClient } from '../server/db.js';

describe('Checkline API', () => {
  let db: DbClient;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    db = createSqliteDb(':memory:');
    await db.initSchema();
    const config = loadConfig({
      NODE_ENV: 'test',
      COOKIE_SECURE: 'false',
    });
    app = createApp(db, config);
  });

  afterEach(async () => {
    await db.close();
  });

  it('reports health status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'sqlite' });
  });

  describe('Authentication & sessions', () => {
    it('signs up with email, persists session, and logs out', async () => {
      const agent = request.agent(app);

      const signup = await agent
        .post('/api/auth/signup')
        .send({ email: 'Alice@Example.com', password: 'strongpassword123' });

      expect(signup.status).toBe(201);
      expect(signup.body.user.email).toBe('alice@example.com');
      expect(signup.body.user.id).toBeTruthy();

      const me = await agent.get('/api/auth/me');
      expect(me.status).toBe(200);
      expect(me.body.user.email).toBe('alice@example.com');

      const logout = await agent.post('/api/auth/logout');
      expect(logout.status).toBe(204);

      const afterLogout = await agent.get('/api/auth/me');
      expect(afterLogout.status).toBe(401);
    });

    it('supports signing up with a username', async () => {
      const res = await request(app)
        .post('/api/auth/signup')
        .send({ email: 'alex_dev', password: 'password123' });

      expect(res.status).toBe(201);
      expect(res.body.user.email).toBe('alex_dev');
    });

    it('rejects duplicate accounts case-insensitively', async () => {
      await request(app)
        .post('/api/auth/signup')
        .send({ email: 'alice@example.com', password: 'password123' })
        .expect(201);

      const dup = await request(app)
        .post('/api/auth/signup')
        .send({ email: 'ALICE@example.com', password: 'anotherpassword' });

      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe('account_exists');
    });

    it('rejects empty fields and short passwords', async () => {
      const emptySignup = await request(app)
        .post('/api/auth/signup')
        .send({ email: '   ', password: '' });
      expect(emptySignup.status).toBe(400);
      expect(emptySignup.body.error.details.length).toBeGreaterThanOrEqual(2);

      const shortPass = await request(app)
        .post('/api/auth/signup')
        .send({ email: 'bob@example.com', password: 'short' });
      expect(shortPass.status).toBe(400);
      expect(shortPass.body.error.message).toMatch(/8 characters/i);

      const emptyLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: '', password: '' });
      expect(emptyLogin.status).toBe(400);
    });

    it('rejects wrong credentials with a clear generic error', async () => {
      await request(app)
        .post('/api/auth/signup')
        .send({ email: 'alice@example.com', password: 'correct-password' })
        .expect(201);

      const wrongPass = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@example.com', password: 'wrong-password' });
      expect(wrongPass.status).toBe(401);
      expect(wrongPass.body.error.message).toMatch(/invalid/i);

      const unknownUser = await request(app)
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: 'correct-password' });
      expect(unknownUser.status).toBe(401);
      expect(unknownUser.body.error.message).toBe(wrongPass.body.error.message);
    });

    it('blocks signed-out access to all list endpoints', async () => {
      await request(app).get('/api/lists').expect(401);
      await request(app).post('/api/lists').send({ name: 'Nope' }).expect(401);
      await request(app).get('/api/lists/fake-id').expect(401);
      await request(app).patch('/api/lists/fake-id').send({ name: 'X' }).expect(401);
      await request(app).delete('/api/lists/fake-id').expect(401);
      await request(app)
        .post('/api/lists/fake-id/items')
        .send({ text: 'Nope' })
        .expect(401);
    });

    it('blocks cross-origin state-changing requests', async () => {
      const res = await request(app)
        .post('/api/auth/signup')
        .set('Origin', 'https://evil.example')
        .send({ email: 'alice@example.com', password: 'password123' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('invalid_origin');
    });
  });

  describe('Lists, items, due dates, reordering, and isolation', () => {
    async function createUserAgent(email: string) {
      const agent = request.agent(app);
      await agent
        .post('/api/auth/signup')
        .send({ email, password: 'password123' })
        .expect(201);
      return agent;
    }

    it('handles full list and item lifecycle with accurate open counts', async () => {
      const agent = await createUserAgent('alice@example.com');

      const createdList = await agent
        .post('/api/lists')
        .send({ name: 'Groceries' })
        .expect(201);
      const listId = createdList.body.list.id;
      expect(createdList.body.list.openCount).toBe(0);

      const renamed = await agent
        .patch(`/api/lists/${listId}`)
        .send({ name: 'Weekend Groceries' })
        .expect(200);
      expect(renamed.body.list.name).toBe('Weekend Groceries');

      const itemA = await agent
        .post(`/api/lists/${listId}/items`)
        .send({ text: 'Buy milk', dueDate: '2026-12-20' })
        .expect(201);
      const itemB = await agent
        .post(`/api/lists/${listId}/items`)
        .send({ text: 'Buy bread', dueDate: null })
        .expect(201);
      const itemC = await agent
        .post(`/api/lists/${listId}/items`)
        .send({ text: 'Buy coffee', dueDate: '2026-12-30' })
        .expect(201);

      const detail1 = await agent.get(`/api/lists/${listId}`).expect(200);
      expect(detail1.body.list.openCount).toBe(3);
      expect(detail1.body.items.map((i: { id: string }) => i.id)).toEqual([
        itemA.body.item.id,
        itemB.body.item.id,
        itemC.body.item.id,
      ]);

      // Edit text and due date
      const edited = await agent
        .patch(`/api/lists/${listId}/items/${itemB.body.item.id}`)
        .send({ text: 'Buy sourdough bread', dueDate: '2026-12-25' })
        .expect(200);
      expect(edited.body.item.text).toBe('Buy sourdough bread');
      expect(edited.body.item.dueDate).toBe('2026-12-25');

      // Reorder open items
      const reordered = await agent
        .put(`/api/lists/${listId}/items/reorder`)
        .send({
          itemIds: [itemC.body.item.id, itemA.body.item.id, itemB.body.item.id],
        })
        .expect(200);
      expect(reordered.body.items.map((i: { id: string }) => i.id)).toEqual([
        itemC.body.item.id,
        itemA.body.item.id,
        itemB.body.item.id,
      ]);

      // Mark item done -> moves to bottom & decrements openCount
      await agent
        .patch(`/api/lists/${listId}/items/${itemC.body.item.id}`)
        .send({ isDone: true })
        .expect(200);

      const detail2 = await agent.get(`/api/lists/${listId}`).expect(200);
      expect(detail2.body.list.openCount).toBe(2);
      expect(detail2.body.items.at(-1).id).toBe(itemC.body.item.id);
      expect(detail2.body.items.at(-1).isDone).toBe(true);

      // Re-open item -> increments openCount
      await agent
        .patch(`/api/lists/${listId}/items/${itemC.body.item.id}`)
        .send({ isDone: false })
        .expect(200);

      const detail3 = await agent.get(`/api/lists/${listId}`).expect(200);
      expect(detail3.body.list.openCount).toBe(3);

      // Delete item
      await agent
        .delete(`/api/lists/${listId}/items/${itemA.body.item.id}`)
        .expect(204);

      const listsAfterItemDelete = await agent.get('/api/lists').expect(200);
      expect(listsAfterItemDelete.body.lists[0].openCount).toBe(2);

      // Delete list cascades items
      await agent.delete(`/api/lists/${listId}`).expect(204);
      const listsAfterDelete = await agent.get('/api/lists').expect(200);
      expect(listsAfterDelete.body.lists).toEqual([]);
      await agent.get(`/api/lists/${listId}`).expect(404);
    });

    it('rejects invalid due dates', async () => {
      const agent = await createUserAgent('dates@example.com');
      const list = await agent
        .post('/api/lists')
        .send({ name: 'Dates' })
        .expect(201);

      await agent
        .post(`/api/lists/${list.body.list.id}/items`)
        .send({ text: 'Bad date', dueDate: '2026-02-30' })
        .expect(400);

      await agent
        .post(`/api/lists/${list.body.list.id}/items`)
        .send({ text: 'Bad format', dueDate: '12/30/2026' })
        .expect(400);
    });

    it('strictly isolates data between different users', async () => {
      const alice = await createUserAgent('alice@example.com');
      const bob = await createUserAgent('bob@example.com');

      const aliceList = await alice
        .post('/api/lists')
        .send({ name: 'Alice Secret List' })
        .expect(201);
      const listId = aliceList.body.list.id;

      const aliceItem = await alice
        .post(`/api/lists/${listId}/items`)
        .send({ text: 'Secret item' })
        .expect(201);
      const itemId = aliceItem.body.item.id;

      const bobLists = await bob.get('/api/lists').expect(200);
      expect(bobLists.body.lists).toEqual([]);

      await bob.get(`/api/lists/${listId}`).expect(404);
      await bob.patch(`/api/lists/${listId}`).send({ name: 'Hacked' }).expect(404);
      await bob.delete(`/api/lists/${listId}`).expect(404);
      await bob
        .post(`/api/lists/${listId}/items`)
        .send({ text: 'Injected' })
        .expect(404);
      await bob
        .patch(`/api/lists/${listId}/items/${itemId}`)
        .send({ text: 'Tampered', isDone: true })
        .expect(404);
      await bob.delete(`/api/lists/${listId}/items/${itemId}`).expect(404);
      await bob
        .put(`/api/lists/${listId}/items/reorder`)
        .send({ itemIds: [itemId] })
        .expect(404);

      // Verify Alice's data is untouched
      const aliceCheck = await alice.get(`/api/lists/${listId}`).expect(200);
      expect(aliceCheck.body.list.name).toBe('Alice Secret List');
      expect(aliceCheck.body.items[0].text).toBe('Secret item');
      expect(aliceCheck.body.items[0].isDone).toBe(false);
    });

    it('rejects reordering with foreign or incomplete item IDs', async () => {
      const alice = await createUserAgent('alice@example.com');
      const list1 = await alice.post('/api/lists').send({ name: 'One' }).expect(201);
      const list2 = await alice.post('/api/lists').send({ name: 'Two' }).expect(201);

      const item1 = await alice
        .post(`/api/lists/${list1.body.list.id}/items`)
        .send({ text: 'Item 1' })
        .expect(201);
      await alice
        .post(`/api/lists/${list1.body.list.id}/items`)
        .send({ text: 'Item 2' })
        .expect(201);
      const foreignItem = await alice
        .post(`/api/lists/${list2.body.list.id}/items`)
        .send({ text: 'Foreign' })
        .expect(201);

      await alice
        .put(`/api/lists/${list1.body.list.id}/items/reorder`)
        .send({ itemIds: [item1.body.item.id, foreignItem.body.item.id] })
        .expect(400);

      await alice
        .put(`/api/lists/${list1.body.list.id}/items/reorder`)
        .send({ itemIds: [item1.body.item.id] })
        .expect(400);
    });
  });
});
