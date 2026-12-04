import { useEffect, useRef, useState } from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { isValidTimeZone, parseCron } from "../../../../packages/protocol/cron";
import { api, ApiError } from "../api";
import { useHub } from "../context";
import { accessLabel, adapterLabel, triggerLabel } from "../format";
import {
  AGENT_ACCESS,
  AGENT_ADAPTERS,
  CHANNEL_PRESETS,
  CRON_PRESETS,
  cloneRules,
  emptyRule,
  isActiveRunStatus,
  type AppConfig,
  type Rule,
  type TriggerType,
} from "../types";
import { RuleAssistant } from "../components/RuleAssistant";
import { CronScheduleFields } from "../components/CronScheduleFields";
import { ConfirmDialog, Empty, Field, HelpTip, SaveBar, StatusChip, Toggle } from "../components/ui";
import { ruleChannelHelp, ruleHelp, triggerOverview } from "../fieldHelp";

interface RuleDraft {
  id: number;
  rule: Rule;
  savedName?: string;
}

type RuleField = "name" | "trigger" | "cron" | "timezone" | "source" | "eventType" | "adapter" | "cwd" | "prompt" | "command" | "timeout";
type RuleIssue = { field: RuleField; message: string };

function validateRuleFields(rule: Rule, names: ReadonlySet<string>, config: AppConfig): RuleIssue | undefined {
  const name = rule.name.trim();
  if (!name) return { field: "name", message: "请输入规则名称。" };
  if (names.has(name)) return { field: "name", message: "名称与其他规则冲突。" };
  const trigger = rule.trigger;
  if (!trigger?.type) return { field: "trigger", message: "请选择触发方式。" };
  if (trigger.type === "cron" && (!trigger.cron || !parseCron(trigger.cron))) {
    return { field: "cron", message: "请填写有效时间，例如 09:00。" };
  }
  if (trigger.type === "cron" && trigger.timezone && !isValidTimeZone(trigger.timezone)) {
    return { field: "timezone", message: "请输入有效的时区，例如 Asia/Shanghai。" };
  }
  if (trigger.type === "webhook" && !trigger.source?.trim()) {
    return { field: "source", message: "请输入 Webhook 来源。" };
  }
  if (trigger.type === "event" && !trigger.eventType?.trim()) {
    return { field: "eventType", message: "请输入事件类型。" };
  }
  const agent = rule.agent;
  if (!agent?.adapter) return { field: "adapter", message: "请选择执行器。" };
  if (!config.agents[agent.adapter]?.enabled) {
    return { field: "adapter", message: `先启用「${adapterLabel(agent.adapter)}」再保存。` };
  }
  if (!agent.cwd?.trim()) return { field: "cwd", message: "请输入工作目录。" };
  if (!agent.prompt?.trim()) return { field: "prompt", message: "请输入任务说明。" };
  if (agent.adapter === "command" && !agent.command?.[0]?.trim()) {
    return { field: "command", message: "请先填写可执行文件。" };
  }
  if (agent.timeoutMinutes !== undefined && (!Number.isFinite(agent.timeoutMinutes) || agent.timeoutMinutes <= 0)) {
    return { field: "timeout", message: "超时必须大于 0 分钟。" };
  }
}

function firstRuleIssue(rules: Rule[], config: AppConfig) {
  const names = new Set<string>();
  for (const [index, rule] of rules.entries()) {
    const issue = validateRuleFields(rule, names, config);
    if (issue) return { ...issue, index };
    names.add(rule.name.trim());
  }
}

function prepareRuleForSave(rule: Rule): Rule {
  const trigger = { ...rule.trigger };
  if (trigger.type !== "cron") {
    // Keep valid inactive values for switching back, but never send invalid hidden fields.
    if (trigger.cron !== undefined && !parseCron(trigger.cron)) delete trigger.cron;
    if (trigger.timezone !== undefined && !isValidTimeZone(trigger.timezone)) delete trigger.timezone;
  }
  if (trigger.source !== undefined && !trigger.source.trim()) delete trigger.source;
  if (trigger.eventType !== undefined && !trigger.eventType.trim()) delete trigger.eventType;
  return { ...rule, trigger };
}

