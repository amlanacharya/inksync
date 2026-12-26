import type { Change, ErrorCode, History, Imported, Item, Notebook, NotebookDetail, SearchResult } from "@inksync/shared";

export class ApiError extends Error {
  readonly code: ErrorCode | "offline" | string;
  constructor(code: string) { super(code); this.code = code; }
}

const call = async <T>(method: string, url: string, body?: unknown): Promise<T> => {
  const sent = body instanceof Blob ? { headers: { "content-type": "application/octet-stream" }, body } : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
  const response = await fetch(url, { method, credentials: "same-origin", ...(body === undefined ? {} : sent) }).catch(() => { throw new ApiError("offline"); });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error ?? data?.code ?? (response.status === 429 ? "too_many_attempts" : "internal"));
  return data as T;
};

export const api = {
  notebooks: () => call<Notebook[]>("GET", "/api/notebooks"),
  notebook: (id: string) => call<NotebookDetail>("GET", `/api/notebooks/${id}`),
  createNotebook: (title: string) => call<{ notebook: Item; page: Item }>("POST", "/api/notebooks", { title }),
  createPage: (notebookId: string, title: string) => call<Item>("POST", `/api/notebooks/${notebookId}/pages`, { title }),
  changeNotebook: (id: string, change: Change) => call<Item>("PATCH", `/api/notebooks/${id}`, change),
  changePage: (id: string, change: Change) => call<Item>("PATCH", `/api/pages/${id}`, change),
  history: (notebookId: string) => call<History>("GET", `/api/notebooks/${notebookId}/history`),
  search: (query: string) => call<SearchResult[]>("GET", `/api/search?q=${encodeURIComponent(query)}`),
  importFile: (file: File) => call<Imported>("POST", `/api/import?name=${encodeURIComponent(file.name)}`, file),
  signIn: (email: string, password: string) => call("POST", "/api/auth/sign-in/email", { email, password }),
  signUp: (name: string, email: string, password: string) => call("POST", "/api/auth/sign-up/email", { name, email, password }),
  signOut: () => call("POST", "/api/auth/sign-out", {}),
};

const MESSAGES: Record<string, string> = {
  offline: "InkSync cannot reach the server. Check your connection and try again.",
  not_found: "This notebook or page does not exist, or you do not have access to it.",
  not_signed_in: "Please sign in again.",
  invalid_request: "That could not be saved. Titles need 1 to 200 characters.",
  INVALID_EMAIL_OR_PASSWORD: "The email or password is not correct.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "An account with this email already exists. Sign in instead.",
  PASSWORD_TOO_SHORT: "The password needs at least 10 characters.",
  SIGN_UP_CLOSED: "This server is not accepting new accounts. Ask its owner to open sign-up.",
  invalid_upload: "That file could not be imported. Use a Markdown file or a zip of a notebook, up to 30 MB.",
  too_many_attempts: "Too many attempts. Wait a minute and try again.",
};
export const messageFor = (error: unknown) => MESSAGES[(error as ApiError).code] ?? "Something went wrong. Please try again.";
