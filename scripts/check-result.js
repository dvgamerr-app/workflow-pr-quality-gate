"use strict";

const RESULT_FALLBACK = "See Details.";
const NO_OUTPUT = "No output was produced.";

function normalizeOutput(value) {
  if (typeof value !== "string") {
    throw new TypeError("Check output must be a string.");
  }

  return value
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\r\n?/g, "\n")
    .trim();
}

function outputLines(value) {
  return normalizeOutput(value)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function compact(parts, limit = 300) {
  const result = parts
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" · ");

  if (!result) {
    throw new Error("No summary text was extracted.");
  }

  return result.length > limit ? `${result.slice(0, limit - 1)}…` : result;
}

function findLastLine(lines, patterns) {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (patterns.some((pattern) => pattern.test(lines[index]))) {
      return lines[index];
    }
  }

  return undefined;
}

function findCommandError(lines) {
  return findLastLine(lines, [
    /^(?:error|fatal)(?:\b|:)/i,
    /^(?:npm|bun|yarn|pnpm) error\b/i,
    /command failed/i,
  ]);
}

function summarizeLint(lines, outcome) {
  const summary = findLastLine(lines, [
    /\b\d+\s+problems?\s*\([^)]*(?:errors?|warnings?)[^)]*\)/i,
    /\bfound\s+\d+\s+(?:errors?|warnings?|problems?|issues?)/i,
    /\b(?:no|\d+)\s+(?:lint(?:ing)?\s+)?(?:errors?|warnings?|problems?|issues?)\b/i,
    /\bchecked\s+\d+\s+files?.*(?:no fixes applied|found\s+\d+)/i,
    /\bno (?:lint(?:ing)? )?(?:errors?|issues?)\b/i,
    /\ball checks passed\b/i,
  ]);
  if (summary) {
    return summary;
  }

  const pythonIssues = lines.filter((line) =>
    /\.py:\d+:\d+:\s+[A-Z][A-Z0-9]*\d{3}\b/.test(line),
  );
  if (pythonIssues.length) {
    return `${pythonIssues.length} ${pythonIssues.length === 1 ? "lint issue" : "lint issues"}`;
  }

  return outcome === "success" && lines.length === 0 ? "No lint issues reported." : undefined;
}

function summarizeFormat(lines, outcome) {
  return (
    findLastLine(lines, [
      /all matched files use .*code style/i,
      /code style issues found in \d+ files?/i,
      /\bchecked\s+\d+\s+files?.*(?:no fixes applied|found\s+\d+)/i,
      /\b\d+\s+files?.*(?:formatted|unchanged|need formatting)/i,
      /\b(?:formatting|format)\s+(?:passed|failed|complete|completed)\b/i,
    ]) || (outcome === "success" && lines.length === 0 ? "Formatting check passed." : undefined)
  );
}

const TEST_LINE_PATTERNS = [
  /^(?:test suites|test files|tests|snapshots)\s*(?::|\s{2,})/i,
  /^(?:\d+\s+(?:pass|fail|skip|expect\(\) calls?)\b|ran\s+\d+\s+tests?\b)/i,
  /^#\s+(?:tests|pass|fail|skipped)\s+\d+/i,
];

const GO_TEST_RESULTS = [
  { pattern: /^ok\s+\S+(?:\s|$)/, labels: ["packages passed", "package passed"] },
  { pattern: /^FAIL\s+\S+(?:\s|$)/, labels: ["packages failed", "package failed"] },
  {
    pattern: /^\?\s+\S+\s+\[no test files\]$/,
    labels: ["packages have no test files", "package has no test files"],
  },
];

function summarizeMatchingTestLines(lines) {
  const matchingLines = TEST_LINE_PATTERNS.map((pattern) =>
    lines.filter((line) => pattern.test(line)),
  ).find((matches) => matches.length);

  return matchingLines ? compact(matchingLines.slice(-4)) : undefined;
}