let nextDraftId = 0;

function createDraft(rule: Rule, savedName?: string): RuleDraft {
  return { id: nextDraftId++, rule, savedName };
}

export function RulesPage() {
  const { rules: serverRules, state, config, toast, refresh, applyStateRules, openRun } = useHub();
  const [drafts, setDrafts] = useState(() => cloneRules(serverRules).map((rule) => createDraft(rule, rule.name)));
  const [selectedId, setSelectedId] = useState<number | null>(() => drafts[0]?.id ?? null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [baseline, setBaseline] = useState(() => JSON.stringify(serverRules));
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const [pendingRunId, setPendingRunId] = useState<number | null>(null);
  const runRequests = useRef(new Set<string>());
  const [submittingRuns, setSubmittingRuns] = useState<ReadonlySet<string>>(() => new Set());
  const [issue, setIssue] = useState<(RuleIssue & { draftId: number }) | null>(null);
  const editorRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!issue || issue.draftId !== selectedId) return;
    const field = editorRef.current?.querySelector<HTMLElement>(`[data-rule-field="${issue.field}"]`);
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center" });
  }, [issue, selectedId]);

  const draftRules = drafts.map(({ rule }) => rule);
  const dirty = JSON.stringify(draftRules) !== baseline;
  const selected = drafts.find(({ id }) => id === selectedId);
  const currentRun = selected && state?.runs.find((run) =>
    run.ruleName === selected.rule.name && (run.lane ?? "default") === "default" && isActiveRunStatus(run.status),
  );
  const submittingRun = selected !== undefined && submittingRuns.has(selected.rule.name);
  const pendingDelete = drafts.find(({ id }) => id === pendingDeleteId);
  const pendingRun = drafts.find(({ id }) => id === pendingRunId);

  const replaceDrafts = (rules: Rule[], fromHub: boolean) => {
    const saved = new Map(drafts.filter((draft) => draft.savedName !== undefined).map((draft) => [draft.savedName, draft]));
    const updated = cloneRules(rules).map((rule) => {
      const name = rule.name.trim();
      const prior = saved.get(name);
      if (fromHub) return prior ? { ...prior, rule } : createDraft(rule, name);
      if (prior) return { ...prior, rule };
      const unsaved = drafts.filter((draft) => draft.savedName === undefined && draft.rule.name.trim() === name);
      return unsaved.length === 1 ? { ...unsaved[0], rule } : createDraft(rule);
    });
    setDrafts(updated);
    setIssue(null);
    if (!updated.some(({ id }) => id === selectedId)) {
      setSelectedId(updated[0]?.id ?? null);
    }
  };

  useEffect(() => {
    const next = JSON.stringify(serverRules);
    if (next !== baseline && !dirty) {
      replaceDrafts(serverRules, true);
      setBaseline(next);
    }
  }, [serverRules, baseline, dirty, drafts, selectedId]);

  useEffect(() => {
    if (!dirty) return;
    const onLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [dirty]);

  const nameClash = selected && selected.rule.name.trim() !== "" && drafts.some(
    ({ id, rule }) => id !== selected.id && rule.name.trim() === selected.rule.name.trim(),
  );
  const visible = drafts.filter(({ rule }) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${rule.name} ${rule.description ?? ""} ${rule.trigger.type}`.toLowerCase().includes(q);
  });

  const setSelected = (updater: (rule: Rule) => Rule) => {
    if (issue?.draftId === selectedId) setIssue(null);
    setDrafts((prev) => prev.map((draft) => (
      draft.id === selectedId ? { ...draft, rule: updater(draft.rule) } : draft
    )));
  };

  const save = async () => {
    const list = draftRules.map(prepareRuleForSave);
    const error = firstRuleIssue(list, config);
    if (error) {
      const draftId = drafts[error.index].id;
      setSelectedId(draftId);
      setQuery("");
      setIssue({ field: error.field, message: error.message, draftId });
      return;
    }
    setIssue(null);
    setSaving(true);
    try {
      const result = await api.putRules(list);
      const saved = result.rules.length > 0 ? result.rules : list;
      const previous = JSON.parse(baseline) as Rule[];
      const removed = previous.filter((rule) => !saved.some((item) => item.name === rule.name)).map((rule) => rule.name);
      const savedDrafts = cloneRules(saved).map((rule, index) => ({
        ...drafts[index], rule, savedName: rule.name,
      }));
      const namesById = new Map(savedDrafts.map((draft) => [draft.id, draft.savedName]));
      setDrafts((current) => current === drafts ? savedDrafts : current.map((draft) => ({
        ...draft, savedName: namesById.get(draft.id),
      })));
      setBaseline(JSON.stringify(saved));
      applyStateRules(saved);
      toast({
        kind: "ok",
        title: "规则已保存",
        detail: removed.length > 0 ? `已去掉 ${removed.join("、")}` : `共 ${saved.length} 条`,
      });
      await refresh();
    } catch (error) {
      toast({ kind: "error", title: "保存失败", detail: error instanceof ApiError ? error.message : "未知错误" });
    } finally {
      setSaving(false);
    }
  };

  const addRule = () => {
    let idx = drafts.length + 1;
    let name = `new-rule-${idx}`;
    const existing = new Set(draftRules.map((rule) => rule.name.trim()));
    while (existing.has(name)) {
      idx += 1;
      name = `new-rule-${idx}`;
    }
    const next = createDraft(emptyRule({ name }));
    setDrafts((prev) => [...prev, next]);
    setQuery("");
    setSelectedId(next.id);
  };

  const duplicate = (rule: Rule) => {
    let idx = 2;
    let name = `${rule.name}-copy`;
    const existing = new Set(draftRules.map((item) => item.name.trim()));
    while (existing.has(name)) {
      name = `${rule.name}-copy-${idx}`;
      idx += 1;
    }
    const copy = createDraft({ ...structuredClone(rule), name });
    setDrafts((prev) => [...prev, copy]);
    setQuery("");
    setSelectedId(copy.id);
  };

  const remove = (id: number) => {
    const next = drafts.filter((draft) => draft.id !== id);
    setDrafts(next);
    if (selectedId === id) setSelectedId(next[0]?.id ?? null);
  };

  const applyJson = () => {
    try {
      const parsed = JSON.parse(jsonText) as unknown;
      const list = Array.isArray(parsed) ? parsed : (parsed as { rules?: unknown }).rules;
      if (!Array.isArray(list)) throw new Error("JSON 需要是 Rule 数组或 { rules: Rule[] }");
      const rules = list.map((item, index) => {
        if (!item || typeof item !== "object") throw new Error(`第 ${index + 1} 条不是对象`);
        return emptyRule(item as Partial<Rule>);
      });
      const error = firstRuleIssue(rules.map(prepareRuleForSave), config);
      if (error) throw new Error(`第 ${error.index + 1} 条规则：${error.message}`);
      replaceDrafts(rules, false);
      setJsonError(null);
    } catch (error) {
      setJsonError(error instanceof Error ? error.message : "JSON 无法解析");
    }
  };

  const openJson = () => {
    setJsonText(JSON.stringify({ rules: draftRules }, null, 2));
    setJsonError(null);
  };

  const resetDrafts = () => {
    replaceDrafts(serverRules, true);
    setBaseline(JSON.stringify(serverRules));
  };

  const requestRun = (id: number, rule: Rule) => {
    if (runRequests.current.has(rule.name)) return;
    if (currentRun) {
      openRun(currentRun.id);
      return;
    }
    if (!dirty && rule.agent.access === "bypassPermissions") {
      setPendingRunId(id);
      return;
    }
    void quickAction("run", rule.name);
  };

  const quickAction = async (kind: "pause" | "resume" | "run", name: string) => {
    if (dirty) {
      toast({ kind: "info", title: "请先保存未提交的规则修改，再执行暂停 / 恢复 / 立即运行" });
      return;
    }
    if (kind === "run") {
      if (runRequests.current.has(name)) return;
      runRequests.current.add(name);
      setSubmittingRuns(new Set(runRequests.current));
    }
    try {
      const result =
        kind === "pause" ? await api.pauseRule(name) : kind === "resume" ? await api.resumeRule(name) : await api.runRule(name);
      const runId = kind === "run" ? result.runId : undefined;
      const title = kind === "pause" ? "已暂停，下一次调度不会再跑"
        : kind === "resume" ? "已继续定时"
        : result.reused ? "已有运行正在排队或执行"
        : runId ? "已提交运行"
        : "未创建运行，请确认规则已启用且未暂停";
      toast({
        kind: kind === "run" && (!runId || result.reused) ? "info" : "ok",
        title,
        detail: name,
        action: runId ? { label: "查看这次运行", onClick: () => openRun(runId) } : undefined,
      });
      await refresh();
    } catch (error) {
      toast({ kind: "error", title: "操作失败", detail: error instanceof ApiError ? error.message : "未知错误" });
    } finally {
      if (kind === "run") {
        runRequests.current.delete(name);
        setSubmittingRuns(new Set(runRequests.current));
      }
    }
  };

  return (
    <div className="page rule-edit-page">
      <div className="page-header">
        <div>
          <h2>规则编辑</h2>
          <p>规定何时跑、交给哪个 Agent、结果发到哪里。</p>
        </div>
        <button
          className={`btn${assistantOpen ? " rule-assistant-toggle-active" : ""}`}
          type="button"
          aria-expanded={assistantOpen}
          aria-controls={assistantOpen ? "rule-assistant" : undefined}
          onClick={() => {
            setAssistantOpen(!assistantOpen);
            if (!assistantOpen && window.matchMedia("(max-width: 1299px)").matches) {
              requestAnimationFrame(() => {
                const panel = document.getElementById("rule-assistant");
                if (!panel) return;
                const topbarHeight = document.querySelector(".topbar")?.getBoundingClientRect().height ?? 0;
                panel.style.scrollMarginTop = `${topbarHeight + 16}px`;
                panel.scrollIntoView({ block: "start" });
              });
            }
          }}
        >
          <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />
          DeepSeek 助手
        </button>
      </div>

      <div className={`master-detail${assistantOpen ? " with-rule-assistant" : ""}`}>
          <section className="panel">
            <div className="toolbar rule-list-toolbar">
              <input type="text" aria-label="搜索规则" placeholder="搜索规则…" value={query} onChange={(event) => setQuery(event.target.value)} />
              <button className="btn sm primary" onClick={addRule}>
                <Plus size={14} strokeWidth={1.75} />
                新增
              </button>
            </div>
            {visible.length === 0 ? (
              drafts.length === 0 ? (
                <Empty>还没有规则。点击「新增」写第一条。</Empty>
              ) : (
                <Empty>
                  没有符合「{query.trim()}」的规则。
                  <button className="btn sm" type="button" style={{ marginLeft: 8 }} onClick={() => setQuery("")}>
                    清除搜索
                  </button>
                </Empty>
              )
            ) : (
              <div className="rule-list">
                {visible.map(({ id, rule }) => (
                  <button
                    key={id}
                    className={`rule-item${selectedId === id ? " selected" : ""}`}
                    onClick={() => setSelectedId(id)}
                    aria-pressed={selectedId === id}
                    type="button"
                  >
                    <div className="row">
                      <strong className="truncate">{rule.name || "(未命名)"}</strong>
                      <span className={`trigger-badge ${rule.trigger.type}`}>{triggerLabel(rule.trigger.type)}</span>
                    </div>
                    <div className="row">
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <span className={`adapter-badge ${rule.agent.adapter}`}>{adapterLabel(rule.agent.adapter)}</span>
                        <StatusChip status={rule.enabled ? "enabled" : "disabled"} />
                        {rule.paused ? <StatusChip status="paused" /> : null}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="card editor-card" ref={editorRef}>
            {selected ? (
              <>
                <div className="rule-editor-header">
                  <h3>{selected.rule.name || "未命名规则"}</h3>
                  <div className="rule-editor-actions">
                    <button className="btn sm" type="button" disabled={submittingRun} onClick={() => requestRun(selected.id, selected.rule)}>
                      {submittingRun ? "提交中…" : currentRun ? "查看当前运行" : "现在运行"}
                    </button>
                    <details
                      className="rule-more"
                      key={selected.id}
                      onBlur={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== "Escape" || !event.currentTarget.open) return;
                        event.stopPropagation();
                        event.currentTarget.open = false;
                        event.currentTarget.querySelector("summary")?.focus();
                      }}
                    >
                      <summary className="btn sm">更多操作</summary>
                      <div className="rule-more-actions" onClick={(event) => {
                        const disclosure = event.currentTarget.closest("details");
                        if (!disclosure) return;
                        disclosure.open = false;
                        disclosure.querySelector("summary")?.focus();
                      }}>
                        <button className="btn sm" type="button" onClick={() => void quickAction(selected.rule.paused ? "resume" : "pause", selected.rule.name)}>
                          {selected.rule.paused ? "继续定时" : "暂停"}
                        </button>
                        <button className="btn sm" type="button" onClick={() => duplicate(selected.rule)}>复制</button>
                        <button className="btn sm danger" type="button" onClick={() => setPendingDeleteId(selected.id)}>删除</button>
                      </div>
                    </details>
                  </div>
                </div>
                <RuleForm
                  rule={selected.rule}
                  nameClash={Boolean(nameClash)}
                  issue={issue?.draftId === selected.id ? issue : undefined}
                  onChange={setSelected}
                />
              </>
            ) : (
              <Empty>请选择左侧一条规则，或新建规则。</Empty>
            )}
          </section>
          {assistantOpen && (
            <RuleAssistant
              key={selected?.id ?? "new"}
              current={selected?.rule}
              validate={(rule) => {
                const otherNames = new Set(drafts.filter(({ id }) => id !== selectedId).map((draft) => draft.rule.name.trim()));
                return validateRuleFields(rule, otherNames, config)?.message;
              }}
              onApply={(rule) => {
                if (selected) {
                  setSelected(() => rule);
                } else {
                  const next = createDraft(rule);
                  setDrafts((previous) => [...previous, next]);
                  setQuery("");
                  setSelectedId(next.id);
                }
                toast({ kind: "ok", title: "配置已应用到表单", detail: "保存全部规则后生效。" });
              }}
            />
          )}
        </div>

      <details
        className="panel"
        style={{ marginTop: 16 }}
        onToggle={(event) => {
          if ((event.currentTarget as HTMLDetailsElement).open) openJson();
        }}
      >
        <summary>高级：用 JSON 编辑</summary>
        <Field label="规则 JSON" hint="应用后仍要保存，才会写到 Hub。" help={ruleHelp.json}>
          <textarea className="json-view" value={jsonText} onChange={(event) => setJsonText(event.target.value)} />
        </Field>
        {jsonError ? <div className="banner">{jsonError}</div> : null}
        <div className="toolbar" style={{ marginBottom: 0, justifyContent: "flex-end" }}>
          <button className="btn" type="button" onClick={applyJson}>
            应用到表单
          </button>
        </div>
      </details>

      {pendingDelete ? (
        <ConfirmDialog
          title="删除规则"
          body={`从草稿中去掉「${pendingDelete.rule.name || "未命名"}」。保存后 Hub 里也会去掉。`}
          confirmLabel="删除"
          onClose={() => setPendingDeleteId(null)}
          onConfirm={() => {
            remove(pendingDelete.id);
            setPendingDeleteId(null);
          }}
        />
      ) : null}
      {pendingRun ? (
        <ConfirmDialog
          title="跳过确认"
          body={`「${pendingRun.rule.name}」会按目录 ${pendingRun.rule.agent.cwd || "（未填写）"} 直接改文件。确认现在运行？`}
          confirmLabel="现在运行"
          onClose={() => setPendingRunId(null)}
          onConfirm={() => {
            const name = pendingRun.rule.name;
            setPendingRunId(null);
            void quickAction("run", name);
          }}
        />
      ) : null}

      <SaveBar dirty={dirty} onReset={resetDrafts} onSave={() => void save()} saving={saving} saveLabel="保存全部规则" />
    </div>
  );
}

function RuleForm({
  rule,
  nameClash,
  issue,
  onChange,
}: {
  rule: Rule;
  nameClash: boolean;
  issue?: RuleIssue;
  onChange: (updater: (rule: Rule) => Rule) => void;
}) {
  const { config, setPage } = useHub();
  const [customChannel, setCustomChannel] = useState("");
  const adapter = rule.agent.adapter;
  const adapterDisabled = adapter && !config.agents[adapter]?.enabled;
  const fieldError = (field: RuleField) => issue?.field === field ? issue.message : undefined;
  const openAdapterSettings = () => {
    setPage("agents");
    requestAnimationFrame(() => document.getElementById(`agent-${adapter}`)?.querySelector<HTMLInputElement>('input[role="switch"]')?.focus());
  };

  const setTrigger = (type: TriggerType) => {
    onChange((current) => ({
      ...current,
      trigger: {
        ...current.trigger,
        type,
        cron: type === "cron" ? current.trigger.cron || "0 9 * * *" : current.trigger.cron,
      },
    }));
  };

  const toggleChannel = (name: string, checked: boolean) => {
    onChange((current) => {
      const next = new Set(current.channels);
      if (checked) next.add(name);
      else next.delete(name);
      return { ...current, channels: Array.from(next) };
    });
  };

  return (
    <>
      <div className="editor-section">
        <div className="section-title">基础信息</div>
        <div className="form-grid">
          <Field label="名称" error={fieldError("name") ?? (nameClash ? "名称与其他规则冲突。" : undefined)} help={ruleHelp.name}>
            <input
              type="text" data-rule-field="name"
              value={rule.name}
              required
              onChange={(event) => {
                const name = event.currentTarget.value;
                onChange((current) => ({ ...current, name }));
              }}
            />
          </Field>
          <Field label="车道字段" help={ruleHelp.laneKey}>
            <input
              type="text"
              value={rule.laneKey ?? ""}
              onChange={(event) => onChange((current) => ({ ...current, laneKey: event.target.value || undefined }))}
            />
          </Field>
          <Field label="说明" className="span-2" help={ruleHelp.description}>
            <textarea
              style={{ minHeight: 64 }}
              value={rule.description ?? ""}
              onChange={(event) => onChange((current) => ({ ...current, description: event.target.value || undefined }))}
            />
          </Field>
        </div>
        <div className="check-row">
          <Toggle
            checked={rule.enabled}
            onChange={(enabled) => onChange((current) => ({ ...current, enabled }))}
            label="启用"
            help={ruleHelp.enabled}
          />
        </div>
      </div>

      <div className="editor-section">
        <div className="section-title">触发器</div>
        <Field label="触发方式" help={triggerOverview(rule.trigger.type)} error={fieldError("trigger")}>
          <div className="tabs">
            {(["cron", "webhook", "manual", "event"] as TriggerType[]).map((type) => (
              <button key={type} data-rule-field={type === "cron" ? "trigger" : undefined} className={`tab${rule.trigger.type === type ? " active" : ""}`} onClick={() => setTrigger(type)} type="button">
                {triggerLabel(type)}
              </button>
            ))}
          </div>
        </Field>
        {rule.trigger.type === "cron" ? (
          <div className="form-grid">
            <CronScheduleFields
              cron={rule.trigger.cron ?? ""}
              error={fieldError("cron")}
              onChange={(cron) => onChange((current) => ({ ...current, trigger: { ...current.trigger, cron } }))}
            />
            <div className="span-2 option-row" style={{ marginBottom: 12 }}>
              {CRON_PRESETS.map((preset) => (
                <button
                  key={preset.value + preset.label}
                  className={`option-btn${rule.trigger.cron === preset.value ? " selected" : ""}`}
                  type="button"
                  onClick={() => onChange((current) => ({ ...current, trigger: { ...current.trigger, cron: preset.value } }))}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <Field label="timezone" help={ruleHelp.timezone} error={fieldError("timezone")}>
              <input
                type="text" data-rule-field="timezone"
                value={rule.trigger.timezone ?? ""}
                placeholder="Asia/Shanghai"
                onChange={(event) =>
                  onChange((current) => ({ ...current, trigger: { ...current.trigger, timezone: event.target.value || undefined } }))
                }
              />
            </Field>
          </div>
        ) : null}
        {rule.trigger.type === "webhook" ? (
          <div className="form-grid">
            <Field label="source" help={ruleHelp.webhookSource} error={fieldError("source")}>
              <input
                type="text" data-rule-field="source"
                value={rule.trigger.source ?? ""}
                placeholder="github / gitlab / custom"
                onChange={(event) =>
                  onChange((current) => ({ ...current, trigger: { ...current.trigger, source: event.target.value || undefined } }))
                }
              />
            </Field>
            <Field label="eventType（可选）" help={ruleHelp.webhookEventType} helpWide>
              <input
                value={rule.trigger.eventType ?? ""}
                placeholder="issues.opened"
                onChange={(event) =>
                  onChange((current) => ({ ...current, trigger: { ...current.trigger, eventType: event.target.value || undefined } }))
                }
              />
            </Field>
          </div>
        ) : null}
        {rule.trigger.type === "event" ? (
          <Field label="eventType" help={ruleHelp.eventType} error={fieldError("eventType")}>
            <input
              type="text" data-rule-field="eventType"
              value={rule.trigger.eventType ?? ""}
              placeholder="task.completed"
              onChange={(event) =>
                onChange((current) => ({ ...current, trigger: { ...current.trigger, eventType: event.target.value || undefined } }))
              }
            />
          </Field>
        ) : null}
        {rule.trigger.type === "manual" ? <p className="muted">点击「现在运行」手动启动。</p> : null}
      </div>

      <div className="editor-section">
        <div className="section-title">执行器</div>
        <div className="form-grid">
          <Field
            label="执行器"
            help={ruleHelp.adapter}
            error={adapterDisabled ? `先启用「${adapterLabel(adapter)}」再保存。` : !adapter ? fieldError("adapter") : undefined}
          >
            <select
              data-rule-field="adapter"
              value={rule.agent.adapter}
              required
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  agent: { ...current.agent, adapter: event.target.value as Rule["agent"]["adapter"] },
                }))
              }
            >
              <option value="">请选择执行器</option>
              {AGENT_ADAPTERS.map((adapter) => (
                <option key={adapter} value={adapter}>
                  {adapterLabel(adapter)}
                  {config.agents[adapter]?.enabled === true ? "" : "（未启用）"}
                </option>
              ))}
            </select>
            {adapterDisabled ? (
              <button className="btn sm rule-adapter-link" type="button" onClick={openAdapterSettings}>前往启用「{adapterLabel(adapter)}」</button>
            ) : null}
          </Field>
          <Field
            label="权限"
            help={ruleHelp.access}
            hint={rule.agent.access === "bypassPermissions" ? "无人值守会按这个目录直接改文件。" : undefined}
          >
            <select
              value={rule.agent.access}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  agent: { ...current.agent, access: event.target.value as Rule["agent"]["access"] },
                }))
              }
            >
              {AGENT_ACCESS.map((access) => (
                <option key={access} value={access}>
                  {accessLabel(access)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="工作目录" help={ruleHelp.cwd} error={fieldError("cwd")}>
            <input
              type="text" data-rule-field="cwd"
              value={rule.agent.cwd}
              placeholder="E:\AIProj\autoloop-studio"
              onChange={(event) => onChange((current) => ({ ...current, agent: { ...current.agent, cwd: event.target.value } }))}
            />
          </Field>
          <Field label="超时（分钟）" hint="默认 180" help={ruleHelp.timeout} error={fieldError("timeout")}>
            <input
              type="number"
              min={1}
              data-rule-field="timeout"
              value={rule.agent.timeoutMinutes ?? ""}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  agent: {
                    ...current.agent,
                    timeoutMinutes: event.target.value === "" ? undefined : Number(event.target.value),
                  },
                }))
              }
            />
          </Field>
          <Field label="model（可选）" hint="Cursor 会作为 --model 传递" help={ruleHelp.model}>
            <input
              value={rule.agent.model ?? ""}
              placeholder="留空则使用 CLI 默认模型"
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  agent: { ...current.agent, model: event.target.value || undefined },
                }))
              }
            />
          </Field>
          <Field
            label="任务说明"
            error={fieldError("prompt")}
            className="span-2"
            help={ruleHelp.prompt}
            helpWide
            hint="结果要回到监控页，任务说明里保留一行 agent-autoloop。"
          >
            <textarea
              data-rule-field="prompt"
              className="prompt-editor mono"
              required
              value={rule.agent.prompt}
              onChange={(event) => onChange((current) => ({ ...current, agent: { ...current.agent, prompt: event.target.value } }))}
            />
          </Field>
        </div>

        {rule.agent.adapter === "command" ? (
          <CommandEditor
            command={rule.agent.command ?? []}
            error={fieldError("command")}
            onChange={(command) => onChange((current) => ({ ...current, agent: { ...current.agent, command } }))}
          />
        ) : null}
      </div>

      <div className="editor-section">
        <div className="section-title">
          <span>通知通道</span>
          <HelpTip label="通知通道">{ruleHelp.channels}</HelpTip>
        </div>
        <div className="check-row">
          {CHANNEL_PRESETS.map((name) => (
            <Toggle
              key={name}
              checked={rule.channels.includes(name)}
              onChange={(checked) => toggleChannel(name, checked)}
              label={name}
              help={ruleChannelHelp(name)}
              helpLabel={`通道 ${name}`}
            />
          ))}
          {rule.channels
            .filter((name) => !(CHANNEL_PRESETS as readonly string[]).includes(name))
            .map((name) => (
              <Toggle
                key={name}
                checked
                onChange={() => toggleChannel(name, false)}
                label={name}
                help={ruleChannelHelp(name)}
                helpLabel={`通道 ${name}`}
              />
            ))}
        </div>
        <Field label="自定义通道" help={ruleHelp.customChannel}>
          <div className="cmd-row">
          <input
            value={customChannel}
            placeholder="自定义通道标签"
            onChange={(event) => setCustomChannel(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                const name = customChannel.trim();
                if (name) {
                  toggleChannel(name, true);
                  setCustomChannel("");
                }
              }
            }}
          />
          <button
            className="btn"
            type="button"
            onClick={() => {
              const name = customChannel.trim();
              if (name) {
                toggleChannel(name, true);
                setCustomChannel("");
              }
            }}
          >
            添加
          </button>
          </div>
        </Field>
      </div>
    </>
  );
}

function CommandEditor({ command, error, onChange }: { command: string[]; error?: string; onChange: (command: string[]) => void }) {
  const list = command.length === 0 ? [""] : command;
  return (
    <>
      <div className="section-title">
        <span>command 参数列表</span>
        <HelpTip label="command 参数列表">{ruleHelp.command}</HelpTip>
      </div>
      <p className="hint muted">适配器为 command 时使用。可在参数中加入 {"{prompt}"} 占位符，运行时会被替换为规则 prompt。</p>
      {list.map((item, index) => (
        <div className="cmd-row" key={index}>
          <input
            className="mono"
            aria-label={index === 0 ? "可执行文件" : `参数 ${index}`}
            data-rule-field={index === 0 ? "command" : undefined}
            aria-invalid={index === 0 && Boolean(error) || undefined}
            aria-describedby={index === 0 && error ? "rule-command-error" : undefined}
            value={item}
            placeholder={index === 0 ? "可执行文件，例如 bash" : "参数，可含 {prompt}"}
            onChange={(event) => {
              const next = [...list];
              next[index] = event.target.value;
              onChange(next);
            }}
          />
          <button
            className="btn icon"
            type="button"
            onClick={() => onChange(list.filter((_, current) => current !== index))}
            aria-label="删除此参数"
            disabled={list.length <= 1}
          >
            <Trash2 size={14} strokeWidth={1.75} />
          </button>
        </div>
      ))}
      {error ? <p className="hint field-error" id="rule-command-error">{error}</p> : null}
      <button className="btn sm" type="button" onClick={() => onChange([...list, ""]) }>
        <Plus size={14} strokeWidth={1.75} />
        添加参数
      </button>
    </>
  );
}
