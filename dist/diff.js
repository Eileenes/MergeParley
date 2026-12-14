const GIT_HEADER = /^diff --git a\/(.*?) b\/(.*)$/;
const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/;
/** Parse a single unified diff (with or without `diff --git` headers). */
export function parsePatch(raw, id) {
    const lines = raw.replace(/\r?\n$/, "").split(/\r?\n/);
    const files = [];
    let current = null;
    let hunk = null;
    let oldNo = 0;
    let newNo = 0;
    const flushHunk = () => {
        if (hunk && current)
            current.hunks.push(hunk);
        hunk = null;
    };
    const flushFile = () => {
        flushHunk();
        if (current)
            files.push(current);
        current = null;
    };
    for (const line of lines) {
        const git = GIT_HEADER.exec(line);
        if (git) {
            flushFile();
            current = {
                path: git[2],
                oldPath: git[1],
                newPath: git[2],
                newFile: false,
                deletedFile: false,
                hunks: [],
            };
            continue;
        }
        if (line.startsWith("--- ")) {
            if (!current) {
                current = {
                    path: "unknown",
                    oldPath: null,
                    newPath: null,
                    newFile: false,
                    deletedFile: false,
                    hunks: [],
                };
            }
            const p = line.slice(4).trim();
            current.oldPath = p === "/dev/null" ? null : stripPrefix(p);
            if (p === "/dev/null")
                current.newFile = true;
            continue;
        }
        if (line.startsWith("+++ ")) {
            if (!current) {
                current = {
                    path: "unknown",
                    oldPath: null,
                    newPath: null,
                    newFile: false,
                    deletedFile: false,
                    hunks: [],
                };
            }
            const p = line.slice(4).trim();
            current.newPath = p === "/dev/null" ? null : stripPrefix(p);
            if (p === "/dev/null")
                current.deletedFile = true;
            if (current.newPath)
                current.path = current.newPath;
            else if (current.oldPath)
                current.path = current.oldPath;
            continue;
        }
        const h = HUNK_HEADER.exec(line);
        if (h) {
            flushHunk();
            oldNo = Number(h[1]);
            newNo = Number(h[3]);
            hunk = {
                oldStart: oldNo,
                oldLen: h[2] ? Number(h[2]) : 1,
                newStart: newNo,
                newLen: h[4] ? Number(h[4]) : 1,
                header: h[5].trim(),
                lines: [],
            };
            continue;
        }
        if (!hunk)
            continue;
        if (line.startsWith("\\ No newline"))
            continue;
        let dl;
        if (line.startsWith("+")) {
            dl = { kind: "add", oldNo: null, newNo: newNo++, text: line.slice(1) };
        }
        else if (line.startsWith("-")) {
            dl = { kind: "del", oldNo: oldNo++, newNo: null, text: line.slice(1) };
        }
        else {
            const text = line.startsWith(" ") ? line.slice(1) : line;
            dl = { kind: "ctx", oldNo: oldNo++, newNo: newNo++, text };
        }
        hunk.lines.push(dl);
    }
    flushFile();
    return { id, files, raw };
}
function stripPrefix(path) {
    return path.replace(/^[ab]\//, "");
}
/** Parse a patch and attach line counts. */
export function parsePatchWithStats(raw, id) {
    const patch = parsePatch(raw, id);
    let addedLines = 0;
    let deletedLines = 0;
    for (const f of patch.files) {
        for (const h of f.hunks) {
            for (const l of h.lines) {
                if (l.kind === "add")
                    addedLines++;
                else if (l.kind === "del")
                    deletedLines++;
            }
        }
    }
    return { ...patch, addedLines, deletedLines };
}
/** Load patch files from a directory. File stem (without extension) becomes agent id. */
export function readPatchDir(dir, fs, path) {
    const names = fs
        .readdirSync(dir)
        .filter((n) => /\.(patch|diff|txt)$/i.test(n))
        .sort();
    return names.map((name) => {
        const id = name.replace(/\.(patch|diff|txt)$/i, "");
        return parsePatchWithStats(fs.readFileSync(path.join(dir, name), "utf8"), id);
    });
}
