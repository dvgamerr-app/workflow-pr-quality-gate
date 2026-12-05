"use strict";

const { describe, expect, test } = require("bun:test");
const {
  RESULT_FALLBACK,
  buildReport,
  run,
  summarizeCheck,
} = require("./pr-quality-report");

describe("summarizeCheck", () => {
  test.each([
    [
      "Lint",
      "src/app.js\n  1:1 error Example error\n\n✖ 1 problem (1 error, 0 warnings)",
      "✖ 1 problem (1 error, 0 warnings)",
    ],
    ["Lint", "All checks passed!", "All checks passed!"],
    ["Lint", "", "No lint issues reported."],
    [
      "Format",
      "Checking formatting...\nAll matched files use Prettier code style!",
      "All matched files use Prettier code style!",
    ],
    [
      "Format",
      "All done! ✨ 🍰 ✨\n42 files would be left unchanged.",
      "42 files would be left unchanged.",
    ],
    [
      "Tests",
      "Test Suites: 1 passed, 1 total\nTests: 4 passed, 4 total\nSnapshots: 0 total",
      "Test Suites: 1 passed, 1 total · Tests: 4 passed, 4 total · Snapshots: 0 total",
    ],
    [
      "Tests",
      "2 pass\n0 fail\n4 expect() calls\nRan 2 tests across 1 file. [15.00ms]",
      "2 pass · 0 fail · 4 expect() calls · Ran 2 tests across 1 file. [15.00ms]",
    ],
    [
      "Tests",
      [
        "?   example.com/project/cmd/tool [no test files]",
        "ok  example.com/project/internal/api 0.018s",
        "ok  example.com/project/internal/store (cached)",
      ].join("\n"),
      "2 packages passed · 1 package has no test files",
    ],
    [
      "Tests",
      [
        "ok  example.com/project/internal/api (cached)",
        "FAIL example.com/project/internal/store 0.014s",
        "FAIL",
      ].join("\n"),
      "1 package passed · 1 package failed",
    ],
    [
      "Tests",
      "================ 2 failed, 18 passed, 1 skipped in 4.27s ================",
      "2 failed, 18 passed, 1 skipped in 4.27s",
    ],
    [
      "Coverage",
      [
        "File | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s",
        "All files | 90 | 80 | 75 | 95 | 12",
      ].join("\n"),
      "Statements 90% · Branches 80% · Functions 75% · Lines 95%",
    ],
    [
      "Coverage",
      [
        "example.com/project/internal/api/service.go:10: NewService 100.0%",
        "example.com/project/internal/api/service.go:18: Run 66.7%",
        "total: (statements) 73.5%",
      ].join("\n"),
      "Statements 73.5%",
    ],
    [
      "Coverage",
      [
        "Name                     Stmts   Miss  Cover   Missing",
        "------------------------------------------------------",
        "service/api.py              40      5    88%   20-24",
        "TOTAL                      120     15    88%",
      ].join("\n"),
      "Statements 88%",
    ],
    ["Qlty check", "\u001b[32m✔ No issues\u001b[0m", "✔ No issues"],
    [
      "Qlty metrics",
      [
        "name | classes | funcs | fields | cyclo | complex | LCOM | lines | LOC",
        "TOTAL | 1 | 2 | 3 | 4 | 5 | 6 | 100 | 80",
      ].join("\n"),
      "classes 1 · functions 2 · fields 3 · cyclomatic 4 · complexity 5 · LCOM 6 · lines 100 · LOC 80",
    ],
  ])("extracts a %s result", (name, output, expected) => {
    expect(summarizeCheck({ name, outcome: "success", output })).toEqual({
      text: expected,
      parsed: true,
    });
  });

  test("treats a successful empty Qlty smells report as no smells", () => {
    const output = [
      "[0/3] Analyzing all targets...",
      "[1/3] Checking structure of 4 files...",
      "[2/3] Looking for duplication across 4 files...",
      "[3/3] Reporting...",
    ].join("\n");

    expect(summarizeCheck({ name: "Qlty smells", outcome: "success", output })).toEqual({
      text: "No smells reported.",
      parsed: true,
    });
  });

  test("summarizes Qlty smell findings", () => {
    const output = [
      "scripts/report.js",
      "    Function with many returns (count = 8): chooseSummarizer",
      "    High total complexity (count = 54)",
    ].join("\n");

    expect(summarizeCheck({ name: "Qlty smells", outcome: "success", output })).toEqual({
      text:
        "2 smells reported · Function with many returns (count = 8): chooseSummarizer · High total complexity (count = 54)",
      parsed: true,
    });
  });

  test("uses an explicit result when one is supplied", () => {
    expect(
      summarizeCheck({
        name: "Custom",
        outcome: "success",
        output: "ignored",
        result: "12 passed\n0 failed",
      }),
    ).toEqual({ text: "12 passed · 0 failed", parsed: true });
  });

  test("counts Flake8-style Python findings", () => {
    const output = [
      "service/api.py:10:5: F401 'os' imported but unused",
      "service/models.py:24:89: E501 line too long (96 > 88 characters)",
    ].join("\n");

    expect(summarizeCheck({ name: "Lint", outcome: "failure", output })).toEqual({
      text: "2 lint issues",
      parsed: true,
    });
  });

  test("falls back when the output format is unknown", () => {
    expect(
      summarizeCheck({ name: "Lint", outcome: "success", output: "brand-new output format" }),
    ).toEqual({ text: RESULT_FALLBACK, parsed: false });
  });
});

