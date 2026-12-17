import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { api, type BoardSummary } from "../api";

export function BoardsPage() {
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listBoards()
      .then((r) => setBoards(r.boards))
      .catch((e: Error) => setError(e.message));
  }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const { board } = await api.createBoard(title.trim());
      setBoards((b) => [board, ...(b ?? [])]);
      setTitle("");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <main className="page">
      <h1>Your boards</h1>
      <form className="inline-form" onSubmit={create}>
        <input placeholder="New board name, e.g. Website launch" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="btn primary">Create board</button>
      </form>
      {error && <p className="error">{error}</p>}

      {boards === null ? (
        <p className="muted">Loading boards…</p>
      ) : boards.length === 0 ? (
        <p className="empty">No boards yet. Create your first one above.</p>
      ) : (
        <ul className="board-grid">
          {boards.map((b) => (
            <li key={b.id}>
              <Link to={`/boards/${b.id}`} className="board-tile">
                <strong>{b.title}</strong>
                <span className="muted small">Created {new Date(b.createdAt).toLocaleDateString()}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
