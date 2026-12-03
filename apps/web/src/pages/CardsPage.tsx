import { useMemo, useState, type ReactNode } from "react";
import { Bell, CheckCircle2, CircleDot, Inbox } from "lucide-react";
import { api, ApiError } from "../api";
import { useHub, type ToastItem } from "../context";
import { RelativeTime } from "../components/LiveTime";
import { formatDateTime } from "../format";
import type { Card, CardStatus } from "../types";
import { Empty, Field, StatusChip } from "../components/ui";

const TABS: Array<{ id: CardStatus | "all"; label: string }> = [
  { id: "open", label: "待处理" },
  { id: "decided", label: "已决策" },
  { id: "done", label: "已完成" },
  { id: "closed", label: "已关闭" },
  { id: "all", label: "全部" },
];

export function CardsPage() {
  const { state, toast, refresh } = useHub();
  const [tab, setTab] = useState<CardStatus | "all">("open");
  const cards = state?.cards ?? [];
  const filtered = useMemo(
    () => (tab === "all" ? cards : cards.filter((card) => card.status === tab)),
    [cards, tab],
  );
  const counts = useMemo(() => {
    const result: Record<string, number> = { all: cards.length };
    for (const card of cards) result[card.status] = (result[card.status] ?? 0) + 1;
    return result;
  }, [cards]);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>网页拍板卡片</h2>
          <p>回答 Agent 的提问，或看一条通知。</p>
        </div>
      </div>

      <div className="kpi-grid">
        <Kpi label="待处理" value={counts.open ?? 0} hint="open" tone="warn" icon={<Inbox size={15} strokeWidth={1.75} />} />
        <Kpi label="已决策" value={counts.decided ?? 0} hint="decided" tone="accent" icon={<CircleDot size={15} strokeWidth={1.75} />} />
        <Kpi label="已完成" value={counts.done ?? 0} hint="done" tone="ok" icon={<CheckCircle2 size={15} strokeWidth={1.75} />} />
        <Kpi label="已关闭" value={counts.closed ?? 0} hint="closed" tone="neutral" icon={<Bell size={15} strokeWidth={1.75} />} />
      </div>

      <div className="tabs">
        {TABS.map((item) => (
          <button key={item.id} className={`tab${tab === item.id ? " active" : ""}`} onClick={() => setTab(item.id)}>
            {item.label}
            <span className={`badge ${item.id === "open" && (counts.open ?? 0) > 0 ? "warn" : ""}`}>
              {counts[item.id] ?? 0}
            </span>
          </button>
        ))}
      </div>
      {filtered.length === 0 ? (
        <Empty>当前筛选下没有卡片。</Empty>
      ) : (
        <div className="card-grid">
          {filtered.map((card) => (
            <CardPanel key={card.id} card={card} onChanged={refresh} onToast={toast} />
          ))}
        </div>
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  tone,
  icon,
}: {
  label: string;
  value: number;
  hint: string;
  tone: "accent" | "ok" | "warn" | "neutral";
  icon: ReactNode;
}) {
  return (
    <div className="kpi">
      <div className="kpi-top">
        <div className="label">{label}</div>
        <span className={`kpi-icon ${tone}`}>{icon}</span>
      </div>
      <div className="value">{value}</div>
      <div className="hint">{hint}</div>
    </div>
  );
}

function CardPanel({
  card,
  onChanged,
  onToast,
}: {
  card: Card;
  onChanged: () => Promise<void>;
  onToast: (item: Omit<ToastItem, "id">) => void;
}) {
  const { openRun } = useHub();
  const [choice, setChoice] = useState(card.answer?.choice ?? "");
  const [text, setText] = useState(card.answer?.text ?? "");
  const [responder, setResponder] = useState("");
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const canAnswer = card.kind === "ask" && card.status === "open";
  const unansweredAsk = card.kind === "ask" && card.status === "open" && !card.answer;
  const canClose = (card.status === "open" || card.status === "decided") && !unansweredAsk;

  const submitAnswer = async () => {
    if (!choice && !text.trim()) {
      onToast({ kind: "error", title: "请选择一个选项或填写回复" });
      return;
    }
    setBusy(true);
    try {
      const result = await api.answerCard(card.id, {
        choice: choice || undefined,
        text: text.trim() || undefined,
        responder: responder.trim() || undefined,
      });
      onToast({
        kind: "ok",
        title: "已提交答复",
        detail: result.resumedRunId ? `已恢复运行 resumedRunId=${result.resumedRunId}` : "等待 Hub 调度后续 Run",
      });
      await onChanged();
    } catch (error) {
      onToast({ kind: "error", title: "答复失败", detail: error instanceof ApiError ? error.message : "未知错误" });
    } finally {
      setBusy(false);
    }
  };

  const submitResolve = async () => {
    setBusy(true);
    try {
      await api.resolveCard(card.id, summary.trim() || undefined);
      onToast({ kind: "ok", title: "卡片已关闭", detail: card.title || card.id });
      await onChanged();
    } catch (error) {
      onToast({ kind: "error", title: "关闭失败", detail: error instanceof ApiError ? error.message : "未知错误" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className={`card approval-card ${card.kind}`}>
      <header>
        <div>
          <h4>{card.title}</h4>
          <div className="dim" style={{ marginTop: 4 }}>
            {card.ruleName || "未命名规则"} · {card.lane || "default"} · <RelativeTime ts={card.createdAt} />
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <StatusChip status={card.kind} />
          <StatusChip status={card.status} />
        </div>
      </header>
      {card.body ? <div className="body">{card.body}</div> : null}
      <div className="mono dim">
        {card.id}
        {card.runId ? (
          <button className="btn sm" type="button" style={{ marginLeft: 8 }} onClick={() => openRun(card.runId as string)}>
            查看这次运行
          </button>
        ) : null}
      </div>

      {canAnswer ? (
        <>
          {card.options && card.options.length > 0 ? (
            <div className="option-row">
              {card.options.map((option) => (
                <button
                  key={option}
                  className={`option-btn${choice === option ? " selected" : ""}`}
                  onClick={() => setChoice(option)}
                  type="button"
                >
                  {option}
                </button>
              ))}
            </div>
          ) : null}
          <Field label="补充说明">
            <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="可选补充说明" />
          </Field>
          <Field label="答复人（可选）">
            <input value={responder} onChange={(event) => setResponder(event.target.value)} placeholder="你的名字" />
          </Field>
          <button className="btn primary" disabled={busy} onClick={() => void submitAnswer()}>
            提交答复
          </button>
        </>
      ) : null}

      {card.answer && (card.status === "decided" || card.status === "done" || card.status === "closed") ? (
        <div className="worker-item" style={{ display: "block" }}>
          <strong>已记录的答复</strong>
          <div className="muted" style={{ marginTop: 6 }}>
            {card.answer.choice ? <div>选项：{card.answer.choice}</div> : null}
            {card.answer.text ? <div>回复：{card.answer.text}</div> : null}
            <div>
              {card.answer.responder ? `${card.answer.responder} · ` : ""}
              {formatDateTime(card.answer.answeredAt)}
            </div>
          </div>
        </div>
      ) : null}

      {canClose ? (
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
          <Field label="关闭说明（可选）" className="span-2">
            <input value={summary} onChange={(event) => setSummary(event.target.value)} placeholder="一句话说明" />
          </Field>
          <button className="btn" disabled={busy} onClick={() => void submitResolve()} style={{ marginBottom: 12 }}>
            关闭卡片
          </button>
        </div>
      ) : null}
    </article>
  );
}
