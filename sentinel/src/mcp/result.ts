// What a tool returns to the caller.
export type ToolResult = { content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };
export const fail = (text: string): ToolResult => ({ isError: true, content: [{ type: "text" as const, text }] });