function summarizePytest(lines) {
  return findLastLine(lines, [
    /\b(?:\d+\s+(?:failed|passed|errors?|skipped|xfailed|xpassed|deselected))(?:,|\s).*\bin\s+\d+(?:\.\d+)?s\b/i,
    /\bno tests ran\b.*\bin\s+\d+(?:\.\d+)?s\b/i,
  ])
    ?.replace(/^=+\s*/, "")
    .replace(/\s*=+$/, "");
}

function summarizeGoTests(lines) {
  const results = GO_TEST_RESULTS.map(({ pattern, labels }) => {
    const count = lines.filter((line) => pattern.test(line)).length;
    return count ? `${count} ${labels[Number(count === 1)]}` : undefined;
  }).filter(Boolean);

  return results.length ? compact(results) : undefined;
}

const TEST_SUMMARIZERS = [
  summarizeMatchingTestLines,
  summarizePytest,
  summarizeGoTests,
  (lines) => findLastLine(lines, [/\bno tests? found\b/i, /\btests?\s+(?:passed|failed)\b/i]),
];

function summarizeTests(lines) {
  return TEST_SUMMARIZERS.map((summarizer) => summarizer(lines)).find(Boolean);
}

function percentage(value) {
  const text = value.trim();
  return /%$|^unknown$/i.test(text) ? text : `${text}%`;
}

function summarizeGoCoverage(lines) {
  return findLastLine(lines, [/^total:\s+\(statements\)\s+\S+%$/i])?.replace(
    /^.*\s(\S+%)$/,
    "Statements $1",
  );
}

function summarizePythonCoverage(lines) {
  const percentages = findLastLine(lines, [
    /\btotal coverage:\s*\d+(?:\.\d+)?%/i,
    /^TOTAL\s+\d+(?:\s+\d+)+(?:\s+\d+(?:\.\d+)?%)$/i,
  ])?.match(/\d+(?:\.\d+)?%/g);

  return percentages?.at(-1)?.replace(/^/, "Statements ");
}

function summarizeNamedCoverage(lines) {
  const coverageLines = lines.filter((line) =>
    /^(?:statements|branches|functions|lines)\s*:/i.test(line),
  );
  return coverageLines.length >= 4 ? compact(coverageLines.slice(-4)) : undefined;
}

function summarizeCoverageTable(lines) {
  const rows = [
    lines.find((line) => /^file\s*\|/i.test(line) && /%\s*stmts/i.test(line)),
    lines.find((line) => /^all files\s*\|/i.test(line)),
  ].filter(Boolean);
  if (rows.length !== 2) {
    return undefined;
  }

  const [headings, values] = rows.map((row, index) =>
    row.split("|").map((cell) => (index === 0 ? cell.trim().toLowerCase() : cell.trim())),
  );
  if (headings.length !== values.length) {
    throw new Error("Coverage table columns do not match.");
  }

  const fields = [
    ["% stmts", "Statements"],
    ["% branch", "Branches"],
    ["% funcs", "Functions"],
    ["% lines", "Lines"],
  ].map(([heading, label]) => {
    const index = headings.indexOf(heading);
    if (index < 0 || !values[index]) {
      throw new Error(`Coverage column ${heading} was not found.`);
    }
    return `${label} ${percentage(values[index])}`;
  });

  return compact(fields);
}

const COVERAGE_SUMMARIZERS = [
  summarizeGoCoverage,
  summarizePythonCoverage,
  summarizeNamedCoverage,
  summarizeCoverageTable,
];

function summarizeCoverage(lines) {
  return COVERAGE_SUMMARIZERS.map((summarizer) => summarizer(lines)).find(Boolean);
}

function summarizeQltyCheck(lines) {
  return findLastLine(lines, [
    /(?:^|\s)(?:no|\d+)\s+(?:qlty\s+)?issues?\b/i,
    /\bfound\s+\d+\s+(?:issues?|findings?)\b/i,
    /\b\d+\s+findings?\b/i,
    /^[✔✖×]\s+.+/,
  ]);
}

