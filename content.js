(() => {
  "use strict";

  const store = new Map();
  const MAX_VERSIONS = 50;

  function currentConvId() {
    const m = location.pathname.match(/\/chat\/([a-f0-9-]+)/);
    return m ? m[1] : null;
  }

  const STORAGE_KEY = "cad_store";

  async function saveStore() {
    try {
      const obj = {};
      for (const [convId, files] of store) {
        obj[convId] = {};
        for (const [fp, data] of files) {
          obj[convId][fp] = data;
        }
      }
      await chrome.storage.session.set({ [STORAGE_KEY]: obj });
    } catch (e) {
    }
  }

  async function loadStore() {
    try {
      const result = await chrome.storage.session.get(STORAGE_KEY);
      const obj = result[STORAGE_KEY];
      if (!obj) return;
      for (const [convId, files] of Object.entries(obj)) {
        const fm = new Map();
        for (const [fp, data] of Object.entries(files)) {
          fm.set(fp, data);
        }
        store.set(convId, fm);
      }
      console.log("[ArtifactDiff] Restored store from session storage.");
    } catch (e) {
    }
  }

  function pushVersion(conversationId, filePath, body, timestamp) {
    if (!store.has(conversationId)) store.set(conversationId, new Map());
    const files = store.get(conversationId);
    if (!files.has(filePath)) files.set(filePath, { versions: [] });
    const entry = files.get(filePath);

    if (entry.versions.length > 0 && entry.versions[entry.versions.length - 1].body === body) {
      return false;
    }

    entry.versions.push({ body, timestamp });
    if (entry.versions.length > MAX_VERSIONS) entry.versions.shift();
    return true;
  }

  function getFiles(conversationId) {
    return store.get(conversationId) || new Map();
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (!event.data || event.data.type !== "claude-artifact-diff") return;
    if (event.data.action !== "file-captured") return;

    const { conversationId, filePath, body, timestamp } = event.data;
    const added = pushVersion(conversationId, filePath, body, timestamp);
    if (added) {
      const entry = getFiles(conversationId).get(filePath);
      const vCount = entry ? entry.versions.length : 0;
      console.log(`[ArtifactDiff] Captured v${vCount}: ${filePath}`);
      saveStore();
      updateBadge();
      if (document.getElementById("cad-overlay")) {
        renderOverlayContent();
      }
    }
  });

  const BADGE_ID = "cad-badge";
  const OVERLAY_ID = "cad-overlay";

  function getTotalCaptures() {
    const convId = currentConvId();
    if (!convId) return 0;
    const files = getFiles(convId);
    let total = 0;
    for (const [, data] of files) {
      total += data.versions.length;
    }
    return total;
  }

  function getFilesWithMultipleVersions() {
    const convId = currentConvId();
    if (!convId) return [];
    const files = getFiles(convId);
    const result = [];
    for (const [fp, data] of files) {
      if (data.versions.length >= 1) {
        result.push({ path: fp, versions: data.versions });
      }
    }
    return result;
  }

  function updateBadge() {
    let badge = document.getElementById(BADGE_ID);
    const total = getTotalCaptures();

    if (total === 0) {
      badge?.remove();
      return;
    }

    if (!badge) {
      badge = document.createElement("div");
      badge.id = BADGE_ID;
      badge.addEventListener("click", toggleOverlay);
      document.body.appendChild(badge);
    }

    const fileCount = getFilesWithMultipleVersions().length;
    badge.textContent = `Diff (${fileCount} files)`;
    badge.title = `${total} total captures — click to open diff viewer`;
  }

  let selectedFilePath = null;
  let selectedFromIdx = null;
  let selectedToIdx = null;

  function toggleOverlay() {
    const existing = document.getElementById(OVERLAY_ID);
    if (existing) {
      existing.remove();
      return;
    }
    openOverlay();
  }

  function openOverlay() {
    document.getElementById(OVERLAY_ID)?.remove();

    const overlay = document.createElement("div");
    overlay.id = OVERLAY_ID;

    const header = document.createElement("div");
    header.className = "cad-ov-header";

    const title = document.createElement("span");
    title.className = "cad-ov-title";
    title.textContent = "Artifact Diff";
    header.appendChild(title);

    const closeBtn = document.createElement("button");
    closeBtn.className = "cad-ov-close";
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", () => overlay.remove());
    header.appendChild(closeBtn);

    overlay.appendChild(header);

    const content = document.createElement("div");
    content.className = "cad-ov-content";
    content.id = "cad-ov-content";
    overlay.appendChild(content);

    const handle = document.createElement("div");
    handle.className = "cad-ov-resize";
    setupDrag(overlay, header, handle);
    overlay.appendChild(handle);

    document.body.appendChild(overlay);
    renderOverlayContent();
  }

  function renderOverlayContent() {
    const container = document.getElementById("cad-ov-content");
    if (!container) return;
    container.innerHTML = "";

    const files = getFilesWithMultipleVersions();
    if (files.length === 0) {
      container.innerHTML =
        '<div class="cad-ov-empty">No artifacts captured yet.<br>Interact with an artifact to start capturing versions.</div>';
      return;
    }

    const fileBar = document.createElement("div");
    fileBar.className = "cad-ov-file-bar";

    const fileSelect = document.createElement("select");
    fileSelect.className = "cad-select";
    for (const f of files) {
      const opt = document.createElement("option");
      opt.value = f.path;
      const basename = f.path.split("/").pop();
      opt.textContent = `${basename} (${f.versions.length} ver)`;
      opt.title = f.path;
      if (f.path === selectedFilePath) opt.selected = true;
      fileSelect.appendChild(opt);
    }
    if (!selectedFilePath && files.length > 0) {
      selectedFilePath = files[0].path;
    }
    fileSelect.value = selectedFilePath;
    fileBar.appendChild(fileSelect);

    container.appendChild(fileBar);

    const currentFile = files.find((f) => f.path === selectedFilePath);
    if (!currentFile || currentFile.versions.length < 2) {
      const msg = document.createElement("div");
      msg.className = "cad-ov-empty";
      msg.textContent =
        currentFile && currentFile.versions.length === 1
          ? "Only 1 version captured. Modify the artifact to capture a second version."
          : "Select a file above.";
      container.appendChild(msg);

      if (currentFile && currentFile.versions.length === 1) {
        const preview = document.createElement("pre");
        preview.className = "cad-ov-preview";
        preview.textContent = currentFile.versions[0].body;
        container.appendChild(preview);
      }

      fileSelect.addEventListener("change", () => {
        selectedFilePath = fileSelect.value;
        selectedFromIdx = null;
        selectedToIdx = null;
        renderOverlayContent();
      });
      return;
    }

    const verBar = document.createElement("div");
    verBar.className = "cad-ov-ver-bar";

    const fromIdx = selectedFromIdx ?? currentFile.versions.length - 2;
    const toIdx = selectedToIdx ?? currentFile.versions.length - 1;

    verBar.appendChild(makeVersionSelect("From:", currentFile.versions, fromIdx, (val) => {
      selectedFromIdx = val;
      renderDiffInOverlay(currentFile, selectedFromIdx, selectedToIdx);
    }));

    verBar.appendChild(makeVersionSelect("To:", currentFile.versions, toIdx, (val) => {
      selectedToIdx = val;
      renderDiffInOverlay(currentFile, selectedFromIdx, selectedToIdx);
    }));

    container.appendChild(verBar);

    const diffArea = document.createElement("div");
    diffArea.id = "cad-ov-diff";
    container.appendChild(diffArea);

    selectedFromIdx = fromIdx;
    selectedToIdx = toIdx;
    renderDiffInOverlay(currentFile, fromIdx, toIdx);

    fileSelect.addEventListener("change", () => {
      selectedFilePath = fileSelect.value;
      selectedFromIdx = null;
      selectedToIdx = null;
      renderOverlayContent();
    });
  }

  function makeVersionSelect(label, versions, selectedIdx, onChange) {
    const wrap = document.createElement("label");
    wrap.className = "cad-label";
    wrap.textContent = label;

    const sel = document.createElement("select");
    sel.className = "cad-select";
    for (let i = 0; i < versions.length; i++) {
      const opt = document.createElement("option");
      opt.value = i;
      const ts = new Date(versions[i].timestamp);
      const timeStr = ts.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      opt.textContent = `v${i + 1} (${timeStr})`;
      sel.appendChild(opt);
    }
    sel.value = selectedIdx;
    sel.addEventListener("change", () => onChange(parseInt(sel.value)));
    wrap.appendChild(sel);
    return wrap;
  }

  function renderDiffInOverlay(file, fromIdx, toIdx) {
    const diffArea = document.getElementById("cad-ov-diff");
    if (!diffArea) return;
    diffArea.innerHTML = "";

    const oldText = file.versions[fromIdx]?.body || "";
    const newText = file.versions[toIdx]?.body || "";

    const { diffLines, makeHunks, diffStats } = window.__artifactDiff;
    const ops = diffLines(oldText, newText);
    const hunks = makeHunks(ops, 3);
    const stats = diffStats(ops);

    const statsBar = document.createElement("div");
    statsBar.className = "cad-stats";
    statsBar.innerHTML = `<span class="cad-stat-add">+${stats.added}</span> <span class="cad-stat-rm">-${stats.removed}</span> lines changed`;
    diffArea.appendChild(statsBar);

    if (hunks.length === 0) {
      const noChange = document.createElement("div");
      noChange.className = "cad-no-change";
      noChange.textContent = "No differences.";
      diffArea.appendChild(noChange);
      return;
    }

    for (let h = 0; h < hunks.length; h++) {
      const hunk = hunks[h];
      const table = document.createElement("table");
      table.className = "cad-diff-table";

      for (const op of hunk) {
        const tr = document.createElement("tr");
        tr.className = `cad-line cad-line-${op.op}`;

        const tdOld = document.createElement("td");
        tdOld.className = "cad-lineno";
        tdOld.textContent = op.oldLineNo ?? "";

        const tdNew = document.createElement("td");
        tdNew.className = "cad-lineno";
        tdNew.textContent = op.newLineNo ?? "";

        const tdSign = document.createElement("td");
        tdSign.className = "cad-sign";
        tdSign.textContent = op.op === "add" ? "+" : op.op === "remove" ? "-" : " ";

        const tdCode = document.createElement("td");
        tdCode.className = "cad-code";
        tdCode.textContent = op.line;

        tr.append(tdOld, tdNew, tdSign, tdCode);
        table.appendChild(tr);
      }
      diffArea.appendChild(table);

      if (h < hunks.length - 1) {
        const sep = document.createElement("div");
        sep.className = "cad-hunk-sep";
        sep.textContent = "⋯";
        diffArea.appendChild(sep);
      }
    }
  }

  function setupDrag(overlay, header, resizeHandle) {
    let dragging = false, dx = 0, dy = 0;
    header.style.cursor = "grab";

    header.addEventListener("mousedown", (e) => {
      if (e.target.tagName === "BUTTON") return;
      dragging = true;
      dx = e.clientX - overlay.offsetLeft;
      dy = e.clientY - overlay.offsetTop;
      header.style.cursor = "grabbing";
      e.preventDefault();
    });

    document.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      overlay.style.left = (e.clientX - dx) + "px";
      overlay.style.top = (e.clientY - dy) + "px";
      overlay.style.right = "auto";
      overlay.style.bottom = "auto";
    });

    document.addEventListener("mouseup", () => {
      dragging = false;
      header.style.cursor = "grab";
    });

    let resizing = false, startW = 0, startH = 0, startX = 0, startY = 0;

    resizeHandle.addEventListener("mousedown", (e) => {
      resizing = true;
      startW = overlay.offsetWidth;
      startH = overlay.offsetHeight;
      startX = e.clientX;
      startY = e.clientY;
      e.preventDefault();
    });

    document.addEventListener("mousemove", (e) => {
      if (!resizing) return;
      overlay.style.width = Math.max(400, startW + (e.clientX - startX)) + "px";
      overlay.style.height = Math.max(300, startH + (e.clientY - startY)) + "px";
    });

    document.addEventListener("mouseup", () => { resizing = false; });
  }

  loadStore().then(() => {
    updateBadge();
    let lastPath = location.pathname;
    setInterval(() => {
      if (location.pathname !== lastPath) {
        lastPath = location.pathname;
        updateBadge();
      }
    }, 1000);
  });

  console.log("[ArtifactDiff] Content script ready.");
})();
