import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, describe, it } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { HubClient, HubError } from "../protocol/client.ts";
import type { Rule } from "../protocol/types.ts";
import { startHub, type HubServer } from "./server.ts";
import { Runtime } from "./runtime.ts";

const rule: Rule = {
  name: "triage",
  enabled: true,
  trigger: { type: "event", source: "github", eventType: "issue.opened" },
  agent: {
    adapter: "command",
    cwd: "/tmp/work",
    access: "plan",
    prompt: "Triage the issue.",
    command: ["echo", "{prompt}"],
    timeoutMinutes: 30,
  },
  channels: ["web"],
  laneKey: "issue",
};

const temps: string[] = [];
const servers: HubServer[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "autoloop-host-"));
  temps.push(dir);
  return dir;
}

async function boot(options: { rules?: Rule[]; requireAuth?: boolean; token?: string } = {}) {
  const dataDir = tempDir();
  const runtime = new Runtime({ dataDir });
  if (options.rules) runtime.setRules({ rules: options.rules });
  const server = await startHub({ host: "127.0.0.1", port: 0, runtime });
  servers.push(server);
  const client = new HubClient({ baseUrl: server.url, token: options.token });
  return { dataDir, runtime, server, client };
}

afterEach(async () => {
  while (servers.length) {
    const server = servers.pop();
    if (server) await server.close();
  }
});

after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

