import { createJiti } from "jiti";
import { mkdtempSync, writeFileSync, chmodSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const jiti = createJiti(import.meta.url, { interopDefault: true });
const mod = await jiti.import(new URL("./index.ts", import.meta.url).pathname);
const factory = mod.default ?? mod;
const { findGhWrites } = mod;
let tool;
factory({ registerTool: (t) => (tool = t), on() {}, registerCommand() {} });

const dir = mkdtempSync(join(tmpdir(), "gh-stack-test-"));
const LOG = join(dir, "calls.log");

const FAKE_GH = `#!/usr/bin/env node
const fs = require("fs");
const a = process.argv.slice(2);
fs.appendFileSync(process.env.GH_FAKE_LOG, JSON.stringify({ argv: a, noUpdate: process.env.GH_STACK_NO_UPDATE_NOTIFIER }) + "\\n");
const out = (o) => { process.stdout.write(typeof o === "string" ? o : JSON.stringify(o)); process.exit(0); };

if (a[0] === "repo" && a[1] === "view") {
  out({ nameWithOwner: "acme/app", defaultBranchRef: { name: "main" }, url: "https://github.com/acme/app" });
}

if (a[0] === "stack") {
  if (process.env.GH_FAKE_STACK_MISSING === "1") {
    process.stderr.write('unknown command "stack" for "gh"\\n');
    process.exit(1);
  }
  const sub = a[1];
  if (process.env.GH_FAKE_STACK_ERR) {
    const [errSub, codeStr] = process.env.GH_FAKE_STACK_ERR.split(":");
    if (sub === errSub) {
      process.stderr.write("fake gh stack error on " + sub + " (exit " + codeStr + ")\\n");
      process.exit(Number(codeStr));
    }
  }
  if (sub === "--version") out("gh stack version 0.12.0\\n");
  if (sub === "view" && a.includes("--json")) {
    const mode = process.env.GH_FAKE_STACK_STATE || "normal";
    if (mode === "merged") {
      out({
        trunk: "main",
        currentBranch: "feat/auth",
        branches: [
          {
            name: "feat/auth",
            head: "1111111aaaa",
            base: "0000000aaaa",
            isCurrent: true,
            isMerged: true,
            isQueued: false,
            needsRebase: false,
            pr: { number: 101, url: "https://github.com/acme/app/pull/101", state: "MERGED" },
          },
        ],
      });
    }
    if (mode === "no_pr") {
      out({
        trunk: "main",
        currentBranch: "feat/api",
        branches: [
          {
            name: "feat/auth",
            head: "1111111aaaa",
            base: "0000000aaaa",
            isCurrent: false,
            isMerged: false,
            isQueued: false,
            needsRebase: false,
            pr: { number: 101, url: "https://github.com/acme/app/pull/101", state: "OPEN" },
          },
          {
            name: "feat/api",
            head: "2222222bbbb",
            base: "1111111aaaa",
            isCurrent: true,
            isMerged: false,
            isQueued: false,
            needsRebase: true,
          },
        ],
      });
    }
    out({
      trunk: "main",
      currentBranch: "feat/api",
      branches: [
        {
          name: "feat/auth",
          head: "1111111aaaa",
          base: "0000000aaaa",
          isCurrent: false,
          isMerged: false,
          isQueued: false,
          needsRebase: false,
          pr: { number: 101, url: "https://github.com/acme/app/pull/101", state: "OPEN" },
        },
        {
          name: "feat/api",
          head: "2222222bbbb",
          base: "1111111aaaa",
          isCurrent: true,
          isMerged: false,
          isQueued: false,
          needsRebase: false,
          pr: { number: 102, url: "https://github.com/acme/app/pull/102", state: "OPEN" },
        },
      ],
    });
  }
  if (sub === "sync" && process.env.GH_FAKE_SYNC_ABORT === "1") {
    out("Local and remote stacks have diverged.\\nSync aborted.\\n");
  }
  out("ok: " + a.join(" ") + "\\n");
}

process.stderr.write("fake gh: unhandled " + a.join(" ") + "\\n");
process.exit(1);
`;

const FAKE_GIT = `#!/usr/bin/env node
const a = process.argv.slice(2);
if (a[0] === "rev-parse" && a[1] === "--abbrev-ref") { process.stdout.write("feat/api\\n"); process.exit(0); }
if (a[0] === "rev-parse") { process.stdout.write("2222222\\n"); process.exit(0); }
if (a[0] === "remote") { process.stdout.write("origin git@github.com:acme/app.git (fetch)\\n"); process.exit(0); }
process.exit(0);
`;

writeFileSync(join(dir, "gh"), FAKE_GH);
writeFileSync(join(dir, "git"), FAKE_GIT);
chmodSync(join(dir, "gh"), 0o755);
chmodSync(join(dir, "git"), 0o755);
process.env.PATH = `${dir}:${process.env.PATH}`;
process.env.GH_FAKE_LOG = LOG;

const entries = () =>
  existsSync(LOG)
    ? readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))
    : [];
