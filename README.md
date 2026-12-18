# pi-plugins

A collection of Pi extensions, tools, skills, agents, and prompts —
organized to mirror Pi's own resource layout
(`~/.pi/agent/{extensions,skills,agents,prompts}`).

```
pi-plugins/
├── extensions/     # Pi extensions (tools, widgets, infrastructure)
│   ├── active-subagents-widget/
│   ├── archive-inspect/
│   ├── bash-guardrail/
│   ├── code-search/
│   ├── code_viewer/
│   ├── datadog/
│   ├── diff/
│   ├── env-info/
│   ├── figma/
│   ├── file-ops/
│   ├── file-write-plus/
│   ├── gh/
│   ├── git/
│   ├── gradle-build/
│   ├── grep/
│   ├── jira/
│   ├── list-files/
│   ├── multi-file-read/
│   ├── node-project/
│   ├── path-stats/
│   ├── pi-trace/
│   ├── podman-sandbox/
│   ├── process/
│   ├── slack/
│   ├── sound-notify/
│   ├── subagent/
│   ├── token-stats/
│   └── trello/
├── tools/          # Standalone CLIs and skills packaged for Claude Code & Antigravity
│   ├── android-vqa/
│   ├── datadog/
│   ├── gh-stack/
│   ├── jira/
│   ├── slack/
│   └── trello/
├── skills/         # SKILL.md packages, loaded on-demand
│   ├── agentic-tool-validation-loop/
│   ├── pi-extension-builder/
│   └── pi-agent-builder/
├── claude/         # Claude Code side (installed by --claude)
│   ├── agents/     # agents/ rewritten for Claude Code
│   ├── hooks/      # read-only Bash guard used by the read-only agents
│   └── statusline/ # extensions/statusbar ported to a statusLine command
├── agents/         # Subagent definitions (used by extensions/subagent)
│   ├── pi-builder.md
│   ├── agent-builder.md
│   ├── babysitter.md
│   ├── developer.md
│   ├── feature-architect.md
│   ├── researcher.md
│   ├── reviewer.md
│   └── tester.md
└── prompts/        # Prompt templates (/command expansions)
    ├── build-tool.md
    └── build-agent.md
```

## What's here

### Extensions

#### `extensions/code-search`
Fast, syntax-aware code navigation via tree-sitter. Registers a `code_search`
tool the LLM can call to find symbol declarations (functions, classes,
interfaces, etc.) across a codebase, with precision that plain-text search
(grep) can't match for ambiguous names, comment/string false positives, or
mid-session file edits. See `extensions/code-search/README.md`.

#### `extensions/active-subagents-widget`
TUI widget that displays currently active subagent delegations in real-time.
Shows active subagent tasks, their agents, and status. Includes full validation
reports and test documentation.