describe("host HTTP API", () => {
  it("reuses pending and active manual runs in the same lane when requested", async () => {
    const fallbackLaneRule = { ...rule, name: "fallback", laneKey: "rule" };
    const { client, runtime } = await boot({ rules: [rule, fallbackLaneRule] });
    const start = (issue: string) => client.runRule(rule.name, { issue }, { reuseActive: true });
    const submissions = await Promise.all([start("11"), start("11"), start("11")]);
    const runId = submissions[0].runId;
    assert.ok(runId);
    assert.ok(submissions.every((result) => result.runId === runId));
    assert.equal(submissions.filter((result) => result.reused).length, 2);
    assert.equal(runtime.view.events.length, 1);
    assert.equal(runtime.view.runs.length, 1);

    const work = await client.getWork({ worker: "w", capacity: 1 });
    assert.ok(work.job);
    assert.equal(work.job.runId, runId);
    assert.equal((await start("11")).runId, runId);
    await client.started(runId, { runToken: work.job.runToken });
    assert.deepEqual(await start("11"), { ok: true, runId, reused: true });
    assert.equal(runtime.view.events.length, 1);

    const otherLane = await start("12");
    assert.ok(otherLane.runId);
    assert.notEqual(otherLane.runId, runId);
    const legacy = await client.runRule(rule.name, { issue: "11" });
    assert.ok(legacy.runId);
    assert.notEqual(legacy.runId, runId);
    await client.cancel(legacy.runId);
    await client.result(runId, { outcome: "done", runToken: work.job.runToken });
    const next = await start("11");
    assert.ok(next.runId);
    assert.notEqual(next.runId, runId);
    assert.equal(next.reused, undefined);

    const fallback = runtime.runRuleIfIdle(fallbackLaneRule.name);
    assert.ok(fallback.runId);
    assert.deepEqual(runtime.runRuleIfIdle(fallbackLaneRule.name, null), { runId: fallback.runId, reused: true });
  });

  it("serves healthz, CORS preflight, config, rules, and secrets", async () => {
    const { client, server, dataDir } = await boot({ rules: [rule] });
    const health = await client.healthz();
    assert.equal(health.ok, true);
    assert.equal(health.version, "0.1.0");
    assert.ok(health.uptimeMs >= 0);

    const preflight = await fetch(`${server.url}/v1/state`, { method: "OPTIONS" });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
    assert.match(preflight.headers.get("access-control-allow-headers") ?? "", /Authorization/);
    assert.match(preflight.headers.get("access-control-allow-methods") ?? "", /PUT/);

    const config = await client.getConfig();
    assert.equal(config.config.hub.port, 3350);
    const updated = await client.putConfig({
      ...config.config,
      hub: { ...config.config.hub, publicUrl: "http://127.0.0.1:3350" },
    });
    assert.equal(updated.ok, true);
    assert.equal(updated.config.hub.publicUrl, "http://127.0.0.1:3350");
    assert.equal(JSON.parse(readFileSync(join(dataDir, "config.json"), "utf8")).hub.publicUrl, "http://127.0.0.1:3350");

    const rules = await client.getRules();
    assert.equal(rules.rules[0].name, "triage");
    await client.putRules({ rules: [{ ...rule, description: "updated" }] });
    assert.equal((await client.getRules()).rules[0].description, "updated");

    const secrets = await client.putSecrets({ set: { GITHUB_TOKEN: "super-secret", HOOK: "x" } });
    assert.deepEqual(
      secrets.keys.map((key) => key.name).sort(),
      ["GITHUB_TOKEN", "HOOK"],
    );
    assert.ok(secrets.keys.every((key) => key.configured));
    const listed = await client.getSecrets();
    const blob = JSON.stringify(listed);
    assert.equal(blob.includes("super-secret"), false);
    const envText = readFileSync(join(dataDir, "secrets.env"), "utf8");
    assert.match(envText, /GITHUB_TOKEN=super-secret/);
    await client.putSecrets({ unset: ["HOOK"] });
    assert.equal((await client.getSecrets()).keys.some((key) => key.name === "HOOK"), false);
  });

  it("runs event ingest, work claim, result, and SQLite persistence", async () => {
    const { client, dataDir, server } = await boot({ rules: [rule] });
    const posted = await client.postEvent({
      type: "issue.opened",
      source: "github",
      payload: { issue: "11" },
      dedupeKey: "gh:11",
    });
    assert.equal(posted.queued, true);
    assert.ok(posted.runId);

    const dup = await client.postEvent({
      type: "issue.opened",
      source: "github",
      payload: { issue: "11" },
      dedupeKey: "gh:11",
    });
    assert.equal(dup.eventId, posted.eventId);
    assert.equal(dup.queued, false);

    const { job } = await client.getWork({ worker: "alpha", capacity: 1 });
    assert.ok(job);
    assert.equal(job?.runId, posted.runId);
    assert.equal(job?.lane, "11");
    assert.equal(job?.rule.name, "triage");
    await client.started(job!.runId, { runToken: job!.runToken });
    const result = await client.result(job!.runId, {
      outcome: "done",
      sessionId: "sess-persist",
      receipt: { notice: { title: "ok", body: "closed" } },
    });
    assert.equal(result.ok, true);
    assert.ok(result.cardId);
    const repeat = {
      outcome: "done" as const,
      runToken: job.runToken,
      sessionId: "sess-persist",
      receipt: { notice: { title: "ok", body: "closed" } },
    };
    assert.deepEqual(await client.result(job.runId, repeat), result);
    for (const conflict of [{ runToken: "other-attempt" }, { receipt: {} }]) {
      await assert.rejects(client.result(job.runId, { ...repeat, ...conflict }),
        (error: unknown) => error instanceof HubError && error.status === 409);
    }
    assert.equal(server.runtime.view.cards.length, 1);

    const db = new DatabaseSync(join(dataDir, "hub.db"));
    const mode = db.prepare("PRAGMA journal_mode").get() as { journal_mode: string };
    assert.equal(String(mode.journal_mode).toLowerCase(), "wal");
    const facts = db.prepare("SELECT COUNT(*) AS n FROM fact_log").get() as { n: number };
    assert.ok(Number(facts.n) >= 1);
    db.close();

    await server.close();
    const again = new Runtime({ dataDir });
    assert.equal(again.view.events.length, 1);
    assert.equal(again.view.runs[0].sessionId, "sess-persist");
    assert.equal(again.view.cards[0].title, "ok");
    again.close();
  });

  it("covers ask -> answer -> resume, deliveries, and long polling", async () => {
    const { client } = await boot({ rules: [rule] });
    await client.postEvent({ type: "issue.opened", source: "github", payload: { issue: "21" } });
    const { job } = await client.getWork({ worker: "w", capacity: 1 });
    assert.ok(job);
    const finished = await client.result(job!.runId, {
      outcome: "done",
      sessionId: "sess-ask",
      receipt: { ask: { title: "Approve?", body: "Merge?", options: ["yes", "no"] } },
    });
    assert.ok(finished.cardId);
    const open = await client.listCards({ status: "open" });
    assert.equal(open.cards[0].kind, "ask");

    const next = await client.nextCard({ channel: "web" });
    assert.ok(next.delivery);
    assert.equal(next.delivery?.cardId, finished.cardId);
    await client.delivered(finished.cardId!, { channel: "web", externalId: "msg-1" });

    const answered = await client.answer(finished.cardId!, { choice: "yes", text: "lgtm", responder: "kai" });
    assert.ok(answered.resumedRunId);
    const resumed = await client.getWork({ worker: "w", capacity: 1 });
    assert.equal(resumed.job?.runId, answered.resumedRunId);
    assert.equal(resumed.job?.sessionId, "sess-ask");
    assert.equal(resumed.job?.context.answer?.choice, "yes");

    const pending = client.getWork({ worker: "idle", capacity: 1, wait: 2000 });
    const started = Date.now();
    await client.postEvent({ type: "issue.opened", source: "github", payload: { issue: "22" } });
    const woken = await pending;
    assert.ok(woken.job);
    assert.equal(woken.job?.lane, "22");
    assert.ok(Date.now() - started < 1800);
  });

  it("pushes SSE updates", async () => {
    const { client, server } = await boot({ rules: [rule] });
    const response = await fetch(`${server.url}/v1/stream`, { headers: { Accept: "text/event-stream" } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);
    assert.ok(response.body);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const arrived = (async () => {
      while (true) {
        const { value, done } = await reader.read();
        if (done) return buffer;
        buffer += decoder.decode(value, { stream: true });
        if (buffer.includes("event: update") && buffer.includes("event.recorded")) return buffer;
      }
    })();
    await client.postEvent({ type: "issue.opened", source: "github", payload: { issue: "31" } });
    const text = await Promise.race([
      arrived,
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error("sse timeout")), 2000)),
    ]);
    assert.match(text, /event: update/);
    assert.match(text, /event\.recorded/);
    await reader.cancel();
  });

  it("supports inbound webhooks, pause/resume/run, cancel, and state", async () => {
    const { client } = await boot({ rules: [rule] });
    const githubRule = {
      ...rule,
      trigger: { type: "event" as const, source: "github", eventType: "issues.opened" },
    };
    await client.putRules({ rules: [githubRule] });
    await client.putSecrets({ set: { GITHUB_SECRET: "whsec-test" } });
    const cfg = await client.getConfig();
    await client.putConfig({
      ...cfg.config,
      sources: { github: { enabled: true, webhookSecretKey: "GITHUB_SECRET" } },
    });

    const payload = {
      action: "opened",
      issue: { number: 41 },
      repository: { full_name: "acme/app" },
    };
    const body = JSON.stringify(payload);
    const signature = `sha256=${createHmac("sha256", "whsec-test").update(body).digest("hex")}`;
    const inbound = await client.ingest("github", body, {
      "content-type": "application/json",
      "x-github-event": "issues",
      "x-github-delivery": "in-41",
      "x-hub-signature-256": signature,
    });
    assert.equal(inbound.queued, true);
    const state = await client.state();
    assert.ok(state.stats.totalEvents >= 1);
    assert.ok(state.stats.activeRuns >= 1);

    await client.pauseRule("triage");
    const paused = await client.postEvent({
      type: "issues.opened",
      source: "github",
      payload: { issue: "42" },
      dedupeKey: "paused-42",
    });
    assert.equal(paused.queued, false);
    await client.resumeRule("triage");
    const manual = await client.runRule("triage", { reason: "now" });
    assert.ok(manual.runId);
    await client.cancel(manual.runId!);
    const runs = await client.listRuns({ rule: "triage", status: "cancelled" });
    assert.ok(runs.runs.length >= 1);

    const work = await client.getWork({ worker: "w", capacity: 1 });
    if (work.job) await client.cancel(work.job.runId);
  });

  it("persists finalText with the run and still creates a notice card", async () => {
    const { client, dataDir, server } = await boot({ rules: [rule] });
    await client.postEvent({ type: "issue.opened", source: "github", payload: { issue: "51" } });
    const { job } = await client.getWork({ worker: "alpha", capacity: 1 });
    assert.ok(job);
    const proposal = "这是一份中文提案，运行结束后仍然要能看到。";
    const receipt = { notice: { title: "润色提案", body: "提案已写好，请在卡片里查看。" } };
    const posted = await client.result(job.runId, {
      outcome: "done",
      sessionId: "sess-proposal",
      finalText: proposal,
      receipt,
      runToken: job.runToken,
    });
    assert.equal(posted.ok, true);
    assert.ok(posted.cardId);
    assert.deepEqual(await client.result(job.runId, {
      outcome: "done",
      sessionId: "sess-proposal",
      finalText: proposal,
      receipt,
      runToken: job.runToken,
    }), posted);
    await assert.rejects(
      client.result(job.runId, {
        outcome: "done",
        sessionId: "sess-proposal",
        finalText: "另一份正文",
        receipt,
        runToken: job.runToken,
      }),
      (error: unknown) => error instanceof HubError && error.status === 409,
    );

    const listed = await client.listRuns({ rule: "triage" });
    const listedRun = listed.runs.find((item) => {
      const run = item as { id?: string; finalText?: string };
      return run.id === job.runId;
    }) as { finalText?: string; outcome?: string };
    assert.equal(listedRun.outcome, "done");
    assert.equal(listedRun.finalText, proposal);
    const state = await client.state();
    const stateRun = state.runs.find((item) => (item as { id?: string }).id === job.runId) as { finalText?: string };
    assert.equal(stateRun.finalText, proposal);
    const cards = await client.listCards({ status: "open" });
    assert.equal(cards.cards.some((card) => card.id === posted.cardId && card.kind === "notice" && card.body === receipt.notice.body), true);

    const db = new DatabaseSync(join(dataDir, "hub.db"));
    const row = db.prepare("SELECT final_text, receipt FROM runs WHERE id = ?").get(job.runId) as {
      final_text: string;
      receipt: string;
    };
    assert.equal(row.final_text, proposal);
    assert.equal(JSON.parse(row.receipt).notice.title, "润色提案");
    db.close();

    await server.close();
    const again = new Runtime({ dataDir });
    const restored = again.view.runs.find((run) => run.id === job.runId);
    assert.equal(restored?.finalText, proposal);
    assert.equal(again.view.cards.find((card) => card.id === posted.cardId)?.body, receipt.notice.body);
    again.close();
  });

  it("enforces bearer auth when AUTOLOOP_REQUIRE_AUTH=1", async () => {
    const previous = process.env.AUTOLOOP_REQUIRE_AUTH;
    const previousKey = process.env.AUTOLOOP_AUTH_KEY;
    process.env.AUTOLOOP_REQUIRE_AUTH = "1";
    process.env.AUTOLOOP_AUTH_KEY = "test-owner-key";
    try {
      const { server } = await boot();
      const denied = await fetch(`${server.url}/healthz`);
      assert.equal(denied.status, 401);
      const ok = await fetch(`${server.url}/healthz`, { headers: { Authorization: "Bearer test-owner-key" } });
      assert.equal(ok.status, 200);
      const bad = await fetch(`${server.url}/healthz`, { headers: { Authorization: "Bearer no-such-key" } });
      assert.equal(bad.status, 401);
    } finally {
      if (previous === undefined) delete process.env.AUTOLOOP_REQUIRE_AUTH;
      else process.env.AUTOLOOP_REQUIRE_AUTH = previous;
      if (previousKey === undefined) delete process.env.AUTOLOOP_AUTH_KEY;
      else process.env.AUTOLOOP_AUTH_KEY = previousKey;
    }
  });

  it("rejects invalid rule documents", async () => {
    const { client } = await boot();
    await assert.rejects(() => client.putRules({ rules: [{ name: "bad" }] as unknown as Rule[] }), (error: unknown) => {
      assert.ok(error instanceof HubError);
      assert.equal((error as HubError).status, 400);
      return true;
    });
  });
});
