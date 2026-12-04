import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import {
  evaluateSourceDocs,
  isInScopeSource,
  parseNameStatus,
  renderAnnotations,
  run,
  siblingDocPath,
  type DiffEntry,
} from "./source-docs-check";

const service = "backend/src/main/kotlin/net/axcira/features/articles/ArticleService.kt";
const serviceDoc = "backend/src/main/kotlin/net/axcira/features/articles/ArticleService.md";
const route = "frontend/src/routes/_app/articles/$articleId.index.tsx";
const routeDoc = "frontend/src/routes/_app/articles/$articleId.index.md";

function evaluate(changes: DiffEntry[], present: string[], skip = false) {
  const files = new Set(present);
  return evaluateSourceDocs({
    changes,
    existsAtHead: (path) => files.has(path),
    skip,
  });
}

describe("scope", () => {
  test("services and route files are in scope", () => {
    expect(isInScopeSource(service)).toBe(true);
    expect(
      isInScopeSource("backend/src/main/kotlin/net/axcira/features/masters/tags/TagMasterService.kt"),
    ).toBe(true);
    expect(isInScopeSource(route)).toBe(true);
    expect(isInScopeSource("frontend/src/routes/login.tsx")).toBe(true);
    expect(isInScopeSource("frontend/src/routes/_app/masters.tsx")).toBe(true);
    expect(isInScopeSource("frontend/src/routes/_app/articles.tsx")).toBe(true);
  });

  test("root and pathless layout files are out of scope", () => {
    expect(isInScopeSource("frontend/src/routes/__root.tsx")).toBe(false);
    expect(isInScopeSource("frontend/src/routes/_app.tsx")).toBe(false);
    expect(isInScopeSource("frontend/src/routes/settings/_panel.tsx")).toBe(false);
  });

  test("tests, colocated components, and non-services are out of scope", () => {
    expect(isInScopeSource("frontend/src/routes/login.test.tsx")).toBe(false);
    expect(isInScopeSource("frontend/src/routes/_app.gate.test.tsx")).toBe(false);
    expect(
      isInScopeSource("frontend/src/routes/_app/masters/-components/MasterTabs.tsx"),
    ).toBe(false);
    expect(isInScopeSource("backend/src/main/kotlin/net/axcira/features/auth/Authentication.kt")).toBe(
      false,
    );
    expect(isInScopeSource("backend/src/test/kotlin/net/axcira/features/articles/ArticleService.kt")).toBe(
      false,
    );
    expect(siblingDocPath(route)).toBe(routeDoc);
    expect(siblingDocPath("frontend/src/routes/_app/masters.tsx")).toBe(
      "frontend/src/routes/_app/masters.md",
    );
  });
});