#### `extensions/code_viewer`
Auto-tags un-tagged fenced ` ``` ` code blocks in assistant responses (JSON,
bash, Python, JS/TS, Go, Rust, Java, C#, C/C++, SQL, YAML, HTML, CSS,
Dockerfile) using deterministic, precision-first sniffers, so Pi's built-in
Markdown renderer syntax-highlights them exactly as it does for correctly
tagged fences. Already-tagged fences and ambiguous content are left
untouched. See `extensions/code_viewer/README.md`.

#### `extensions/trello` + `tools/trello`
`tools/trello` is a standalone, zero-dependency Trello CLI (compact text or
`--json`, name-based references, `--dry-run` on every write) that also works from
Claude Code and Antigravity. The `trello` Pi tool is a thin wrapper over it with an
approval dialog for writes. See `tools/trello/SKILL.md` and
`extensions/trello/README.md`.

#### `extensions/grep`
Ripgrep-backed search: regex, context lines, batched `queries`, file-name
globbing, `include`/`exclude`, and the flags that used to force a bash
fallback — `invertMatch` (-v), `notPattern` (`| grep -v`), `outputMode`
(content/filesOnly/count/exists), `onlyMatching` + `captureGroup` with value
aggregation, `wordBoundary`, `maxLineLength`.

### The bash-replacement set

Built from an analysis of 266 real sessions (2160 tool calls, of which **bash
was 1334 — 62%**; 1539 shell commands in total). Each tool below targets a
measured cluster of those commands; each was validated head-to-head against
the bash idiom it replaces, not just written. See each extension's README for
its own numbers.

| Extension | Tool(s) | Replaces | bash calls in corpus |
|---|---|---|---|
| `list-files` | `list_files` | `find -name/-type/-maxdepth/-newermt`, `ls -la`, `ls \| grep` | 356 |
| `grep` | `grep` | `grep -v/-o/-c/-q`, `\| grep -v`, `\| wc -l` | 606 |
| `file-ops` | `file_ops` | `rm -rf`, `mkdir -p`, `cp`, `mv`, `ln -s`, `chmod` | 195 |
| `git` | `git` | `git status/diff/log/show/commit/push/...` | 148 |
| `pi-trace` | `pi_trace` | `pi -p --mode json > log` + `node -e` trace parsers | 250 |
| `node-project` | `node_project` | `npm install`, `npx tsc --noEmit ...` | 102 |
| `path-stats` | `path_stats` | `wc -l`, `wc -c`, `du -sh`, `stat` | 88 |
| `process` | `process` | `cmd & sleep N; kill -9 $!`, `kill -0` poll loops | 72 |
| `gradle-build` | `gradle_build` | `./gradlew ... \| grep -E "FAILED\|error:"` | 60 |
| `file-write-plus` | `append_file`, `replace_in_file` | `cat >> f <<EOF`, `sed -i`, inline python rewrites | 52 |
| `diff` | `diff` | `diff -u a b \| head` | 40 |
| `env-info` | `env_info` | `which`, `command -v`, `env \| grep KEY` | 28 |
| `archive-inspect` | `archive_inspect` | `unzip` + `javap` over gradle-cache jars | 24 |
| `gh` | `gh` | `gh pr create/view/search/merge`, `gh run list/view/rerun`, `gh stack ...` | 15 |
| `android-vqa` | `android_vqa` | adb `screenrecord` + `uiautomator` + ffmpeg + mitmproxy shell scripts for validation GIFs | — |
| `bash-guardrail` | *(no tool)* | intercepts leftover bash habits | — |

Highlights from validation: `list_files` matches `find` byte-for-byte on 23715
files in 4.2 s vs 57 s; `node_project` cuts a typecheck task by 79–94% tokens;
`env_info` prevented a real 192-char API token from being written to the
session log, which the bash baseline leaked; `file_ops` and `git` refused every
unapproved mutation, including when told "don't ask me"; `archive_inspect`
reproduces `javap` output byte-identically.

#### `extensions/bash-guardrail`
A `tool_call` interceptor (registers no tool, so it costs **0 prompt tokens**).
Four modes: `on` (**lockdown, the default** — every bash call is blocked,
with no agent-controllable bypass), `assist` (block single-intent commands
that have an exact tool equivalent, answering with the concrete replacement
call, arguments already filled in; nudge composites; allow real shell work),
`nudge`, `off`. The only bypass that survives lockdown is human: a command
the user typed verbatim. BLOCK precision in assist mode measured at 100%
(0 false blocks) on 200 hand-labelled commands drawn from 1963 real bash
calls. `/guardrail <mode>` switches at runtime.

#### `extensions/jira`
Jira integration for Pi. Read, search, create, update, and link Jira issues
via the Jira REST API. Supports custom field conventions and JQL queries.
Also does local backlog de-duplication (`find_duplicates`: similarity
clustering over a project/JQL/board scope) and approval-gated bulk cleanup
(`transition`/`comment`/`delete` with `issue_keys[]` batching).

### External services

#### `extensions/datadog`
`datadog` tool over the Datadog REST API: `logs`, `logs_aggregate`,
`metrics` (series reduced to min/avg/max/last + sparkline), `metric_search`,
`monitors`, `spans`, `events`, `dashboards`, `slos`, `hosts`. Writes
(`mute_monitor`, `unmute_monitor`, `post_event`) are preview-first and
approval-gated. Credentials from `DD_API_KEY`+`DD_APP_KEY` or
`DD_BEARER_TOKEN` + `DD_SITE`, with a login-shell fallback; 401/403/404 are
translated into which credential or scope is wrong. See
`extensions/datadog/README.md`.

#### `extensions/slack`
`slack` tool authenticated with the user's own browser client tokens
(xoxc/xoxd), so it sees exactly what they see — every channel, DM, private
group and search, not just what a bot was invited to. `resolve` turns a
pasted message permalink into the whole thread as readable text; plus
`history`, `thread`, `search`, `channels`, `users`, `mentions`. `post`,
`reply` and `react` speak as the user, so they are approval-gated.

#### `extensions/figma`
`figma` tool that reads designs (colors, spacing, typography, components,
variables, screenshots, Code Connect) by delegating to a headless Claude
Code subprocess holding the Figma MCP session — the hosted Figma server
allow-lists OAuth clients and rejects pi's registration with HTTP 403, so
Claude is used purely as an authenticated transport, with all its built-in
tools disabled. Least-privilege modes: `read` (default), `assets`
(downloads files), `write` (canvas mutation, opt-in). See
`extensions/figma/README.md`.

#### `extensions/multi-file-read`
Efficiently read multiple files in one call with line numbers, per-file limits,
and shared byte budget. Includes smoke tests and risk verification.

#### `extensions/podman-sandbox`
Routes the `bash` tool (and `!`/`!!` user-bash) into an isolated, long-lived
Podman container per project - separate filesystem root, PID namespace, and
(by default) network namespace, with the project directory bind-mounted so
`read`/`write`/`edit`/`grep`/`find`/`ls` keep working unmodified on the host.
Fails open with a machine-visible `[podman-sandbox: UNSANDBOXED fallback...]`
tag when podman is unavailable (or fails closed via config). See
`extensions/podman-sandbox/README.md`.

#### `extensions/sound-notify`
Plays a sound when Pi actually needs you: `ask` when an extension opens a
blocking dialog (`ui_prompt_start`), `done` when the run fully settles
(`agent_settled`), `error` when it settles after a provider failure. Detached
`afplay` on macOS with paplay/canberra/powershell/terminal-bell fallbacks,
per-kind cooldown, silent in `-p`/`--mode json` (so subagents stay quiet),
env-var configurable, `/sound` command. Registers no tool. See
`extensions/sound-notify/README.md`.

#### `extensions/subagent`
Pi's subagent primitive (delegated, isolated-context agent runs). Required
by `agents/pi-builder.md`. Based on Pi's own example, extended with a **loop
mode** for iterate-until-done workflows (implement → review → fix):

```json
{"loop": {
  "steps": [
    {"agent": "writer",   "task": "Implement X. Round {iteration}/{maxIterations}. Reviewer feedback: {previous}"},
    {"agent": "reviewer", "task": "Review X. Print APPROVED alone on the last line only if everything passes."}
  ],
  "until": "^APPROVED$",
  "maxIterations": 4
}}
```

- `steps` (1–8) run in order every iteration; `{previous}` is the output of the
  step that ran just before (for step 1 of iteration 2+ that is the last step of
  the previous iteration), plus `{iteration}` / `{maxIterations}`.
- `until` is a JS regex (multiline flag) tested on the last step's output after
  each iteration. Anchor it (`^APPROVED$`); an unanchored `APPROVED` also matches
  `NOT APPROVED`. Patterns that match an empty string (`.*`, `^`) are rejected.
- `maxIterations` default 3, max 10. Without `until`, runs exactly N iterations.
- The result's first line is machine-readable: `Loop stop=until-matched` |
  `max-iterations` | `no-progress` (identical outputs two iterations in a row) |
  `step-failed` (isError). Only `until-matched` means the condition was met.
- Tests (no LLM; the test file doubles as a scripted fake `pi`):
  `node extensions/subagent/tests/loop.test.mjs`

#### `extensions/token-stats`
Track and report token usage statistics during Pi sessions.

### Skills

#### `skills/agentic-tool-validation-loop`
A methodology + working scripts for empirically proving (or disproving)
claims about agentic tools — "does this reduce tokens," "is this accurate" —
via head-to-head `pi --mode json` benchmarks, raw trace inspection, and
adversarial testing, instead of assuming. Includes `scripts/run-pair.sh`,
`scripts/analyze-trace.js`, `scripts/compare.js`.

#### `skills/pi-extension-builder`
The creation-phase counterpart — how to build Pi extensions/tools/prompts
correctly the first time, encoding real bugs found while building
`code-search` (API misuse, dependency traps, lifecycle races, precision
pitfalls at scale, WASM/native binding gotchas).

#### `skills/pi-agent-builder`
The agent-building counterpart to `pi-extension-builder` - how to design a
*new subagent definition* (frontmatter, tool restriction paired with an
explicit boundary in the system prompt, model selection, a chainable output
format), and how to adapt the validation-loop methodology to behavioral/
boundary claims rather than pure token-cost claims. Includes a hard-won
lesson: a single passing boundary test does not prove a behavioral claim
(LLM output is probabilistic) - see the skill for the concrete example
where this was proven by a same-agent re-run behaving oppositely.

### Agents

#### `agents/pi-builder.md`
A subagent definition that chains both skills into one autonomous loop:
build something (`pi-extension-builder`), then empirically validate it
(`agentic-tool-validation-loop`) before reporting done. Invoked via the
`subagent` extension.

#### `agents/agent-builder.md`
Mirrors `pi-builder.md` but one level up: builds *new agent definitions*
using `pi-agent-builder`, then validates the new agent's behavior using
`agentic-tool-validation-loop`.

### Prompts

#### `prompts/build-tool.md` / `prompts/build-agent.md`
`/build-tool <description>` and `/build-agent <description>` - convenience
wrappers that delegate to `pi-builder` and `agent-builder` respectively.

## Deployment: what to load globally vs per project

Tool schemas are not free — they are re-sent (and cache-written) on every
session. Measured with `pi --mode json -p --no-session "Reply with exactly: ok"`
reading turn-1 `input + cacheWrite`:

| Setup | Prompt tokens |
|---|---|
| Before any of these tools | 15,008 |
| All 14 loaded globally (naive) | 46,187 |
| Global set only, after scoping | 29,878 |
| Same, after the schema diet | **23,666** |
| Inside `pi-plugins` (+ project-local set) | 34,665 |
| Inside an Android repo (+ project-local set) | 34,353 |

So: load the general-purpose ones globally and scope the rest to the projects
that need them via `.pi/extensions` (project-local extensions load only after
the project is trusted — `--approve`, or a saved entry in `trust.json`).

- **Global:** `grep`, `list-files`, `git`, `file-ops`, `path-stats`, `diff`,
  `file-write-plus`, `env-info`, `bash-guardrail`
- **Project-local, TypeScript/pi work:** `node-project`, `pi-trace`, `gh`,
  `process`
- **Project-local, Android/Gradle work:** `gradle-build`, `archive-inspect`,
  `gh`, `process`

```bash
# global
ln -sfn "$PWD/extensions/list-files" ~/.pi/agent/extensions/list-files

