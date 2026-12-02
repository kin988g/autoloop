import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { presentRunResult, runResultPreview, stripReceiptFences } from "../apps/web/src/runResult.ts";

describe("run result presentation", () => {
  it("shows the agent proposal instead of an outcome label", () => {
    const proposal = "这是一份中文提案，控制台应该直接展示这段正文。";
    const presented = presentRunResult({ finalText: proposal });
    assert.equal(presented.output, proposal);
    assert.equal(presented.notice, undefined);
    assert.equal(runResultPreview({ finalText: proposal }), proposal);
    assert.equal(runResultPreview({}), undefined);
  });

  it("shows notice or ask copy and keeps surrounding prose", () => {
    const prose = "下面是需要人看的说明。";
    const fenced = `${prose}\n\n\`\`\`agent-autoloop\n${JSON.stringify({
      notice: { title: "润色提案", body: "提案已写好" },
    })}\n\`\`\``;
    const presented = presentRunResult({
      finalText: fenced,
      receipt: { notice: { title: "润色提案", body: "提案已写好" }, events: [] },
    });
    assert.equal(presented.output, prose);
    assert.deepEqual(presented.notice, { kind: "notice", title: "润色提案", body: "提案已写好" });
    assert.equal(runResultPreview({ finalText: fenced, receipt: presented.notice && { notice: presented.notice } }), prose);

    const ask = presentRunResult({
      finalText: "需要拍板。",
      receipt: { ask: { title: "要发布吗？", body: "请选择是否发布。", options: ["发布", "先不"] } },
    });
    assert.equal(ask.output, "需要拍板。");
    assert.equal(ask.ask?.title, "要发布吗？");
    assert.equal(ask.ask?.body, "请选择是否发布。");
  });

  it("does not repeat a card body and leaves unrelated code fences alone", () => {
    const body = "提案已写好";
    const presented = presentRunResult({
      finalText: body,
      receipt: { notice: { title: "润色提案", body } },
    });
    assert.equal(presented.output, undefined);
    assert.equal(presented.notice?.body, body);
    assert.equal(runResultPreview({ receipt: { notice: { title: "润色提案", body } } }), body);

    const sample = "看这段：\n```ts\nconst n = 1;\n```\n\n```agent-autoloop\n{\"events\":[]}\n```";
    assert.match(stripReceiptFences(sample), /```ts/);
    assert.equal(stripReceiptFences(sample).includes("agent-autoloop"), false);
  });

  it("truncates the list preview without turning it into a status word", () => {
    const proposal = "甲".repeat(120);
    const preview = runResultPreview({ finalText: proposal });
    assert.ok(preview);
    assert.equal(preview.length, 80);
    assert.equal(preview.endsWith("…"), true);
    assert.equal(preview.includes("done"), false);
  });
});
