import type { ReactNode } from "react";
import { Bot, Cloud, Save, Sparkles, SquareTerminal, WandSparkles } from "lucide-react";
import { useConfigDraft } from "../hooks/useConfigDraft";
import { accessLabel } from "../format";
import { AGENT_ACCESS, type AppConfig } from "../types";
import { Field, SaveBar, Toggle } from "../components/ui";
import { agentHelp } from "../fieldHelp";

export function AgentsPage() {
  const { draft, dirty, setDraft, reset, save } = useConfigDraft();
  const agents = draft.agents;
  const claude = agents.claude ?? { enabled: false };
  const codex = agents.codex ?? { enabled: false };
  const cursor = agents.cursor ?? { enabled: false };
  const command = agents.command ?? { enabled: false };
  const doubao = agents.doubao ?? {
    enabled: false,
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    model: "doubao-seed-1-6-250615",
    apiKeySecret: "ARK_API_KEY",
  };

  const patchAgents = (patch: Partial<AppConfig["agents"]>) => {
    setDraft((current) => ({ ...current, agents: { ...current.agents, ...patch } }));
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>Agent 与参数</h2>
          <p>选择这台机器上能跑的程序，并设置 Worker 一次跑几条。</p>
        </div>
        <div className="page-header-actions">
          {dirty ? (
            <span className="pill">
              <span className="dirty-dot" /> 有未保存更改
            </span>
          ) : null}
          <button className="btn" disabled={!dirty} onClick={reset}>
            重置
          </button>
          <button className="btn primary" onClick={() => void save()}>
            <Save size={15} strokeWidth={1.75} />
            保存配置
          </button>
        </div>
      </div>

      <div className="agent-grid">
        <AgentCard
          tone="claude"
          title="Claude"
          subtitle="本机 Claude 程序"
          icon={<WandSparkles size={16} strokeWidth={1.75} />}
          enabled={claude.enabled}
          onToggle={(enabled) => patchAgents({ claude: { ...claude, enabled } })}
          help={agentHelp.claudeEnabled}
        >
          <Field label="程序" help={agentHelp.claudeBin}>
            <input
              value={claude.bin ?? ""}
              placeholder="claude"
              onChange={(event) => patchAgents({ claude: { ...claude, bin: event.target.value || undefined } })}
            />
          </Field>
          <Field label="默认权限" help={agentHelp.claudeAccess}>
            <select
              value={claude.defaultAccess ?? ""}
              onChange={(event) => patchAgents({ claude: { ...claude, defaultAccess: event.target.value || undefined } })}
            >
              <option value="">（未指定）</option>
              {AGENT_ACCESS.map((access) => (
                <option key={access} value={access}>
                  {accessLabel(access)}
                </option>
              ))}
            </select>
          </Field>
        </AgentCard>

        <AgentCard
          tone="codex"
          title="Codex"
          subtitle="本机 Codex 程序"
          icon={<Sparkles size={16} strokeWidth={1.75} />}
          enabled={codex.enabled}
          onToggle={(enabled) => patchAgents({ codex: { ...codex, enabled } })}
          help={agentHelp.codexEnabled}
        >
          <Field label="程序" className="span-2" help={agentHelp.codexBin}>
            <input
              value={codex.bin ?? ""}
              placeholder="codex"
              onChange={(event) => patchAgents({ codex: { ...codex, bin: event.target.value || undefined } })}
            />
          </Field>
        </AgentCard>

        <AgentCard
          tone="cursor"
          title="Cursor"
          subtitle="本机 Cursor 程序"
          icon={<Bot size={16} strokeWidth={1.75} />}
          enabled={cursor.enabled}
          onToggle={(enabled) => patchAgents({ cursor: { ...cursor, enabled } })}
          help={agentHelp.cursorEnabled}
        >
          <Field label="程序" className="span-2" help={agentHelp.cursorBin}>
            <input
              value={cursor.bin ?? ""}
              placeholder="agent"
              onChange={(event) => patchAgents({ cursor: { ...cursor, bin: event.target.value || undefined } })}
            />
          </Field>
        </AgentCard>

        <AgentCard
          tone="doubao"
          title="豆包"
          subtitle="火山方舟接口"
          icon={<Cloud size={16} strokeWidth={1.75} />}
          enabled={doubao.enabled}
          onToggle={(enabled) => patchAgents({ doubao: { ...doubao, enabled } })}
          help={agentHelp.doubaoEnabled}
        >
          <p className="muted" style={{ margin: "-4px 0 10px", gridColumn: "1 / -1" }}>
            API Key 从 Secrets 中按名称读取，也可回退到环境变量 ARK_API_KEY / DOUBAO_API_KEY。
          </p>
          <Field label="Base URL" help={agentHelp.doubaoBaseUrl}>
            <input
              value={doubao.baseUrl ?? ""}
              placeholder="https://ark.cn-beijing.volces.com/api/v3"
              onChange={(event) =>
                patchAgents({ doubao: { ...doubao, baseUrl: event.target.value || undefined } })
              }
            />
          </Field>
          <Field label="默认模型 / Endpoint ID" help={agentHelp.doubaoModel}>
            <input
              value={doubao.model ?? ""}
              placeholder="doubao-seed-1-6-250615"
              onChange={(event) =>
                patchAgents({ doubao: { ...doubao, model: event.target.value || undefined } })
              }
            />
          </Field>
          <Field label="API Key Secret 名称" className="span-2" help={agentHelp.doubaoSecret}>
            <input
              value={doubao.apiKeySecret ?? ""}
              placeholder="ARK_API_KEY"
              onChange={(event) =>
                patchAgents({ doubao: { ...doubao, apiKeySecret: event.target.value || undefined } })
              }
            />
          </Field>
        </AgentCard>

        <AgentCard
          tone="command"
          title="命令"
          subtitle="直接跑本机命令"
          icon={<SquareTerminal size={16} strokeWidth={1.75} />}
          enabled={command.enabled}
          onToggle={(enabled) => patchAgents({ command: { enabled } })}
          help={agentHelp.commandEnabled}
        >
          <p className="muted" style={{ margin: "0 0 8px" }}>
            启用后，规则可以选择「命令」，直接执行本机命令，并把 {"{prompt}"} 换成任务说明。
          </p>
        </AgentCard>
      </div>

      <section className="panel" id="worker">
        <h3>Worker</h3>
        <div className="form-grid">
          <Field label="启用" help={agentHelp.workerEnabled}>
            <Toggle
              checked={draft.worker.enabled}
              onChange={(enabled) => setDraft((current) => ({ ...current, worker: { ...current.worker, enabled } }))}
              label="已启用"
            />
          </Field>
          <Field label="名称" help={agentHelp.workerName}>
            <input
              value={draft.worker.name}
              onChange={(event) => setDraft((current) => ({ ...current, worker: { ...current.worker, name: event.target.value } }))}
            />
          </Field>
          <Field label="同时最多跑几条" hint="默认 2" help={agentHelp.workerCapacity}>
            <input
              type="number"
              min={1}
              value={draft.worker.capacity}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  worker: { ...current.worker, capacity: Number(event.target.value) || current.worker.capacity },
                }))
              }
            />
          </Field>
          <Field label="没有任务时等待（毫秒）" hint="默认 30000" help={agentHelp.workerPoll}>
            <input
              type="number"
              min={0}
              value={draft.worker.pollTimeoutMs}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  worker: { ...current.worker, pollTimeoutMs: Number(event.target.value) || 0 },
                }))
              }
            />
          </Field>
        </div>
      </section>

      <details className="panel" style={{ marginTop: 16 }}>
        <summary>高级：Hub 地址</summary>
        <div className="form-grid">
          <Field label="主机" help={agentHelp.hubHost}>
            <input
              value={draft.hub.host}
              onChange={(event) => setDraft((current) => ({ ...current, hub: { ...current.hub, host: event.target.value } }))}
            />
          </Field>
          <Field label="端口" help={agentHelp.hubPort}>
            <input
              type="number"
              min={1}
              max={65535}
              value={draft.hub.port}
              onChange={(event) =>
                setDraft((current) => ({ ...current, hub: { ...current.hub, port: Number(event.target.value) || current.hub.port } }))
              }
            />
          </Field>
          <Field label="对外地址（可选）" help={agentHelp.hubPublicUrl}>
            <input
              type="url"
              value={draft.hub.publicUrl ?? ""}
              placeholder="https://example.local"
              onChange={(event) =>
                setDraft((current) => ({ ...current, hub: { ...current.hub, publicUrl: event.target.value || undefined } }))
              }
            />
          </Field>
          <Field label="时区" help={agentHelp.hubTimezone}>
            <input
              value={draft.hub.timezone}
              placeholder="Asia/Shanghai"
              onChange={(event) => setDraft((current) => ({ ...current, hub: { ...current.hub, timezone: event.target.value } }))}
            />
          </Field>
        </div>
      </details>

      <SaveBar dirty={dirty} onReset={reset} onSave={() => void save()} saveLabel="保存配置" />
    </div>
  );
}

function AgentCard({
  tone,
  title,
  subtitle,
  icon,
  enabled,
  onToggle,
  help,
  children,
}: {
  tone: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
  help?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="agent-card" id={`agent-${tone}`}>
      <div className="agent-card-head">
        <div className="agent-card-title">
          <span className={`agent-icon ${tone}`}>{icon}</span>
          <div>
            <h3>{title}</h3>
            <p>{subtitle}</p>
          </div>
        </div>
        <Toggle checked={enabled} onChange={onToggle} ariaLabel={`启用 ${title}`} help={help} helpLabel={`启用 ${title}`} />
      </div>
      {children ? <div className="form-grid">{children}</div> : null}
    </section>
  );
}
