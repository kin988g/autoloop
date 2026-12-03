import type { ReactNode } from "react";
import type { TriggerType } from "./types";

function Code({ children }: { children: string }) {
  return <code>{children}</code>;
}

export function triggerOverview(type: TriggerType): ReactNode {
  const lead: Record<TriggerType, ReactNode> = {
    cron: (
      <p>
        按时间表自动运行。选择重复方式，再填写或点选时间，例如 09:00。时区可以留空。规则需要保持启用，到点才会跑。
      </p>
    ),
    webhook: (
      <p>
        外部系统向 Hub 投递 Webhook 时运行。来源必填，而且要和地址 <Code>POST /v1/in/来源名</Code> 里的来源名完全一致。事件类型可以留空。
      </p>
    ),
    manual: (
      <p>
        没有额外条件，也不会响应定时或外部事件。在左侧对这条规则点「立即运行」，或调用 <Code>POST /v1/rules/规则名/run</Code>。未保存的修改要先保存，立即运行才会生效。
      </p>
    ),
    event: (
      <p>
        当 Hub 收到的事件类型与下面填写的完全一致时运行。常见来源是另一条规则在回执里发出的事件，例如 <Code>ai-news.collected</Code>。
      </p>
    ),
  };
  return (
    <>
      {lead[type]}
      <ul>
        <li>
          <strong>定时</strong>：到点运行。时间用 09:00 这种格式，可以填写，也可以点选。
        </li>
        <li>
          <strong>Webhook</strong>：匹配来源；事件类型是可选过滤器。
        </li>
        <li>
          <strong>手动</strong>：只在控制台或运行接口里触发。
        </li>
        <li>
          <strong>事件</strong>：事件类型必须逐字相同。
        </li>
      </ul>
    </>
  );
}