describe("evaluateSourceDocs", () => {
  test("warns when a service with a sibling doc changes alone", () => {
    const result = evaluate([{ status: "M", path: service }], [service, serviceDoc]);
    expect(result.findings.map((finding) => finding.kind)).toEqual(["stale-doc"]);
    expect(result.findings[0]?.file).toBe(service);
    expect(result.findings[0]?.message).toContain(serviceDoc);
  });

  test("stays quiet when the sibling doc changes in the same diff", () => {
    const result = evaluate(
      [
        { status: "M", path: service },
        { status: "M", path: serviceDoc },
      ],
      [service, serviceDoc],
    );
    expect(result.findings).toEqual([]);
  });

  test("ignores sources that do not have a sibling doc yet", () => {
    const result = evaluate([{ status: "M", path: service }], [service]);
    expect(result.findings).toEqual([]);
  });

  test("ignores a root or pathless layout even when its sibling doc exists", () => {
    const result = evaluate(
      [
        { status: "M", path: "frontend/src/routes/__root.tsx" },
        { status: "M", path: "frontend/src/routes/_app.tsx" },
      ],
      [
        "frontend/src/routes/__root.tsx",
        "frontend/src/routes/__root.md",
        "frontend/src/routes/_app.tsx",
        "frontend/src/routes/_app.md",
      ],
    );
    expect(result.findings).toEqual([]);
  });

  test("warns for an unchanged route doc and ignores tests and components", () => {
    const result = evaluate(
      [
        { status: "M", path: route },
        { status: "M", path: "frontend/src/routes/login.test.tsx" },
        {
          status: "M",
          path: "frontend/src/routes/_app/articles/-components/ArticleForm.tsx",
        },
      ],
      [route, routeDoc],
    );
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.file).toBe(route);
    expect(result.findings[0]?.message).toContain(routeDoc);
  });

  test("warns when a deleted service leaves its doc behind", () => {
    const result = evaluate([{ status: "D", path: service }], [serviceDoc]);
    expect(result.findings.map((finding) => finding.kind)).toEqual(["orphan-doc"]);
    expect(result.findings[0]?.file).toBe(serviceDoc);
  });

  test("stays quiet when the source and its doc are both deleted", () => {
    const result = evaluate(
      [
        { status: "D", path: service },
        { status: "D", path: serviceDoc },
      ],
      [],
    );
    expect(result.findings).toEqual([]);
  });

  test("does not orphan a doc shared by the old and new source names", () => {
    const oldPath = "frontend/src/routes/reports.tsx";
    const newPath = "frontend/src/routes/reports.ts";
    const doc = "frontend/src/routes/reports.md";
    const result = evaluate([{ status: "R", oldPath, path: newPath }], [newPath, doc]);
    expect(result.findings.map((finding) => finding.kind)).toEqual(["stale-doc"]);
    expect(result.findings[0]?.file).toBe(newPath);
  });

  test("warns about the old doc after a rename and not about a missing new doc", () => {
    const moved = "backend/src/main/kotlin/net/axcira/features/articles/StoryService.kt";
    const result = evaluate([{ status: "R", oldPath: service, path: moved }], [serviceDoc]);
    expect(result.findings.map((finding) => finding.kind)).toEqual(["orphan-doc"]);
    expect(result.findings[0]?.file).toBe(serviceDoc);
  });

  test("stays quiet when the source and its doc are renamed together", () => {
    const moved = "backend/src/main/kotlin/net/axcira/features/articles/StoryService.kt";
    const movedDoc = "backend/src/main/kotlin/net/axcira/features/articles/StoryService.md";
    const result = evaluate(
      [
        { status: "R", oldPath: service, path: moved },
        { status: "R", oldPath: serviceDoc, path: movedDoc },
      ],
      [moved, movedDoc],
    );
    expect(result.findings).toEqual([]);
  });

  test("stays quiet when a new route is added with its doc", () => {
    const result = evaluate(
      [
        { status: "A", path: "frontend/src/routes/_app/masters.tsx" },
        { status: "A", path: "frontend/src/routes/_app/masters.md" },
      ],
      ["frontend/src/routes/_app/masters.tsx", "frontend/src/routes/_app/masters.md"],
    );
    expect(result.findings).toEqual([]);
  });

  test("skips every finding when docs are not needed", () => {
    const result = evaluate([{ status: "M", path: service }], [service, serviceDoc], true);
    expect(result.skipped).toBe(true);
    expect(result.findings).toEqual([]);
  });
});

describe("parseNameStatus", () => {
  test("reads NUL-separated ASCII and Japanese paths", () => {
    const japanese = "frontend/src/routes/日本語.tsx";
    const moved = "backend/src/main/kotlin/net/axcira/features/articles/StoryService.kt";
    const text = [
      "M",
      service,
      "A",
      "frontend/src/routes/_app/masters.tsx",
      "D",
      serviceDoc,
      "R100",
      service,
      moved,
      "M",
      japanese,
      "",
    ].join("\0");
    expect(parseNameStatus(text)).toEqual([
      { status: "M", path: service },
      { status: "A", path: "frontend/src/routes/_app/masters.tsx" },
      { status: "D", path: serviceDoc },
      { status: "R", oldPath: service, path: moved },
      { status: "M", path: japanese },
    ]);
  });
});

