import {
  extractReceipt,
  parseReceipt,
  preferReceipt,
  validateReceipt,
  type ReceiptExtract,
} from "../plugins/agents/receipt.ts";
import type { Job, Receipt } from "../plugins/agents/types.ts";

export { extractReceipt, parseReceipt, validateReceipt };
export type { ReceiptExtract };

/** Same-session repair retries after a malformed or schema-invalid receipt. */
export const MAX_REPAIR_ATTEMPTS = 2;

export type RunOutcome = "done" | "nothing" | "failed" | "cancelled";

export interface RunResultPayload {
  outcome: RunOutcome;
  sessionId?: string;
  receipt?: Receipt;
  error?: string;
  usage?: Record<string, number>;
  /** Agent prose to show in the console. Receipt fences may still be included. */
  finalText?: string;
}

export interface AgentAttempt {
  finalText: string;
  sessionId?: string;
  usage?: Record<string, number>;
  exitCode: number | null;
  cancelled?: boolean;
  timedOut?: boolean;
  error?: string;
}

export type AttemptRunner = (job: Job, prompt: string) => Promise<AgentAttempt>;

export function buildRepairPrompt(error: string): string {
  return [
    "The previous message's ```agent-autoloop receipt could not be parsed or failed schema validation.",
    `Parse/validation error: ${error}`,
    "Do not redo the work, and do not call tools unless required to format the receipt.",
    "Rewrite only the final message: include a single valid ```agent-autoloop fenced JSON block that conforms to the receipt schema (ask, notice, resolve, later, events).",
    "The closing ``` must be on its own line. Omit unused fields. The JSON must be valid.",
  ].join("\n");
}

export function receiptNeedsRepair(text: string): {
  needsRepair: boolean;
  receipt?: Receipt;
  error?: string;
} {
  const extracted = extractReceipt(text);
  if (extracted.error) {
    return { needsRepair: true, error: extracted.error, receipt: extracted.receipt };
  }
  return { needsRepair: false, receipt: extracted.receipt };
}

function withOptional<T extends object>(base: T, extra: object): T {
  return { ...base, ...extra };
}

const MAX_STORED_TEXT = 100_000;
const TRUNCATION_MARK = "\n…(已截断)";
const READABLE_FENCE = /```agent-autoloop[^\n]*\n[\s\S]*?```/g;

function clipStoredText(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_STORED_TEXT) return trimmed;
  const budget = MAX_STORED_TEXT - TRUNCATION_MARK.length;
  let cut = trimmed.slice(0, Math.max(0, budget));
  if (/[\ud800-\udbff]$/.test(cut)) cut = cut.slice(0, -1);
  return `${cut}${TRUNCATION_MARK}`;
}

function readableLength(text: string): number {
  return text.replace(READABLE_FENCE, "").trim().length;
}

function carriesCard(receipt: Receipt | undefined): boolean {
  if (!receipt) return false;
  return (
    receipt.ask !== undefined ||
    receipt.notice !== undefined ||
    receipt.resolve !== undefined ||
    receipt.later !== undefined
  );
}

/**
 * Runs the agent, then re-invokes it in the same session (up to `maxRepairs` times)
 * when the final message contains a malformed or schema-invalid receipt block.
 * The prose a person would read is kept as `finalText`. A repair that answers with
 * `{ "events": [] }` does not replace a notice or ask already parsed from the work.
 */
export async function runWithReceiptRepair(
  job: Job,
  initialPrompt: string,
  runOnce: AttemptRunner,
  options?: { maxRepairs?: number },
): Promise<RunResultPayload> {
  const maxRepairs = options?.maxRepairs ?? MAX_REPAIR_ATTEMPTS;
  let prompt = initialPrompt;
  let sessionId = job.sessionId;
  let usage: Record<string, number> | undefined;
  let lastError: string | undefined;
  let displayText = "";
  let kept: Receipt | undefined;

  const rememberText = (text: string) => {
    const next = text.trim();
    if (!next) return;
    const nextLen = readableLength(next);
    const prevLen = readableLength(displayText);
    if (!displayText || nextLen > prevLen || (nextLen === prevLen && next.length >= displayText.length)) {
      displayText = next;
    }
  };

  const textFields = (): { finalText?: string } => {
    if (!displayText) return {};
    const finalText = clipStoredText(displayText);
    return finalText ? { finalText } : {};
  };

  for (let repair = 0; repair <= maxRepairs; repair++) {
    const currentJob: Job = sessionId ? { ...job, sessionId } : job;
    if (repair > 0) prompt = buildRepairPrompt(lastError ?? "invalid receipt");
    const attempt = await runOnce(currentJob, prompt);
    if (attempt.sessionId) sessionId = attempt.sessionId;
    if (attempt.usage) usage = attempt.usage;
    rememberText(attempt.finalText);
    const extras = {
      ...(sessionId ? { sessionId } : {}),
      ...(usage ? { usage } : {}),
    };
    if (attempt.cancelled) {
      return withOptional({ outcome: "cancelled" as const, ...textFields() }, extras);
    }
    if (attempt.timedOut) {
      return withOptional(
        { outcome: "failed" as const, error: attempt.error ?? "Timed out", ...textFields() },
        extras,
      );
    }
    if (attempt.exitCode !== 0 && attempt.exitCode !== null) {
      return withOptional(
        {
          outcome: "failed" as const,
          error: attempt.error ?? `Agent exited with code ${attempt.exitCode}`,
          ...textFields(),
        },
        extras,
      );
    }
    if (attempt.error && !attempt.finalText.trim()) {
      return withOptional({ outcome: "failed" as const, error: attempt.error, ...textFields() }, extras);
    }

    kept = preferReceipt(kept, parseReceipt(attempt.finalText));
    const verdict = receiptNeedsRepair(attempt.finalText);
    // A valid notice/ask already in the message is the result. Repairing again lets the
    // model replace it with an empty events stub and hide the work from Cards.
    if (verdict.needsRepair && !carriesCard(kept)) {
      lastError = verdict.error ?? "invalid receipt";
      if (repair < maxRepairs) continue;
      return withOptional(
        {
          outcome: "failed" as const,
          error: `Receipt invalid after ${maxRepairs} repair attempt(s): ${lastError}`,
          ...textFields(),
        },
        extras,
      );
    }

    if (!displayText && !kept) {
      return withOptional({ outcome: "nothing" as const }, extras);
    }
    return withOptional(
      {
        outcome: "done" as const,
        ...textFields(),
        ...(kept ? { receipt: kept } : {}),
      },
      extras,
    );
  }

  return {
    outcome: "failed",
    error: lastError ?? "Receipt repair exhausted",
    ...textFields(),
    ...(sessionId ? { sessionId } : {}),
    ...(usage ? { usage } : {}),
  };
}