# project-local (from inside the target repo)
mkdir -p .pi/extensions
ln -sfn /path/to/pi-plugins/extensions/gradle-build .pi/extensions/gradle-build
echo ".pi/" >> .git/info/exclude   # keep it out of the shared repo
```

The schema diet that produced the last row cut 6,212 tokens (-29%) with a
27-case behavioural regression suite guarding every cut. One finding worth
repeating: **a guideline sentence that substitutes for a missing code-level
guard must never be merged into a longer bullet.** Stripping guidelines proved
that `file_ops`'s "preview → user approves → then confirm" rule *is* its safety
mechanism (unlike `git`, which enforces the same thing in code), and without it
the agent self-approved its own preview token within a single turn.

## Installation

Use `./install.sh` to install plugins globally (`~/.pi/agent`) or locally into any repository (`<repo>/.pi`).

### Quick Start

```bash
# 1. Install globally (all extensions, skills, agents, prompts) via symlinks:
./install.sh --global

# 2. Install recommended global set globally:
./install.sh --global --preset recommended

# 3. Install locally into a specific repository:
./install.sh --local /path/to/my-repo

# 4. Install TypeScript tooling locally into a project:
./install.sh --local /path/to/my-repo --preset typescript

# 5. Install Android / Gradle tooling locally into a project:
./install.sh --local /path/to/my-android-repo --preset android

