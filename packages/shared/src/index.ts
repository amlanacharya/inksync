import { z } from "zod";

// Raise this whenever the editor gains a node or mark. The server refuses older clients, because their editor
// would delete content it does not know.
export const EDITOR_SCHEMA = 2;
export const RECOVERY_DAYS = 30;

export const Title = z.string().trim().min(1).max(200);
export const Create = z.strictObject({ title: Title });
export const Change = z.strictObject({ title: Title, archived: z.boolean(), deleted: z.boolean() }).partial()
  .refine((change) => Object.keys(change).length > 0, "nothing to change");
export type Change = z.infer<typeof Change>;

export type Item = { id: string; title: string; archivedAt: string | null; deletedAt: string | null };
export type Notebook = Item & { pageCount: number };
export type NotebookDetail = Item & { pages: Item[] };

export type ErrorCode = "not_found" | "not_signed_in" | "invalid_request" | "forbidden_origin" | "internal" | "invalid_upload";
export type LiveReason = "permission_denied" | "client_outdated" | "storage_unavailable" | "page_closed";

export type SearchResult = { notebookId: string; notebookTitle: string; pageId: string; pageTitle: string; snippet: string };
export type History = { commit: string | null; committedAt: string | null; problem: string | null; pending: boolean };
export type Imported = { notebookId: string; pageId: string; warnings: string[] };
