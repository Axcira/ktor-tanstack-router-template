#!/usr/bin/env bun
/**
 * Warn when an in-scope source file changes without its sibling Japanese doc.
 *
 * Scope matches `.agents/skills/source-docs/SKILL.md`:
 * - Kotlin files named `*Service.kt` under `backend/src/main/kotlin`
 * - TanStack page routes under `frontend/src/routes` (not tests, not `-` dirs,
 *   not `__root` or a pathless layout whose filename starts with `_`)
 *
 * File-level only. `refineFindings` is the seam for a later symbol check
 * (Kotlin public functions, route module handlers) so unchanged symbols can
 * drop a stale-doc warning without reworking diff parsing.
 *
 * Exit 0 when docs are stale. Exit 1 only when the diff cannot be read.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";

export type DiffStatus = "A" | "M" | "D" | "T" | "R" | "C";

export type DiffEntry = {
  status: DiffStatus;
  path: string;
  oldPath?: string;
};

export type FindingKind = "stale-doc" | "orphan-doc";

export type Finding = {
  kind: FindingKind;
  file: string;
  message: string;
};

const STATUSES = new Set<DiffStatus>(["A", "M", "D", "T", "R", "C"]);

const BACKEND_SERVICE = /^backend\/src\/main\/kotlin\/.*Service\.kt$/;

export function isBackendService(path: string): boolean {
  return BACKEND_SERVICE.test(path);
}

export function isFrontendRoute(path: string): boolean {
  const prefix = "frontend/src/routes/";
  if (!path.startsWith(prefix)) return false;
  if (!/\.(tsx|ts)$/.test(path)) return false;
  if (/\.(test|spec)\.(tsx|ts)$/.test(path)) return false;
  const segments = path.slice(prefix.length).split("/");
  if (
    segments.some((segment) => {
      return segment.length === 0 || segment.startsWith("-") || segment.startsWith(".");
    })
  ) {
    return false;
  }
  // `__root.tsx` and pathless layouts (`_app.tsx`). A page under `_app/`
  // stays in scope: only the route file's own name starts with `_`.
  const file = segments[segments.length - 1] ?? "";
  return !file.startsWith("_");
}

export function isInScopeSource(path: string): boolean {
  return isBackendService(path) || isFrontendRoute(path);
}

/** `FooService.kt` -> `FooService.md`, `$id.index.tsx` -> `$id.index.md`. */
export function siblingDocPath(sourcePath: string): string {
  const slash = sourcePath.lastIndexOf("/");
  const dir = slash === -1 ? "" : sourcePath.slice(0, slash + 1);
  const base = slash === -1 ? sourcePath : sourcePath.slice(slash + 1);
  const dot = base.lastIndexOf(".");
  const stem = dot <= 0 ? base : base.slice(0, dot);
  return `${dir}${stem}.md`;
}

/**
 * Parse `git diff -z --name-status`. Fields are NUL-separated and paths are
 * raw, so non-ASCII names stay intact. Git's default quoting is octal, not JSON.
 */
export function parseNameStatus(text: string): DiffEntry[] {
  if (text.length === 0) return [];
  const fields = text.split("\0");
  if (fields.at(-1) === "") fields.pop();
  const entries: DiffEntry[] = [];
  for (let i = 0; i < fields.length; ) {
    const raw = fields[i] ?? "";
    const code = raw[0] as DiffStatus;
    if (!STATUSES.has(code)) {
      throw new Error(`unsupported diff status: ${raw}`);
    }
    if (code === "R" || code === "C") {
      const oldPath = fields[i + 1];
      const path = fields[i + 2];
      if (!oldPath || !path) {
        throw new Error(`rename or copy is missing paths: ${raw}`);
      }
      entries.push({ status: code, oldPath, path });
      i += 3;
      continue;
    }
    const path = fields[i + 1];
    if (!path) throw new Error(`diff entry is missing a path: ${raw}`);
    entries.push({ status: code, path });
    i += 2;
  }
  return entries;
}

export type EvaluateInput = {
  changes: DiffEntry[];
  existsAtHead: (path: string) => boolean;
  skip: boolean;
};

/**
 * Narrow file-level findings once ASTs are available.
 * Stale-doc warnings are the ones to filter (symbol did not change).
 * Orphan-doc warnings stay: the source file is gone and the `.md` remains.
 */
export function refineFindings(findings: Finding[], _context: EvaluateInput): Finding[] {
  return findings;
}

export function evaluateSourceDocs(input: EvaluateInput): {
  skipped: boolean;
  findings: Finding[];
} {
  if (input.skip) return { skipped: true, findings: [] };

  const touched = new Set<string>();
  for (const change of input.changes) {
    touched.add(change.path);
    if (change.oldPath) touched.add(change.oldPath);
  }

  const findings: Finding[] = [];

  for (const change of input.changes) {
    if (change.status === "D") continue;
    if (!isInScopeSource(change.path)) continue;
    const doc = siblingDocPath(change.path);
    if (!input.existsAtHead(doc)) continue;
    if (touched.has(doc)) continue;
    findings.push({
      kind: "stale-doc",
      file: change.path,
      message:
        `対応する ${doc} が同じ PR で更新されていません。` +
        "ドキュメントに影響がなければラベル docs-not-needed を付けてください。",
    });
  }

  for (const change of input.changes) {
    const removed = change.status === "D" ? change.path : change.oldPath;
    if (change.status !== "D" && change.status !== "R") continue;
    if (!removed || !isInScopeSource(removed)) continue;
    const doc = siblingDocPath(removed);
    // `reports.tsx` -> `reports.ts` still belongs to `reports.md`.
    if (
      change.status === "R" &&
      isInScopeSource(change.path) &&
      siblingDocPath(change.path) === doc
    ) {
      continue;
    }
    if (!input.existsAtHead(doc)) continue;
    findings.push({
      kind: "orphan-doc",
      file: doc,
      message:
        `ソース ${removed} が削除または移動されましたが ${doc} が残っています。` +
        "ドキュメントも削除するか、移動先のソースの隣へ移してください。",
    });
  }

  findings.sort((a, b) => a.file.localeCompare(b.file) || a.kind.localeCompare(b.kind));
  return { skipped: false, findings: refineFindings(findings, input) };
}

