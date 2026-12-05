"use strict";

const { describe, expect, test } = require("bun:test");
const { spawnSync } = require("node:child_process");
const {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const bash = process.platform === "win32" ? "C:\\Program Files\\Git\\bin\\bash.exe" : "bash";
const testWithJq = spawnSync("jq", ["--version"]).status === 0 ? test : test.skip;

function scriptPath(name) {
  return join(__dirname, name).replaceAll("\\", "/");
}

function runScript(name, directory, env = {}) {
  return spawnSync(bash, [scriptPath(name)], {
    cwd: directory,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

function withTempDirectory(callback) {
  const directory = mkdtempSync(join(tmpdir(), "workflow-shell-"));
  try {
    return callback(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe("workflow shell scripts", () => {
  test("run-check captures output and strips color from the summary", () =>
    withTempDirectory((directory) => {
      const outputFile = join(directory, "check.txt");
      const summaryFile = join(directory, "summary.md");
      const result = runScript("run-check.sh", directory, {
        CHECK_NAME: "Example",
        CHECK_COMMAND: "printf '\\033[31mhello\\033[0m\\n'",
        OUTPUT_FILE: outputFile,
        WRITE_SUMMARY: "true",
        GITHUB_STEP_SUMMARY: summaryFile,
      });

      expect(result.status).toBe(0);
      expect(readFileSync(outputFile, "utf8")).toContain("\u001b[31mhello");
      expect(readFileSync(summaryFile, "utf8")).toContain("hello");
      expect(readFileSync(summaryFile, "utf8")).not.toContain("\u001b[31m");
    }));

  testWithJq("enforce-quality-gate fails when a check failed", () =>
    withTempDirectory((directory) => {
      const summaryFile = join(directory, "summary.md");
      const result = runScript("enforce-quality-gate.sh", directory, {
        CHECKS_JSON: '[{"name":"Tests","outcome":"failure"}]',
        GITHUB_STEP_SUMMARY: summaryFile,
      });

      expect(result.status).toBe(1);
      expect(readFileSync(summaryFile, "utf8")).toContain("Tests");
    }));

  testWithJq("enforce-quality-gate passes with a warning and names it in the summary", () =>
    withTempDirectory((directory) => {
      const summaryFile = join(directory, "summary.md");
      const result = runScript("enforce-quality-gate.sh", directory, {
        CHECKS_JSON: '[{"name":"Lint","outcome":"success"},{"name":"Tests","outcome":"warning"}]',
        GITHUB_STEP_SUMMARY: summaryFile,
      });

      expect(result.status).toBe(0);
      expect(readFileSync(summaryFile, "utf8")).toContain("Warnings (not blocking): Tests");
    }));

  testWithJq("enforce-quality-gate still fails when a warning sits next to a failure", () =>
    withTempDirectory((directory) => {
      const summaryFile = join(directory, "summary.md");
      const result = runScript("enforce-quality-gate.sh", directory, {
        CHECKS_JSON: '[{"name":"Tests","outcome":"warning"},{"name":"Qlty check","outcome":"failure"}]',
        GITHUB_STEP_SUMMARY: summaryFile,
      });

      expect(result.status).toBe(1);
      expect(readFileSync(summaryFile, "utf8")).toContain("Qlty check");
    }));

  test("prepare-semgrep does nothing when the Semgrep plugin is not enabled", () =>
    withTempDirectory((directory) => {
      mkdirSync(join(directory, ".qlty"));
      writeFileSync(join(directory, ".qlty", "qlty.toml"), '[[plugin]]\nname = "prettier"\n');
      const result = runScript("prepare-semgrep.sh", directory, { WORKSPACE_DIR: directory });

      expect(result.status).toBe(0);
      expect(result.stdout).toContain("not enabled");
      expect(existsSync(join(directory, ".semgrep.yaml"))).toBe(false);
    }));

  test("prepare-semgrep installs the shared rules only when the repository has none", () =>
    withTempDirectory((directory) => {
      mkdirSync(join(directory, ".qlty"));
      writeFileSync(join(directory, ".qlty", "qlty.toml"), '[[plugin]]\nname = "semgrep"\n');
      const first = runScript("prepare-semgrep.sh", directory, { WORKSPACE_DIR: directory });
      expect(first.status).toBe(0);
      expect(readFileSync(join(directory, ".semgrep.yaml"), "utf8")).toContain("rules:");

      writeFileSync(join(directory, ".semgrep.yaml"), "rules: []\n");
      const second = runScript("prepare-semgrep.sh", directory, { WORKSPACE_DIR: directory });
      expect(second.status).toBe(0);
      expect(second.stdout).toContain("own .semgrep.yaml");
      expect(readFileSync(join(directory, ".semgrep.yaml"), "utf8")).toBe("rules: []\n");
    }));
});