export const ruleHelp = {
  name: (
    <>
      <p>规则的唯一名字。不能为空，也不能和其他规则重名。</p>
      <p>
        保存之后，暂停、恢复和立即运行都用这个名字，例如 <Code>POST /v1/rules/这个名字/run</Code>。
      </p>
    </>
  ),
  laneKey: (
    <>
      <p>可选。填写事件内容里的字段名，用来把运行分成不同车道。</p>
      <p>事件如果已经带了车道，以事件自带的为准。否则有这个字段时用它的值，没有就用 default。</p>
      <p>同一条规则在同一条车道上，同时只会执行一条。</p>
    </>
  ),
  description: <p>给人看的说明，方便记住这条规则做什么。不参与触发，也不会当成任务指令发给 Agent。</p>,
  enabled: <p>关闭后，这条规则不会再被定时、Webhook、事件或手动运行触发。</p>,
  paused: (
    <p>临时停住。暂停期间不会触发，和左侧列表里的暂停一样。表单上还有未保存的修改时，请先保存，再使用列表上的暂停、恢复或立即运行。</p>
  ),
  cron: (
    <>
      <p>先选多久跑一次，再把时间写成 <Code>09:00</Code>。可以直接输入，也可以从列表或右侧时钟里选。</p>
      <p>工作日是周一到周五。每周可以勾选具体星期，周日选「日」。下面的快捷项会一次填好。</p>
      <p>只有原来的规则用了更复杂的时间时，才需要选「自定义」。</p>
    </>
  ),
  timezone: (
    <>
      <p>
        可选。留空时使用 Hub 的时区，默认一般是 <Code>Asia/Shanghai</Code>，可在「Agent」页的 Hub 设置里修改。
      </p>
        <p>要填的话必须是有效时区名。上面的时间按这个时区计算。</p>
    </>
  ),
  webhookSource: (
    <>
      <p>
        必填。填写 Webhook 地址里的来源名，要和 <Code>POST /v1/in/来源名</Code> 那一段完全一致。常用 <Code>github</Code>、<Code>gitlab</Code>、<Code>custom</Code>。
      </p>
      <p>github 和 gitlab 会按各自的格式解析事件。custom 读取 JSON 里的 type，没有 type 时再看 event。</p>
      <p>签名密钥不要写在这里。GitHub / GitLab 到「通道与来源」填密钥名，密钥原文放到「密钥」页。</p>
    </>
  ),
  webhookEventType: (
    <>
      <p>可选。留空则这个来源的所有事件都会触发。填写后必须和实际事件类型完全一致，多一个字也不会匹配。</p>
      <p>
        GitHub 用来源头 <Code>X-GitHub-Event</Code> 加上动作，例如 <Code>issues.opened</Code>、<Code>pull_request.opened</Code>。没有动作时只有名字，例如 <Code>push</Code>。请不要写成 <Code>issue.opened</Code>。
      </p>
      <p>
        GitLab 用对象类型加动作，例如 <Code>issue.open</Code>、<Code>merge_request.merge</Code>。custom 用 JSON 的 type 或 event，都没有时是 <Code>webhook.received</Code>。
      </p>
    </>
  ),
  eventType: (
    <>
      <p>
        必填，并且要和上游事件的类型完全一致，例如另一条规则回执里写出的 <Code>ai-news.collected</Code>。
      </p>
      <p>这里做的是整段文字比对，大小写和标点都要一样。</p>
    </>
  ),
  adapter: (
    <>
      <p>选择谁来执行。claude、codex、cursor 和豆包会调用对应的 Agent，需要先在「Agent」页启用。</p>
      <p>
        只有 command 会执行你填写的本机命令。选它时必须提供 command 参数列表，并在后面的参数里用 <Code>{"{prompt}"}</Code> 放入任务说明。
      </p>
    </>
  ),
  access: (
    <>
      <p>这次运行允许 Agent 做到哪一步。三种取值对各个适配器含义相同。</p>
      <ul>
        <li>
          <Code>plan</Code>：只读规划，不改文件。
        </li>
        <li>
          <Code>acceptEdits</Code>：可以修改工作目录里的文件。
        </li>
        <li>
          <Code>bypassPermissions</Code>：跳过权限确认，适合无人值守，权限也更大。请只在信任的目录上使用。
        </li>
      </ul>
    </>
  ),
  cwd: (
    <p>
      必填。Agent 或命令启动时的工作目录。可以填绝对路径，也可以填相对路径。外部事件不能改这个目录，密钥也不要写在这里。
    </p>
  ),
  timeout: (
    <p>
      单次运行最多允许多少分钟。留空时按 180 分钟。填写的话必须大于 0，到时这次运行会被停掉。
    </p>
  ),
  model: (
    <>
      <p>可选。留空则用该适配器自己的默认模型。</p>
      <p>Cursor 会把这里的值作为模型传给命令行。豆包会优先用规则里的模型或接入点，否则用「Agent」页里为豆包设置的默认模型。</p>
    </>
  ),
  prompt: (
    <>
      <p>
        写给 Agent 的任务说明，由你在本地填写，Hub 把它当成可信指令。外部事件的具体内容不会拼进这段文字，而在单独的 context.json 里。
      </p>
      <p>密钥、Webhook 地址和来源签名不要写在这里，请放到「密钥」「通道与来源」。</p>
      <p>
        如果希望 Hub 弹出卡片，或接着触发下一条规则，让 Agent 在最后一条回复末尾附上 <Code>agent-autoloop</Code> 代码块。结束那行 ``` 必须单独占一行。用不到的字段可以不写：
      </p>
      <ul>
        <li>
          <Code>ask</Code>：向人提问并等待答复。标题和正文必填，选项可选。有人回答后，同一条规则会继续，并沿用这次会话。
        </li>
        <li>
          <Code>notice</Code>：只发通知，不等待。
        </li>
        <li>
          <Code>resolve</Code>：关闭一张已有卡片，需要卡片编号。
        </li>
        <li>
          <Code>later</Code>：让同一条规则在若干秒后继续，并写明原因。
        </li>
        <li>
          <Code>events</Code>：发出后续事件，用来串下一条「事件」规则。type 要和那条规则的事件类型完全一致。
        </li>
      </ul>
      <pre>{`\`\`\`agent-autoloop
{
  "notice": { "title": "已完成", "body": "这里写摘要" },
  "events": [{ "type": "ai-news.collected", "payload": {} }]
}
\`\`\``}</pre>
    </>
  ),
  command: (
    <>
      <p>
        只有适配器是 command 时才需要，并且必填，至少一项。第一项是要执行的程序，不能空着；后面才是参数。
      </p>
      <p>
        把 <Code>{"{prompt}"}</Code> 写在第一项之后的某个参数里，运行时会换成这条规则的任务说明。写在第一项里不会被替换。密钥不要写进参数。
      </p>
    </>
  ),
  channels: (
    <>
      <p>勾选这条规则的卡片要发到哪些通道。通道需要先在「通道与来源」里启用。地址和密钥不要写在规则里。</p>
      <p>不勾选时，卡片仍会留在 Hub 里，可以在「卡片」页看到，但不会推到桌面、飞书或 Webhook。</p>
    </>
  ),
  customChannel: (
    <p>添加上面没有的通道名。名称要和实际接收卡片的通道一致。添加后会出现开关，再点一次即可取消。</p>
  ),
  json: (
    <>
      <p>整份规则的高级编辑。内容可以是规则数组，也可以是带 rules 字段的对象。</p>
      <p>点「应用 JSON 到表单」后，会做和表单相同的检查，通过才会回到表单。日常直接用表单即可。</p>
    </>
  ),
};