const calls = () => entries().map((e) => e.argv);
const reset = () => existsSync(LOG) && rmSync(LOG);
const called = (pred) => calls().some(pred);

let pass = 0;
let fail = 0;
const ck = (n, c, x = "") => {
  if (c) {
    pass++;
    console.log("  ok  ", n);
  } else {
    fail++;
    console.log("  FAIL", n, x ? `:: ${String(x).slice(0, 400)}` : "");
  }
};

const headless = { cwd: dir, hasUI: false, mode: "print", ui: {} };
const interactive = (answer = true, sink = []) => ({
  cwd: dir,
  hasUI: true,
  mode: "tui",
  prompts: sink,
  ui: { confirm: async (title, body) => (sink.push({ title, body }), answer) },
});
const call = async (params, ctx = headless) => {
  reset();
  const r = await tool.execute("t", params, undefined, undefined, ctx);
  return { text: r.content[0].text, res: r };
};

console.log("\nstack_view");
{
  process.env.GH_FAKE_STACK_STATE = "no_pr";
  const { text } = await call({ action: "stack_view" });
  ck("runs gh stack view --json", called((c) => c[0] === "stack" && c[1] === "view" && c.includes("--json")), JSON.stringify(calls()));
  ck("sets GH_STACK_NO_UPDATE_NOTIFIER=1", entries().every((e) => e.noUpdate === "1"), JSON.stringify(entries()));
  ck("renders trunk, branches, PRs, URLs, rebase warning and hints",
    /Stack \(2 branches on main; current: feat\/api\)/.test(text) &&
    /feat\/api \(current\)\s+\[no PR\] \(needs rebase\)/.test(text) &&
    /PR #101 \[OPEN\]/.test(text) &&
    /https:\/\/github\.com\/acme\/app\/pull\/101/.test(text) &&
    /"action":"stack_rebase"/.test(text),
    text,
  );
  process.env.GH_FAKE_STACK_STATE = "normal";

  const { text: repoErr } = await call({ action: "stack_view", repo: "acme/app" });
  ck("rejects repo param on stack_view", /do not support repo:"OWNER\/REPO"/.test(repoErr) && calls().length === 0, repoErr);
}

console.log("\nmissing github/gh-stack");
{
  process.env.GH_FAKE_STACK_MISSING = "1";
  const { text: rText } = await call({ action: "stack_view" });
  ck("read returns not_installed with install command", /gh extension install github\/gh-stack/.test(rText) && /gh_status: not_installed/.test(rText), rText);

  const sink = [];
  const { text: wText } = await call({ action: "stack_init", branches: ["a", "b"] }, interactive(true, sink));
  ck("write returns not_installed without raising dialog",
    sink.length === 0 && /gh extension install github\/gh-stack/.test(wText) && /gh_status: not_installed/.test(wText),
    wText,
  );
  delete process.env.GH_FAKE_STACK_MISSING;
}

