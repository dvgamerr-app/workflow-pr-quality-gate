"use strict";

const {
  NO_OUTPUT,
  RESULT_FALLBACK,
  normalizeOutput,
  summarizeCheck,
} = require("./check-result");

// "warning" is a non-blocking outcome (for example: no tests were found).
function isOk(outcome) {
  return outcome === "success" || outcome === "warning";
}

function icon(outcome) {
  if (outcome === "success") return "✅";
  if (outcome === "warning") return "⚠️";
  if (outcome === "skipped") return "⏭️";
  return "❌";
}

function label(outcome) {
  if (outcome === "success") return "Passed";
  if (outcome === "warning") return "Warning";
  if (outcome === "skipped") return "Skipped";
  return "Failed";
}

function safeCodeBlock(value) {
  const output = typeof value === "string" && value.trim() ? value : NO_OUTPUT;
  return normalizeOutput(output).replace(/```/g, "'''");
}

function tableCell(value) {
  return String(value).replace(/\|/g, "\\|").replace(/\n/g, "<br>").trim();
}

function buildReport({ checks, marker, title, context }) {
  const workflowUrl = `${context.serverUrl}/${context.repo.owner}/${context.repo.repo}/actions/runs/${context.runId}`;
  const passed = checks.every((check) => isOk(check.outcome));
  const passedCount = checks.filter((check) => check.outcome === "success").length;
  const warnings = checks.filter((check) => check.outcome === "warning");
  const failed = checks.filter((check) => !isOk(check.outcome));
  const summaries = checks.map((check) => ({ check, result: summarizeCheck(check) }));

  const rows = summaries
    .map(({ check, result }) => {
      const text = check.outcome === "warning" && check.warn ? check.warn : result.text;
      return `| ${tableCell(check.name)} | ${icon(check.outcome)} ${label(check.outcome)} | ${tableCell(text)} |`;
    })
    .join("\n");
  const summarySection = `## Check summary\n\n| Check | Status | Result |\n| --- | --- | --- |\n${rows}`;
  const fixesSection = failed.some((check) => check.fix)
    ? `\n\n## Required fixes\n\n${failed
        .filter((check) => check.fix)
        .map((check) => `- **${check.name}:** ${check.fix}`)
        .join("\n")}`
    : "";
  const warningsSection = warnings.some((check) => check.warn)
    ? `\n\n## Warnings (not blocking)\n\n${warnings
        .filter((check) => check.warn)
        .map((check) => `- **${check.name}:** ${check.warn}`)
        .join("\n")}`
    : "";
  const detailChecks = summaries
    .filter(({ check, result }) => check.outcome !== "success" || !result.parsed)
    .map(({ check }) => check);
  const detailsSection = detailChecks.length
    ? `\n\n## Details\n\n${detailChecks
        .map(
          (check) =>
            `<details>\n<summary>${icon(check.outcome)} — ${check.name} details</summary>\n\n\`\`\`text\n${safeCodeBlock(check.output)}\n\`\`\`\n</details>`,
        )
        .join("\n\n")}`
    : "";
  const callout = !passed
    ? `> [!CAUTION]\n> **Merge is currently blocked.**\n> ${passedCount} of ${checks.length} quality checks passed.`
    : warnings.length
      ? `> [!WARNING]\n> **Merge is allowed, but ${warnings.length} ${warnings.length === 1 ? "check needs" : "checks need"} attention.**\n> ${passedCount} of ${checks.length} quality checks passed, ${warnings.length} with warnings.`
      : `> [!TIP]\n> **All required quality checks passed.**\n> ${passedCount} of ${checks.length} quality checks passed.`;

  const sha = context.payload?.pull_request?.head?.sha || context.sha || "unknown";
  const color = !passed ? "e5534b" : warnings.length ? "d29922" : "238636";
  const badge = `![Checks ${passedCount}/${checks.length} passed](https://img.shields.io/badge/checks-${passedCount}%2F${checks.length}%20passed-${color}?style=flat-square)`;
  const attention = !passed || warnings.length ? `\n\n${callout}` : "";
  const metadata = `\`${sha.slice(0, 7)}\` · [Workflow #${context.runId}](${workflowUrl})`;


  return `${marker}\n## ${title}\n\n${badge}\n\n${metadata}${attention}\n\n${summarySection}${fixesSection}${warningsSection}${detailsSection}\n\n[Open full workflow run](${workflowUrl})`;
}

async function run({ github, context, env = process.env }) {
  const checks = JSON.parse(env.CHECKS_JSON);
  const marker = env.REPORT_MARKER;
  const title = env.REPORT_TITLE;
  const body = buildReport({ checks, marker, title, context });

  const comments = await github.paginate(github.rest.issues.listComments, {
    ...context.repo,
    issue_number: context.issue.number,
    per_page: 100,
  });
  const existing = comments.find(
    (comment) => comment.user?.type === "Bot" && comment.body?.includes(marker),
  );

  if (existing) {
    await github.rest.issues.updateComment({
      ...context.repo,
      comment_id: existing.id,
      body,
    });
    return;
  }

  await github.rest.issues.createComment({
    ...context.repo,
    issue_number: context.issue.number,
    body,
  });
}

module.exports = {
  RESULT_FALLBACK,
  buildReport,
  run,
  summarizeCheck,
};
