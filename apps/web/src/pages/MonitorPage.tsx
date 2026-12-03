import { useEffect, useMemo, useState } from "react";
import { Send, X } from "lucide-react";
import { api, ApiError } from "../api";
import { RelativeTime } from "../components/LiveTime";
import { useHub } from "../context";
import { formatDateTime, statusLabel, toMillis } from "../format";
import { useLiveLabel } from "../hooks/useLiveLabel";
import { presentRunResult, runResultPreview } from "../runResult";
import { isActiveRunStatus, isAwaitingAnswer, type Card, type PostEventBody, type RunRecord } from "../types";
import { ConfirmDialog, Empty, Field, Modal, StatusChip } from "../components/ui";

export function MonitorPage() {
  const { state, toast, refresh, setPage, openCard, focusRunId, clearFocusRun } = useHub();
  const runs = state?.runs ?? [];
  const cards = state?.cards ?? [];
  const workers = state?.workers ?? [];
  const rules = state?.rules ?? [];
  const [ruleFilter, setRuleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = selectedId ? (runs.find((run) => run.id === selectedId) ?? null) : null;
  const [eventOpen, setEventOpen] = useState(false);
  const [advancedEvent, setAdvancedEvent] = useState(false);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [pendingCancel, setPendingCancel] = useState<RunRecord | null>(null);

  useEffect(() => {
    if (!focusRunId) return;
    setSelectedId(focusRunId);
    clearFocusRun();
  }, [focusRunId, clearFocusRun]);

  const waitingCards = new Map(
    cards.filter(isAwaitingAnswer).map((card) => [card.runId, card]),
  );
  const runStatus = (run: RunRecord) => waitingCards.has(run.id) ? "awaiting_answer" : run.status;
  const statuses = Array.from(new Set(runs.map(runStatus))).sort();
  const ruleNames = useMemo(() => Array.from(new Set(runs.map((run) => run.ruleName).filter(Boolean))).sort(), [runs]);
  const activeStatus = statuses.includes(statusFilter) ? statusFilter : "";
  useEffect(() => {
    if (activeStatus !== statusFilter) setStatusFilter(activeStatus);
  }, [activeStatus, statusFilter]);

  const filtered = runs.filter((run) => {
    if (ruleFilter && run.ruleName !== ruleFilter) return false;
    if (activeStatus && runStatus(run) !== activeStatus) return false;
    return true;
  });

  const latest = useMemo(() => {
    if (runs.length === 0) return null;
    return [...runs].sort((a, b) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0))[0];
  }, [runs]);

  const latestQuestion = latest && waitingCards.get(latest.id);

  const cancel = async (run: RunRecord) => {
    setCancelling(run.id);
    setPendingCancel(null);
    try {
      await api.cancelRun(run.id);
      toast({ kind: "ok", title: "已停止这次运行", detail: run.ruleName || run.id });
      await refresh();
    } catch (error) {
      toast({ kind: "error", title: "停止失败", detail: error instanceof ApiError ? error.message : "未知错误" });
    } finally {
      setCancelling(null);
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>实时监控</h2>
          <p>看每次运行写出的结果。</p>
        </div>
        <div className="page-header-actions">
          {runs.length === 0 ? (
            <button className="btn primary" type="button" onClick={() => setPage("rules")}>
              写第一条规则
            </button>
          ) : null}
          <button className="btn" type="button" onClick={() => setEventOpen(true)}>
            <Send size={15} strokeWidth={1.75} />
            发送测试事件
          </button>
        </div>
      </div>

      <section className="panel lead-run">
        {latest ? (
          <>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <h3 style={{ margin: 0 }}>
                {latest.ruleName || "未命名规则"} · {statusLabel(runStatus(latest))}
              </h3>
              <div className="page-header-actions">
                {latestQuestion ? (
                  <button className="btn sm primary" type="button" onClick={() => openCard(latestQuestion.id)}>
                    去答复
                  </button>
                ) : null}
                <button className="btn sm" type="button" onClick={() => setSelectedId(latest.id)}>
                  打开这次运行
                </button>
              </div>
            </div>
            <p className="lead-body">{runLeadText(latest)}</p>
          </>
        ) : (
          <>
            <h3 style={{ margin: 0 }}>还没有运行</h3>
            <p className="lead-body">写一条规则，让它在这台机器上自己跑。结果会出现在这里。</p>
          </>
        )}
      </section>

      <div className="grid-2">
        <section className="panel">
          <div className="toolbar">
            <h3>运行</h3>
            <select value={ruleFilter} onChange={(event) => setRuleFilter(event.target.value)}>
              <option value="">全部规则</option>
              {ruleNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          {statuses.length > 0 ? (
            <div className="tabs" style={{ marginBottom: 14 }}>
              <button className={`tab${activeStatus === "" ? " active" : ""}`} onClick={() => setStatusFilter("")} type="button">
                全部
              </button>
              {statuses.map((status) => (
                <button
                  key={status}
                  className={`tab${activeStatus === status ? " active" : ""}`}
                  onClick={() => setStatusFilter(status)}
                  type="button"
                >
                  {statusLabel(status)}
                </button>
              ))}
            </div>
          ) : null}
          {filtered.length === 0 ? (
            <Empty>{runs.length === 0
              ? "还没有运行。写一条规则，或用右上角的「发送测试事件」试一次。"
              : "当前筛选下没有符合条件的运行。"}</Empty>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>结果</th>
                    <th>规则</th>
                    <th>状态</th>
                    <th>车道</th>
                    <th>时长 / Token</th>
                    <th>时间</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((run) => {
                    const usage = usageLabel(run.usage);
                    const lead = runLeadText(run);
                    const question = waitingCards.get(run.id);
                    return (
                      <tr key={run.id}>
                        <td>
                          <button className="result-link" type="button" onClick={() => setSelectedId(run.id)}>
                            <div className="result-lead" title={lead}>
                              {lead}
                            </div>
                            <div className="mono dim truncate" title={run.id}>
                              {run.id}
                            </div>
                          </button>
                        </td>
                        <td>{run.ruleName || "—"}</td>
                        <td>
                          <StatusChip status={runStatus(run)} />
                        </td>
                        <td className="muted">{run.lane || "—"}</td>
                        <td>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <RunDurationView run={run} />
                            {usage ? <span className="usage-pill">{usage}</span> : null}
                          </div>
                        </td>
                        <td className="muted">
                          <RelativeTime ts={run.updatedAt ?? run.startedAt ?? run.createdAt} />
                        </td>
                        <td>
                          {question ? (
                            <button className="btn sm" type="button" style={{ whiteSpace: "nowrap" }} onClick={() => openCard(question.id)}>
                              去答复
                            </button>
                          ) : isActiveRunStatus(run.status) ? (
                            <button
                              className="btn sm danger"
                              disabled={cancelling === run.id}
                              onClick={() => setPendingCancel(run)}
                            >
                              {cancelling === run.id ? "停止中…" : "停止"}
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <h3>Worker</h3>
          {workers.length === 0 ? (
            <Empty>
              还没有 Worker 心跳。
              <button className="btn sm" type="button" style={{ marginLeft: 8 }} onClick={() => openWorkerSettings(setPage)}>
                打开 Worker 设置
              </button>
            </Empty>
          ) : (
            <div className="worker-list">
              {workers.map((worker) => {
                const online = worker.connected !== false && worker.online !== false;
                const finished = new Set(runs.filter((run) => !isActiveRunStatus(run.status)).map((run) => run.id));
                const busy = worker.running.filter((id) => !finished.has(id));
                return (
                  <div className="worker-item" key={worker.name}>
                    <div>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <span className={`dot ${online ? "ok" : "danger"}`} />
                        <strong>{worker.name}</strong>
                      </div>
                      <div className="dim" style={{ marginTop: 4 }}>
                        {typeof worker.capacity === "number" ? `容量 ${worker.capacity}` : "容量 —"}
                        {` · 占用 ${busy.length}`}
                        {worker.lastSeenAt ? (
                          <>
                            {" "}
                            · <RelativeTime ts={worker.lastSeenAt} />
                          </>
                        ) : (
                          ""
                        )}
                      </div>
                      {busy.length > 0 ? (
                        <div className="mono dim" style={{ marginTop: 4 }}>
                          {busy.join(", ")}
                        </div>
                      ) : null}
                    </div>
                    <div style={{ display: "grid", justifyItems: "end", gap: 6 }}>
                      <strong>{online ? (busy.length > 0 ? `正在跑 ${busy.length} 条` : "在线") : "离线"}</strong>
                      <button className="btn sm" type="button" onClick={() => openWorkerSettings(setPage)}>
                        打开 Worker 设置
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {rules.length > 0 ? (
            <p className="dim" style={{ marginTop: 14, marginBottom: 0 }}>
              已加载 {rules.length} 条规则，{rules.filter((rule) => rule.enabled && !rule.paused).length} 条处于可调度状态。
            </p>
          ) : null}
        </section>
      </div>

      {selected ? (
        <Modal title={`${selected.ruleName || "未命名规则"} · ${statusLabel(runStatus(selected))}`} onClose={() => setSelectedId(null)} drawer>
          <RunResult
            run={selected}
            cards={cards}
            onOpenCard={(id) => {
              setSelectedId(null);
              openCard(id);
            }}
          />
          <details>
            <summary>详细记录</summary>
          <dl className="kv">
            <dt>规则</dt>
            <dd>{selected.ruleName || "—"}</dd>
            <dt>执行状态</dt>
            <dd>
              <StatusChip status={selected.status} />
              {selected.outcome ? ` · 结果 ${statusLabel(selected.outcome)}` : ""}
            </dd>
            <dt>Lane</dt>
            <dd>{selected.lane || "—"}</dd>
            <dt>Session</dt>
            <dd className="mono">{selected.sessionId || "—"}</dd>
            <dt>Worker</dt>
            <dd>{selected.worker || "—"}</dd>
            <dt>Attempt / Hops</dt>
            <dd>
              {selected.attempt ?? "—"} / {selected.hops ?? "—"}
            </dd>
            <dt>时长</dt>
            <dd>
              <RunDurationView run={selected} plain />
            </dd>
            <dt>事件</dt>
            <dd className="mono">{selected.eventIds && selected.eventIds.length > 0 ? selected.eventIds.join(", ") : "—"}</dd>
            <dt>创建</dt>
            <dd>{formatDateTime(selected.createdAt)}</dd>
            <dt>领取</dt>
            <dd>{formatDateTime(selected.claimedAt)}</dd>
            <dt>开始</dt>
            <dd>{formatDateTime(selected.startedAt)}</dd>
            <dt>更新</dt>
            <dd>{formatDateTime(selected.updatedAt)}</dd>
            <dt>结束</dt>
            <dd>{formatDateTime(selected.finishedAt)}</dd>
            <dt>错误</dt>
            <dd>{selected.error || "—"}</dd>
            <dt>Usage</dt>
            <dd className="mono">
              {selected.usage && Object.keys(selected.usage).length > 0
                ? Object.entries(selected.usage)
                    .map(([key, value]) => `${key}: ${value}`)
                    .join(" · ")
                : "—"}
            </dd>
          </dl>
          </details>
          {isActiveRunStatus(selected.status) ? (
            <div className="toolbar" style={{ marginTop: 16, marginBottom: 0 }}>
              <button
                className="btn danger"
                disabled={cancelling === selected.id}
                onClick={() => setPendingCancel(selected)}
              >
                停止这次运行
              </button>
            </div>
          ) : null}
        </Modal>
      ) : null}

      {eventOpen ? (
        <EventModal advanced={advancedEvent} onToggleAdvanced={() => setAdvancedEvent((open) => !open)} onClose={() => setEventOpen(false)} />
      ) : null}
      {pendingCancel ? (
        <ConfirmDialog
          title="停止这次运行"
          body={`停止正在执行的「${pendingCancel.ruleName || pendingCancel.id}」？`}
          confirmLabel="停止"
          onClose={() => setPendingCancel(null)}
          onConfirm={() => void cancel(pendingCancel)}
        />
      ) : null}
    </div>
  );
}

function openWorkerSettings(setPage: (page: "agents") => void) {
  setPage("agents");
  window.setTimeout(() => document.getElementById("worker")?.scrollIntoView({ block: "start" }), 50);
}

function runLeadText(run: RunRecord): string {
  if (isActiveRunStatus(run.status)) return "还在跑，完成后正文会出现在这里。";
  const preview = runResultPreview(run);
  if (preview) return preview;
  if (run.error) return run.error;
  if (run.status === "failed" || run.outcome === "failed") return "这次运行失败了。打开详情看下一步。";
  if (run.status === "cancelled" || run.status === "canceled" || run.outcome === "cancelled" || run.outcome === "canceled") {
    return "这次运行已停止，没有留下正文。";
  }
  return "这次运行没有留下正文。";
}

function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const total = Math.round(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`;
  return `${seconds}s`;
}

function runDuration(run: RunRecord, now: number): string | null {
  const start = toMillis(run.startedAt ?? run.claimedAt ?? run.createdAt);
  if (start === null) return null;
  const end = toMillis(run.finishedAt) ?? (isActiveRunStatus(run.status) ? now : toMillis(run.updatedAt));
  if (end === null) return null;
  const text = formatDurationMs(end - start);
  return text === "—" ? null : text;
}

function isLiveRunDuration(run: RunRecord): boolean {
  if (!isActiveRunStatus(run.status) || toMillis(run.finishedAt) !== null) return false;
  return toMillis(run.startedAt ?? run.claimedAt ?? run.createdAt) !== null;
}

function RunDurationView({ run, plain = false }: { run: RunRecord; plain?: boolean }) {
  const live = isLiveRunDuration(run);
  const text = useLiveLabel(
    (now) => runDuration(run, now) ?? "—",
    [run.status, run.startedAt, run.claimedAt, run.createdAt, run.finishedAt, run.updatedAt],
    live,
  );
  if (plain) return <>{text}</>;
  if (text === "—") return <span className="dim">—</span>;
  return <span className="duration-pill">{text}</span>;
}

function usageLabel(usage?: Record<string, number>): string | null {
  if (!usage) return null;
  const total = usage.total_tokens ?? usage.totalTokens;
  const input = usage.input_tokens ?? usage.prompt_tokens ?? usage.inputTokens;
  const output = usage.output_tokens ?? usage.completion_tokens ?? usage.outputTokens;
  if (typeof total === "number") return `${total.toLocaleString()} tok`;
  if (typeof input === "number" || typeof output === "number") {
    return `${input ?? "—"} / ${output ?? "—"} tok`;
  }
  const entries = Object.entries(usage);
  if (entries.length === 0) return null;
  return entries.map(([key, value]) => `${key} ${value}`).join(" · ");
}

function RunResult({
  run,
  cards,
  onOpenCard,
}: {
  run: RunRecord;
  cards: Card[];
  onOpenCard: (id: string) => void;
}) {
  const presented = presentRunResult(run);
  const linked = cards.filter(
    (card) => card.runId === run.id && (card.kind === "ask" || card.kind === "notice"),
  );
  const fallback = [presented.ask, presented.notice].filter((card): card is NonNullable<typeof card> => Boolean(card));
  const showCards = linked.length > 0;
  const showFallback = !showCards && fallback.length > 0;
  const hasOutput = Boolean(presented.output);
  return (
    <section className="result-block">
      <h4>结果</h4>
      {showCards
        ? linked.map((card) => (
            <div className="result-card" key={card.id}>
              <div className="result-card-kicker">
                {card.kind === "ask" ? "提问" : "通知"} · {card.id}
              </div>
              {card.title ? <strong>{card.title}</strong> : null}
              {card.body ? <p className="result-card-body">{card.body}</p> : null}
              <div>
                <button className="btn sm" type="button" onClick={() => onOpenCard(card.id)}>
                  {isAwaitingAnswer(card) ? "去答复" : "在卡片页查看"}
                </button>
              </div>
            </div>
          ))
        : null}
      {showFallback
        ? fallback.map((card) => (
            <div className="result-card" key={card.kind}>
              <div className="result-card-kicker">{card.kind === "ask" ? "提问" : "通知"}</div>
              {card.title ? <strong>{card.title}</strong> : null}
              {card.body ? <p className="result-card-body">{card.body}</p> : null}
            </div>
          ))
        : null}
      {hasOutput ? <pre className="result-output">{presented.output}</pre> : null}
      {isActiveRunStatus(run.status) && !hasOutput && !showCards && !showFallback ? (
        <p className="dim" style={{ margin: 0 }}>
          还在跑，完成后正文会出现在这里。
        </p>
      ) : null}
      {!isActiveRunStatus(run.status) && (run.status === "failed" || run.outcome === "failed") ? (
        <p style={{ margin: "8px 0 0" }}>
          {run.error ? `失败：${run.error}。` : "这次运行失败了。"}
          到「Agent 与参数」确认执行器已启用、工作目录存在，并且 Worker 在线。
        </p>
      ) : null}
      {!isActiveRunStatus(run.status) && run.status !== "failed" && run.outcome !== "failed" && run.status !== "cancelled" && run.status !== "canceled" && run.outcome !== "cancelled" && run.outcome !== "canceled" && !hasOutput && !showCards && !showFallback ? (
        <p className="dim" style={{ margin: 0 }}>
          这次运行没有留下正文。任务说明里要有一行 agent-autoloop，结果才会回到这里。
        </p>
      ) : null}
      {(run.status === "cancelled" || run.status === "canceled" || run.outcome === "cancelled" || run.outcome === "canceled") && !hasOutput && !showCards && !showFallback ? (
        <p className="dim" style={{ margin: 0 }}>
          这次运行已停止，没有留下正文。
        </p>
      ) : null}
    </section>
  );
}

function EventModal({
  advanced,
  onToggleAdvanced,
  onClose,
}: {
  advanced: boolean;
  onToggleAdvanced: () => void;
  onClose: () => void;
}) {
  const { toast, refresh } = useHub();
  const [type, setType] = useState("test.ping");
  const [source, setSource] = useState("web");
  const [content, setContent] = useState("hello from AutoLoop Studio");
  const [lane, setLane] = useState("");
  const [dedupeKey, setDedupeKey] = useState("");
  const [hops, setHops] = useState("");
  const [payloadText, setPayloadText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    let payload: unknown = undefined;
    if (advanced && payloadText.trim()) {
      try {
        payload = JSON.parse(payloadText) as unknown;
      } catch {
        toast({ kind: "error", title: "内容不是合法 JSON" });
        return;
      }
    } else if (content.trim()) {
      payload = { message: content.trim() };
    }
    const hopsNum = hops.trim() ? Number(hops) : undefined;
    if (advanced && hops.trim() && (!Number.isFinite(hopsNum) || (hopsNum ?? 0) < 0)) {
      toast({ kind: "error", title: "跳数必须是非负数字" });
      return;
    }
    const body: PostEventBody = {
      type: type.trim(),
      source: source.trim(),
    };
    if (advanced && lane.trim()) body.lane = lane.trim();
    if (payload !== undefined) body.payload = payload;
    if (advanced && dedupeKey.trim()) body.dedupeKey = dedupeKey.trim();
    if (advanced && typeof hopsNum === "number") body.hops = hopsNum;
    if (!body.type || !body.source) {
      toast({ kind: "error", title: "请填写事件类型和来源" });
      return;
    }
    setSubmitting(true);
    try {
      const result = await api.postEvent(body);
      const bits = [
        result.eventId ? `eventId=${result.eventId}` : null,
        result.runId ? `runId=${result.runId}` : null,
        `queued=${result.queued ? "是" : "否"}`,
        result.circuitBroken ? "circuitBroken=true" : null,
      ].filter(Boolean);
      toast({ kind: "ok", title: "测试事件已发送", detail: bits.join(" · ") });
      await refresh();
      onClose();
    } catch (error) {
      toast({ kind: "error", title: "发送失败", detail: error instanceof ApiError ? error.message : "未知错误" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal title="发送测试事件" onClose={onClose}>
      <div className="form-grid">
        <Field label="事件类型">
          <input value={type} onChange={(event) => setType(event.target.value)} />
        </Field>
        <Field label="来源">
          <input value={source} onChange={(event) => setSource(event.target.value)} />
        </Field>
        <Field label="内容" className="span-2">
          <textarea style={{ minHeight: 96 }} value={content} onChange={(event) => setContent(event.target.value)} />
        </Field>
      </div>
      <button className="btn sm" type="button" onClick={onToggleAdvanced}>
        {advanced ? "收起高级" : "高级"}
      </button>
      {advanced ? (
        <div className="form-grid" style={{ marginTop: 12 }}>
          <Field label="车道（可选）">
            <input value={lane} onChange={(event) => setLane(event.target.value)} />
          </Field>
          <Field label="去重键（可选）">
            <input value={dedupeKey} onChange={(event) => setDedupeKey(event.target.value)} />
          </Field>
          <Field label="跳数（可选）">
            <input type="number" min={0} value={hops} onChange={(event) => setHops(event.target.value)} />
          </Field>
          <Field label="JSON 内容（填写后覆盖上面的内容）" className="span-2">
            <textarea className="json-view" style={{ minHeight: 120 }} value={payloadText} onChange={(event) => setPayloadText(event.target.value)} />
          </Field>
        </div>
      ) : null}
      <div className="toolbar" style={{ justifyContent: "flex-end", marginBottom: 0 }}>
        <button className="btn ghost" onClick={onClose}>
          <X size={14} />
          取消
        </button>
        <button className="btn primary" disabled={submitting} onClick={() => void submit()}>
          发送
        </button>
      </div>
    </Modal>
  );
}
