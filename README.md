# MergeParley

[English](#english) | [中文](#中文)

---

<a id="english"></a>

## English

### What it is

MergeParley audits a **fleet of parallel AI coding-agent patches** before you merge them. When several agents work in isolated git worktrees, `git merge` only detects textual conflicts. It cannot tell you that two agents implemented the same function, that one changed a signature while another still calls the old one, or that two agents pinned the same dependency to different versions.

MergeParley reads one unified diff per agent and applies 18 deterministic rules across five dimensions. No LLM, no network calls, no LLM API key. It is designed to sit in CI or run locally with a one-page console.

Why this exists: the dominant 2026 agent workflow gives every agent its own worktree (orca, Claude Code fleets, Codex swarms). The bottleneck moved from *writing code* to *deciding whether parallel code can coexist*. MergeParley is that decision layer.

### Features

- **Overlap** — identical added-line positions, same function edited by multiple agents, contention hotspots, duplicate file creation.
- **Duplication** — duplicate exported symbols, near-identical function bodies via 4-token shingle Jaccard, oversized additive patches in contested directories.
- **Signature** — old-arity call sites after a signature change, calls to removed symbols, conflicting constant values.
- **Dependency** — conflicting version pins, removed-but-still-imported packages, multiple agents rewriting lockfiles.
- **Hygiene** — unresolved merge markers, credential-shaped strings, absolute developer paths, source changes without tests, generated artifacts.
- **Verdict gate** — 100-point score, A/B/C/D/F grade, `pass` / `review` / `fail`, exit code `0` / `1` for CI.
- **Local console** — score ring, five dimension bars, evidence cards with agent attribution, severity filters, and a paste-your-own-patches panel.
- **Zero runtime dependencies** — Node.js 22 built-ins only.

### Quick start

```bash
git clone https://github.com/Eileenes/MergeParley.git
cd MergeParley
npm install
npm run build

# Bundled calibration fleets
node dist/cli.js --demo clean      # 100/A/pass
node dist/cli.js --demo risky      # 62/C/review
node dist/cli.js --demo broken     # 38/F/fail

# Your own patches: one .patch or .diff file per agent
node dist/cli.js --patches ./patches --format markdown

# Local console
node dist/cli.js serve --port 7396
# open http://127.0.0.1:7396/?demo=broken

# Docker
docker compose up --build
```

A patch directory looks like this:

```text
patches/
  agent-auth.patch
  agent-search.patch
  agent-payments.diff
```

Each file is a standard unified diff. The file stem becomes the agent name.

### API documentation

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Liveness probe → `{ "ok": true, "service": "MergeParley", "version": "1.0.0" }` |
| `GET` | `/api/demo?case=clean\|risky\|broken` | Run the bundled fleet and return a full `AuditResult` |
| `POST` | `/api/audit` | Audit submitted patches |
| `GET` | `/` | Local console |

`POST /api/audit` body:

```json
{
  "caseName": "my-fleet",
  "patches": [
    { "id": "agent-a", "raw": "diff --git a/src/a.ts b/src/a.ts\n..." },
    { "id": "agent-b", "raw": "diff --git a/src/b.ts b/src/b.ts\n..." }
  ]
}
```

AuditResult shape:

```json
{
  "score": 62,
  "grade": "C",
  "verdict": "review",
  "agents": ["agent-alpha", "agent-beta", "agent-gamma"],
  "filesTouched": 8,
  "dimensions": [{ "dimension": "overlap", "score": 76.6, "findings": 2 }],
  "findings": [{ "rule": "D101", "dimension": "duplication", "severity": "error", "title": "...", "detail": "...", "agents": [], "files": [], "evidence": "..." }],
  "counts": { "error": 4, "warn": 2, "info": 0 },
  "capsApplied": ["D101→68", "S101→62"]
}
```

Rules and severities:

| Dimension | Rules | Weight |
|---|---|---:|
| overlap | O101, O102, O104, O105 | 0.26 |
| duplication | D101, D102, D104 | 0.24 |
| signature | S101, S102, S104 | 0.20 |
| dependency | P101, P102, P103 | 0.16 |
| hygiene | H101, H102, H103, H105, H106 | 0.14 |

Scoring: each rule contributes severity points (error 9, warn 4, info 1), repeated hits are discounted to 45%, each dimension is mapped to `100 − raw × 2.6`, dimensions are weighted, then rule-specific and error-count caps are applied. Grade thresholds: A ≥ 90, B ≥ 75, C ≥ 60, D ≥ 45, F < 45.

### Tech stack

- **Language:** TypeScript 5.7 strict, Node.js 22, zero runtime dependencies
- **Parser:** hand-written unified diff parser (git headers, hunks, added/removed/context lines)
- **Analysis:** symbol extraction for TS/JS/Python/Go/Rust, 4-token shingle similarity, import/version-pin extraction, hand-written flag parser
- **Console:** vanilla HTML/CSS/JS served by Node's built-in `http` module
- **Tests:** Vitest
- **Deployment:** multi-stage Dockerfile (node:22-alpine → node:22-alpine), non-root, read-only root filesystem, dropped capabilities, compose file

### Limitations

MergeParley analyses patch text, not a live repository. It does not execute code, resolve types, or prove that the merged tree compiles. It deliberately reports "no findings" honestly rather than inventing risks. Treat it as a pre-merge review gate, not a compiler.

### License

MIT — see [LICENSE](LICENSE).

---

<a id="中文"></a>

## 中文

### 它是什么

MergeParley 在合并前审查**一群并行 AI 编程 Agent 的补丁**。当多个 Agent 各自在独立的 git worktree 里干活时，`git merge` 只会报文本冲突。它不会告诉你：两个 Agent 实现了同一个函数、一个改了函数签名而另一个还在按旧签名调用、或者两个 Agent 把同一个依赖锁到了不同版本。

MergeParley 读取每个 Agent 的一份 unified diff，用五个维度上的 18 条确定性规则做对账。不调用大模型、不发网络请求、不需要 API key。可以放在 CI 里，也可以本地起一个单页控制台看证据。

为什么做这个：2026 年主流 Agent 工作流已经变成「每个 Agent 一个 worktree」（orca、Claude Code 舰队、Codex swarm）。瓶颈从*写代码*转移到了*判断并行写出来的代码能不能共存*。MergeParley 就是这层判断。

### 功能

- **改动重叠** —— 同一新行位置被两个补丁新增、同一函数被多个 Agent 修改、热点文件、重复创建同一文件。
- **重复劳动** —— 重复导出符号、4-token shingle Jaccard 识别近似函数体、在争夺激烈目录里塞进超大补丁。
- **契约断裂** —— 签名改了但还有旧参数个数的调用、调用被删除的符号、同名常量值冲突。
- **依赖冲突** —— 同一依赖被锁到不同版本、依赖被删掉却仍被 import、多个 Agent 同时改 lockfile。
- **补丁卫生** —— 残留冲突标记、疑似密钥、硬编码绝对路径、改源码没测试、把构建产物提交进来。
- **门禁结论** —— 100 分制、A/B/C/D/F 评级、`pass` / `review` / `fail` 三态，CI 用退出码 `0` / `1` 判断。
- **本地控制台** —— 分数环、五维条、带 Agent 归属的证据卡、严重度筛选、可粘贴自有补丁的面板。
- **零运行时依赖** —— 只用 Node.js 22 内置模块。

### 快速开始

```bash
git clone https://github.com/Eileenes/MergeParley.git
cd MergeParley
npm install
npm run build

# 内置三档标定样本
node dist/cli.js --demo clean      # 100/A/pass
node dist/cli.js --demo risky      # 62/C/review
node dist/cli.js --demo broken     # 38/F/fail

# 审查你自己的补丁：每个 Agent 一份 .patch 或 .diff
node dist/cli.js --patches ./patches --format markdown

# 本地控制台
node dist/cli.js serve --port 7396
# 打开 http://127.0.0.1:7396/?demo=broken

# Docker
docker compose up --build
```

补丁目录长这样：

```text
patches/
  agent-auth.patch
  agent-search.patch
  agent-payments.diff
```

每个文件是标准 unified diff，文件名（去掉扩展名）就是 Agent 名字。

### API 文档

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/health` | 存活探针 → `{ "ok": true, "service": "MergeParley", "version": "1.0.0" }` |
| `GET` | `/api/demo?case=clean\|risky\|broken` | 跑内置样本，返回完整 `AuditResult` |
| `POST` | `/api/audit` | 审查提交的补丁 |
| `GET` | `/` | 本地控制台 |

`POST /api/audit` 请求体：

```json
{
  "caseName": "my-fleet",
  "patches": [
    { "id": "agent-a", "raw": "diff --git a/src/a.ts b/src/a.ts\n..." },
    { "id": "agent-b", "raw": "diff --git a/src/b.ts b/src/b.ts\n..." }
  ]
}
```

AuditResult 结构：

```json
{
  "score": 62,
  "grade": "C",
  "verdict": "review",
  "agents": ["agent-alpha", "agent-beta", "agent-gamma"],
  "filesTouched": 8,
  "dimensions": [{ "dimension": "overlap", "score": 76.6, "findings": 2 }],
  "findings": [{ "rule": "D101", "dimension": "duplication", "severity": "error", "title": "...", "detail": "...", "agents": [], "files": [], "evidence": "..." }],
  "counts": { "error": 4, "warn": 2, "info": 0 },
  "capsApplied": ["D101→68", "S101→62"]
}
```

规则与严重度：

| 维度 | 规则 | 权重 |
|---|---|---:|
| 改动重叠 | O101、O102、O104、O105 | 0.26 |
| 重复劳动 | D101、D102、D104 | 0.24 |
| 契约断裂 | S101、S102、S104 | 0.20 |
| 依赖冲突 | P101、P102、P103 | 0.16 |
| 补丁卫生 | H101、H102、H103、H105、H106 | 0.14 |

评分方式：每条规则贡献严重度分值（error 9、warn 4、info 1），重复命中按 45% 折扣，每维映射为 `100 − raw × 2.6`，按权重汇总，再套规则级与错误数级封顶。评级阈值：A ≥ 90、B ≥ 75、C ≥ 60、D ≥ 45、F < 45。

### 技术栈

- **语言**：TypeScript 5.7 strict、Node.js 22、零运行时依赖
- **解析器**：手写 unified diff 解析（git 头、hunk、增删行、上下文行）
- **分析**：TS/JS/Python/Go/Rust 符号抽取、4-token shingle 相似度、import 与版本锁抽取、手写 flag 解析
- **控制台**：原生 HTML/CSS/JS，由 Node 内置 `http` 模块提供
- **测试**：Vitest
- **部署**：多阶段 Dockerfile（node:22-alpine → node:22-alpine），非 root、只读根文件系统、丢弃 capabilities、compose 文件

### 边界

MergeParley 分析的是补丁文本，不是活仓库。它不执行代码、不做类型解析、也不保证合并后的树一定能编译。它会诚实地报「没有发现」而不是编造风险。把它当成合并前的评审门禁，不是编译器。

### License

MIT —— 见 [LICENSE](LICENSE)。