describe("cli", () => {
  test("emits a warning annotation for a synthetic diff and writes the summary", () => {
    const root = mkdtempSync(join(tmpdir(), "source-docs-"));
    try {
      mkdirSync(join(root, "backend/src/main/kotlin/net/axcira/features/articles"), {
        recursive: true,
      });
      writeFileSync(join(root, serviceDoc), "# `ArticleService`\n");
      const diff = join(root, "diff.txt");
      writeFileSync(diff, `M\0${service}\0`);
      const summary = join(root, "summary.md");
      const chunks: string[] = [];
      const code = run({
        argv: ["--name-status-file", diff, "--root", root, "--no-skip"],
        env: { GITHUB_STEP_SUMMARY: summary, SOURCE_DOCS_SKIP: "true" },
        stdout: (chunk) => chunks.push(chunk),
      });
      const output = chunks.join("");
      expect(code).toBe(0);
      expect(output).toContain(`::warning file=${service},title=ソース横ドキュメント::`);
      expect(output).toContain(serviceDoc);
      expect(readFileSync(summary, "utf8")).toContain("未更新");
      expect(renderAnnotations({ skipped: true, findings: [] })).toContain("::notice");
      const encoded = renderAnnotations({
        skipped: false,
        findings: [
          {
            kind: "stale-doc",
            file: "frontend/src/routes/reports,archived:v1.tsx",
            message: "対応する reports,archived:v1.md を見てください。",
          },
        ],
      });
      expect(encoded).toContain("file=frontend/src/routes/reports%2Carchived%3Av1.tsx,title=");
      expect(encoded).toContain("::対応する reports,archived:v1.md を見てください。");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("git history: a service edit without the doc warns, and --skip clears it", () => {
    const root = mkdtempSync(join(tmpdir(), "source-docs-git-"));
    const git = (...args: string[]) => {
      const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
      if (result.status !== 0) {
        throw new Error(result.stderr || result.stdout);
      }
    };
    try {
      git("init");
      git("config", "user.email", "source-docs@example.com");
      git("config", "user.name", "source-docs");
      const dir = join(root, "backend/src/main/kotlin/net/axcira/features/articles");
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(root, service), "class ArticleService\n");
      writeFileSync(join(root, serviceDoc), "# `ArticleService`\n");
      git("add", ".");
      git("-c", "commit.gpgsign=false", "commit", "-m", "add service");
      const base = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).stdout.trim();
      writeFileSync(join(root, service), "class ArticleService {\n  fun list() {}\n}\n");
      git("add", ".");
      git("-c", "commit.gpgsign=false", "commit", "-m", "edit service");

      const warned: string[] = [];
      const warnCode = run({
        argv: ["--base", base, "--root", root],
        env: {},
        stdout: (chunk) => warned.push(chunk),
      });
      expect(warnCode).toBe(0);
      expect(warned.join("")).toContain("::warning");

      const skipped: string[] = [];
      const skipCode = run({
        argv: ["--base", base, "--root", root, "--skip"],
        env: {},
        stdout: (chunk) => skipped.push(chunk),
      });
      expect(skipCode).toBe(0);
      expect(skipped.join("")).not.toContain("::warning");
      expect(skipped.join("")).toContain("スキップ");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("git diff -z keeps ASCII and Japanese paths and finds their docs", () => {
    const root = mkdtempSync(join(tmpdir(), "source-docs-git-"));
    const ascii = "frontend/src/routes/reports.tsx";
    const asciiDoc = "frontend/src/routes/reports.md";
    const japanese = "frontend/src/routes/日本語.tsx";
    const japaneseDoc = "frontend/src/routes/日本語.md";
    const git = (...args: string[]) => {
      const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
      if (result.status !== 0) {
        throw new Error(result.stderr || result.stdout);
      }
    };
    try {
      git("init");
      git("config", "user.email", "source-docs@example.com");
      git("config", "user.name", "source-docs");
      git("config", "core.quotepath", "true");
      mkdirSync(join(root, "frontend/src/routes"), { recursive: true });
      writeFileSync(join(root, ascii), "export const reports = true;\n");
      writeFileSync(join(root, asciiDoc), "# reports\n");
      writeFileSync(join(root, japanese), "export const page = true;\n");
      writeFileSync(join(root, japaneseDoc), "# 日本語\n");
      git("add", ".");
      git("-c", "commit.gpgsign=false", "commit", "-m", "add pages");
      const base = spawnSync("git", ["rev-parse", "HEAD"], {
        cwd: root,
        encoding: "utf8",
      }).stdout.trim();
      writeFileSync(join(root, ascii), "export const reports = false;\n");
      writeFileSync(join(root, japanese), "export const page = false;\n");
      git("add", ".");
      git("-c", "commit.gpgsign=false", "commit", "-m", "edit pages");

      const chunks: string[] = [];
      const code = run({
        argv: ["--base", base, "--root", root],
        env: {},
        stdout: (chunk) => chunks.push(chunk),
      });
      const output = chunks.join("");
      expect(code).toBe(0);
      expect(output).toContain(`::warning file=${ascii},title=ソース横ドキュメント::`);
      expect(output).toContain(asciiDoc);
      expect(output).toContain(`::warning file=${japanese},title=ソース横ドキュメント::`);
      expect(output).toContain(japaneseDoc);
      expect(output).not.toContain("\\346");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
