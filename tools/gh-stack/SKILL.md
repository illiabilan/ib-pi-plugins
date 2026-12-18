---
name: gh-stack
description: Manages stacked pull requests and dependent branch chains with the official `github/gh-stack` GitHub CLI extension (`gh stack`). Use when creating, viewing, navigating, rebasing, syncing, submitting, linking, unstacking, or merging stacked PRs, or when splitting multi-part work into reviewable branch layers.
---

# gh-stack

Manages stacked branches and pull requests via GitHub's official `gh stack` CLI extension (`github/gh-stack`).

## Setup

Requires `gh` v2.0+ (`gh auth login`), Git 2.36+, and the `github/gh-stack` extension:

```bash
gh extension install github/gh-stack
gh stack --version
git config rerere.enabled true
git config remote.pushDefault origin
```

`git config remote.pushDefault origin` is required when the repository has multiple remotes (`checkout` and `trunk` have no `--remote` flag).

## Non-interactive Rules

`gh stack` switches to TUI or interactive prompts whenever stdout/stdin is a TTY. Always pass explicit non-interactive flags and prefix calls with `GH_STACK_NO_UPDATE_NOTIFIER=1` to suppress background release checks and stderr notices.

| Always run | Never run bare | Why |
|---|---|---|
| `gh stack view --json` | `gh stack view` | opens full-screen TUI under a PTY |
| `gh stack submit --auto [--open]` | `gh stack submit` | opens PR title/body editor (`--auto` creates drafts unless `--open` is passed; `--open` also marks existing drafts ready) |
| `gh stack merge [<stack\|pr>] --yes [--squash\|--merge\|--rebase]` | `gh pr merge` | `gh pr merge` cannot merge a stack |
| `gh stack init [--base <trunk>] <branch>...` | `gh stack init` | prompts interactively for branch names |
| `gh stack add <branch>` | `gh stack add` | prompts for a branch name and fails when piped |
| `gh stack checkout <target>` or `gh stack up\|down\|top\|bottom\|trunk` | `gh stack checkout` / `gh stack switch` | opens an interactive selection menu |
| `gh stack unstack` + `gh stack init` + `gh stack submit --auto` | `gh stack modify` | `modify` is TUI-only with no non-interactive mode |

- `gh stack` operates strictly on the local git repository in `cwd` and does **not** accept `-R` / `--repo`.
- `gh stack submit --auto` auto-generates PR titles and bodies from commits or branch names. Use `gh pr edit <number> --title ... --body ...` afterwards to customize them.

## Safety and Write Rules

1. **Inspect before mutating:** run `GH_STACK_NO_UPDATE_NOTIFIER=1 gh stack view --json` first to verify the current stack, branch order, PR numbers, and `needsRebase` state.
2. **Preview and confirm remote/destructive writes:** before running `push`, `submit`, `sync`, `merge`, `link`, or `unstack`, show the user the affected branches/PRs and target action and obtain explicit approval unless the user already requested that exact operation.
3. **Detect exit-0 `Sync aborted` divergence:** in non-interactive mode, when local and remote stacks have diverged, `gh stack sync` prints both chains, changes nothing, and exits `0` with `Sync aborted`. Always check output for `Sync aborted` and present both recovery paths instead of reporting success:
   - Keep remote: `gh stack unstack --local` then `gh stack checkout <stack_or_pr_number>`
   - Keep local: `gh stack unstack` then `gh stack init --base <trunk> <branches...>` then `gh stack submit --auto`

## Commands

| Read | |
|---|---|
| `gh stack view --json` | machine-readable stack state (branches, PRs, rebase status) |
| `gh stack view --short` | compact human-readable one-line-per-branch summary |

| Stack Management | |
|---|---|
| `gh stack init [--base <trunk>] <branch>...` | create/adopt branches bottom-to-top and enable `git rerere` |
| `gh stack add <branch>` | create and check out a new layer on top of the current stack |
| `gh stack checkout <stack\|pr\|url\|branch>` | check out a stack or branch (fetches remote stack if needed) |
| `gh stack unstack [<stack>] [--local]` | remove stack grouping (`--local` drops local tracking only; PRs and branches survive) |

| Remote & Merge | |
|---|---|
| `gh stack push [--remote R] [--no-atomic]` | atomic `--force-with-lease` push of active branches (no PR changes) |
| `gh stack submit --auto [--open] [--remote R] [--no-atomic]` | push active branches, create/update PRs, link stack on GitHub |
| `gh stack sync [--prune] [--remote R] [--accept-base-change] [--no-atomic]` | fetch, reconcile remote stack, fast-forward trunk, cascade rebase, push, link PRs |
| `gh stack rebase [branch] [--upstack\|--downstack] [--no-trunk] [--accept-base-change] [--remote R]` | local cascading rebase across the stack |
| `gh stack rebase --continue` / `--abort` | resume after conflict resolution + `git add`, or restore pre-rebase refs |
| `gh stack link [--base trunk] [--open] [--remote R] [--no-atomic] <target> <target>...` | link branches/PRs/URLs (or `<stackNumber> <items...>`) on GitHub without local tracking |
| `gh stack merge [<stack\|pr>] --yes [--squash\|--merge\|--rebase]` | all-or-nothing merge of unmerged PRs (or queues into merge queue if configured) |

| Navigation | |
|---|---|
| `gh stack up [n]` / `gh stack down [n]` | move away from (`up`) or toward (`down`) trunk, skipping merged branches |
| `gh stack top` / `gh stack bottom` / `gh stack trunk` | jump to top branch, lowest unmerged branch, or trunk |

## JSON Schema (`gh stack view --json`)

```text
trunk           string
currentBranch   string
branches[]      name, head, base, isCurrent, isMerged, isQueued, needsRebase
branches[].pr   number, url, state ("OPEN" | "MERGED" | "QUEUED"); omitted when no PR exists
```

## Exit Codes and Recovery

| Code | Meaning | Recovery |
|---|---|---|
| `0` | Success | Check stdout for `Sync aborted` after `gh stack sync` |
| `1` | Generic error | Inspect stderr |
| `2` | Not in a stack / stack not found | `gh stack init ...` or `gh stack checkout <target>` |
| `3` | Rebase conflict | After `rebase`: resolve, `git add`, `gh stack rebase --continue` (or `--abort`). After `sync`: branches were restored automatically; run `gh stack rebase` to stop at conflict, then resolve and `--continue` |
| `4` | GitHub API failure | Check `gh auth status` and permissions |
| `5` | Invalid arguments or flags | Check `gh stack <command> --help` |
| `6` | Disambiguation required | Branch belongs to multiple stacks; `gh stack checkout` a unique branch or pass an explicit stack number |
| `7` | Rebase already in progress | `gh stack rebase --continue` or `gh stack rebase --abort` |
| `8` | Stack file locked | Wait ~5s and retry; do not delete lock files |
| `9` | Stacked PRs unavailable | Stacked PRs are not enabled on this repository; inform the user |
| `10` | Interrupted `modify` session | Ask user to run `gh stack modify --abort` |