console.log("\ntyped exit codes");
{
  process.env.GH_FAKE_STACK_ERR = "view:2";
  const { text: t2 } = await call({ action: "stack_view" });
  ck("exit 2 maps to not_found", /gh_status: not_found/.test(t2) && /stack_init/.test(t2), t2);

  process.env.GH_FAKE_STACK_ERR = "rebase:3";
  const { text: t3r } = await call({ action: "stack_rebase" }, interactive(true));
  ck("exit 3 on stack_rebase suggests --continue/--abort", /rebase_mode":"continue"/.test(t3r) && /gh_status: error/.test(t3r), t3r);

  process.env.GH_FAKE_STACK_ERR = "sync:3";
  const { text: t3s } = await call({ action: "stack_sync" }, interactive(true));
  ck("exit 3 on stack_sync notes branches restored and suggests stack_rebase",
    /restored all branches/.test(t3s) && /"action":"stack_rebase"/.test(t3s) && /gh_status: error/.test(t3s),
    t3s,
  );

  process.env.GH_FAKE_STACK_ERR = "view:6";
  const { text: t6 } = await call({ action: "stack_view" });
  ck("exit 6 handles multi-stack disambiguation", /multiple stacks/.test(t6) && /gh_status: error/.test(t6), t6);

  process.env.GH_FAKE_STACK_ERR = "rebase:7";
  const { text: t7 } = await call({ action: "stack_rebase" }, interactive(true));
  ck("exit 7 handles rebase already in progress", /already in progress/.test(t7) && /gh_status: error/.test(t7), t7);

  process.env.GH_FAKE_STACK_ERR = "push:8";
  const { text: t8 } = await call({ action: "stack_push" }, interactive(true));
  ck("exit 8 handles locked stack file", /locked/.test(t8) && /gh_status: error/.test(t8), t8);

  process.env.GH_FAKE_STACK_ERR = "submit:9";
  const { text: t9 } = await call({ action: "stack_submit" }, interactive(true));
  ck("exit 9 handles stacked PRs disabled", /not enabled/.test(t9) && /gh_status: error/.test(t9), t9);

  process.env.GH_FAKE_STACK_ERR = "sync:10";
  const { text: t10 } = await call({ action: "stack_sync" }, interactive(true));
  ck("exit 10 handles interrupted modify", /gh stack modify --abort/.test(t10) && /gh_status: error/.test(t10), t10);
  delete process.env.GH_FAKE_STACK_ERR;
}

console.log("\nstack_init");
{
  const { text: err } = await call({ action: "stack_init" });
  ck("requires branches", /branches is required/.test(err), err);

  const { text: prev } = await call({ action: "stack_init", base: "develop", branches: ["auth", "api"] });
  ck("previews with branches and trunk", /gh_status: preview_pending_approval/.test(prev) && /auth -> api/.test(prev) && /develop/.test(prev), prev);

  const sink = [];
  const { text: decl } = await call({ action: "stack_init", branches: ["auth", "api"] }, interactive(false, sink));
  ck("declining sends nothing", sink.length === 1 && /gh_status: declined/.test(decl) && !called((c) => c[1] === "init"), decl);

  const { text: ok } = await call({ action: "stack_init", base: "develop", branches: ["auth", "api"] }, interactive(true));
  ck("executes gh stack init --base develop auth api",
    called((c) => c[0] === "stack" && c[1] === "init" && c[2] === "--base" && c[3] === "develop" && c[4] === "auth" && c[5] === "api") && /gh_status: ok/.test(ok),
    ok,
  );
}

console.log("\nstack_add");
{
  const { text: err } = await call({ action: "stack_add" });
  ck("requires branch", /branch is required/.test(err), err);

  const { text: ok } = await call({ action: "stack_add", branch: "feat/ui" }, interactive(true));
  ck("executes gh stack add feat/ui", called((c) => c[0] === "stack" && c[1] === "add" && c[2] === "feat/ui") && /gh_status: ok/.test(ok), ok);
}

console.log("\nstack_checkout");
{
  const { text: e1 } = await call({ action: "stack_checkout" });
  ck("requires target or direction", /requires one of direction/.test(e1), e1);
  const { text: e2 } = await call({ action: "stack_checkout", direction: "sideways" });
  ck("rejects invalid direction", /direction must be one of/.test(e2), e2);
  const { text: e3 } = await call({ action: "stack_checkout", direction: "up", branch: "x" });
  ck("rejects direction + branch", /cannot be combined/.test(e3), e3);
  const { text: e4 } = await call({ action: "stack_checkout", number: 7, branch: "x" });
  ck("rejects number + branch", /either number or branch/.test(e4), e4);

  await call({ action: "stack_checkout", branch: "feat/auth" }, interactive(true));
  ck("explicit branch calls gh stack checkout feat/auth", called((c) => c[0] === "stack" && c[1] === "checkout" && c[2] === "feat/auth"), JSON.stringify(calls()));

  await call({ action: "stack_checkout", number: 42 }, interactive(true));
  ck("explicit number calls gh stack checkout 42", called((c) => c[0] === "stack" && c[1] === "checkout" && c[2] === "42"), JSON.stringify(calls()));

  for (const d of ["up", "down", "top", "bottom", "trunk"]) {
    await call({ action: "stack_checkout", direction: d }, interactive(true));
    ck(`direction ${d} calls gh stack ${d}`, called((c) => c[0] === "stack" && c[1] === d), JSON.stringify(calls()));
  }
}

console.log("\nstack_push");
{
  process.env.GH_FAKE_STACK_STATE = "merged";
  const { text: mErr } = await call({ action: "stack_push" });
  ck("refuses locally when all branches merged/queued", /No active/.test(mErr) && !called((c) => c[1] === "push"), mErr);
  process.env.GH_FAKE_STACK_STATE = "normal";

  await call({ action: "stack_push", remote: "upstream", no_atomic: true }, interactive(true));
  ck("runs view --json then push --remote upstream --no-atomic",
    called((c) => c[0] === "stack" && c[1] === "view" && c.includes("--json")) &&
    called((c) => c[0] === "stack" && c[1] === "push" && c.includes("--remote") && c.includes("upstream") && c.includes("--no-atomic")),
    JSON.stringify(calls()),
  );
}

console.log("\nstack_submit");
{
  process.env.GH_FAKE_STACK_STATE = "merged";
  const { text: mErr } = await call({ action: "stack_submit" });
  ck("refuses locally when all merged/queued", /already merged or queued/.test(mErr) && !called((c) => c[1] === "submit"), mErr);

  process.env.GH_FAKE_STACK_STATE = "no_pr";
  const { text: prev } = await call({ action: "stack_submit" });
  ck("preview distinguishes existing PR vs new PR and draft mode",
    /feat\/auth\s+\[PR #101\]/.test(prev) && /feat\/api\s+\[new PR\]/.test(prev) && /created as DRAFT/.test(prev),
    prev,
  );
  process.env.GH_FAKE_STACK_STATE = "normal";

  await call({ action: "stack_submit", open: true, remote: "origin", no_atomic: true }, interactive(true));
  ck("always passes --auto and passes --open/--remote/--no-atomic",
    called((c) => c[0] === "stack" && c[1] === "submit" && c.includes("--auto") && c.includes("--open") && c.includes("--remote") && c.includes("--no-atomic")),
    JSON.stringify(calls()),
  );
}

console.log("\nstack_sync");
{
  await call({ action: "stack_sync", prune: true, remote: "origin", accept_base_change: true, no_atomic: true }, interactive(true));
  ck("passes --prune --remote --accept-base-change --no-atomic",
    called((c) => c[0] === "stack" && c[1] === "sync" && c.includes("--prune") && c.includes("--accept-base-change") && c.includes("--no-atomic")),
    JSON.stringify(calls()),
  );

  process.env.GH_FAKE_SYNC_ABORT = "1";
  const { text: ab } = await call({ action: "stack_sync" }, interactive(true));
  ck("exit 0 Sync aborted maps to error with recovery paths",
    /gh_status: error/.test(ab) && /diverged/.test(ab) && /"local":true/.test(ab) && /stack_init/.test(ab),
    ab,
  );
  delete process.env.GH_FAKE_SYNC_ABORT;
}

console.log("\nstack_rebase");
{
  const { text: e1 } = await call({ action: "stack_rebase", rebase_mode: "bogus" });
  ck("rejects invalid rebase_mode", /rebase_mode must be one of/.test(e1), e1);
  const { text: e2 } = await call({ action: "stack_rebase", rebase_mode: "continue", branch: "a" });
  ck("rejects continue with branch", /cannot be combined/.test(e2), e2);
  const { text: e3 } = await call({ action: "stack_rebase", rebase_mode: "abort", no_trunk: true });
  ck("rejects abort with no_trunk", /cannot be combined/.test(e3), e3);

  await call({ action: "stack_rebase" }, interactive(true));
  ck("all mode runs gh stack rebase", called((c) => c[0] === "stack" && c[1] === "rebase" && c.length === 2), JSON.stringify(calls()));

  await call({ action: "stack_rebase", rebase_mode: "upstack", no_trunk: true, accept_base_change: true, remote: "origin" }, interactive(true));
  ck("upstack + flags",
    called((c) => c[0] === "stack" && c[1] === "rebase" && c.includes("--upstack") && c.includes("--no-trunk") && c.includes("--accept-base-change") && c.includes("--remote")),
    JSON.stringify(calls()),
  );

  await call({ action: "stack_rebase", rebase_mode: "downstack", branch: "feat/auth" }, interactive(true));
  ck("downstack + branch", called((c) => c[0] === "stack" && c[1] === "rebase" && c.includes("feat/auth") && c.includes("--downstack")), JSON.stringify(calls()));

  await call({ action: "stack_rebase", rebase_mode: "continue" }, interactive(true));
  ck("continue mode", called((c) => c[0] === "stack" && c[1] === "rebase" && c[2] === "--continue"), JSON.stringify(calls()));

  await call({ action: "stack_rebase", rebase_mode: "abort" }, interactive(true));
  ck("abort mode", called((c) => c[0] === "stack" && c[1] === "rebase" && c[2] === "--abort"), JSON.stringify(calls()));
}

console.log("\nstack_link");
{
  const { text: e1 } = await call({ action: "stack_link", branches: ["only-one"] });
  ck("requires >= 2 targets", /at least 2 items/.test(e1), e1);

  await call({ action: "stack_link", base: "develop", open: true, remote: "origin", no_atomic: true, branches: ["a", "b", "c"] }, interactive(true));
  ck("passes --base --open --remote --no-atomic and targets",
    called((c) => c[0] === "stack" && c[1] === "link" && c.includes("--base") && c.includes("develop") && c.includes("--open") && c.includes("--no-atomic") && c.slice(-3).join(",") === "a,b,c"),
    JSON.stringify(calls()),
  );
}

console.log("\nstack_merge");
{
  const { text: e1 } = await call({ action: "stack_merge", number: "feat/a" });
  ck("rejects non-numeric number", /positive stack or PR number/.test(e1), e1);

  process.env.GH_FAKE_STACK_STATE = "no_pr";
  const { text: e2 } = await call({ action: "stack_merge" });
  ck("refuses when unmerged branch lacks PR", /have no PR yet/.test(e2) && !called((c) => c[1] === "merge"), e2);
  process.env.GH_FAKE_STACK_STATE = "normal";

  await call({ action: "stack_merge" }, interactive(true));
  ck("current stack passes --yes without method flag when unset",
    called((c) => c[0] === "stack" && c[1] === "merge" && c.includes("--yes") && !c.includes("--squash") && !c.includes("--merge") && !c.includes("--rebase")),
    JSON.stringify(calls()),
  );

  await call({ action: "stack_merge", number: 7, merge_method: "squash" }, interactive(true));
  ck("explicit number + squash passes 7 --yes --squash",
    called((c) => c[0] === "stack" && c[1] === "merge" && c[2] === "7" && c.includes("--yes") && c.includes("--squash")),
    JSON.stringify(calls()),
  );
}

console.log("\nstack_unstack");
{
  const { text: e1 } = await call({ action: "stack_unstack", number: "bad" });
  ck("rejects non-numeric number", /positive stack number/.test(e1), e1);

  await call({ action: "stack_unstack", number: 7, local: true }, interactive(true));
  ck("passes 7 --local", called((c) => c[0] === "stack" && c[1] === "unstack" && c[2] === "7" && c.includes("--local")), JSON.stringify(calls()));

  await call({ action: "stack_unstack" }, interactive(true));
  ck("active stack unstack runs without args", called((c) => c[0] === "stack" && c[1] === "unstack" && c.length === 2), JSON.stringify(calls()));
}

console.log("\nbash guard covers gh stack");
{
  for (const cmd of [
    "gh stack init a b",
    "gh stack add c",
    "gh stack submit --auto",
    "gh stack push",
    "gh stack sync",
    "gh stack rebase --upstack",
    "gh stack merge 7 --yes",
    "gh stack unstack",
    "gh stack checkout 7",
    "gh stack modify",
    "gh stack up",
    'bash -c "gh stack submit"',
  ]) {
    ck(`blocks: ${cmd}`, findGhWrites(cmd).length === 1, cmd);
  }
  ck("allows: gh stack view --json", findGhWrites("gh stack view --json").length === 0);
  ck("allows: gh stack view --short", findGhWrites("gh stack view --short").length === 0);
}

rmSync(dir, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
