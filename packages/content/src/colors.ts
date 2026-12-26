// Colours are stored as names, never as CSS, so imported text cannot carry styles of its own.
export const TEXT_COLORS = ["red", "orange", "green", "blue", "purple", "pink"] as const;
// The plain highlight (==text==) is yellow and has no name.
export const HIGHLIGHT_COLORS = ["green", "blue", "pink", "orange", "purple"] as const;
export const PAGE_COLORS = ["yellow", "green", "blue", "pink", "purple", "white"] as const;

export type PageColor = (typeof PAGE_COLORS)[number];

export const isOneOf = <T extends string>(names: readonly T[], value: unknown): value is T => (names as readonly unknown[]).includes(value);