export function ruleChannelHelp(name: string): ReactNode {
  switch (name) {
    case "web":
      return <p>卡片记到控制台通道，可在「卡片」页审批和查看通知。通道页里的 Web 保持可用即可。</p>;
    case "desktop":
      return (
        <p>
          向运行 Hub 的这台电脑发系统通知。请同时在「通道与来源」里启用 Desktop。macOS 使用系统通知，Linux 需要 notify-send。
        </p>
      );
    case "feishu":
      return <p>推送到飞书。请在「通道与来源」启用飞书，并把机器人地址存成密钥，不要把地址写进规则。</p>;
    case "webhook":
      return (
        <p>推到钉钉、企业微信、Slack、Discord 或自定义地址。请在通道页选择对方能识别的格式，并填写地址对应的密钥名。</p>
      );
    default:
      return (
        <p>
          自定义通道 <Code>{name}</Code>。只有存在同名通道并启用时，卡片才会被投递出去。
        </p>
      );
  }
}

export const agentHelp = {
  claudeEnabled: <p>允许规则使用 Claude。关闭后，适配器选了 Claude 的规则无法执行。</p>,
  claudeBin: (
    <p>
      可选。Claude 命令行程序的名字或完整路径。留空时使用 <Code>claude</Code>。
    </p>
  ),
  claudeAccess: (
    <>
      <p>可选。只在某条规则没有填写 access 时，作为 Claude 的权限默认值。控制台里的规则都会自带 access，因此通常以规则里的设置为准。</p>
      <p>
        留空则最终按只读规划处理。<Code>plan</Code> 只读，<Code>acceptEdits</Code> 可改文件，<Code>bypassPermissions</Code> 跳过确认。
      </p>
    </>
  ),
  codexEnabled: <p>允许规则使用 Codex。关闭后，适配器选了 Codex 的规则无法执行。</p>,
  codexBin: (
    <p>
      可选。Codex 命令行程序的名字或完整路径。留空时使用 <Code>codex</Code>。
    </p>
  ),
  cursorEnabled: <p>允许规则使用本机 Cursor Agent。关闭后，适配器选了 Cursor 的规则无法执行。</p>,
  cursorBin: (
    <p>
      可选。Cursor Agent 命令行的名字或完整路径。留空时使用 <Code>agent</Code>。在 Windows 上如果没填，会优先查找本机已安装的 Cursor Agent。
    </p>
  ),
  doubaoEnabled: (
    <p>允许规则使用火山方舟上的豆包。关闭后，适配器选了豆包的规则无法执行。API Key 不要写在这张卡片里。</p>
  ),
  doubaoBaseUrl: (
    <p>
      豆包接口地址。留空保存后使用 <Code>https://ark.cn-beijing.volces.com/api/v3</Code>。环境变量 <Code>ARK_BASE_URL</Code> 也可以提供。
    </p>
  ),
  doubaoModel: (
    <p>
      规则里没填 model 时使用的模型或接入点 ID。留空保存后默认 <Code>doubao-seed-1-6-250615</Code>，环境变量 <Code>ARK_MODEL</Code> 也可以提供。规则里的 model 优先于这里。
    </p>
  ),
  doubaoSecret: (
    <>
      <p>
        填写「密钥」页里的名称，不是 Key 本身。留空时按 <Code>ARK_API_KEY</Code> 查找。
      </p>
      <p>
        找不到该密钥时，再看环境变量 <Code>ARK_API_KEY</Code> 或 <Code>DOUBAO_API_KEY</Code>。
      </p>
    </>
  ),
  commandEnabled: (
    <p>
      允许规则把适配器设为 command，直接执行本机命令。具体命令和 <Code>{"{prompt}"}</Code> 写在每条规则里，不在这里。
    </p>
  ),
  hubHost: (
    <p>
      Hub 自己监听的地址。默认 <Code>127.0.0.1</Code>，表示只接受本机连接。这不是控制台右上角的连接地址。
    </p>
  ),
  hubPort: (
    <p>
      Hub 端口，必须是 0 到 65535 的整数。默认 <Code>3350</Code>。
    </p>
  ),
  hubPublicUrl: (
    <p>
      可选。卡片里「打开卡片」使用的对外根地址，例如 <Code>https://example.com</Code>。留空时用上面的 host 和 port 拼出链接。
    </p>
  ),
  hubTimezone: (
    <p>
      Hub 的默认时区，必须是有效时区名。默认 <Code>Asia/Shanghai</Code>。定时规则没有单独填时区时，按这里计算几点运行。
    </p>
  ),
  workerEnabled: <p>打开后，Hub 会在本机启动一个 Worker 来领取并执行任务。关掉则不会自动跑 Agent。</p>,
  workerName: (
    <p>这个 Worker 领取任务时用来标识自己的名字。同一台 Hub 上建议不要和别的 Worker 重名。</p>
  ),
  workerCapacity: <p>同时最多执行几条运行。必须是大于等于 1 的整数，默认 2。满了就会等正在跑的任务结束再领下一条。</p>,
  workerPoll: (
    <p>
      暂时没有任务时，向 Hub 等待新任务的最长时间，单位毫秒。必须是大于等于 0 的整数，默认 30000，也就是 30 秒。
    </p>
  ),
};

