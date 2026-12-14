const LABELS = {
  overlap: "Overlap · 改动重叠",
  duplication: "Duplication · 重复劳动",
  signature: "Signature · 契约断裂",
  dependency: "Dependency · 依赖冲突",
  hygiene: "Hygiene · 补丁卫生",
};

let current = null;
let filter = "all";

function el(id) { return document.getElementById(id); }

function render(r) {
  current = r;
  el("score").textContent = r.score;
  el("grade").textContent = r.grade;
  el("caseName").textContent = r.caseName;
  const v = el("verdict");
  v.textContent = r.verdict.toUpperCase() + " · " + r.counts.error + " errors / " + r.counts.warn + " warns";
  v.className = "verdict " + r.verdict;
  const color = r.score >= 90 ? "var(--green)" : r.score >= 60 ? "var(--amber)" : "var(--red)";
  el("ringArc").style.stroke = color;
  el("ringArc").style.strokeDashoffset = String(327 * (1 - r.score / 100));
  el("summary").textContent = r.findings.length
    ? "These patches need a human decision before merge. " + r.filesTouched + " files touched by " + r.agents.length + " agents."
    : "No coherence findings. These patches can be merged in any order.";
  el("chips").innerHTML = [
    "agents: " + r.agents.join(", "),
    "files: " + r.filesTouched,
    "+/- lines: " + r.addedLines + "/" + r.deletedLines,
    ...r.capsApplied.map((c) => "cap " + c),
  ].map((t) => '<span class="chip">' + escapeHtml(t) + "</span>").join("");

  el("dims").innerHTML = r.dimensions.map((d) => {
    const pct = Math.max(2, d.score);
    const col = d.score >= 90 ? "var(--green)" : d.score >= 60 ? "var(--amber)" : "var(--red)";
    return '<div class="dim"><span>' + LABELS[d.dimension] + '</span><span class="bar"><i style="width:' + pct + '%;background:' + col + '"></i></span><span class="val">' + d.score + '</span></div>';
  }).join("");

  renderFindings();
  for (const b of document.querySelectorAll("#cases button")) {
    b.classList.toggle("active", b.dataset.case === (r.caseName || "").replace("-fleet", ""));
  }
}

function renderFindings() {
  const list = current.findings.filter((f) => filter === "all" || f.severity === filter);
  if (!list.length) {
    el("findings").innerHTML = '<div class="empty">No findings for this filter.</div>';
    return;
  }
  el("findings").innerHTML = list.map((f) =>
    '<div class="finding ' + f.severity + '">' +
      '<div class="head"><span class="rule">' + f.rule + '</span><span class="sev ' + f.severity + '">' + f.severity + '</span><span class="title">' + escapeHtml(f.title) + '</span></div>' +
      '<div class="detail">' + escapeHtml(f.detail) + '</div>' +
      '<pre>' + escapeHtml(f.evidence) + '</pre>' +
    '</div>'
  ).join("");
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

async function loadDemo(caseName) {
  el("status").textContent = "loading " + caseName + "…";
  try {
    const res = await fetch("/api/demo?case=" + encodeURIComponent(caseName));
    if (!res.ok) throw new Error("HTTP " + res.status);
    render(await res.json());
    history.replaceState(null, "", "?demo=" + caseName);
    el("status").textContent = "";
  } catch (e) {
    el("status").textContent = "Failed: " + e.message;
  }
}

document.getElementById("cases").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-case]");
  if (b) loadDemo(b.dataset.case);
});

document.getElementById("filters").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-filter]");
  if (!b) return;
  filter = b.dataset.filter;
  for (const x of document.querySelectorAll("#filters button")) x.classList.toggle("on", x === b);
  if (current) renderFindings();
});

document.getElementById("run").addEventListener("click", async () => {
  const text = el("input").value;
  const chunks = text.split(/^===\s*AGENT:\s*(.+?)\s*===\s*$/m);
  const patches = [];
  if (chunks.length > 1) {
    for (let i = 1; i < chunks.length; i += 2) {
      patches.push({ id: chunks[i], raw: chunks[i + 1] || "" });
    }
  } else if (text.trim()) {
    patches.push({ id: "agent-1", raw: text });
  }
  if (!patches.length) { el("status").textContent = "Paste at least one patch first."; return; }
  el("status").textContent = "auditing…";
  try {
    const res = await fetch("/api/audit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ caseName: "your-fleet", patches }),
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    render(await res.json());
    el("status").textContent = "done";
  } catch (e) {
    el("status").textContent = "Failed: " + e.message;
  }
});

const initial = new URLSearchParams(location.search).get("demo") || "risky";
loadDemo(initial);
