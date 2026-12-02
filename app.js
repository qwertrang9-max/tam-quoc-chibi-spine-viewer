(() => {
  "use strict";

  const CAT_ORDER = ["all", "hero", "building", "effect", "misc"];
  const CAT_LABELS = {
    all: "Tất cả",
    hero: "Tướng & Binh",
    building: "Cảnh & Thành trì",
    effect: "Hiệu ứng",
    misc: "Khác",
  };
  const PAGE_SIZE = 72;

  const state = {
    all: [],
    filtered: [],
    search: "",
    cat: "all",
    subType: "all",
    sort: "index",
    view: "grid",
    page: 1,
    showAll: false,
    currentModalIdx: -1,
    stageBg: "bg-light",
    userLockedBg: false,
  };

  // DOM refs
  const searchInput = document.getElementById("search-input");
  const clearSearchBtn = document.getElementById("clear-search");
  const subtypeSelect = document.getElementById("subtype-filter");
  const sortSelect = document.getElementById("sort-select");
  const viewGridBtn = document.getElementById("view-grid-btn");
  const viewTableBtn = document.getElementById("view-table-btn");
  const catTabsEl = document.getElementById("cat-tabs");
  const resultCountEl = document.getElementById("result-count");
  const gridEl = document.getElementById("grid-container");
  const tableWrapEl = document.getElementById("table-container");
  const tableBodyEl = document.getElementById("table-body");
  const paginationBarEl = document.getElementById("pagination-bar");
  const prevPageBtn = document.getElementById("prev-page-btn");
  const nextPageBtn = document.getElementById("next-page-btn");
  const pageInfoEl = document.getElementById("page-info");
  const showAllBtn = document.getElementById("show-all-btn");
  const emptyStateEl = document.getElementById("empty-state");
  const resetFiltersBtn = document.getElementById("reset-filters-btn");

  // Modal DOM refs
  const modalBackdrop = document.getElementById("inspector-modal");
  const modalIdBadge = document.getElementById("modal-id-badge");
  const modalTitle = document.getElementById("modal-title");
  const modalSubtitle = document.getElementById("modal-subtitle");
  const prevBtn = document.getElementById("prev-btn");
  const nextBtn = document.getElementById("next-btn");
  const closeModalBtn = document.getElementById("close-modal-btn");

  const stageBox = document.getElementById("stage-box");
  const canvas = document.getElementById("spine-canvas");
  const fallbackThumb = document.getElementById("fallback-thumb");
  const stageStatus = document.getElementById("stage-status");
  const fitViewBtn = document.getElementById("fit-view-btn");
  const bgDots = document.querySelectorAll(".bg-dot");

  const playPauseBtn = document.getElementById("play-pause-btn");
  const restartAnimBtn = document.getElementById("restart-anim-btn");
  const speedRange = document.getElementById("speed-range");
  const speedReadout = document.getElementById("speed-readout");
  const debugBonesToggle = document.getElementById("debug-bones-toggle");
  const pmaToggle = document.getElementById("pma-toggle");

  const animCountEl = document.getElementById("anim-count");
  const animListEl = document.getElementById("anim-list");
  const metaCategory = document.getElementById("meta-category");
  const metaVariant = document.getElementById("meta-variant");
  const metaCode = document.getElementById("meta-code");
  const metaFolder = document.getElementById("meta-folder");
  const metaAtlas = document.getElementById("meta-atlas");
  const metaSpine = document.getElementById("meta-spine");
  const metaStats = document.getElementById("meta-stats");
  const modalStaticThumb = document.getElementById("modal-static-thumb");
  const metaThumbName = document.getElementById("meta-thumb-name");

  // Spine runtime state
  let glContext = null;
  let sceneRenderer = null;
  let activeAssetManager = null;
  let activeSkeleton = null;
  let activeAnimState = null;
  let activeAnimName = "";
  let cachedPeakBounds = null;
  let isPlaying = true;
  let playbackSpeed = 1;
  let lastFrameTime = 0;
  let rafId = null;
  let loadToken = 0;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let camStartX = 0;
  let camStartY = 0;

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function padId(n) {
    return String(n).padStart(3, "0");
  }

  function subTagClass(item) {
    const st = item.sub_type;
    if (st === "Ngụy") return "tag-wei";
    if (st === "Thục") return "tag-shu";
    if (st === "Ngô") return "tag-wu";
    if (st === "Quần") return "tag-qun";
    if (item.category === "effect") return "tag-fx";
    return "";
  }

  function subTagHtml(item) {
    const cls = subTagClass(item);
    return `<span class="sub-tag ${cls}">${escapeHtml(item.sub_type)}</span>`;
  }

  function buildCatTabs() {
    const counts = { all: state.all.length };
    for (const item of state.all) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    catTabsEl.innerHTML = "";
    for (const c of CAT_ORDER) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cat-pill" + (state.cat === c ? " active" : "");
      btn.dataset.cat = c;
      btn.textContent = `${CAT_LABELS[c]} (${counts[c] || 0})`;
      btn.addEventListener("click", () => {
        state.cat = c;
        state.page = 1;
        buildCatTabs();
        buildSubTypeOptions();
        applyFilters();
      });
      catTabsEl.appendChild(btn);
    }
  }

  function buildSubTypeOptions() {
    const counts = new Map();
    for (const item of state.all) {
      if (state.cat !== "all" && item.category !== state.cat) continue;
      counts.set(item.sub_type, (counts.get(item.sub_type) || 0) + 1);
    }
    const prev = state.subType;
    subtypeSelect.innerHTML = `<option value="all">Tất cả phân loại (${[...counts.values()].reduce((a, b) => a + b, 0)})</option>`;
    for (const [sub, cnt] of counts.entries()) {
      const opt = document.createElement("option");
      opt.value = sub;
      opt.textContent = `${sub} (${cnt})`;
      subtypeSelect.appendChild(opt);
    }
    if (prev !== "all" && counts.has(prev)) {
      subtypeSelect.value = prev;
    } else {
      state.subType = "all";
      subtypeSelect.value = "all";
    }
  }

  function applyFilters() {
    const q = state.search.trim().toLowerCase().replace(/^#/, "");
    let list = state.all.filter((item) => {
      if (state.cat !== "all" && item.category !== state.cat) return false;
      if (state.subType !== "all" && item.sub_type !== state.subType) return false;
      if (!q) return true;
      return (
        item.name_vi.toLowerCase().includes(q) ||
        item.name_zh.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.folder_name.toLowerCase().includes(q) ||
        item.sub_type.toLowerCase().includes(q) ||
        String(item.index) === q ||
        padId(item.index) === q ||
        item.animations.some((a) => a.toLowerCase().includes(q))
      );
    });

    if (state.sort === "name") {
      list = [...list].sort((a, b) => a.name_vi.localeCompare(b.name_vi, "vi") || a.index - b.index);
    } else if (state.sort === "anims") {
      list = [...list].sort((a, b) => b.anim_count - a.anim_count || a.index - b.index);
    } else {
      list = [...list].sort((a, b) => a.index - b.index);
    }

    state.filtered = list;
    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;

    clearSearchBtn.hidden = state.search.length === 0;
    resultCountEl.textContent = `Hiển thị ${list.length} / ${state.all.length}`;
    renderResults();
  }

  function renderResults() {
    const list = state.filtered;
    if (list.length === 0) {
      gridEl.hidden = true;
      tableWrapEl.hidden = true;
      paginationBarEl.hidden = true;
      emptyStateEl.hidden = false;
      return;
    }

    emptyStateEl.hidden = true;
    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    const usePaging = list.length > PAGE_SIZE && !state.showAll;
    const startIdx = usePaging ? (state.page - 1) * PAGE_SIZE : 0;
    const endIdx = usePaging ? Math.min(startIdx + PAGE_SIZE, list.length) : list.length;
    const slice = list.slice(startIdx, endIdx);

    if (list.length > PAGE_SIZE) {
      paginationBarEl.hidden = false;
      if (state.showAll) {
        prevPageBtn.hidden = true;
        nextPageBtn.hidden = true;
        pageInfoEl.textContent = `Đang hiện toàn bộ ${list.length} mục`;
        showAllBtn.textContent = `Phân trang (${PAGE_SIZE}/trang)`;
      } else {
        prevPageBtn.hidden = false;
        nextPageBtn.hidden = false;
        prevPageBtn.disabled = state.page <= 1;
        nextPageBtn.disabled = state.page >= totalPages;
        pageInfoEl.textContent = `Trang ${state.page} / ${totalPages} (${startIdx + 1}–${endIdx})`;
        showAllBtn.textContent = `Hiện tất cả (${list.length})`;
      }
    } else {
      paginationBarEl.hidden = true;
    }

    if (state.view === "grid") {
      gridEl.hidden = false;
      tableWrapEl.hidden = true;
      const frag = document.createDocumentFragment();
      slice.forEach((item, localIdx) => {
        const filteredIdx = startIdx + localIdx;
        const darkClass = item.category === "effect" ? " is-dark-thumb" : "";
        const card = document.createElement("button");
        card.type = "button";
        card.className = "spine-card";
        card.innerHTML = `
          <div class="card-stage${darkClass}">
            <span class="card-id mono">#${padId(item.index)}</span>
            ${subTagHtml(item)}
            <img src="thumbs/${item.index}.png" alt="${escapeHtml(item.name_vi)}" loading="lazy" />
          </div>
          <p class="card-name" title="${escapeHtml(item.name_vi)}">${escapeHtml(item.name_vi)}</p>
          <div class="card-meta-row">
            <span class="card-code mono" title="${escapeHtml(item.code)}">${escapeHtml(item.name_zh || item.code)}</span>
            <span class="card-anim-count">${item.anim_count} anim</span>
          </div>
        `;
        card.addEventListener("click", () => openModal(filteredIdx));
        frag.appendChild(card);
      });
      gridEl.innerHTML = "";
      gridEl.appendChild(frag);
    } else {
      gridEl.hidden = true;
      tableWrapEl.hidden = false;
      const frag = document.createDocumentFragment();
      slice.forEach((item, localIdx) => {
        const filteredIdx = startIdx + localIdx;
        const darkClass = item.category === "effect" ? " is-dark-thumb" : "";
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td><img class="table-thumb${darkClass}" src="thumbs/${item.index}.png" alt="${escapeHtml(item.name_vi)}" loading="lazy" /></td>
          <td class="mono">#${padId(item.index)}</td>
          <td><strong>${escapeHtml(item.name_vi)}</strong>${item.name_zh ? ` <span style="color:var(--ink-muted)">${escapeHtml(item.name_zh)}</span>` : ""}</td>
          <td class="mono">${escapeHtml(item.code)}</td>
          <td>${escapeHtml(item.category_label)} · ${subTagHtml(item)}</td>
          <td class="mono">${item.anim_count}</td>
          <td class="mono">${escapeHtml(item.source_version)}</td>
          <td><button type="button" class="btn btn-secondary btn-sm">Xem Spine</button></td>
        `;
        tr.addEventListener("click", () => openModal(filteredIdx));
        frag.appendChild(tr);
      });
      tableBodyEl.innerHTML = "";
      tableBodyEl.appendChild(frag);
    }
  }

  function setStageBg(bgClass) {
    state.stageBg = bgClass;
    stageBox.classList.remove("bg-light", "bg-checker", "bg-dark");
    stageBox.classList.add(bgClass);
    for (const d of bgDots) {
      d.classList.toggle("active", d.dataset.bg === bgClass);
    }
  }

  // Spine WebGL Renderer setup
  function ensureWebGL() {
    if (sceneRenderer) return true;
    try {
      if (typeof spine === "undefined" || !spine.webgl) return false;
      glContext = new spine.webgl.ManagedWebGLRenderingContext(canvas, { alpha: true, preserveDrawingBuffer: true });
      if (!glContext.gl) return false;
      sceneRenderer = new spine.webgl.SceneRenderer(canvas, glContext, true);
      return true;
    } catch (e) {
      console.warn("WebGL init failed:", e);
      return false;
    }
  }

  function syncCanvasSize() {
    if (!sceneRenderer || !glContext || !glContext.gl) return;
    const rect = stageBox.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    glContext.gl.viewport(0, 0, canvas.width, canvas.height);
    sceneRenderer.camera.setViewport(canvas.width, canvas.height);
    sceneRenderer.camera.update();
  }

  function computeVisibleBounds(skeleton) {
    const temp = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const drawOrder = skeleton.drawOrder;
    for (let i = 0; i < drawOrder.length; i++) {
      const slot = drawOrder[i];
      if (slot.color.a <= 0.01) continue;
      const att = slot.getAttachment();
      let len = 0;
      if (att instanceof spine.RegionAttachment) {
        len = 8;
        att.computeWorldVertices(slot.bone, temp, 0, 2);
      } else if (att instanceof spine.MeshAttachment) {
        len = att.worldVerticesLength;
        att.computeWorldVertices(slot, 0, len, temp, 0, 2);
      } else {
        continue;
      }
      let sMinX = Infinity, sMinY = Infinity, sMaxX = -Infinity, sMaxY = -Infinity;
      for (let j = 0; j < len; j += 2) {
        const x = temp[j], y = temp[j + 1];
        if (x < sMinX) sMinX = x;
        if (x > sMaxX) sMaxX = x;
        if (y < sMinY) sMinY = y;
        if (y > sMaxY) sMaxY = y;
      }
      if ((sMaxX - sMinX) > 0.5 && (sMaxY - sMinY) > 0.5) {
        if (sMinX < minX) minX = sMinX;
        if (sMaxX > maxX) maxX = sMaxX;
        if (sMinY < minY) minY = sMinY;
        if (sMaxY > maxY) maxY = sMaxY;
      }
    }
    if (!isFinite(minX)) {
      return { x: 0, y: 0, width: 0, height: 0, area: 0 };
    }
    const w = maxX - minX;
    const h = maxY - minY;
    return { x: minX, y: minY, width: w, height: h, area: w * h };
  }

  function computePeakBounds(skeleton, animState, animObj) {
    if (!animObj) return computeVisibleBounds(skeleton);
    let bestBounds = null;
    let bestArea = -1;
    const probes = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9];
    for (const f of probes) {
      skeleton.setToSetupPose();
      animState.setAnimation(0, animObj.name, false);
      animState.update(animObj.duration * f);
      animState.apply(skeleton);
      skeleton.updateWorldTransform();
      const b = computeVisibleBounds(skeleton);
      if (b.area > bestArea) {
        bestArea = b.area;
        bestBounds = b;
      }
    }
    return bestBounds;
  }

  function applyBoundsToCamera(bounds) {
    if (!sceneRenderer) return;
    syncCanvasSize();
    if (!bounds || !isFinite(bounds.width) || !isFinite(bounds.height) || bounds.width <= 1 || bounds.height <= 1) {
      sceneRenderer.camera.position.x = 0;
      sceneRenderer.camera.position.y = 80;
      sceneRenderer.camera.zoom = 1;
      sceneRenderer.camera.update();
      return;
    }
    const pad = 1.35;
    const zoomX = (bounds.width * pad) / Math.max(canvas.width, 1);
    const zoomY = (bounds.height * pad) / Math.max(canvas.height, 1);
    sceneRenderer.camera.position.x = bounds.x + bounds.width / 2;
    sceneRenderer.camera.position.y = bounds.y + bounds.height / 2;
    sceneRenderer.camera.zoom = Math.max(zoomX, zoomY, 0.15);
    sceneRenderer.camera.update();
  }

  function fitSkeletonToCamera() {
    if (!sceneRenderer || !activeSkeleton) return;
    const current = computeVisibleBounds(activeSkeleton);
    if (current.width > 1 && current.height > 1) {
      applyBoundsToCamera(current);
    } else if (cachedPeakBounds) {
      applyBoundsToCamera(cachedPeakBounds);
    } else {
      applyBoundsToCamera(null);
    }
  }

  function pickDefaultAnimation(animations) {
    if (!animations || animations.length === 0) return null;
    const names = animations.map((a) => a.name);
    const preferred = ["idle", "show", "animation", "anination", "loop", "run", "move"];
    for (const p of preferred) {
      if (names.includes(p)) return animations.find((a) => a.name === p);
    }
    return animations[0];
  }

  function playAnimation(name) {
    if (!activeAnimState || !activeSkeleton) return;
    activeAnimName = name;
    activeSkeleton.setToSetupPose();
    activeAnimState.setAnimation(0, name, true);
    activeAnimState.apply(activeSkeleton);
    activeSkeleton.updateWorldTransform();
    for (const btn of animListEl.querySelectorAll(".anim-pill")) {
      btn.classList.toggle("active", btn.dataset.anim === name);
    }
  }

  function renderFrame(dt) {
    if (!sceneRenderer || !glContext || !glContext.gl) return;
    syncCanvasSize();
    const gl = glContext.gl;
    if (state.stageBg === "bg-dark") {
      gl.clearColor(28 / 255, 27 / 255, 24 / 255, 1);
    } else if (state.stageBg === "bg-light") {
      gl.clearColor(245 / 255, 243 / 255, 237 / 255, 1);
    } else {
      gl.clearColor(0, 0, 0, 0);
    }
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (activeSkeleton && activeAnimState) {
      if (isPlaying && dt > 0) {
        activeAnimState.update(dt * playbackSpeed);
      }
      activeAnimState.apply(activeSkeleton);
      activeSkeleton.updateWorldTransform();

      try {
        sceneRenderer.begin();
        sceneRenderer.drawSkeleton(activeSkeleton, pmaToggle.checked);
        if (debugBonesToggle.checked) {
          sceneRenderer.drawSkeletonDebug(activeSkeleton, pmaToggle.checked);
        }
        sceneRenderer.end();
      } catch (err) {
        console.error("Spine render error:", err);
        try { sceneRenderer.end(); } catch (_) {}
        activeSkeleton = null;
        fallbackThumb.hidden = false;
        stageStatus.textContent = `Lỗi render WebGL: ${err.message}`;
        stageStatus.hidden = false;
      }
    }
  }

  function startRenderLoop() {
    if (rafId !== null) return;
    lastFrameTime = performance.now();
    const tick = (now) => {
      rafId = requestAnimationFrame(tick);
      if (modalBackdrop.hidden) return;
      const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
      lastFrameTime = now;
      renderFrame(dt);
    };
    rafId = requestAnimationFrame(tick);
  }

  function stopRenderLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function disposeCurrentSpine() {
    activeSkeleton = null;
    activeAnimState = null;
    activeAnimName = "";
    cachedPeakBounds = null;
    if (activeAssetManager) {
      try {
        activeAssetManager.dispose();
      } catch (_) {}
      activeAssetManager = null;
    }
  }

  function loadSpineModel(item) {
    const token = ++loadToken;
    disposeCurrentSpine();
    animListEl.innerHTML = "";
    animCountEl.textContent = "0";
    metaStats.textContent = "Đang tải...";
    fallbackThumb.src = `thumbs/${item.index}.png`;
    fallbackThumb.hidden = true;
    stageStatus.textContent = "Đang tải Spine 3.8...";
    stageStatus.hidden = false;

    if (!ensureWebGL()) {
      fallbackThumb.hidden = false;
      stageStatus.textContent = "Trình duyệt không hỗ trợ WebGL — hiển thị ảnh tĩnh.";
      return;
    }

    startRenderLoop();

    const atlasUrl = `spine/${item.index}/${item.atlas_file}`;
    const skelUrl = `spine/${item.index}/skeleton.json`;

    const am = new spine.webgl.AssetManager(glContext, "");
    activeAssetManager = am;
    am.loadTextureAtlas(atlasUrl);
    am.loadText(skelUrl);

    function pollLoad() {
      if (token !== loadToken || modalBackdrop.hidden) return;
      if (am.isLoadingComplete()) {
        const errKeys = Object.keys(am.errors || {});
        if (errKeys.length > 0) {
          fallbackThumb.hidden = false;
          stageStatus.textContent = "Không tải được asset Spine — hiển thị ảnh tĩnh.";
          console.error("Spine load errors:", am.errors);
          return;
        }
        try {
          const atlas = am.get(atlasUrl);
          const jsonText = am.get(skelUrl);
          const atlasLoader = new spine.AtlasAttachmentLoader(atlas);
          const skelJson = new spine.SkeletonJson(atlasLoader);
          const skeletonData = skelJson.readSkeletonData(jsonText);

          const skeleton = new spine.Skeleton(skeletonData);
          const stateData = new spine.AnimationStateData(skeletonData);
          stateData.defaultMix = 0.12;
          const animState = new spine.AnimationState(stateData);

          activeSkeleton = skeleton;
          activeAnimState = animState;

          const anims = skeletonData.animations || [];
          animCountEl.textContent = String(anims.length);
          metaStats.textContent = `${skeletonData.bones.length} xương · ${skeletonData.slots.length} slot · gốc ${item.source_version}`;

          animListEl.innerHTML = "";
          for (const a of anims) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "anim-pill";
            btn.dataset.anim = a.name;
            btn.textContent = `${a.name} (${a.duration.toFixed(2)}s)`;
            btn.addEventListener("click", () => {
              playAnimation(a.name);
              cachedPeakBounds = computePeakBounds(skeleton, animState, a);
              playAnimation(a.name);
            });
            animListEl.appendChild(btn);
          }

          const defAnim = pickDefaultAnimation(anims);
          cachedPeakBounds = computePeakBounds(skeleton, animState, defAnim);
          if (defAnim) {
            playAnimation(defAnim.name);
          } else {
            skeleton.setToSetupPose();
            skeleton.updateWorldTransform();
          }

          applyBoundsToCamera(cachedPeakBounds);
          stageStatus.hidden = true;
          fallbackThumb.hidden = true;
          renderFrame(0);
        } catch (err) {
          console.error("Spine parse error:", err);
          fallbackThumb.hidden = false;
          stageStatus.textContent = `Lỗi đọc Spine: ${err.message}`;
        }
      } else {
        requestAnimationFrame(pollLoad);
      }
    }

    requestAnimationFrame(pollLoad);
  }

  function openModal(filteredIdx) {
    if (filteredIdx < 0 || filteredIdx >= state.filtered.length) return;
    state.currentModalIdx = filteredIdx;
    const item = state.filtered[filteredIdx];

    if (!state.userLockedBg) {
      setStageBg(item.category === "effect" ? "bg-dark" : "bg-light");
    }

    modalIdBadge.textContent = `#${padId(item.index)}`;
    modalTitle.textContent = item.name_vi;
    const parts = [];
    if (item.name_zh) parts.push(item.name_zh);
    parts.push(item.category_label);
    parts.push(item.sub_type);
    modalSubtitle.textContent = parts.join(" · ");

    metaCategory.textContent = `${item.category_label} (${item.sub_type})`;
    metaVariant.textContent = item.variant || "-";
    metaCode.textContent = item.code;
    metaFolder.textContent = item.folder_name;
    metaAtlas.textContent = item.atlas_file;
    metaSpine.textContent = item.spine_file || "-";

    modalStaticThumb.src = `thumbs/${item.index}.png`;
    modalStaticThumb.alt = item.name_vi;
    modalStaticThumb.classList.toggle("is-dark-thumb", item.category === "effect");
    metaThumbName.textContent = `thumbs/${item.index}.png`;

    prevBtn.disabled = filteredIdx <= 0;
    nextBtn.disabled = filteredIdx >= state.filtered.length - 1;

    modalBackdrop.hidden = false;
    document.body.style.overflow = "hidden";
    loadSpineModel(item);
  }

  function closeModal() {
    loadToken++;
    modalBackdrop.hidden = true;
    document.body.style.overflow = "";
    stopRenderLoop();
    disposeCurrentSpine();
  }

  // Event listeners
  searchInput.addEventListener("input", (e) => {
    state.search = e.target.value;
    state.page = 1;
    applyFilters();
  });

  clearSearchBtn.addEventListener("click", () => {
    state.search = "";
    state.page = 1;
    searchInput.value = "";
    applyFilters();
    searchInput.focus();
  });

  subtypeSelect.addEventListener("change", (e) => {
    state.subType = e.target.value;
    state.page = 1;
    applyFilters();
  });

  sortSelect.addEventListener("change", (e) => {
    state.sort = e.target.value;
    state.page = 1;
    applyFilters();
  });

  viewGridBtn.addEventListener("click", () => {
    state.view = "grid";
    viewGridBtn.classList.add("active");
    viewTableBtn.classList.remove("active");
    renderResults();
  });

  viewTableBtn.addEventListener("click", () => {
    state.view = "table";
    viewTableBtn.classList.add("active");
    viewGridBtn.classList.remove("active");
    renderResults();
  });

  prevPageBtn.addEventListener("click", () => {
    if (state.page > 1) {
      state.page--;
      renderResults();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  nextPageBtn.addEventListener("click", () => {
    const totalPages = Math.max(1, Math.ceil(state.filtered.length / PAGE_SIZE));
    if (state.page < totalPages) {
      state.page++;
      renderResults();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  showAllBtn.addEventListener("click", () => {
    state.showAll = !state.showAll;
    state.page = 1;
    renderResults();
  });

  resetFiltersBtn.addEventListener("click", () => {
    state.search = "";
    state.cat = "all";
    state.subType = "all";
    state.page = 1;
    searchInput.value = "";
    buildCatTabs();
    buildSubTypeOptions();
    applyFilters();
  });

  closeModalBtn.addEventListener("click", closeModal);
  modalBackdrop.addEventListener("click", (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  prevBtn.addEventListener("click", () => {
    if (state.currentModalIdx > 0) openModal(state.currentModalIdx - 1);
  });

  nextBtn.addEventListener("click", () => {
    if (state.currentModalIdx < state.filtered.length - 1) openModal(state.currentModalIdx + 1);
  });

  document.addEventListener("keydown", (e) => {
    if (modalBackdrop.hidden) return;
    if (e.key === "Escape") closeModal();
    if (e.key === "ArrowLeft" && state.currentModalIdx > 0) openModal(state.currentModalIdx - 1);
    if (e.key === "ArrowRight" && state.currentModalIdx < state.filtered.length - 1) openModal(state.currentModalIdx + 1);
  });

  playPauseBtn.addEventListener("click", () => {
    isPlaying = !isPlaying;
    playPauseBtn.textContent = isPlaying ? "Tạm dừng" : "Phát tiếp";
  });

  restartAnimBtn.addEventListener("click", () => {
    if (activeAnimName) playAnimation(activeAnimName);
  });

  speedRange.addEventListener("input", (e) => {
    playbackSpeed = parseFloat(e.target.value);
    speedReadout.textContent = `${playbackSpeed.toFixed(2)}x`;
  });

  fitViewBtn.addEventListener("click", fitSkeletonToCamera);

  for (const dot of bgDots) {
    dot.addEventListener("click", () => {
      state.userLockedBg = true;
      setStageBg(dot.dataset.bg);
    });
  }

  // Camera pan & zoom
  stageBox.addEventListener("wheel", (e) => {
    if (!sceneRenderer || !activeSkeleton) return;
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.12 : 0.89;
    sceneRenderer.camera.zoom = Math.min(Math.max(sceneRenderer.camera.zoom * factor, 0.08), 10);
    sceneRenderer.camera.update();
  }, { passive: false });

  stageBox.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".stage-overlay-top")) return;
    if (!sceneRenderer || !activeSkeleton) return;
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    camStartX = sceneRenderer.camera.position.x;
    camStartY = sceneRenderer.camera.position.y;
    stageBox.setPointerCapture(e.pointerId);
  });

  stageBox.addEventListener("pointermove", (e) => {
    if (!isDragging || !sceneRenderer) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const dx = (e.clientX - dragStartX) * dpr * sceneRenderer.camera.zoom;
    const dy = (e.clientY - dragStartY) * dpr * sceneRenderer.camera.zoom;
    sceneRenderer.camera.position.x = camStartX - dx;
    sceneRenderer.camera.position.y = camStartY + dy;
    sceneRenderer.camera.update();
  });

  stageBox.addEventListener("pointerup", (e) => {
    if (isDragging) {
      isDragging = false;
      try {
        stageBox.releasePointerCapture(e.pointerId);
      } catch (_) {}
    }
  });

  window.addEventListener("resize", () => {
    if (!modalBackdrop.hidden && activeSkeleton) {
      syncCanvasSize();
    }
  });

  // Boot
  fetch("tamquoc_list.json")
    .then((res) => res.json())
    .then((data) => {
      state.all = data;
      buildCatTabs();
      buildSubTypeOptions();
      applyFilters();
      const params = new URLSearchParams(window.location.search);
      const openParam = parseInt(params.get("open") || "", 10);
      if (openParam) {
        const matchIdx = state.filtered.findIndex((item) => item.index === openParam);
        if (matchIdx >= 0) openModal(matchIdx);
      }
    })
    .catch((err) => {
      resultCountEl.textContent = "Lỗi tải dữ liệu";
      console.error(err);
    });
})();
