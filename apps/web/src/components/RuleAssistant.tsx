import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Sparkles } from "lucide-react";
import { validateRule } from "../../../../packages/protocol/validate";
import { api, ApiError } from "../api";
import { isRecord, type Rule } from "../types";
import { Field } from "./ui";

interface Props {
  current?: Rule;
  validate: (rule: Rule) => string | undefined;
  onApply: (rule: Rule) => void;
}

function parseDraft(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function comparableJson(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, item: unknown) =>
    isRecord(item) ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item,
  );
}

function unsupportedField(raw: unknown, rule: Rule): string | undefined {
  if (!isRecord(raw)) return undefined;
  const root = Object.keys(raw).find((key) => !Object.hasOwn(rule, key));
  if (root) return root;
  for (const section of ["trigger", "agent"] as const) {
    const value = raw[section];
    if (!isRecord(value)) continue;
    const field = Object.keys(value).find((key) => !Object.hasOwn(rule[section], key)
      && !(section === "agent" && key === "model" && typeof value.model === "string" && !value.model.trim()));
    if (field) return `${section}.${field}`;
  }
}

const fieldLabels: Record<keyof Rule, string> = {
  name: "名称",
  enabled: "启用",
  description: "说明",
  trigger: "触发方式",
  agent: "Agent",
  channels: "通知通道",
  laneKey: "队列分组",
  paused: "暂停",
};

export function RuleAssistant({ current, validate, onApply }: Props) {
  const [description, setDescription] = useState("");
  const [generated, setGenerated] = useState<{ text: string; baseline: string | undefined }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  const baseline = comparableJson(current);
  const stale = generated !== undefined && generated.baseline !== baseline;
  const parsed = generated && parseDraft(generated.text);
  const contextDraft = !stale && isRecord(parsed) ? parsed : undefined;
  const validated = generated && validateRule(parsed);
  const rule = validated?.ok ? validated.value : undefined;
  let validationError: string | undefined;
  if (generated && parsed === undefined) validationError = "JSON 格式有误，请检查括号、引号和逗号。";
  else if (validated && !validated.ok) validationError = validated.error;
  else if (rule) {
    const unsupported = unsupportedField(parsed, rule);
    validationError = unsupported ? `不支持字段「${unsupported}」，请修改草稿。` : validate(rule);
  }
  const changes = current && rule ? (Object.keys(fieldLabels) as Array<keyof Rule>).filter(
    (field) => comparableJson(current[field]) !== comparableJson(rule[field]),
  ) : [];

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!description.trim() || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    try {
      const result = await api.generateRule(description.trim(), contextDraft ?? current, controller.signal);
      if (controller.signal.aborted) return;
      setGenerated({ text: JSON.stringify(result, null, 2), baseline });
      setDescription("");
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof ApiError ? cause.message : "生成配置失败，请重试。");
      }
    } finally {
      if (active.current === controller) active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <aside className="panel rule-assistant" id="rule-assistant" aria-labelledby="rule-assistant-title">
      <header className="rule-assistant-header">
        <Sparkles size={17} strokeWidth={1.75} aria-hidden="true" />
        <h3 id="rule-assistant-title">DeepSeek 配置助手</h3>
      </header>

      <form className="rule-assistant-body" onSubmit={generate} aria-busy={busy}>
        <p className="hint rule-assistant-target">目标：{current ? current.name || "未命名规则" : "新建规则"}</p>
        <Field label={contextDraft ? "描述调整" : "描述需求"}>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={contextDraft ? "例如：把执行时间改成上午 10 点。" : "例如：每周一至周五上午 9 点用 Codex 执行巡检。"}
            maxLength={4000}
            disabled={busy}
          />
        </Field>
        <p className="hint">生成时会将需求{contextDraft ? "和配置草稿" : current ? "和当前规则" : ""}发送给 DeepSeek。</p>
        <button className="btn primary" type="submit" disabled={busy || !description.trim()}>
          {busy ? "正在生成…" : "生成配置"}
        </button>
        {error && <div className="banner error" role="alert">{error}</div>}
      </form>

      <section className="rule-assistant-body rule-assistant-output" aria-label="配置草稿">
        <Field label="配置草稿" error={validationError}>
          <textarea
            className="mono"
            value={generated?.text ?? ""}
            placeholder="生成的 JSON 将显示在这里，可直接修改。"
            disabled={!generated || busy}
            spellCheck={false}
            onChange={(event) => {
              const text = event.target.value;
              setGenerated((draft) => draft && { ...draft, text });
            }}
          />
        </Field>
        {generated && (
          <>
            {current && rule && (
              <details className="rule-assistant-diff">
                <summary>查看差异{changes.length > 0 ? `（${changes.length} 项）` : ""}</summary>
                {changes.length === 0 && <p className="hint">草稿与当前表单一致。</p>}
                {changes.map((field) => (
                  <div key={field} className="rule-assistant-change">
                    <strong>{fieldLabels[field]}</strong>
                    <pre>原值：{JSON.stringify(current[field], null, 2) ?? "未设置"}</pre>
                    <pre>草稿：{JSON.stringify(rule[field], null, 2) ?? "未设置"}</pre>
                  </div>
                ))}
              </details>
            )}
            <div aria-live="polite">
              {stale && <p className="banner info">当前表单已修改，请基于最新内容重新生成。</p>}
              {!validationError && !stale && <p className="rule-assistant-valid"><Check size={15} aria-hidden="true" />校验通过</p>}
            </div>
          </>
        )}
        <footer className="rule-assistant-actions">
          <p className="hint">应用后仍需保存</p>
          <button
            className="btn"
            type="button"
            disabled={busy || !rule || Boolean(validationError) || stale || Boolean(current && !changes.length)}
            onClick={() => {
              if (!rule || validationError || stale) return;
              onApply(rule);
              setGenerated({ text: JSON.stringify(rule, null, 2), baseline: comparableJson(rule) });
            }}
          >
            应用到表单
          </button>
        </footer>
      </section>
    </aside>
  );
}