function isProgressLine(line) {
  return /^\[\d+\/\d+].*(?:analyzing|checking|looking|planning|parsing|reporting)/i.test(line);
}

function summarizeQltySmells(lines, outcome) {
  const summary = findLastLine(lines, [
    /\b(?:no|\d+)\s+(?:code\s+)?smells?\b/i,
    /\b(?:no|\d+)\s+duplications?\b/i,
    /\b(?:no|\d+)\s+(?:complexity|complexities)\b/i,
    /\bfound\s+\d+\s+(?:smells?|duplications?)\b/i,
  ]);
  if (summary) {
    return summary;
  }

  const findings = lines.filter((line) =>
    /^[A-Z].+\((?:count|mass)\s*=\s*[^)]+\)(?:: .+)?$/i.test(line),
  );
  if (findings.length) {
    const label = findings.length === 1 ? "smell" : "smells";
    return compact([`${findings.length} ${label} reported`, ...findings.slice(0, 2)]);
  }

  const meaningfulLines = lines.filter((line) => !isProgressLine(line));
  if (outcome === "success" && meaningfulLines.length === 0) {
    return "No smells reported.";
  }

  return undefined;
}

function summarizeQltyMetrics(lines) {
  const header = lines.find((line) => /^name\s*\|/i.test(line) && /\bloc\b/i.test(line));
  const total = lines.find((line) => /^total\s*\|/i.test(line));
  if (!header || !total) {
    return undefined;
  }

  const headings = header.split("|").map((cell) => cell.trim());
  const values = total.split("|").map((cell) => cell.trim());
  if (headings.length !== values.length) {
    throw new Error("Qlty metrics table columns do not match.");
  }

  const labels = {
    classes: "classes",
    funcs: "functions",
    fields: "fields",
    cyclo: "cyclomatic",
    complex: "complexity",
    LCOM: "LCOM",
    lines: "lines",
    LOC: "LOC",
  };
  const fields = headings.slice(1).map((heading, offset) => {
    const label = labels[heading];
    const value = values[offset + 1];
    if (!label || value === undefined || value === "") {
      throw new Error(`Unsupported Qlty metrics column ${heading}.`);
    }
    return `${label} ${value}`;
  });

  return compact(fields);
}

const SUMMARIZERS = [
  [(name) => name.includes("qlty") && name.includes("metrics"), summarizeQltyMetrics],
  [(name) => name.includes("qlty") && name.includes("smells"), summarizeQltySmells],
  [(name) => name.includes("qlty") && name.includes("check"), summarizeQltyCheck],
  [(name) => name.includes("coverage"), summarizeCoverage],
  [(name) => /\btests?\b|jest|vitest/.test(name), summarizeTests],
  [(name) => /format|prettier/.test(name), summarizeFormat],
  [(name) => /lint|eslint|biome/.test(name), summarizeLint],
];

function chooseSummarizer(name) {
  return SUMMARIZERS.find(([matches]) => matches(name))?.[1];
}

function summarizeCheck(check) {
  try {
    if (!check || typeof check !== "object") {
      throw new TypeError("Check must be an object.");
    }
    if (check.outcome === "skipped") {
      return { text: "Not run.", parsed: true };
    }
    if (typeof check.result === "string" && check.result.trim()) {
      return { text: compact(outputLines(check.result)), parsed: true };
    }
    if (check.output === NO_OUTPUT) {
      throw new Error("Check output is empty.");
    }

    const normalizedName = String(check.name || "").toLowerCase();
    const lines = outputLines(check.output || "");
    const summarizer = chooseSummarizer(normalizedName);
    const summary = summarizer?.(lines, check.outcome) || findCommandError(lines);
    if (!summary) {
      throw new Error("Output format is not recognized.");
    }

    return { text: compact([summary]), parsed: true };
  } catch {
    return { text: RESULT_FALLBACK, parsed: false };
  }
}

module.exports = {
  NO_OUTPUT,
  RESULT_FALLBACK,
  normalizeOutput,
  summarizeCheck,
};
