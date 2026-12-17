import { useCallback, useEffect, useState, type DragEvent, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { api, type Board, type Card, type Column } from "../api";
import { CardEditor } from "../components/CardEditor";
import { moveCard } from "../moveCard";

export function BoardPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Card | null>(null);
  const [newColumn, setNewColumn] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ columnId: string; index: number } | null>(null);

  const load = useCallback(() => {
    api
      .getBoard(id)
      .then((r) => setBoard(r.board))
      .catch((e: Error) => setError(e.message));
  }, [id]);

  useEffect(load, [load]);

  const setColumns = (fn: (cols: Column[]) => Column[]) => setBoard((b) => (b ? { ...b, columns: fn(b.columns) } : b));

  /** Run an API call; on failure, show the error and reload the real state. */
  async function attempt(fn: () => Promise<unknown>) {
    try {
      await fn();
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      load();
    }
  }

  // ---- Drag and drop ----------------------------------------------------

  /** Drop index = how many other cards sit above the pointer. */
  function indexFromPointer(e: DragEvent<HTMLElement>): number {
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-card-id]"));
    return items.filter((el) => {
      if (el.dataset.cardId === dragId) return false;
      const box = el.getBoundingClientRect();
      return box.top + box.height / 2 < e.clientY;
    }).length;
  }

  function onDragOver(e: DragEvent<HTMLElement>, column: Column) {
    if (!dragId) return;
    e.preventDefault();
    const index = indexFromPointer(e);
    if (dropTarget?.columnId !== column.id || dropTarget.index !== index) setDropTarget({ columnId: column.id, index });
  }

  function onDrop(e: DragEvent<HTMLElement>, column: Column) {
    e.preventDefault();
    const cardId = dragId;
    const index = indexFromPointer(e);
    setDragId(null);
    setDropTarget(null);
    if (!cardId) return;
    setColumns((cols) => moveCard(cols, cardId, column.id, index));
    void attempt(() => api.updateCard(cardId, { columnId: column.id, position: index }));
  }

  // ---- Mutations --------------------------------------------------------

  async function addCard(column: Column, title: string) {
    await attempt(async () => {
      const { card } = await api.createCard(column.id, title);
      setColumns((cols) => cols.map((c) => (c.id === column.id ? { ...c, cards: [...c.cards, card] } : c)));
    });
  }

  async function addColumn(e: FormEvent) {
    e.preventDefault();
    const title = newColumn.trim();
    if (!title) return;
    await attempt(async () => {
      const { column } = await api.createColumn(id, title);
      setColumns((cols) => [...cols, column]);
      setNewColumn("");
    });
  }

  async function renameColumn(column: Column) {
    const title = prompt("Rename column", column.title)?.trim();
    if (!title || title === column.title) return;
    setColumns((cols) => cols.map((c) => (c.id === column.id ? { ...c, title } : c)));
    await attempt(() => api.renameColumn(column.id, title));
  }

  async function deleteColumn(column: Column) {
    if (!confirm(`Delete "${column.title}" and its ${column.cards.length} card(s)?`)) return;
    setColumns((cols) => cols.filter((c) => c.id !== column.id));
    await attempt(() => api.deleteColumn(column.id));
  }

  async function renameBoard() {
    if (!board) return;
    const title = prompt("Rename board", board.title)?.trim();
    if (!title || title === board.title) return;
    setBoard({ ...board, title });
    await attempt(() => api.renameBoard(board.id, title));
  }

  async function deleteBoard() {
    if (!board || !confirm(`Delete the board "${board.title}"? This cannot be undone.`)) return;
    await attempt(async () => {
      await api.deleteBoard(board.id);
      navigate("/");
    });
  }

  async function saveCard(card: Card, patch: { title: string; description: string; columnId: string }) {
    setEditing(null);
    const moved = patch.columnId !== card.columnId;
    setColumns((cols) => {
      const updated = cols.map((c) => ({
        ...c,
        cards: c.cards.map((x) => (x.id === card.id ? { ...x, title: patch.title, description: patch.description } : x)),
      }));
      const target = updated.find((c) => c.id === patch.columnId);
      return moved && target ? moveCard(updated, card.id, patch.columnId, target.cards.length) : updated;
    });
    await attempt(() => api.updateCard(card.id, moved ? patch : { title: patch.title, description: patch.description }));
  }

  async function deleteCard(card: Card) {
    setEditing(null);
    setColumns((cols) => cols.map((c) => ({ ...c, cards: c.cards.filter((x) => x.id !== card.id) })));
    await attempt(() => api.deleteCard(card.id));
  }

  if (!board) {
    return <main className="page">{error ? <p className="error">{error}</p> : <p className="muted">Loading board…</p>}</main>;
  }

  return (
    <main className="board-page">
      <div className="board-bar">
        <h1>{board.title}</h1>
        <div className="row">
          <button className="btn ghost" onClick={renameBoard}>
            Rename
          </button>
          <button className="btn ghost danger" onClick={deleteBoard}>
            Delete board
          </button>
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="columns">
        {board.columns.map((column) => (
          <section key={column.id} className="column" aria-label={column.title}>
            <header className="column-head">
              <h2>
                {column.title} <span className="count">{column.cards.length}</span>
              </h2>
              <div className="row">
                <button className="icon-btn" title="Rename column" onClick={() => renameColumn(column)}>
                  ✎
                </button>
                <button className="icon-btn" title="Delete column" onClick={() => deleteColumn(column)}>
                  ×
                </button>
              </div>
            </header>

            <ol
              className={`card-list${dropTarget?.columnId === column.id ? " drag-over" : ""}`}
              onDragOver={(e) => onDragOver(e, column)}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null);
              }}
              onDrop={(e) => onDrop(e, column)}
            >
              {column.cards.map((card, i) => (
                <li key={card.id}>
                  {dropTarget?.columnId === column.id && dropTarget.index === i && dragId !== card.id && (
                    <div className="drop-line" />
                  )}
                  <button
                    className={`card${dragId === card.id ? " dragging" : ""}`}
                    data-card-id={card.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", card.id);
                      setDragId(card.id);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setDropTarget(null);
                    }}
                    onClick={() => setEditing(card)}
                  >
                    <span>{card.title}</span>
                    {card.description && <span className="card-desc">{card.description}</span>}
                  </button>
                </li>
              ))}
              {dropTarget?.columnId === column.id &&
                dropTarget.index >= column.cards.filter((c) => c.id !== dragId).length && <div className="drop-line" />}
            </ol>

            <AddCard onAdd={(title) => addCard(column, title)} />
          </section>
        ))}

        <form className="column add-column" onSubmit={addColumn}>
          <input placeholder="+ Add another column" value={newColumn} onChange={(e) => setNewColumn(e.target.value)} />
          {newColumn.trim() && <button className="btn primary">Add column</button>}
        </form>
      </div>

      {editing && (
        <CardEditor
          card={editing}
          columns={board.columns}
          onClose={() => setEditing(null)}
          onSave={(patch) => saveCard(editing, patch)}
          onDelete={() => deleteCard(editing)}
        />
      )}
    </main>
  );
}

function AddCard({ onAdd }: { onAdd: (title: string) => Promise<void> }) {
  const [title, setTitle] = useState("");
  return (
    <form
      className="add-card"
      onSubmit={async (e) => {
        e.preventDefault();
        const t = title.trim();
        if (!t) return;
        setTitle("");
        await onAdd(t);
      }}
    >
      <input placeholder="+ Add a card" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="New card title" />
    </form>
  );
}