describe("buildReport", () => {
  const context = {
    serverUrl: "https://github.example",
    repo: { owner: "example", repo: "project" },
    runId: 123,
  };

  test("renders every check with a Result column and fallback details", () => {
    const report = buildReport({
      marker: "<!-- report -->",
      title: "Quality",
      context,
      checks: [
        {
          name: "Lint",
          outcome: "success",
          output: "✖ 0 problems (0 errors, 0 warnings)",
        },
        { name: "Custom | check", outcome: "success", output: "unknown format" },
        {
          name: "Tests",
          outcome: "failure",
          output: "Tests: 1 failed, 3 passed, 4 total",
          fix: "Fix the failing tests.",
        },
      ],
    });

    expect(report).toContain("| Check | Status | Result |");
    expect(report).toContain("$ quality-gate status");
    expect(report).toContain("┌" + "─".repeat(54) + "┐");
    expect(report).toContain("| \`Lint\` | \`PASS\` | ✖ 0 problems (0 errors, 0 warnings) |");
    expect(report).toContain(`| \`Custom \\| check\` | \`PASS\` | ${RESULT_FALLBACK} |`);
    expect(report).toContain("| \`Tests\` | \`FAIL\` | Tests: 1 failed, 3 passed, 4 total |");
    expect(report).toContain("<summary>✅ — Custom | check details</summary>");
    expect(report).toContain("<summary>❌ — Tests details</summary>");
    expect(report).toContain("**Tests:** Fix the failing tests.");
  });

  test("shows a warning icon, stays passing and lists the warning when no tests exist", () => {
    const report = buildReport({
      marker: "<!-- report -->",
      title: "Quality",
      context,
      checks: [
        { name: "Qlty check", outcome: "success", output: "✔ No issues" },
        {
          name: "Tests",
          outcome: "warning",
          output: "No tests in this repository yet",
          fix: "Fix the failing tests.",
          warn: "No tests were found. Add tests so changes can be verified.",
        },
        { name: "Coverage", outcome: "warning", output: "No coverage report", warn: "No coverage report was produced." },
      ],
    });

    expect(report).toContain("│   WARN");
    expect(report).toContain("> [!WARNING]");
    expect(report).toContain("| \`Tests\` | \`WARN\` | No tests were found. Add tests so changes can be verified. |");
    expect(report).toContain("| \`Coverage\` | \`WARN\` | No coverage report was produced. |");
    expect(report).toContain("## Warnings (not blocking)");
    expect(report).toContain("<summary>⚠️ — Tests details</summary>");
    expect(report).not.toContain("Required fixes");
    expect(report).not.toContain("Merge is currently blocked");
  });

  test("a failure still blocks the merge when a warning is present", () => {
    const report = buildReport({
      marker: "<!-- report -->",
      title: "Quality",
      context,
      checks: [
        { name: "Tests", outcome: "warning", output: "No tests found", warn: "No tests were found." },
        { name: "Qlty check", outcome: "failure", output: "✖ 3 issues", fix: "Resolve every finding." },
      ],
    });

    expect(report).toContain("│   FAIL");
    expect(report).toContain("Merge is currently blocked");
    expect(report).toContain("**Qlty check:** Resolve every finding.");
  });
});

describe("run", () => {
  test("updates the existing bot report", async () => {
    let update;
    const github = {
      paginate: async () => [
        { id: 42, user: { type: "Bot" }, body: "<!-- report --> old report" },
      ],
      rest: {
        issues: {
          listComments: () => {},
          updateComment: async (input) => {
            update = input;
          },
          createComment: async () => {
            throw new Error("createComment should not be called");
          },
        },
      },
    };
    const context = {
      serverUrl: "https://github.example",
      repo: { owner: "example", repo: "project" },
      issue: { number: 7 },
      runId: 123,
    };

    await run({
      github,
      context,
      env: {
        CHECKS_JSON: JSON.stringify([
          { name: "Qlty check", outcome: "success", output: "✔ No issues" },
        ]),
        REPORT_MARKER: "<!-- report -->",
        REPORT_TITLE: "Quality",
      },
    });

    expect(update.comment_id).toBe(42);
    expect(update.body).toContain("| \`Qlty check\` | \`PASS\` | ✔ No issues |");
  });
});