export function renderSummary(result: { skipped: boolean; findings: Finding[] }): string {
  if (result.skipped) {
    return [
      "## ソース横ドキュメント",
      "",
      "ラベル `docs-not-needed` があるためスキップしました。",
      "",
    ].join("\n");
  }
  if (result.findings.length === 0) {
    return [
      "## ソース横ドキュメント",
      "",
      "警告はありません。対応する `.md` がまだないソースは見ていません。",
      "",
    ].join("\n");
  }
  const lines = [
    "## ソース横ドキュメント",
    "",
    "同じ PR で `.md` が揃っていない対象があります。このチェックは失敗させません。" +
      "ドキュメントに影響がなければラベル `docs-not-needed`（ドキュメント影響なし）を付けて再実行してください。",
    "",
  ];
  for (const finding of result.findings) {
    const kind = finding.kind === "stale-doc" ? "未更新" : "取り残し";
    lines.push(`- **${kind}** \`${finding.file}\``);
    lines.push(`  - ${finding.message}`);
  }
  lines.push("");
  return lines.join("\n");
}

function workflowEscape(value: string): string {
  return value.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

/** `file=` is a command property: `,` and `:` separate properties. Messages are not. */
function workflowPropertyEscape(value: string): string {
  return workflowEscape(value).replaceAll(":", "%3A").replaceAll(",", "%2C");
}

export function renderAnnotations(result: {
  skipped: boolean;
  findings: Finding[];
}): string {
  if (result.skipped) {
    return "::notice title=ソース横ドキュメント::ラベル docs-not-needed があるためスキップしました。\n";
  }
  return result.findings
    .map((finding) => {
      const file = workflowPropertyEscape(finding.file);
      const message = workflowEscape(finding.message);
      return `::warning file=${file},title=ソース横ドキュメント::${message}\n`;
    })
    .join("");
}

type CliOptions = {
  base?: string;
  nameStatusFile?: string;
  root: string;
  skip?: boolean;
};

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { root: process.cwd() };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const value = argv[++i];
      if (!value) throw new Error(`${arg} requires a value`);
      return value;
    };
    if (arg === "--skip") options.skip = true;
    else if (arg === "--no-skip") options.skip = false;
    else if (arg === "--base") options.base = next();
    else if (arg === "--name-status-file") options.nameStatusFile = next();
    else if (arg === "--root") options.root = next();
    else throw new Error(`unknown argument: ${arg}`);
  }
  return options;
}

function readNameStatus(options: CliOptions, base: string | undefined): string {
  if (options.nameStatusFile) {
    return readFileSync(options.nameStatusFile, "utf8");
  }
  if (!base) {
    throw new Error("BASE_SHA or --base is required when reading git diff");
  }
  const diff = spawnSync(
    "git",
    ["diff", "-z", "--name-status", "--find-renames", `${base}...HEAD`],
    { cwd: options.root, encoding: "utf8" },
  );
  if (diff.status !== 0) {
    throw new Error(diff.stderr || `git diff exited ${diff.status}`);
  }
  return diff.stdout;
}

function resolveBase(options: CliOptions, env: NodeJS.ProcessEnv): string | undefined {
  if (options.nameStatusFile) return options.base;
  if (options.base) return options.base;
  if (env.BASE_SHA) return env.BASE_SHA;
  const mergeBase = spawnSync("git", ["merge-base", "origin/main", "HEAD"], {
    cwd: options.root,
    encoding: "utf8",
  });
  if (mergeBase.status !== 0) {
    throw new Error(mergeBase.stderr || "git merge-base origin/main HEAD failed");
  }
  return mergeBase.stdout.trim();
}

export function run(args: {
  argv: string[];
  env: NodeJS.ProcessEnv;
  stdout?: (chunk: string) => void;
}): number {
  const write = args.stdout ?? ((chunk: string) => process.stdout.write(chunk));
  let options: CliOptions;
  try {
    options = parseArgs(args.argv);
  } catch (error) {
    write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }

  const skip = options.skip ?? args.env.SOURCE_DOCS_SKIP === "true";
  let nameStatus: string;
  try {
    nameStatus = readNameStatus(options, resolveBase(options, args.env));
  } catch (error) {
    write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }

  let changes: DiffEntry[];
  try {
    changes = parseNameStatus(nameStatus);
  } catch (error) {
    write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }

  const result = evaluateSourceDocs({
    changes,
    existsAtHead: (path) => existsSync(join(options.root, path)),
    skip,
  });
  write(renderAnnotations(result));
  write(renderSummary(result));

  const summaryPath = args.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) appendFileSync(summaryPath, renderSummary(result));
  return 0;
}

if (import.meta.main) {
  process.exit(run({ argv: process.argv.slice(2), env: process.env }));
}
