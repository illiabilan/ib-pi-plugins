# gh — pi extension

Registers one LLM-callable tool, `gh`, that wraps the [GitHub CLI](https://cli.github.com) for
PR/issue **and CI (GitHub Actions)** workflow, plus a `tool_call` guard that stops the agent from
routing mutations around it through `bash`.

Two things it fixes about `bash gh ...`:

1. **Bodies stop going through the shell.** `title`/`body` are plain tool parameters; the body is
   handed to `gh` over **stdin** (`--body-file -`) and the title as a single argv element. No
   quoting, no `\"` escaping, no `\$(...)` accidents, no mangled backticks/emoji.
2. **Mutations are preview-first.** A write call without `confirm_token` executes *nothing*: it
   returns the exact resolved payload (repo, base, head, title, full body, draft, reviewers,
   labels, merge method, delete-branch) plus a one-time token bound to a hash of that payload.

Authentication is **not** reimplemented: whatever `gh auth status` says is what you get, and gh's
own error text is surfaced with an explicit "run `gh auth login`" hint.

## Requirements

- `gh` on `PATH` (`brew install gh`), authenticated once via `gh auth login`.
- For `stack_*` actions: [`github/gh-stack`](https://github.com/github/gh-stack) installed (`gh extension install github/gh-stack`) and Git 2.36+.
- No npm dependencies.

Not installed / not authenticated / no GitHub remote are each detected and reported as their own
status instead of a cryptic CLI failure.

## Result marker: `gh_status:`

Every result ends with one machine-readable line:

| status | meaning |
|---|---|
| `ok` | the action succeeded |
| `preview_pending_approval` | a write preview — **nothing was sent to GitHub** |
| `refused_unapproved` | a write was refused (unknown/expired token, or no interactive UI) |
| `declined` | the user answered No to the confirmation dialog |
| `auth_error` | not logged in / bad credentials / missing scope / 403 → user must run `gh auth login` or `gh auth refresh` |
| `not_installed` | `gh` is not on PATH |
| `no_remote` | cwd has no GitHub remote gh recognises → pass `repo:"OWNER/REPO"` |
| `not_found` | no such PR/issue/branch |
| `error` | anything else (malformed query, timeout, unparseable output) |

## Parameters

| param | used by | notes |
|---|---|---|
| `action` | all | see below |
| `number` | pr_view, pr_diff, pr_checks, issue_view, pr_edit, pr_comment, pr_ready, pr_merge, issue_comment, stack_checkout, stack_merge, stack_unstack | PR/issue number, URL or branch. For `stack_*`: stack or PR number (`stack_checkout` also accepts PR URL). Omit for PR actions to use the current branch's PR |
| `repo` | all (except `stack_*`) | `OWNER/REPO` (`gh -R`); omit to use the cwd's repo (`stack_*` always operates on local git in cwd) |
| `state` | pr_list, search_* | `open` (default) \| `closed` \| `merged` \| `all` |
| `author` | pr_list, search_* | login or `@me` |
| `base` | pr_list (filter), pr_create/pr_edit (target branch), stack_init, stack_link | pr_create default = repo default branch; trunk branch for `stack_init`/`stack_link` |
| `head` | pr_list (filter), pr_create | pr_create default = current git branch |
| `search` | pr_list | free-text qualifier string (`gh pr list --search`) |
| `query` | search_prs, search_issues | split into argv words; `"quoted phrases"` are preserved |
| `limit` | pr_list, search_* | default 10, max 100 |
| `body_limit` | pr_view, issue_view | body chars to include (default 3000, `0` omits the body) |
| `patch` | pr_diff | `true` → raw patch (capped at 30 000 chars); default is a per-file +/− stat |
| `workflow` | run_list (filter), workflow_run (required) | name, file name (`ci.yml`) or id |
| `branch` | run_list, run_* resolution, stack_add, stack_checkout, stack_rebase | default for `run_*` without `number`: the current git branch; target branch for `stack_*` |
| `branches` | stack_init, stack_link | ordered branch names bottom-to-top (`stack_init`), or branch/PR/URL targets (`stack_link`, 2+) |
| `direction` | stack_checkout | relative move: `up` \| `down` \| `top` \| `bottom` \| `trunk` |
| `open` | stack_submit, stack_link | pass `--open` to mark PRs ready for review (default: new PRs in `stack_submit` are drafts) |
| `remote` | stack_push, stack_submit, stack_sync, stack_rebase, stack_link | remote name (`--remote`) |
| `no_atomic` | stack_push, stack_submit, stack_sync, stack_link | pass `--no-atomic` for partial branch pushes |
| `prune` | stack_sync | pass `--prune` to delete local branches for merged PRs |
| `accept_base_change` | stack_sync, stack_rebase | pass `--accept-base-change` when GitHub retargeted the stack base |
| `no_trunk` | stack_rebase | pass `--no-trunk` to skip fetching/rebasing with trunk |
| `rebase_mode` | stack_rebase | `all` (default) \| `upstack` \| `downstack` \| `continue` \| `abort` |
| `local` | stack_unstack | pass `--local` to drop local tracking without touching GitHub |
| `status` | run_list, run_* resolution | `queued`\|`in_progress`\|`completed`\|`success`\|`failure`\|`cancelled`\|`skipped`\|`timed_out`\|… (validated locally) |
| `event` | run_list | `push`, `pull_request`, `schedule`, `workflow_dispatch`, … |
| `job` | run_log, run_rerun | job **name** (case-insensitive, substring) or job `databaseId` |
| `failed_only` | run_rerun | `gh run rerun --failed` — only the failed jobs |
| `ref` | workflow_run | branch/tag (default: current branch, else repo default) |
| `inputs` | workflow_run | flat `{"key":"value"}` map → `-f key=value` (max 25) |
| `title`, `body` | pr_create, pr_edit, pr_comment, issue_comment, pr_merge | plain text, newlines/backticks/quotes/emoji safe |
| `draft` | pr_create | |
| `reviewers`, `labels` | pr_create, pr_edit | string or array (comma-splitting supported) |
| `merge_method` | pr_merge, stack_merge | `squash` \| `merge` \| `rebase` (`pr_merge` defaults to `squash`; `stack_merge` defaults to `gh-stack` last used) |
| `delete_branch` | pr_merge | delete head branch after merge |
| `dry_run` | pr_create | `gh pr create --dry-run`; still needs approval, and gh may still push the head branch |
| `confirm_token` | write actions | token from the preview of the **identical** payload |

### Actions

Read: `auth_status`, `repo_info`, `pr_list`, `pr_view`, `pr_diff`, `pr_checks`, `search_prs`,
`search_issues`, `issue_view`, `run_list`, `run_view`, `run_log`, `workflow_list`, `stack_view`.
Write: `pr_create`, `pr_edit`, `pr_comment`, `pr_ready`, `pr_merge`, `issue_comment`, `run_rerun`,
`run_cancel`, `workflow_run`, `stack_init`, `stack_add`, `stack_checkout`, `stack_push`,
`stack_submit`, `stack_sync`, `stack_rebase`, `stack_link`, `stack_merge`, `stack_unstack`.

```json
{"action":"pr_view"}                                        // current branch's PR
{"action":"pr_view","number":22173,"body_limit":0}          // skip the PR template body
{"action":"pr_list","author":"@me","state":"open","limit":5}
{"action":"pr_diff","number":22173}                         // per-file stat
{"action":"search_prs","query":"PROJ-48283","limit":10}
{"action":"pr_create","base":"main","title":"PROJ-48914 celebration observability",
 "body":"## What\n- adds `CelebrationObserver` 🎉\n"}        // -> preview + confirm_token
{"action":"pr_create", ...identical..., "confirm_token":"gh-1a2b3c4d5e6f"}  // -> executes
{"action":"pr_merge","number":999,"merge_method":"squash","delete_branch":true}
```

## CI / GitHub Actions

The triage loop is designed so each result hands the agent the exact next call:

```json
{"action":"pr_checks","number":22173}   // -> "Failing Actions run id(s): 8912345" + the two calls below
{"action":"run_view","number":8912345}  // jobs, failed steps, job ids, rerun hint
{"action":"run_log","number":8912345}   // logs of the FAILED steps only (tail-capped at 20 000 chars)
{"action":"run_log","number":8912345,"job":"build (ubuntu)"}   // one job's full log
{"action":"run_rerun","number":8912345,"failed_only":true}     // -> preview/dialog, then reruns
```

Other entry points:

```json
{"action":"run_list","status":"failure","branch":"main","limit":5}
{"action":"run_list","workflow":"ci.yml","event":"schedule"}
{"action":"run_view"}                       // latest run of the current branch
{"action":"workflow_list"}
{"action":"run_rerun","number":8912345,"job":"e2e"}   // one job + its dependencies
{"action":"run_cancel","number":8912350}
{"action":"workflow_run","workflow":"deploy.yml","ref":"main","inputs":{"environment":"staging"}}
```

Things it gets right that hand-written `gh run` calls usually do not:

- **`--job` needs the job `databaseId`.** The number in an Actions `/jobs/<n>` URL is a different
  id and makes the API answer `404`. Pass `job:"<name>"` and the tool resolves it from
  `run view --json jobs`; a numeric `job` is *validated* against the run's real job ids and, if it
  does not match, the error lists every job with its id and state instead of failing at GitHub.
- **`gh run rerun --job <id>` takes no positional run id** (combining them errors) — the tool emits
  one form or the other.
- `failed_only:true` on a run with no failed jobs, and `run_cancel` on a finished run, are refused
  **locally, before the approval step**, so the user is never asked to confirm a call that cannot work.
- A run that is still in progress reports "logs are only available for finished jobs" as a normal
  result (`gh_status: ok`), not as an error — same treatment as `pr_checks` exit code 8.
- `run_log` keeps the **tail** of the log (failures are at the bottom), unlike the head-capping used
  for bodies and patches.
- Omitting `number` on any `run_*` action resolves the latest run of the current branch (optionally
  narrowed by `workflow`/`status`), and the preview states which run was picked.

## Stacked PRs (gh-stack)

Wraps [`github/gh-stack`](https://github.com/github/gh-stack) so stacked branch creation, submission,
rebasing, syncing, and all-or-nothing stack merges go through the same non-interactive flags and
preview/approval gate:

```json
{"action":"stack_init","branches":["auth","api","ui"]}
{"action":"stack_view"}
{"action":"stack_submit","open":true}
{"action":"stack_checkout","direction":"down"}
{"action":"stack_rebase","rebase_mode":"upstack"}
{"action":"stack_sync","prune":true}
{"action":"stack_merge","merge_method":"squash"}
```

Key behaviors:

- **`stack_view` uses `gh stack view --json`**, rendering branches top-to-bottom with PR links and rebase status without opening the TUI.
- **`stack_submit` always passes `--auto`** (new PRs default to draft; pass `open:true` for `--open` ready-for-review; customize titles/bodies afterwards via `pr_edit`).
- **`stack_merge` always passes `--yes`** and refuses locally if any unmerged branch in the current stack has no PR yet.
- **`stack_sync` checks for exit-0 `"Sync aborted"`** on local/remote stack divergence and reports `gh_status: error` with both recovery paths instead of falsely reporting success.
- **Typed `gh-stack` exit codes** (`2` not in stack, `3` rebase conflict, `6` multi-stack disambiguation, `7` rebase in progress, `8` locked, `9` stacked PRs disabled, `10` interrupted `modify`) map to actionable recovery hints.
- **`stack_*` actions operate on local git state in `cwd`**, so `repo:"OWNER/REPO"` is rejected, and `GH_STACK_NO_UPDATE_NOTIFIER=1` is set on every call.
- **`gh stack modify` and `gh stack switch` are TUI-only** — use `stack_checkout` for navigation and `stack_unstack` + `stack_init` + `stack_submit` to restructure.

## Which bash idioms it replaces

| bash | gh tool |
|---|---|
| `gh pr create --base X --head Y --title "..." --body "$(printf '...')"` | `{"action":"pr_create","base":"X","head":"Y","title":"...","body":"..."}` (+ approval) |
| `gh pr view 123 --json state,baseRefName,reviewDecision,statusCheckRollup` + jq | `{"action":"pr_view","number":123,"body_limit":0}` |
| `gh pr diff 123 --stat` *(no such flag — real failure seen in traces)* → `gh api .../files --jq ...` | `{"action":"pr_diff","number":123}` |
| `gh pr checks 123` (exit code 8 = pending, easy to misread as failure) | `{"action":"pr_checks","number":123}` |
| `gh search prs "PROJ-48283" --limit 10 --json url,title,state` | `{"action":"search_prs","query":"PROJ-48283","limit":10}` |
| `gh auth status`, `git remote -v` + `gh repo view --json defaultBranchRef` | `{"action":"auth_status"}`, `{"action":"repo_info"}` |
| `gh pr merge 123 --squash --delete-branch` | `{"action":"pr_merge",...}` (irreversibility spelled out, approval required) |
| `gh pr comment 5 --body "$(cat <<'EOF' ... EOF)"` | `{"action":"pr_comment","number":5,"body":"..."}` |
| `gh run list -b main -s failure -L 1 --json databaseId --jq '.[0].databaseId'` | `{"action":"run_list","status":"failure","branch":"main","limit":1}` |
| `gh run view <id> --json jobs --jq '.jobs[]\|select(.conclusion=="failure")\|{name,databaseId}'` | `{"action":"run_view","number":<id>}` |
| `gh run view <id> --log-failed \| tail -200` | `{"action":"run_log","number":<id>}` |
| `gh run rerun <id> --failed` | `{"action":"run_rerun","number":<id>,"failed_only":true}` (+ approval) |
| `gh workflow run deploy.yml --ref main -f env=staging` | `{"action":"workflow_run",...}` (+ approval) |
| `gh stack view --json` / `gh stack view --short` | `{"action":"stack_view"}` |
| `gh stack init a b` / `gh stack add c` | `{"action":"stack_init","branches":["a","b"]}`, `{"action":"stack_add","branch":"c"}` (+ approval) |
| `gh stack submit --auto --open` | `{"action":"stack_submit","open":true}` (+ approval) |
| `gh stack sync --prune` / `gh stack rebase --upstack` | `{"action":"stack_sync","prune":true}`, `{"action":"stack_rebase","rebase_mode":"upstack"}` (+ approval) |
| `gh stack merge 7 --yes --squash` | `{"action":"stack_merge","number":7,"merge_method":"squash"}` (+ approval) |

## The approval gate (and why the bash guard exists)

**Interactive session (`ctx.hasUI`) — one decision:**

```
call 1  {"action":"pr_create", ...}  -> ctx.ui.confirm dialog with the resolved payload
                                        approve -> sent | decline -> nothing sent
```

No prose "may I?", no token, no second call. Verified by `ui-approval.test.mjs`.

**Headless session (`-p`, `--mode json`) — no dialog exists, so the payload goes through chat:**

```
call 1  {"action":"pr_create", ...}                  -> gh_status: preview_pending_approval
                                                        (payload + confirm_token, nothing sent)
   user reads the payload and approves
call 2  {"action":"pr_create", ...same..., confirm_token} -> executes only with
                                                        PI_GH_ALLOW_UNATTENDED_WRITES=1
```

Properties, each verified by test:

- The token is a salted hash of the resolved payload: changing one body character voids it and
  produces a fresh preview instead of executing the changed payload.
- The salt is per-process, so a token from an earlier session (or a guessed one) is never accepted.
- Tokens are single-use and expire after 15 minutes; a declined confirmation also burns the token.
- In a **non-interactive** session (`-p`, `--mode json`, no UI) a write is **refused** even with a
  valid token, because no human could have seen the preview. Opt out with
  `PI_GH_ALLOW_UNATTENDED_WRITES=1` in the pi process environment (the model cannot set this itself
  — a bash `VAR=1 pi-tool-call` does not reach the tool).
- The **preview** clips a very long body at 4000 chars for display only. The body sent to gh is
  never clipped (a 26 708-char body was verified byte-identical on gh's stdin).

**The bash guard:** during validation an agent that was correctly refused by this gate immediately
re-ran `gh pr create --body "..."` through the `bash` tool and created the PR anyway. So while the
`gh` tool is active, a `tool_call` handler blocks bash commands whose *first word in a segment* is
`gh` with a mutating subcommand (`pr create|edit|comment|merge|ready|close|...`, `issue ...`,
`release ...`, `repo create|delete|...`, `workflow run`, `secret set`, `gh api -X POST|PATCH|DELETE`,
…) and tells the model which `gh` action to use instead.

- Wrapper forms are scanned too (recursively, depth 3): `bash -c "gh pr create ..."`, `sh -c '...'`,
  `eval "..."`, `xargs -I{} gh pr create ...`, `timeout 60 gh pr merge ...`. Without this they
  slipped straight past the guard.
- Read-only gh commands in bash are **not** blocked (`gh pr view/list/diff/checks`, `gh search`,
  `gh api` GET, `gh auth status`), including inside wrappers (`bash -c "gh pr view 5"`).
- `echo "gh pr create ..."`, `grep 'gh pr merge' file`, `git log --grep="gh pr create"` are **not**
  blocked (only the first word of each `;`/`&&`/`|`/newline segment and of `$(...)`/backticks is
  considered).
- `--exclude-tools gh` (or otherwise deactivating the tool) also disables the guard, so bash is
  never left with no path at all.

## Known limits

- A heredoc whose *line* starts with `gh pr create …` inside an otherwise read-only command can be
  flagged by the guard (rare; the block message explains what to do).
- `pr_diff` default stat comes from the PR's `files` list (gh has no `--stat`), capped at 200 files.
- `pr_checks` treats gh exit code 8 (checks pending) as a normal result, not an error.
- Titles over 256 chars are flagged in the preview (GitHub's limit) but not auto-truncated.
- `run_view` uses `gh run view --json jobs`, which [does not always return every job](https://github.com/cli/cli/issues/9341)
  of a run; for exhaustive job data fall back to `gh api repos/{owner}/{repo}/actions/runs/{id}/jobs`.
- `run_log` is capped at 20 000 chars (tail) and 50 jobs are listed per `run_view`; GitHub expires
  Actions logs after ~90 days, which the tool reports as an empty-log result.
- There is no `run_watch` (a blocking poll does not fit a tool call) and no artifact download.

## Tests

```bash
node extensions/gh/ui-approval.test.mjs   # interactive write path asks exactly once
node extensions/gh/ci.test.mjs            # 47 assertions: CI reads, argv shapes, preview gate
node extensions/gh/stack.test.mjs         # stacked PR reads, writes, exit codes, bash guard
```

`ci.test.mjs` is network-free: it puts a fake `gh`/`git` first on `PATH` and asserts both the
rendered output **and** the exact argv, including the two forms that 404 in real life (a
`/jobs/<n>` URL number used as `--job`, and `run rerun --job` with a positional run id).
