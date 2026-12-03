import { useEffect, useMemo, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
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
  type Rule,
  type TriggerType,
} from "../types";
import { ConfirmDialog, Empty, Field, HelpTip, SaveBar, StatusChip, Toggle } from "../components/ui";
import { ruleChannelHelp, ruleHelp, triggerOverview } from "../fieldHelp";

export function RulesPage() {
  const { rules: serverRules, config, toast, refresh, applyStateRules, openRun } = useHub();
  const [drafts, setDrafts] = useState<Rule[]>(() => cloneRules(serverRules));
  const [selectedName, setSelectedName] = useState<string | null>(serverRules[0]?.name ?? null);
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [baseline, setBaseline] = useState(() => JSON.stringify(serverRules));
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [pendingRun, setPendingRun] = useState<string | null>(null);

  useEffect(() => {
    const next = JSON.stringify(serverRules);
    if (next === baseline) return;
    if (JSON.stringify(drafts) === baseline) {
      setDrafts(cloneRules(serverRules));
      setBaseline(next);
      if (selectedName && !serverRules.some((rule) => rule.name === selectedName)) {
        setSelectedName(serverRules[0]?.name ?? null);
      }
    }
  }, [serverRules, baseline, drafts, selectedName]);

  const dirty = JSON.stringify(drafts) !== baseline;

  useEffect(() => {
    if (!dirty) return;
    const onLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [dirty]);
  const selected = drafts.find((rule) => rule.name === selectedName) ?? null;
  const visible = drafts.filter((rule) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${rule.name} ${rule.description ?? ""} ${rule.trigger.type}`.toLowerCase().includes(q);
  });

  const setSelected = (updater: (rule: Rule) => Rule) => {
    if (!selected) return;
    setDrafts((prev) => prev.map((rule) => (rule.name === selected.name ? updater(rule) : rule)));
  };

  const renameSelected = (nextName: string) => {
    if (!selected) return;
    const previous = selected.name;
    setDrafts((prev) => prev.map((rule) => (rule.name === previous ? { ...rule, name: nextName } : rule)));
    setSelectedName(nextName);
  };

  const validate = (list: Rule[]): string | null => {
    if (list.length === 0) return null;
    const names = new Set<string>();
    for (const rule of list) {
      const name = rule.name.trim();
      if (!name) return "规则名称不能为空";
      if (names.has(name)) return `规则名称重复：${name}`;
      names.add(name);
      if (!rule.trigger?.type) return `${name}: 请选择触发类型`;
      if (rule.trigger.type === "cron") {
        if (!rule.trigger.cron?.trim()) return `${name}: cron 表达式不能为空`;
        if (rule.trigger.cron.trim().split(/\s+/).length !== 5) return `${name}: cron 需要 5 段，例如 0 9 * * *`;
      }
      if (rule.trigger.type === "webhook" && !rule.trigger.source?.trim()) return `${name}: webhook 需要填写 source`;
      if (rule.trigger.type === "event" && !rule.trigger.eventType?.trim()) return `${name}: event 需要填写 eventType`;
      if (!rule.agent?.adapter) return `${name}: 请选择执行器`;
      const agentConfig = config.agents[rule.agent.adapter];
      if (!agentConfig?.enabled) return `${name}: 执行器「${adapterLabel(rule.agent.adapter)}」未启用。到「Agent 与参数」打开它。`;
      if (!rule.agent?.cwd?.trim()) return `${name}: 请填写工作目录`;
      if (!rule.agent?.prompt?.trim()) return `${name}: 请填写任务说明`;
      if (rule.agent.adapter === "command" && (!rule.agent.command || rule.agent.command.length === 0)) {
        return `${name}: 命令执行器需要至少一条参数`;
      }
      if (rule.agent.timeoutMinutes !== undefined && rule.agent.timeoutMinutes <= 0) {
        return `${name}: 超时必须大于 0`;
      }
    }
    return null;
  };

  const save = async (list = drafts) => {
    const error = validate(list);
    if (error) {
      toast({ kind: "error", title: "校验未通过", detail: error });
      return;
    }
    setSaving(true);
    try {
      const result = await api.putRules(list);
      const saved = result.rules.length > 0 ? result.rules : list;
      const previous = JSON.parse(baseline) as Rule[];
      const removed = previous.filter((rule) => !saved.some((item) => item.name === rule.name)).map((rule) => rule.name);
      setDrafts(cloneRules(saved));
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
    const existing = new Set(drafts.map((rule) => rule.name));
    while (existing.has(name)) {
      idx += 1;
      name = `new-rule-${idx}`;
    }
    const next = emptyRule({ name });
    setDrafts((prev) => [...prev, next]);
    setSelectedName(name);
  };

  const duplicate = (rule: Rule) => {
    let idx = 2;
    let name = `${rule.name}-copy`;
    const existing = new Set(drafts.map((item) => item.name));
    while (existing.has(name)) {
      name = `${rule.name}-copy-${idx}`;
      idx += 1;
    }
    const copy = { ...structuredClone(rule), name };
    setDrafts((prev) => [...prev, copy]);
    setSelectedName(name);
  };

  const remove = (name: string) => {
    const next = drafts.filter((rule) => rule.name !== name);
    setDrafts(next);
    if (selectedName === name) setSelectedName(next[0]?.name ?? null);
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
      const error = validate(rules);
      if (error) throw new Error(error);
      setDrafts(rules);
      setJsonError(null);
      if (selectedName && !rules.some((rule) => rule.name === selectedName)) {
        setSelectedName(rules[0]?.name ?? null);
      }
    } catch (error) {
      setJsonError(error instanceof Error ? error.message : "JSON 无法解析");
    }
  };

  const openJson = () => {
    setJsonText(JSON.stringify({ rules: drafts }, null, 2));
    setJsonError(null);
  };

  const resetDrafts = () => {
    setDrafts(cloneRules(serverRules));
    setBaseline(JSON.stringify(serverRules));
  };

  const requestRun = (name: string) => {
    const rule = drafts.find((item) => item.name === name);
    if (rule?.agent.access === "bypassPermissions") {
      setPendingRun(name);
      return;
    }
    void quickAction("run", name);
  };

  const quickAction = async (kind: "pause" | "resume" | "run", name: string) => {
    if (dirty) {
      toast({ kind: "info", title: "请先保存未提交的规则修改，再执行暂停 / 恢复 / 立即运行" });
      return;
    }
    try {
      const result =
        kind === "pause" ? await api.pauseRule(name) : kind === "resume" ? await api.resumeRule(name) : await api.runRule(name);
      toast({
        kind: "ok",
        title: kind === "pause" ? "已暂停，下一次调度不会再跑" : kind === "resume" ? "已继续定时" : "已开始运行",
        detail: name,
        action:
          kind === "run" && result.runId
            ? { label: "查看这次运行", onClick: () => openRun(result.runId as string) }
            : undefined,
      });
      await refresh();
    } catch (error) {
      toast({ kind: "error", title: "操作失败", detail: error instanceof ApiError ? error.message : "未知错误" });
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>规则编辑</h2>
          <p>规定何时跑、交给哪个 Agent、结果发到哪里。改完要点保存。</p>
        </div>
        <div className="page-header-actions">
          {dirty ? (
            <span className="pill">
              <span className="dirty-dot" /> 有未保存更改
            </span>
          ) : null}
          <button className="btn" disabled={!dirty} onClick={resetDrafts}>
            重置
          </button>
          <button className="btn primary" disabled={saving} onClick={() => void save()}>
            <Save size={15} strokeWidth={1.75} />
            保存全部规则
          </button>
        </div>
      </div>

      <div className="master-detail">
          <section className="panel">
            <div className="toolbar">
              <input placeholder="搜索规则…" value={query} onChange={(event) => setQuery(event.target.value)} />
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
                {visible.map((rule) => (
                  <button
                    key={rule.name || `draft-${rule.description}`}
                    className={`rule-item${selectedName === rule.name ? " selected" : ""}`}
                    onClick={() => setSelectedName(rule.name)}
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
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }} onClick={(event) => event.stopPropagation()}>
                        <button
                          className="btn sm"
                          type="button"
                          title={rule.paused ? "恢复后，下一次到点会再跑" : "下一次调度才生效"}
                          onClick={() => void quickAction(rule.paused ? "resume" : "pause", rule.name)}
                        >
                          {rule.paused ? "继续定时" : "暂停"}
                        </button>
                        <button className="btn sm" type="button" onClick={() => requestRun(rule.name)}>
                          现在运行
                        </button>
                        <button className="btn sm" type="button" onClick={() => duplicate(rule)}>
                          复制
                        </button>
                        <button className="btn sm danger" type="button" onClick={() => setPendingDelete(rule.name)}>
                          删除
                        </button>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="card editor-card">
            {selected ? (
              <RuleForm
                rule={selected}
                allNames={drafts.map((rule) => rule.name)}
                onRename={renameSelected}
                onChange={setSelected}
              />
            ) : (
              <Empty>请选择左侧一条规则，或新建规则。</Empty>
            )}
          </section>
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
          body={`从草稿中去掉「${pendingDelete}」。保存后 Hub 里也会去掉。`}
          confirmLabel="删除"
          onClose={() => setPendingDelete(null)}
          onConfirm={() => {
            remove(pendingDelete);
            setPendingDelete(null);
          }}
        />
      ) : null}
      {pendingRun ? (
        <ConfirmDialog
          title="跳过确认"
          body={`「${pendingRun}」会按目录 ${drafts.find((rule) => rule.name === pendingRun)?.agent.cwd || "（未填写）"} 直接改文件。确认现在运行？`}
          confirmLabel="现在运行"
          onClose={() => setPendingRun(null)}
          onConfirm={() => {
            const name = pendingRun;
            setPendingRun(null);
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
  allNames,
  onRename,
  onChange,
}: {
  rule: Rule;
  allNames: string[];
  onRename: (name: string) => void;
  onChange: (updater: (rule: Rule) => Rule) => void;
}) {
  const { config } = useHub();
  const [customChannel, setCustomChannel] = useState("");
  const adapterEnabled = rule.agent.adapter ? config.agents[rule.agent.adapter]?.enabled === true : true;
  const nameClash = useMemo(() => {
    const name = rule.name.trim();
    return name.length > 0 && allNames.filter((item) => item === rule.name).length > 1;
  }, [allNames, rule.name]);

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
          <Field label="名称" error={nameClash ? "名称与其他规则冲突" : undefined} help={ruleHelp.name}>
            <input value={rule.name} onChange={(event) => onRename(event.target.value)} />
          </Field>
          <Field label="车道字段" help={ruleHelp.laneKey}>
            <input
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
        <Field label="触发方式" help={triggerOverview(rule.trigger.type)}>
          <div className="tabs">
            {(["cron", "webhook", "manual", "event"] as TriggerType[]).map((type) => (
              <button key={type} className={`tab${rule.trigger.type === type ? " active" : ""}`} onClick={() => setTrigger(type)} type="button">
                {triggerLabel(type)}
              </button>
            ))}
          </div>
        </Field>
        {rule.trigger.type === "cron" ? (
          <div className="form-grid">
            <Field label="cron（5 段）" className="span-2" help={ruleHelp.cron}>
              <input
                className="mono"
                value={rule.trigger.cron ?? ""}
                onChange={(event) => onChange((current) => ({ ...current, trigger: { ...current.trigger, cron: event.target.value } }))}
                placeholder="0 9 * * *"
              />
            </Field>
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
            <Field label="timezone" help={ruleHelp.timezone}>
              <input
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
            <Field label="source" help={ruleHelp.webhookSource}>
              <input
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
          <Field label="eventType" help={ruleHelp.eventType}>
            <input
              value={rule.trigger.eventType ?? ""}
              placeholder="task.completed"
              onChange={(event) =>
                onChange((current) => ({ ...current, trigger: { ...current.trigger, eventType: event.target.value || undefined } }))
              }
            />
          </Field>
        ) : null}
        {rule.trigger.type === "manual" ? <p className="muted">只有点左侧「现在运行」才会跑。</p> : null}
      </div>

      <div className="editor-section">
        <div className="section-title">执行器</div>
        <div className="form-grid">
          <Field
            label="执行器"
            help={ruleHelp.adapter}
            error={adapterEnabled ? undefined : "这个执行器还没启用。到「Agent 与参数」打开它，才能保存。"}
          >
            <select
              value={rule.agent.adapter}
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
          <Field label="工作目录" help={ruleHelp.cwd}>
            <input
              value={rule.agent.cwd}
              placeholder="E:\AIProj\autoloop-studio"
              onChange={(event) => onChange((current) => ({ ...current, agent: { ...current.agent, cwd: event.target.value } }))}
            />
          </Field>
          <Field label="超时（分钟）" hint="默认 180" help={ruleHelp.timeout}>
            <input
              type="number"
              min={1}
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
            className="span-2"
            help={ruleHelp.prompt}
            helpWide
            hint="结果要回到监控页，任务说明里保留一行 agent-autoloop。"
          >
            <textarea
              className="prompt-editor mono"
              value={rule.agent.prompt}
              onChange={(event) => onChange((current) => ({ ...current, agent: { ...current.agent, prompt: event.target.value } }))}
            />
          </Field>
        </div>

        {rule.agent.adapter === "command" ? (
          <CommandEditor
            command={rule.agent.command ?? []}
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

function CommandEditor({ command, onChange }: { command: string[]; onChange: (command: string[]) => void }) {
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
      <button className="btn sm" type="button" onClick={() => onChange([...list, ""]) }>
        <Plus size={14} strokeWidth={1.75} />
        添加参数
      </button>
    </>
  );
}