export const channelHelp = {
  web: (
    <p>控制台通道。规则勾选 web 后，产生的卡片会登记到这里，可在「卡片」页处理审批和通知。</p>
  ),
  desktop: (
    <p>
      向本机桌面发通知。打开后，Hub 才会投递规则里勾选了 desktop 的卡片。macOS 使用系统通知，Linux 需要 notify-send，Windows 使用系统通知。
    </p>
  ),
  feishuEnabled: (
    <p>打开后，Hub 才会把规则里勾选了 feishu 的卡片推到飞书。推送使用下面的机器人 Webhook 地址，地址本身要存成密钥。</p>
  ),
  feishuWebhook: (
    <>
      <p>填写密钥名称，不是飞书地址。该密钥的值应是飞书自定义机器人的 Webhook 地址。</p>
      <p>
        留空时会改用名为 <Code>FEISHU_WEBHOOK_URL</Code> 的密钥。请先到「密钥」页保存地址。
      </p>
    </>
  ),
  feishuAppId: (
    <p>可选，飞书应用的 App ID，会写入配置。当前发卡片走的是上面的机器人 Webhook，不会用这个应用 ID 去推送。</p>
  ),
  feishuAppSecret: (
    <p>填写密钥名称，不是 App Secret 原文。值请保存到「密钥」页。当前推送卡片不读取这项。</p>
  ),
  webhookEnabled: <p>打开后，Hub 才会把规则里勾选了 webhook 的卡片 POST 到你配置的地址。</p>,
  webhookPreset: (
    <>
      <p>选择对方能识别的消息格式。</p>
      <ul>
        <li>钉钉、企业微信：Markdown。</li>
        <li>Slack：区块消息。</li>
        <li>Discord：嵌入卡片。</li>
        <li>自定义：包含卡片内容和打开链接的 JSON。</li>
      </ul>
    </>
  ),
  webhookUrl: (
    <>
      <p>填写密钥名称，其值是接收地址。不要把网址直接填在这里。</p>
      <p>
        留空时改用名为 <Code>WEBHOOK_URL</Code> 的密钥。请先到「密钥」页保存地址。
      </p>
    </>
  ),
  githubEnabled: (
    <p>
      登记 GitHub 来源。把仓库 Webhook 指到 Hub 的 <Code>/v1/in/github</Code>，规则触发器里的 source 填 <Code>github</Code>。是否校验签名取决于下面能不能找到密钥。
    </p>
  ),
  githubSecret: (
    <>
      <p>
        填写密钥名称，不是签名原文。常见名称是 <Code>GITHUB_WEBHOOK_SECRET</Code>。
      </p>
      <p>
        留空时还会尝试 <Code>GITHUB_SECRET</Code>、<Code>GITHUB_WEBHOOK_SECRET</Code>，以及名为 <Code>github</Code> 的密钥。只要找到一个，请求就必须带正确的 <Code>X-Hub-Signature-256</Code>；一个都没有则不校验。
      </p>
    </>
  ),
  gitlabEnabled: (
    <p>
      登记 GitLab 来源。Webhook 地址是 Hub 的 <Code>/v1/in/gitlab</Code>，规则里的 source 填 <Code>gitlab</Code>。是否校验取决于下面能不能找到密钥。
    </p>
  ),
  gitlabSecret: (
    <>
      <p>
        填写密钥名称。它的值要和 GitLab 的 Secret token 一致，Hub 会对照请求头 <Code>X-Gitlab-Token</Code>。常见名称是 <Code>GITLAB_WEBHOOK_SECRET</Code>。
      </p>
      <p>
        留空时还会尝试 <Code>GITLAB_SECRET</Code>、<Code>GITLAB_WEBHOOK_SECRET</Code>，以及名为 <Code>gitlab</Code> 的密钥。找不到密钥则不校验。
      </p>
    </>
  ),
};

export const secretHelp = {
  name: (
    <>
      <p>给通道、来源或豆包引用的名字。页面只显示名字和是否已配置，不会显示原来的值。</p>
      <p>可以点上面的常用名称，也可以自己输入。同名再次保存会覆盖旧值。</p>
    </>
  ),
  value: (
    <p>真正的密钥、地址或令牌。输入时会遮住。提交后控制台不再回显，删除后也不能从这里找回。不要把这类内容写进规则的任务说明。</p>
  ),
};

export const hubConnectionHelp = {
  baseUrl: (
    <>
      <p>这个控制台去连接哪一个 Hub。留空表示和当前网页同源；本地开发时由 Vite 转发到 <Code>http://127.0.0.1:3350</Code>。也可以填写完整地址。</p>
      <p>这不是 Hub 自己的监听地址。监听地址在「Agent」页的 Hub 设置里。</p>
    </>
  ),
  token: (
    <p>
      可选。Hub 要求登录时，填写 Bearer 令牌。填写后，实时更新会带上 Authorization，不再使用不能附加请求头的 EventSource。令牌保存在本机浏览器里，不会写进规则。
    </p>
  ),
};
