"use strict";

const { describe, expect, test } = require("bun:test");
const { spawnSync } = require("node:child_process");
const {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const bash = process.platform === "win32" ? "C:\\Program Files\\Git\\bin\\bash.exe" : "bash";
const script = join(__dirname, "build-checks.sh").replaceAll("\\", "/");
const testWithJq = spawnSync("jq", ["--version"]).status === 0 ? test : test.skip;

function parseMultilineOutput(content, outputName) {
  const lines = content.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`${outputName}<<`));
  const delimiter = lines[start].slice(outputName.length + 2);
  const end = lines.indexOf(delimiter, start + 1);
  return lines.slice(start + 1, end).join("\n");
}

function buildChecks(mode, files, env) {
  const directory = mkdtempSync(join(tmpdir(), `build-${mode}-checks-`));
  const githubOutput = join(directory, "github-output.txt");

  try {
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(join(directory, name), content);
    }

    const result = spawnSync(bash, [script], {
      cwd: directory,
      encoding: "utf8",
      env: {
        ...process.env,
        CHECKS_MODE: mode,
        GITHUB_OUTPUT: githubOutput,
        ...env,
      },
    });

    expect(result.status).toBe(0);
    return JSON.parse(parseMultilineOutput(readFileSync(githubOutput, "utf8"), "json"));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe("build-checks.sh", () => {
  testWithJq("builds linter checks", () => {
    const checks = buildChecks(
      "linter",
      { "lint-check.txt": "lint passed\n", "format-check.txt": "format passed\n" },
      { LINT_OUTCOME: "success", FORMAT_OUTCOME: "success" },
    );

    expect(checks.map(({ name, outcome }) => ({ name, outcome }))).toEqual([
      { name: "Lint", outcome: "success" },
      { name: "Format", outcome: "success" },
    ]);
  });

  testWithJq("builds quality checks", () => {
    const checks = buildChecks(
      "quality",
      {
        "qlty-check.txt": "no issues\n",
        "qlty-smells.txt": "no smells\n",
        "qlty-metrics.txt": "metrics\n",
      },
      { QLTY_OUTCOME: "success", SMELLS_OUTCOME: "success", METRICS_OUTCOME: "success" },
    );

    expect(checks.map(({ name }) => name)).toEqual(["Qlty check", "Qlty smells", "Qlty metrics"]);
  });

  testWithJq("builds tester checks", () => {
    const checks = buildChecks(
      "tester",
      { "test-check.txt": "2 passed\n", "coverage-summary.txt": "TOTAL 100%\n" },
      { TEST_OUTCOME: "success", COVERAGE_OUTCOME: "success" },
    );

    expect(checks).toMatchObject([
      { name: "Tests", outcome: "success", output: "2 passed" },
      { name: "Coverage", outcome: "success", output: "TOTAL 100%" },
    ]);
  });

  testWithJq("reports a warning when tests and coverage ran but found nothing", () => {
    const checks = buildChecks(
      "tester",
      {
        "test-check.txt": "> echo \"No tests in this repository yet\"\n\nNo tests in this repository yet\n",
        "coverage-summary.txt": "No coverage report - no tests in this repository yet\n",
      },
      { TEST_OUTCOME: "success", COVERAGE_OUTCOME: "success" },
    );

    expect(checks).toMatchObject([
      { name: "Tests", outcome: "warning", warn: expect.stringContaining("No tests were found") },
      { name: "Coverage", outcome: "warning", warn: expect.stringContaining("No coverage report") },
    ]);
  });

  testWithJq("keeps a failed test run failed even when the output mentions no tests", () => {
    const checks = buildChecks(
      "tester",
      { "test-check.txt": "No tests found, exiting with code 1\n", "coverage-summary.txt": "" },
      { TEST_OUTCOME: "failure", COVERAGE_OUTCOME: "skipped" },
    );

    expect(checks[0]).toMatchObject({ outcome: "failure", warn: "" });
  });

  testWithJq("does not warn when real test results are reported", () => {
    const checks = buildChecks(
      "tester",
      {
        "test-check.txt": "ok  \texample/pkg\t0.2s\n?   \texample/other\t[no test files]\n",
        "coverage-summary.txt": "total: (statements) 81.0%\n",
      },
      { TEST_OUTCOME: "success", COVERAGE_OUTCOME: "success" },
    );

    expect(checks).toMatchObject([
      { name: "Tests", outcome: "success", warn: "" },
      { name: "Coverage", outcome: "success", warn: "" },
    ]);
  });
});
