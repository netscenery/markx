# MarkX

[English](README.md) | **简体中文**

[![Official MCP Registry](https://img.shields.io/badge/MCP%20Registry-io.github.netscenery%2Fmarkx-0A7B83)](https://registry.modelcontextprotocol.io/)
[![netscenery/markx MCP server](https://glama.ai/mcp/servers/netscenery/markx/badges/score.svg)](https://glama.ai/mcp/servers/netscenery/markx)

MarkX 是一套 Apache-2.0 的结构化 Markdown 阅读/编辑工具，外加确定性的 Go / MCP 引擎。AI 负责起草，人负责审阅。桌面端以阅读为先，并可导出 PDF 和 Word。解析器本身不依赖 AI。

标准 `.md` 保持干净、可移植。MarkX 另外提供可选的增强结构化 Markdown：`.mx` 文件用 `<!-- markx:sec:... -->` 注释保存稳定的章节 ID。写不写这种语法都可以。

## 先打开一份样例

克隆本仓库后，用桌面应用打开 [`examples/quickstart.md`](examples/quickstart.md)。这是一份较长的设计说明，里面有标题、表格、代码块和 Mermaid 图，适合马上试用大纲、批注和导出。带可选章节 ID 的同一份文档是 [`examples/quickstart.mx`](examples/quickstart.mx)。

如果要试 MCP，在仓库目录启动服务，再让客户端先看大纲：

```sh
npx -y markx-mcp
```

然后调用 `markx_outline`，把 `path` 设为 `examples/quickstart.md`，再用返回的某个章节 id 调用 `markx_read`。更多样例见 [`examples/README.md`](examples/README.md)。

## 安装

优先用下面三种方式。目标机器不需要 Docker、Go，也不需要先克隆仓库（桌面安装包和 `npx` 都已带上引擎）。

### 任意 MCP 客户端（`npx`）

npm 包 `markx-mcp` 会启动 stdio 服务，并已包含 macOS、Linux、Windows 的 `markx` 二进制（amd64 与 arm64）。需要 Node 18+。相对路径按客户端的工作目录解析。

```sh
npx -y markx-mcp
```

Cursor（`mcp.json`）：

```json
{
  "mcpServers": {
    "markx": {
      "command": "npx",
      "args": ["-y", "markx-mcp"]
    }
  }
}
```

Codex（ChatGPT）：

```sh
codex mcp add markx -- npx -y markx-mcp
```

如果当前系统或架构没有捆绑二进制，服务会回退到 `PATH` 上的 `markx`，或环境变量 `MARKX_BINARY`。

### 桌面编辑器

从 [最新 Release](https://github.com/netscenery/markx/releases/latest) 下载未签名的桌面安装包：

- macOS Apple Silicon：`MarkX-darwin-arm64.zip`
- macOS Intel：`MarkX-darwin-amd64.zip`
- Windows：`MarkX-windows-amd64-installer.exe`
- Linux：`MarkX-linux-amd64.tar.gz`

这些包在 GitHub 托管的 runner 上构建。macOS 包没有 Developer ID 签名，也没有公证；Windows 包没有 Authenticode 签名。如果某个 Release 还没有 Intel 压缩包，可在 Intel Mac 上本地构建：`desktop/scripts/desktop-build.sh darwin/amd64 <version>`。

**macOS 首次打开：** 解压后把 `MarkX.app` 拖到“应用程序”，然后任选一种方式：

1. 右键 `MarkX.app`，选择 **打开**，再确认 **打开**。
2. 或者打开 **系统设置 → 隐私与安全性**，选择 **仍要打开**（Open Anyway）。
3. 可选：如果系统仍拦截，或提示应用已损坏，可清除隔离属性：

```sh
xattr -dr com.apple.quarantine /Applications/MarkX.app
```

Windows 上如果出现 SmartScreen，选择 **更多信息 → 仍要运行**。Linux 需要 GTK 3 和 WebKit2GTK 4.1。打包说明、首次打开步骤和后续更新计划见 [`desktop/README.md`](desktop/README.md)。

### DeepSeek Harness

插件已发布为 [`dsh-markx`](https://www.npmjs.com/package/dsh-markx)，并已包含 `markx` 二进制：

```sh
dsh plugin --profile <name> add dsh-markx
```

分步说明见 [`integrations/dsh/README.md`](integrations/dsh/README.md)。

## 桌面端能做什么

MarkX 桌面编辑器面向会长期改动的规格、PRD 和技术文档，支持 macOS、Windows 和 Linux。

- 标准 `.md` 保持干净；可选 `.mx` 用注释保存稳定章节 ID
- 完全离线，不依赖 AI
- 渲染视图与源码编辑
- 实时大纲：折叠、展开、跳转到章节
- 文件从磁盘重新载入后，可查看章节级变更
- 其他工具改写当前文件时实时重新载入，并尽量保持当前章节位置；未保存的本地修改会等你确认后再覆盖
- 本地章节批注，只存在这台机器上
- 可选的自动标题编号，不改源 Markdown
- 结构诊断：失效链接、重复标题、不稳定锚点，以及写死的 “see section 3.2” 这类引用
- 移动或删除章节前预览影响范围
- 导出带编号的 Markdown、HTML、PDF 和 Word（`.docx`）

![MarkX 编辑器展示大纲和文档页面](docs/images/editor-prd.png)

## 给编程助手用

同一套纯 Go、确定性的 Mirror JSON 引擎提供 `markx_outline`、`markx_read`、`markx_links`、`markx_diagnostics` 和 `markx_edit`，可用于 Cursor、Codex、ChatGPT、Grok Build、DeepSeek Harness 和 Antigravity。每次只返回一个章节，或只做一次结构化编辑，模型不必整文件读写。

计数使用 `tiktoken`（`cl100k_base`）。对照基线是带行号的整文件阅读。MarkX 则是一次 `markx_outline` 加一次 `markx_read`。

| 文档 | 规模 | 整文件阅读 | 大纲 + 一个章节 | 比例 |
| --- | --- | ---: | ---: | ---: |
| [Kubernetes Deployment](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) | 68 KB，39 个章节 | 20,701 | 3,954 | 5.2× |
| [Node.js ESM 文档](https://nodejs.org/api/esm.html) | 50 KB，47 个章节 | 17,422 | 4,718 | 3.7× |
| 内部设计文档 | 258 KB，5,296 行，181 个章节 | 100,680 | 19,935 | 5.1× |

在 Kubernetes 文档里改 1 段，MarkX 大约 7,440 tokens；整文件重写约 36,751，整文件补丁约 20,748。长文档、每次只动少数章节时收益更明显。大约 20 KB 的文件，两种做法差不多。

### 其他安装方式

MarkX 已列入 [Official MCP Registry](https://registry.modelcontextprotocol.io/)，名称为 [`io.github.netscenery/markx`](https://registry.modelcontextprotocol.io/v0.1/servers?search=markx)。优先使用 `npx -y markx-mcp`。Docker 仍可作为备选，需要把 Markdown 所在目录挂进去：

```sh
docker run -i --rm -v "$PWD:/work" -w /work ghcr.io/netscenery/markx-mcp:0.2.1
```

Cursor 插件、Codex 插件和其他宿主的安装步骤与英文 README 相同，见 [Install](README.md#install) 以及 [`integrations/README.md`](integrations/README.md)。

命令行也可以直接用：

```sh
curl -fsSL https://raw.githubusercontent.com/netscenery/markx/main/scripts/install-markx.sh | sh
markx outline examples/quickstart.md
markx read examples/quickstart.md --section sec_...
markx diagnostics examples/quickstart.md
markx convert examples/quickstart.md --to pdf --out examples/quickstart.pdf
markx convert examples/quickstart.md --to docx --backend builtin
```

PDF 和 DOCX 默认走内置离线转换。如果本机已安装 Pandoc，并且你想改用它，加上 `--backend pandoc`。

从源码构建：`go build -o markx ./cmd/markx`。

## 为什么需要结构

Markdown 便于携带，但多数工具只负责把文本渲染出来。长期维护的文档还需要：

- 稳定的章节身份
- 块范围和哈希
- 文档大纲
- 明确的链接解析
- 失效链接、写死章节号等问题的诊断
- 移动或删除章节前的影响预览
- 草稿、预览、再写回源文件的编辑流程

MarkX 提供这些能力下面的确定性文档模型。Agent 工具目前还不会在章节之间建知识图谱，大纲一次返回完整标题树。

## 核心流程

```text
Markdown 源文件
  -> 确定性解析器
  -> Mirror JSON
  -> 阅读器 / 编辑器 / CLI / 集成
  -> 可选的 AI 语义层
```

Mirror JSON 包含文档元数据、带稳定 ID 的章节、带源码范围的块、链接、诊断，以及用于检测变更的哈希。

## 可选的 `.mx`

把 `.md` 转成 `.mx` 会在标题前写入 `<!-- markx:sec:... -->`。阅读时这些标记会被去掉，普通 Markdown 工具仍能打开转换前的 `.md`。

```sh
markx convert examples/quickstart.md --to mx
markx convert examples/quickstart.mx --to md
```

## 反馈

欢迎按 Apache 2.0 贡献。较大改动请先开 issue。缺陷报告和功能建议请用仓库里的模板：[bug report](.github/ISSUE_TEMPLATE/bug_report.yml)、[feature request](.github/ISSUE_TEMPLATE/feature_request.yml)。

产品需求见 [docs/PRD.md](docs/PRD.md)。桌面打包与首次打开见 [desktop/README.md](desktop/README.md)。插件的隐私与条款见 [PRIVACY.md](PRIVACY.md) 和 [TERMS.md](TERMS.md)。

MarkX 使用 Apache License 2.0，覆盖核心引擎、CLI、Mirror JSON 与 `.mx` 约定、宿主插件、阅读器和桌面编辑器。见 [LICENSE](LICENSE)。
