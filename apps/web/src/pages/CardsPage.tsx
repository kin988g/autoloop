import { useEffect, useRef, useState, type Ref } from "react";
import { api, ApiError } from "../api";
import { useHub, type ToastItem } from "../context";
import { RelativeTime } from "../components/LiveTime";
import { formatDateTime } from "../format";
import { isAwaitingAnswer, type Card, type CardStatus } from "../types";
import { Empty, Field, StatusChip } from "../components/ui";

type CardView = "waiting" | "notices" | "all";
const VIEWS: { id: CardView; label: string }[] = [
  { id: "waiting", label: "待答复" },
  { id: "notices", label: "通知" },
  { id: "all", label: "全部卡片" },
];
const STATUSES: { id: CardStatus | ""; label: string }[] = [
  { id: "", label: "全部状态" },
  { id: "open", label: "待处理" },
  { id: "decided", label: "已决策" },
  { id: "done", label: "已完成" },
  { id: "closed", label: "已关闭" },
];

export function CardsPage() {
  const { state, toast, refresh, page, setPage, focusCardId, openCard } = useHub();
  const [view, setView] = useState<CardView>("waiting");
  const [status, setStatus] = useState<CardStatus | "">("");
  const viewRevision = useRef(0);
  const cards = state?.cards ?? [];
  const waiting = cards.filter(isAwaitingAnswer);
  const notices = cards.filter((card) => card.kind === "notice");
  const focusedCard = cards.find((card) => card.id === focusCardId);
  const activeView = focusedCard
    ? isAwaitingAnswer(focusedCard) ? "waiting" : focusedCard.kind === "notice" ? "notices" : "all"
    : view;
  const activeStatus = focusedCard?.status ?? status;
  const visibleCards = activeView === "waiting" ? waiting : activeView === "notices" ? notices : [
    ...waiting,
    ...cards.filter((card) => !isAwaitingAnswer(card)),
  ].filter((card) => !activeStatus || card.status === activeStatus);
  const resumedRuns = new Map(state?.runs.flatMap((run) => run.answeredCardId ? [[run.answeredCardId, run.id] as const] : []));
  const focusedCardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    viewRevision.current++;
  }, [page, focusCardId]);

  useEffect(() => {
    if (page !== "cards" || !focusCardId || !focusedCardRef.current) return;
    focusedCardRef.current.focus({ preventScroll: true });
    focusedCardRef.current.scrollIntoView({ block: "start" });
  }, [page, focusCardId, focusedCard?.status]);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>网页拍板卡片</h2>
          <p>回答 Agent 的提问，或查看运行通知。</p>
        </div>
      </div>

      <div className="toolbar card-filters">
        <div className="tabs" role="group" aria-label="卡片分类">
          {VIEWS.map((item) => (
            <button
              key={item.id}
              className={`tab${activeView === item.id ? " active" : ""}`}
              aria-pressed={activeView === item.id}
              onClick={() => {
                viewRevision.current++;
                setView(item.id);
                setStatus("");
                if (focusCardId) setPage("cards");
              }}
              type="button"
            >
              {item.label}
              {item.id === "waiting" ? <span className={`badge${waiting.length ? " warn" : ""}`}>{waiting.length}</span> : null}
            </button>
          ))}
        </div>
        {activeView === "all" ? (
          <select
            aria-label="卡片状态"
            value={activeStatus}
            onChange={(event) => {
              viewRevision.current++;
              setView("all");
              setStatus(event.target.value as CardStatus | "");
              if (focusCardId) setPage("cards");
            }}
          >
            {STATUSES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        ) : null}
      </div>
      {focusCardId && state && !focusedCard ? <Empty>找不到指定的卡片。</Empty> : null}
      {visibleCards.length === 0 ? (
        <Empty>{activeView === "waiting" ? "暂无需要你答复的提问。" : activeView === "notices" ? "暂无运行通知。" : "当前筛选下没有卡片。"}</Empty>
      ) : (
        <div className="card-grid">
          {visibleCards.map((card) => (
            <CardPanel
              key={card.id}
              card={card}
              resumedRunId={resumedRuns.get(card.id)}
              focusRef={card.id === focusCardId ? focusedCardRef : undefined}
              captureAnswerNavigation={() => {
                const revision = viewRevision.current;
                const hash = window.location.hash;
                return () => {
                  if (viewRevision.current !== revision || window.location.hash !== hash) return false;
                  openCard(card.id);
                  return true;
                };
              }}
              onChanged={refresh}
              onToast={toast}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CardPanel({
  card,
  resumedRunId,
  focusRef,
  captureAnswerNavigation,
  onChanged,
  onToast,
}: {
  card: Card;
  resumedRunId?: string;
  focusRef?: Ref<HTMLElement>;
  captureAnswerNavigation: () => () => boolean;
  onChanged: () => Promise<void>;
  onToast: (item: Omit<ToastItem, "id">) => void;
}) {
  const { openRun, openCard } = useHub();
  const [choice, setChoice] = useState(card.answer?.choice ?? "");
  const [text, setText] = useState(card.answer?.text ?? "");
  const [responder, setResponder] = useState("");
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const canAnswer = isAwaitingAnswer(card);
  const unansweredAsk = card.kind === "ask" && card.status === "open" && !card.answer;
  const canClose = (card.status === "open" || card.status === "decided") && !unansweredAsk;

  const submitAnswer = async () => {
    if (!choice && !text.trim()) {
      onToast({ kind: "error", title: "请选择一个选项或填写回复" });
      return;
    }
    setBusy(true);
    const followAnswer = captureAnswerNavigation();
    try {
      const result = await api.answerCard(card.id, {
        choice: choice || undefined,
        text: text.trim() || undefined,
        responder: responder.trim() || undefined,
      });
      const followed = followAnswer();
      onToast({
        kind: "ok",
        title: "已提交答复",
        detail: result.resumedRunId ? "已安排续跑" : "这次答复未创建续跑",
        action: followed ? undefined : { label: "查看答复", onClick: () => openCard(card.id) },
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
    <article className={`card approval-card ${card.kind}`} ref={focusRef} tabIndex={-1} aria-label={card.title}>
      <header>
        <div>
          <h3>{card.title}</h3>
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
                  aria-pressed={choice === option}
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
          <details className="answer-details">
            <summary>添加答复人（可选）</summary>
            <Field label="答复人">
              <input type="text" value={responder} onChange={(event) => setResponder(event.target.value)} placeholder="你的名字" />
            </Field>
          </details>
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
          {resumedRunId ? (
            <button className="btn sm" type="button" style={{ marginTop: 8 }} onClick={() => openRun(resumedRunId)}>
              查看续跑结果
            </button>
          ) : null}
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
