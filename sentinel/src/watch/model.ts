// The model that runs Sentinel's investigations, from the step 12 design call (NOTES.md): Claude Haiku.
// Change this one line to move every new investigation to another model.
export const INVESTIGATION_MODEL = { provider: "anthropic", modelId: "claude-haiku-5-5" } as const;

// At most this many tool rounds per investigation: read the case, look up the asset, explain the alert, write the
// summary, with room for one retry. A run that reaches it ends unanswered, and the case waits for a person.
export const MAX_TURNS = 6;
