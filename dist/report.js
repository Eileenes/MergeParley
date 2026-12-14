import { DIMENSION_LABELS } from "./types.js";
const SEV_MARK = {
    error: "ERROR",
    warn: "WARN ",
    info: "INFO ",
};
export function toText(r) {
    const lines = [];
    lines.push(`MergeParley audit — ${r.caseName}`);
    lines.push(`${"═".repeat(60)}`);
    lines.push(`Score  ${r.score}/100   Grade ${r.grade}   Verdict ${r.verdict.toUpperCase()}`);
    lines.push(`Agents ${r.agents.join(", ") || "—"}   Files ${r.filesTouched}   +${r.addedLines}/-${r.deletedLines} lines`);
    lines.push("");
    for (const d of r.dimensions) {
        const filled = Math.round(d.score / 5);
        lines.push(`  ${DIMENSION_LABELS[d.dimension].padEnd(30)} ${String(d.score).padStart(5)}  ${"█".repeat(filled)}${"░".repeat(20 - filled)}  ${d.findings}f`);
    }
    lines.push("");
    if (!r.findings.length) {
        lines.push("No coherence findings. These patches can be merged in any order.");
    }
    else {
        for (const f of r.findings) {
            lines.push(`[${SEV_MARK[f.severity]} ${f.rule}] ${f.title}`);
            lines.push(`  ${f.detail}`);
            lines.push(`  agents: ${f.agents.join(", ")}   files: ${f.files.join(", ")}`);
            for (const e of f.evidence.split("\n"))
                lines.push(`    | ${e}`);
            lines.push("");
        }
    }
    lines.push(`${r.counts.error} error · ${r.counts.warn} warn · ${r.counts.info} info`);
    if (r.capsApplied.length)
        lines.push(`caps: ${r.capsApplied.join(" | ")}`);
    return lines.join("\n");
}
export function toMarkdown(r) {
    const lines = [];
    lines.push(`# MergeParley Audit — ${r.caseName}`);
    lines.push("");
    lines.push(`**Score:** ${r.score}/100 · **Grade:** ${r.grade} · **Verdict:** ${r.verdict}`);
    lines.push("");
    lines.push(`Agents: ${r.agents.join(", ") || "—"} · Files touched: ${r.filesTouched} · Lines: +${r.addedLines}/-${r.deletedLines}`);
    lines.push("");
    lines.push("| Dimension | Score | Findings |");
    lines.push("|---|---:|---:|");
    for (const d of r.dimensions)
        lines.push(`| ${DIMENSION_LABELS[d.dimension]} | ${d.score} | ${d.findings} |`);
    lines.push("");
    if (!r.findings.length) {
        lines.push("No coherence findings. Patches can be merged in any order.");
    }
    else {
        for (const f of r.findings) {
            lines.push(`## ${f.rule} · ${f.title}`);
            lines.push("");
            lines.push(`- **Severity:** ${f.severity.toUpperCase()}`);
            lines.push(`- **Dimension:** ${f.dimension}`);
            lines.push(`- **Agents:** ${f.agents.join(", ")}`);
            lines.push(`- **Files:** ${f.files.map((x) => `\`${x}\``).join(", ")}`);
            lines.push("");
            lines.push(f.detail);
            lines.push("");
            lines.push("```text");
            lines.push(f.evidence);
            lines.push("```");
            lines.push("");
        }
    }
    return lines.join("\n");
}