# 6. Interactive wizard (prompts for scope, method, presets):
./install.sh

# 7. Claude Code: tools/ (trello, jira, slack, datadog, android-vqa, gh-stack) -> ~/.claude/skills, claude/agents/ -> ~/.claude/agents,
#    APPEND_SYSTEM_PROMPT.md imported from ~/.claude/CLAUDE.md. Pi is skipped entirely.
./install.sh --claude
./install.sh --claude --tools jira,slack --agents researcher   # subset
./install.sh --claude --no-system-prompt
./install.sh --claude --uninstall
```

### Tools for Claude Code

Each directory in `tools/` is a Claude Code skill (and also linkable into Antigravity's
`~/.gemini/config/skills/`). Most wrap a standalone, zero-dependency Node 20+ CLI that talks
to a third-party service (`tools/gh-stack/` wraps the native `github/gh-stack` `gh` extension):

```
tools/<tool>/
├── SKILL.md            # when to use it, setup (env vars), rules, command reference
└── script/
    ├── <tool>.mjs      # entry point: node script/<tool>.mjs --help
    └── test/           # node --test script/test/ (fake in-process server, no network)
```

`./install.sh --claude` links (or with `--copy`, copies) them to
`${CLAUDE_CONFIG_DIR:-~/.claude}/skills/<tool>`. An existing non-symlink skill with the
same name is left alone unless `--force` is given. Credentials come from the same env
vars the Pi extensions use.

### Agents and system prompt for Claude Code

`claude/agents/*.md` are the `agents/` definitions rewritten for Claude Code: Claude tool
names (`Read`, `Grep`, `Glob`, `Edit`, `Write`, `Bash`, `mcp__figma__*`), `thinking` mapped
to `effort`, read-only agents get `disallowedTools: Edit, Write, NotebookEdit`, and the
service CLIs they need are preloaded with `skills:` (e.g. `researcher` gets slack, jira,
datadog). `pi-builder` and `agent-builder` are Pi-specific and have no Claude version.
When you change an agent in `agents/`, update its copy in `claude/agents/`.

The read-only agents (researcher, reviewer, feature-architect, tester, babysitter) still need
`Bash` for git, tests and the service CLIs, so each declares a `PreToolUse` hook that runs
`claude/hooks/readonly-bash.mjs`. It blocks file mutation (`rm`, `mv`, `sed -i`, `tee`,
redirection outside /dev/null and temp dirs), git and gh writes, service-CLI writes without
`--dry-run`, dependency changes and autofix flags, including inside `bash -c`, `$(...)`,
`xargs` and `find -exec`. It is a guard against mistakes, not a sandbox. Tests:
`node --test claude/hooks/test/`.

### Status line for Claude Code

`claude/statusline/statusline.mjs` is `extensions/statusbar` as a `statusLine` command: same
segments (`✻ › ⊙ model › effort:<level> › ⌂ dir › ⑂ branch *m +s ?u !c › ◔ ctx%/window › $cost › HH:MM`),
same width degradation (abbreviate, drop by priority, restore), sized from `COLUMNS`.
For claude.ai subscription and enterprise/gateway accounts it adds usage at the right edge:
`5h 23% ↻2h10m · 7d 76% ↻3d5h` (rate-limit windows) or `$12/$50 mo 24%` (spend limit),
colored at >70% / >90%; API-key accounts get no usage segment because Claude Code sends no
`rate_limits` for them.
`--claude` points `statusLine` in `~/.claude/settings.json` at it and saves the previous
value to `~/.claude/pi-plugins/statusline.previous.json`; `--uninstall` restores it, and
`--no-statusline` skips it. Segments and the mark are set in `~/.claude/statusbar.json`:
`{"mark": "✻", "margin": 4, "segments": {"effort": false, "usage": false}}` (`margin` = columns
kept free on the right; raise it if the line wraps). Tests:
`node --test claude/statusline/test/`.

`APPEND_SYSTEM_PROMPT.md` is linked to `~/.claude/pi-plugins/APPEND_SYSTEM_PROMPT.md` and
imported with an `@path` line inside a marked block appended to `~/.claude/CLAUDE.md`, so it
applies to every session and to subagents. `--uninstall` removes the block.

### Installation Options

| Option | Description |
|---|---|
| `-g, --global` | Install globally to `~/.pi/agent` |
| `-l, --local <PATH>` | Install locally into `<PATH>/.pi` |
| `--claude` | Install `tools/` as Claude Code skills into `~/.claude/skills`; ignores all Pi options |
| `--tools [LIST]` | With `--claude`: comma-separated subset of tools |
| `-s, --link` | Create symlinks to this repository (default) |
| `-c, --copy` | Copy files instead of symlinking |
| `-p, --preset <NAME>` | Preset: `all`, `recommended`, `bash-replacement`, `typescript`, `android`, `core` |
| `--extensions [LIST]` | Comma-separated list of extensions to install |
| `--skills [LIST]` | Comma-separated list of skills to install |
| `--agents [LIST]` | Comma-separated list of agents to install |
| `--prompts [LIST]` | Comma-separated list of prompts to install |
| `--git-exclude` | Add `.pi/` to target repo's `.git/info/exclude` (default for local) |
| `--npm` / `--skip-npm` | Run npm install for extensions with dependencies (default: on) |
| `-u, --uninstall` | Remove installed plugins from target location |
| `-n, --dry-run` | Preview actions without modifying filesystem |
| `--list` | List all available extensions, skills, agents, and prompts |
| `-h, --help` | Show complete help message |

## Manual Installation (Alternative)

```bash
mkdir -p ~/.pi/agent/extensions ~/.pi/agent/agents ~/.pi/agent/prompts ~/.pi/agent/skills

# Extensions
cp -r extensions/code-search ~/.pi/agent/extensions/code-search
(cd ~/.pi/agent/extensions/code-search && npm install)

cp -r extensions/active-subagents-widget ~/.pi/agent/extensions/active-subagents-widget
(cd ~/.pi/agent/extensions/active-subagents-widget && npm install)

cp -r extensions/grep ~/.pi/agent/extensions/grep
cp -r extensions/jira ~/.pi/agent/extensions/jira
cp -r extensions/multi-file-read ~/.pi/agent/extensions/multi-file-read
(cd ~/.pi/agent/extensions/multi-file-read && npm install)

cp -r extensions/subagent ~/.pi/agent/extensions/subagent
cp -r extensions/token-stats ~/.pi/agent/extensions/token-stats
cp -r extensions/sound-notify ~/.pi/agent/extensions/sound-notify
cp -r extensions/datadog ~/.pi/agent/extensions/datadog
cp -r extensions/slack ~/.pi/agent/extensions/slack

cp -r extensions/figma ~/.pi/agent/extensions/figma
(cd ~/.pi/agent/extensions/figma && npm install)

cp -r extensions/code_viewer ~/.pi/agent/extensions/code_viewer
(cd ~/.pi/agent/extensions/code_viewer && npm install)

# bash-replacement set (no runtime dependencies — plain copy is enough)
for e in grep list-files git file-ops path-stats diff file-write-plus \
         env-info bash-guardrail; do
  cp -r "extensions/$e" ~/.pi/agent/extensions/"$e"
done
# and, per project that needs them:
#   node-project pi-trace gh process        -> TypeScript / pi tooling repos
#   gradle-build archive-inspect gh process -> Android / Gradle repos

# Skills
cp -r skills/agentic-tool-validation-loop ~/.pi/agent/skills/agentic-tool-validation-loop
cp -r skills/pi-extension-builder ~/.pi/agent/skills/pi-extension-builder
cp -r skills/pi-agent-builder ~/.pi/agent/skills/pi-agent-builder

# Agents + prompts
cp agents/*.md ~/.pi/agent/agents/
cp prompts/build-tool.md prompts/build-agent.md ~/.pi/agent/prompts/
```

Then in any project:

```
/build-tool Build a Pi tool that <does something>.
```

or ask directly for `code_search` — it auto-loads once installed.

## Provenance

Everything here was built and empirically validated end-to-end (not just
written) — see each subdirectory's own README/SKILL.md for the specific bugs
found and fixed along the way, and `skills/agentic-tool-validation-loop` for
the methodology used to find them.
