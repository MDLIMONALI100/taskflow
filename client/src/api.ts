export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Card {
  id: string;
  columnId: string;
  title: string;
  description: string;
  position: number;
}

export interface Column {
  id: string;
  boardId: string;
  title: string;
  position: number;
  cards: Card[];
}

export interface BoardSummary {
  id: string;
  title: string;
  createdAt: string;
}

export interface Board extends BoardSummary {
  columns: Column[];
}

const TOKEN_KEY = "taskflow.token";
const BASE = import.meta.env.VITE_API_URL ?? "";

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage can be unavailable (private mode); the session just won't persist.
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data.issues?.[0] ? `${data.issues[0].path}: ${data.issues[0].message}` : undefined;
    throw new ApiError(res.status, detail ?? data.error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

type AuthResponse = { token: string; user: User };

export const api = {
  register: (name: string, email: string, password: string) =>
    request<AuthResponse>("POST", "/auth/register", { name, email, password }),
  login: (email: string, password: string) => request<AuthResponse>("POST", "/auth/login", { email, password }),
  me: () => request<{ user: User }>("GET", "/auth/me"),

  listBoards: () => request<{ boards: BoardSummary[] }>("GET", "/boards"),
  createBoard: (title: string) => request<{ board: BoardSummary }>("POST", "/boards", { title }),
  getBoard: (id: string) => request<{ board: Board }>("GET", `/boards/${id}`),
  renameBoard: (id: string, title: string) => request<{ board: BoardSummary }>("PATCH", `/boards/${id}`, { title }),
  deleteBoard: (id: string) => request<void>("DELETE", `/boards/${id}`),

  createColumn: (boardId: string, title: string) =>
    request<{ column: Column }>("POST", `/boards/${boardId}/columns`, { title }),
  renameColumn: (id: string, title: string) => request<{ column: Column }>("PATCH", `/columns/${id}`, { title }),
  deleteColumn: (id: string) => request<void>("DELETE", `/columns/${id}`),

  createCard: (columnId: string, title: string) => request<{ card: Card }>("POST", `/columns/${columnId}/cards`, { title }),
  updateCard: (id: string, patch: Partial<Pick<Card, "title" | "description" | "columnId" | "position">>) =>
    request<{ card: Card }>("PATCH", `/cards/${id}`, patch),
  deleteCard: (id: string) => request<void>("DELETE", `/cards/${id}`),
};
