import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createDb, type DbHandle } from "../src/db/index.js";

let handle: DbHandle;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  handle = await createDb("memory://");
  app = createApp({ db: handle.db, jwtSecret: "test-secret-that-is-long-enough" });
});

afterAll(async () => {
  await handle.close();
});

let counter = 0;
async function signUp(name = "Test User") {
  const email = `user${++counter}@example.com`;
  const res = await request(app).post("/api/auth/register").send({ name, email, password: "password123" });
  expect(res.status).toBe(201);
  return { token: res.body.token as string, user: res.body.user, email };
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe("health", () => {
  it("responds ok", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});

describe("auth", () => {
  it("registers, logs in and returns the current user", async () => {
    const { token, email } = await signUp("Limon");
    const me = await request(app).get("/api/auth/me").set(auth(token));
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ name: "Limon", email });
    expect(me.body.user.passwordHash).toBeUndefined();

    const login = await request(app).post("/api/auth/login").send({ email, password: "password123" });
    expect(login.status).toBe(200);
    expect(login.body.token).toBeTypeOf("string");
  });

  it("rejects a duplicate email", async () => {
    const { email } = await signUp();
    const res = await request(app).post("/api/auth/register").send({ name: "Again", email, password: "password123" });
    expect(res.status).toBe(409);
  });

  it("rejects a wrong password", async () => {
    const { email } = await signUp();
    const res = await request(app).post("/api/auth/login").send({ email, password: "wrong-password" });
    expect(res.status).toBe(401);
  });

  it("validates input", async () => {
    const res = await request(app).post("/api/auth/register").send({ name: "", email: "nope", password: "short" });
    expect(res.status).toBe(400);
    expect(res.body.issues.map((i: { path: string }) => i.path).sort()).toEqual(["email", "name", "password"]);
  });

  it("protects routes without a token", async () => {
    expect((await request(app).get("/api/boards")).status).toBe(401);
    expect((await request(app).get("/api/boards").set(auth("garbage"))).status).toBe(401);
  });
});

describe("boards, columns and cards", () => {
  it("creates a board with default columns", async () => {
    const { token } = await signUp();
    const created = await request(app).post("/api/boards").set(auth(token)).send({ title: "Launch" });
    expect(created.status).toBe(201);

    const res = await request(app).get(`/api/boards/${created.body.board.id}`).set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.board.columns.map((c: { title: string }) => c.title)).toEqual(["To do", "In progress", "Done"]);

    const list = await request(app).get("/api/boards").set(auth(token));
    expect(list.body.boards).toHaveLength(1);
  });

  it("adds, reorders and moves cards between columns", async () => {
    const { token } = await signUp();
    const h = auth(token);
    const { body } = await request(app).post("/api/boards").set(h).send({ title: "Sprint" });
    const board = (await request(app).get(`/api/boards/${body.board.id}`).set(h)).body.board;
    const [todo, doing] = board.columns;

    const ids: string[] = [];
    for (const title of ["A", "B", "C"]) {
      const res = await request(app).post(`/api/columns/${todo.id}/cards`).set(h).send({ title });
      expect(res.status).toBe(201);
      ids.push(res.body.card.id);
    }

    // Move C to the top of "To do".
    await request(app).patch(`/api/cards/${ids[2]}`).set(h).send({ position: 0 }).expect(200);
    // Move A into "In progress".
    await request(app).patch(`/api/cards/${ids[0]}`).set(h).send({ columnId: doing.id, position: 0 }).expect(200);

    const after = (await request(app).get(`/api/boards/${board.id}`).set(h)).body.board;
    const titles = (i: number) => after.columns[i].cards.map((c: { title: string }) => c.title);
    const positions = (i: number) => after.columns[i].cards.map((c: { position: number }) => c.position);
    expect(titles(0)).toEqual(["C", "B"]);
    expect(positions(0)).toEqual([0, 1]);
    expect(titles(1)).toEqual(["A"]);
  });

  it("edits and deletes cards and columns", async () => {
    const { token } = await signUp();
    const h = auth(token);
    const { body } = await request(app).post("/api/boards").set(h).send({ title: "Edit me" });
    const col = await request(app).post(`/api/boards/${body.board.id}/columns`).set(h).send({ title: "Review" });
    expect(col.status).toBe(201);
    expect(col.body.column.position).toBe(3);

    const card = await request(app).post(`/api/columns/${col.body.column.id}/cards`).set(h).send({ title: "Draft" });
    const edited = await request(app)
      .patch(`/api/cards/${card.body.card.id}`)
      .set(h)
      .send({ title: "Final", description: "Ready to ship" });
    expect(edited.body.card).toMatchObject({ title: "Final", description: "Ready to ship" });

    await request(app).delete(`/api/cards/${card.body.card.id}`).set(h).expect(204);
    await request(app).delete(`/api/columns/${col.body.column.id}`).set(h).expect(204);
    await request(app).patch(`/api/boards/${body.board.id}`).set(h).send({ title: "Renamed" }).expect(200);
    await request(app).delete(`/api/boards/${body.board.id}`).set(h).expect(204);
    await request(app).get(`/api/boards/${body.board.id}`).set(h).expect(404);
  });

  it("keeps each user's data private", async () => {
    const alice = await signUp("Alice");
    const bob = await signUp("Bob");
    const { body } = await request(app).post("/api/boards").set(auth(alice.token)).send({ title: "Secret" });
    const board = (await request(app).get(`/api/boards/${body.board.id}`).set(auth(alice.token))).body.board;
    const card = await request(app)
      .post(`/api/columns/${board.columns[0].id}/cards`)
      .set(auth(alice.token))
      .send({ title: "Private" });

    const b = auth(bob.token);
    await request(app).get(`/api/boards/${board.id}`).set(b).expect(404);
    await request(app).delete(`/api/boards/${board.id}`).set(b).expect(404);
    await request(app).post(`/api/columns/${board.columns[0].id}/cards`).set(b).send({ title: "x" }).expect(404);
    await request(app).patch(`/api/cards/${card.body.card.id}`).set(b).send({ title: "hacked" }).expect(404);
    expect((await request(app).get("/api/boards").set(b)).body.boards).toEqual([]);
  });

  it("refuses to move a card to another user's column", async () => {
    const alice = await signUp();
    const bob = await signUp();
    const a = (await request(app).post("/api/boards").set(auth(alice.token)).send({ title: "A" })).body.board;
    const b = (await request(app).post("/api/boards").set(auth(bob.token)).send({ title: "B" })).body.board;
    const aBoard = (await request(app).get(`/api/boards/${a.id}`).set(auth(alice.token))).body.board;
    const bBoard = (await request(app).get(`/api/boards/${b.id}`).set(auth(bob.token))).body.board;
    const card = await request(app)
      .post(`/api/columns/${aBoard.columns[0].id}/cards`)
      .set(auth(alice.token))
      .send({ title: "Mine" });

    await request(app)
      .patch(`/api/cards/${card.body.card.id}`)
      .set(auth(alice.token))
      .send({ columnId: bBoard.columns[0].id })
      .expect(404);
  });

  it("returns 404 for malformed ids", async () => {
    const { token } = await signUp();
    await request(app).get("/api/boards/not-a-uuid").set(auth(token)).expect(404);
  });
});
