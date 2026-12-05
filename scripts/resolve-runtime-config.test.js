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
const script = join(__dirname, "resolve-runtime-config.sh").replaceAll("\\", "/");

function parseOutputs(content) {
  const lines = content.split(/\r?\n/);
  const outputs = {};

  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^([^<]+)<<(.+)$/);
    if (!match) continue;

    const [, name, delimiter] = match;
    const values = [];
    index += 1;
    while (index < lines.length && lines[index] !== delimiter) {
      values.push(lines[index]);
      index += 1;
    }
    outputs[name] = values.join("\n");
  }

  return outputs;
}

function resolveConfig(env, files = []) {
  const directory = mkdtempSync(join(tmpdir(), "runtime-config-"));
  const output = join(directory, "github-output.txt");

  try {
    for (const file of files) writeFileSync(join(directory, file), "");

    const result = spawnSync(bash, [script], {
      cwd: directory,
      encoding: "utf8",
      env: {
        ...process.env,
        GITHUB_OUTPUT: output,
        INPUT_PACKAGE_MANAGER: "npm",
        INPUT_PYTHON_PACKAGE_MANAGER: "auto",
        ...env,
      },
    });

    return {
      ...result,
      outputs: result.status === 0 ? parseOutputs(readFileSync(output, "utf8")) : {},
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe("resolve-runtime-config.sh", () => {
  test("skips Bun lifecycle scripts during CI dependency installation", () => {
    const result = resolveConfig({ CONFIG_MODE: "linter", INPUT_RUNTIME: "bun" });

    expect(result.status).toBe(0);
    expect(result.outputs.install).toBe(
      "bun install --frozen-lockfile --ignore-scripts",
    );
  });

  test("detects uv and resolves Python linter defaults", () => {
    const result = resolveConfig(
      { CONFIG_MODE: "linter", INPUT_RUNTIME: "python" },
      ["uv.lock"],
    );

    expect(result.status).toBe(0);
    expect(result.outputs).toMatchObject({
      install: "uv sync --frozen",
      lint: "uv run ruff check .",
      format: "uv run ruff format --check .",
      python_package_manager: "uv",
    });
  });

  test("selects requirements_dev.txt for pip", () => {
    const result = resolveConfig(
      { CONFIG_MODE: "tester", INPUT_RUNTIME: "python" },
      ["requirements_dev.txt"],
    );

    expect(result.status).toBe(0);
    expect(result.outputs.install).toBe("python -m pip install -r requirements_dev.txt");
    expect(result.outputs.coverage_path).toBe("coverage.xml");
    expect(result.outputs.python_package_manager).toBe("pip");
  });

  test("falls back to an editable Python dev install without requirements files", () => {
    const result = resolveConfig({ CONFIG_MODE: "tester", INPUT_RUNTIME: "python" });

    expect(result.status).toBe(0);
    expect(result.outputs.install).toBe("python -m pip install -e '.[dev]'");
  });

  test("resolves Qlty diff scope for Go", () => {
    const result = resolveConfig({
      CONFIG_MODE: "quality",
      INPUT_RUNTIME: "go",
      INPUT_QLTY_SCAN_SCOPE: "diff",
      INPUT_QLTY_FAIL_LEVEL: "medium",
      PR_BASE_SHA: "abc123",
    });

    expect(result.status).toBe(0);
    expect(result.outputs).toMatchObject({
      install: "go mod download",
      qlty_scope: "--upstream=abc123",
      qlty_fail_level: "--fail-level=medium",
    });
  });
});
