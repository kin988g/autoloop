const RECEIPT_FENCE = /```agent-autoloop[^\n]*\n[\s\S]*?```/g;

export interface RunResultSource {
  finalText?: string;
  receipt?: unknown;
}

export interface PresentedCard {
  kind: "ask" | "notice";
  title: string;
  body: string;
}

export interface PresentedRunResult {
  /** Agent prose with receipt fences removed. Omitted when it only repeats a card body. */
  output?: string;
  notice?: PresentedCard;
  ask?: PresentedCard;
}

function readCard(value: unknown, kind: "ask" | "notice"): PresentedCard | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const title = typeof record.title === "string" ? record.title.trim() : "";
  const body = typeof record.body === "string" ? record.body.trim() : "";
  if (!title && !body) return undefined;
  return { kind, title, body };
}

export function stripReceiptFences(text: string): string {
  return text.replace(RECEIPT_FENCE, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function presentRunResult(source: RunResultSource): PresentedRunResult {
  const receipt =
    typeof source.receipt === "object" && source.receipt !== null && !Array.isArray(source.receipt)
      ? (source.receipt as Record<string, unknown>)
      : undefined;
  const notice = receipt ? readCard(receipt.notice, "notice") : undefined;
  const ask = receipt ? readCard(receipt.ask, "ask") : undefined;
  let output = typeof source.finalText === "string" ? stripReceiptFences(source.finalText) : "";
  if (output && notice && output === notice.body) output = "";
  if (output && ask && output === ask.body) output = "";
  return {
    ...(output ? { output } : {}),
    ...(notice ? { notice } : {}),
    ...(ask ? { ask } : {}),
  };
}

/** One line for the run list. Empty when the run has no prose and no notice/ask. */
export function runResultPreview(source: RunResultSource, max = 80): string | undefined {
  const presented = presentRunResult(source);
  const raw =
    presented.output ||
    presented.notice?.body ||
    presented.notice?.title ||
    presented.ask?.body ||
    presented.ask?.title;
  if (!raw) return undefined;
  const line = raw.replace(/\s+/g, " ").trim();
  if (!line) return undefined;
  if (line.length <= max) return line;
  return `${line.slice(0, max - 1)}…`;
}
