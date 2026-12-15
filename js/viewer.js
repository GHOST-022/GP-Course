pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
let pdfDoc = null;
let currentScale = 1.25;
let watermarkText = "";
let currentPdfId = null;
let currentStudentId = null;
let currentPage = 1;
let lastSavedPage = 0;
let saveProgressTimer = null;
let renderGeneration = 0;
let lazyObserver = null;
let progressObserver = null;
function initProtection() {
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("dragstart", (e) => e.preventDefault());
  document.addEventListener("copy", (e) => e.preventDefault());
  document.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && ["s", "p", "c", "u", "a"].includes(key)) {
      e.preventDefault();
    }
    if (e.key === "PrintScreen") {
      document.body.classList.add("privacy-blur");
      navigator.clipboard?.writeText("").catch(() => {});
    }
  });
  window.addEventListener("blur", () =>
    document.body.classList.add("privacy-blur")
  );
  window.addEventListener("focus", () =>
    document.body.classList.remove("privacy-blur")
  );
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      document.body.classList.add("privacy-blur");
      saveProgressNow();
    } else {
      document.body.classList.remove("privacy-blur");
    }
  });
}
function showToast(msg) {
  const toast = document.getElementById("resumeToast");
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 3200);
}
function drawWatermark(ctx, width, height, text) {
  ctx.save();
  ctx.font = "bold 20px Arial";
  ctx.fillStyle = "rgba(180, 30, 30, 0.16)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const stepX = 280;
  const stepY = 200;
  const dateStr = new Date().toLocaleDateString("en-GB");
  const fullLabel = `${text}  •  ${dateStr}`;
  for (let y = -height; y < height * 2; y += stepY) {
    for (let x = -width; x < width * 2; x += stepX) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((-30 * Math.PI) / 180);
      ctx.fillText(fullLabel, 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();
}
async function saveProgressNow() {
  if (!currentStudentId || !currentPdfId || !pdfDoc) return;
  if (currentPage === lastSavedPage) return;
  const pageToSave = currentPage;
  lastSavedPage = pageToSave;
  await window.sb.from("student_reading_progress").upsert(
    {
      student_id: currentStudentId,
      pdf_id: currentPdfId,
      last_page: pageToSave,
      total_pages: pdfDoc.numPages,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "student_id,pdf_id" }
  );
}
function scheduleProgressSave(pageNum) {
  currentPage = pageNum;
  const jumpInput = document.getElementById("pageJumpInput");
  if (jumpInput && document.activeElement !== jumpInput) {
    jumpInput.value = pageNum;
  }
  clearTimeout(saveProgressTimer);
  saveProgressTimer = setTimeout(() => {
    saveProgressNow();
  }, 1200);
}
async function renderSinglePage(slot, generation) {
  if (!pdfDoc || slot.dataset.rendered === "true" || slot.dataset.rendering === "true") {
    return;
  }
  slot.dataset.rendering = "true";
  const pageNum = parseInt(slot.dataset.page, 10);
  try {
    const page = await pdfDoc.getPage(pageNum);
    if (generation !== renderGeneration) return;
    const viewport = page.getViewport({ scale: currentScale });
    const outputScale = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    canvas.width = Math.floor(viewport.width * outputScale);
    canvas.height = Math.floor(viewport.height * outputScale);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;
    slot.style.width = `${Math.floor(viewport.width)}px`;
    slot.style.minHeight = `${Math.floor(viewport.height)}px`;
    const transform =
      outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null;
    await page.render({
      canvasContext: ctx,
      viewport,
      transform,
    }).promise;
    if (generation !== renderGeneration) return;
    ctx.setTransform(outputScale, 0, 0, outputScale, 0, 0);
    drawWatermark(ctx, viewport.width, viewport.height, watermarkText);
    slot.innerHTML = "";
    slot.appendChild(canvas);
    slot.dataset.rendered = "true";
  } catch (err) {
    console.error(`Error rendering page ${pageNum}:`, err);
  } finally {
    slot.dataset.rendering = "false";
  }
}
function scrollToPage(pageNum, smooth = false) {
  const target = Math.max(1, Math.min(pageNum, pdfDoc?.numPages || 1));
  const slot = document.querySelector(`.pdf-page-slot[data-page="${target}"]`);
  if (slot) {
    slot.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    scheduleProgressSave(target);
  }
}
async function setupLazyPages(initialPage = 1) {
  if (!pdfDoc) return;
  renderGeneration += 1;
  const myGen = renderGeneration;
  if (lazyObserver) lazyObserver.disconnect();
  if (progressObserver) progressObserver.disconnect();
  const container = document.getElementById("canvasContainer");
  container.innerHTML = "";
  document.getElementById("zoomLabel").textContent =
    `${Math.round(currentScale * 100)}%`;
  const firstPage = await pdfDoc.getPage(1);
  if (myGen !== renderGeneration) return;
  const defaultViewport = firstPage.getViewport({ scale: currentScale });
  const defaultW = Math.floor(defaultViewport.width);
  const defaultH = Math.floor(defaultViewport.height);
  const fragment = document.createDocumentFragment();
  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const slot = document.createElement("div");
    slot.className = "pdf-page-slot";
    slot.dataset.page = String(pageNum);
    slot.dataset.rendered = "false";
    slot.style.width = `${defaultW}px`;
    slot.style.minHeight = `${defaultH}px`;
    slot.innerHTML = `
      <div class="page-placeholder">
        <div class="spinner" style="width: 24px; height: 24px; border-width: 2.5px;"></div>
        <span>صفحة ${pageNum}</span>
      </div>
    `;
    fragment.appendChild(slot);
  }
  container.appendChild(fragment);
  lazyObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          renderSinglePage(entry.target, myGen);
        }
      });
    },
    { rootMargin: "900px 0px", threshold: 0.01 }
  );
  progressObserver = new IntersectionObserver(
    (entries) => {
      let bestEntry = null;
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          if (!bestEntry || entry.intersectionRatio > bestEntry.intersectionRatio) {
            bestEntry = entry;
          }
        }
      });
      if (bestEntry) {
        const visiblePage = parseInt(bestEntry.target.dataset.page, 10);
        scheduleProgressSave(visiblePage);
      }
    },
    { threshold: [0.25, 0.5, 0.75] }
  );
  container.querySelectorAll(".pdf-page-slot").forEach((slot) => {
    lazyObserver.observe(slot);
    progressObserver.observe(slot);
  });
  if (initialPage > 1 && initialPage <= pdfDoc.numPages) {
    requestAnimationFrame(() => {
      scrollToPage(initialPage, false);
    });
  } else {
    scheduleProgressSave(1);
  }
}
async function loadProtectedPdf() {
  initProtection();
  const auth = await window.AuthHelper.requireAuth();
  if (!auth) return;
  const params = new URLSearchParams(window.location.search);
  const pdfId = params.get("id");
  const loadingBox = document.getElementById("loadingBox");
  if (!pdfId) {
    loadingBox.textContent = "رابط الملف غير صحيح.";
    return;
  }
  currentPdfId = pdfId;
  currentStudentId =
    auth.user?.id ||
    auth.session?.user?.id ||
    auth.profile?.id ||
    (await window.sb.auth.getUser()).data?.user?.id ||
    null;
  try {
    const { data: accessData, error: rpcErr } = await window.sb.rpc(
      "verify_pdf_access",
      {
        p_device_id: auth.deviceId,
        p_pdf_id: pdfId,
      }
    );
    if (rpcErr || !accessData || !accessData.allowed) {
      throw new Error("غير مصرح لك بعرض هذا الملف.");
    }
    document.getElementById("pdfTitle").textContent =
      accessData.title || "ملف PDF";
    watermarkText =
      accessData.watermark ||
      `${auth.profile.full_name} (${auth.profile.username})`;
    const [downloadRes, progressRes] = await Promise.all([
      window.sb.storage.from("pdfs").download(accessData.r2_file_key),
      currentStudentId
        ? window.sb
            .from("student_reading_progress")
            .select("last_page")
            .eq("student_id", currentStudentId)
            .eq("pdf_id", pdfId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    if (downloadRes.error || !downloadRes.data) {
      throw new Error("تعذر تحميل الملف من التخزين.");
    }
    const pdfBytes = await downloadRes.data.arrayBuffer();
    pdfDoc = await pdfjsLib.getDocument({ data: pdfBytes }).promise;
    const pageNavGroup = document.getElementById("pageNavGroup");
    const pageJumpInput = document.getElementById("pageJumpInput");
    const totalPagesLabel = document.getElementById("totalPagesLabel");
    if (pageNavGroup && pageJumpInput && totalPagesLabel) {
      totalPagesLabel.textContent = pdfDoc.numPages;
      pageJumpInput.max = pdfDoc.numPages;
      pageNavGroup.style.display = "inline-flex";
    }
    loadingBox.style.display = "none";
    const savedPage = progressRes?.data?.last_page || 1;
    lastSavedPage = savedPage;
    currentPage = savedPage;
    await setupLazyPages(savedPage);
    if (savedPage > 1 && savedPage <= pdfDoc.numPages) {
      showToast(`تمت العودة تلقائياً لصفحة ${savedPage} من ${pdfDoc.numPages}`);
    }
  } catch (err) {
    loadingBox.textContent = `تعذر فتح الملف: ${err.message}`;
  }
}
document.getElementById("zoomInBtn").addEventListener("click", () => {
  if (currentScale < 2.25) {
    currentScale += 0.25;
    setupLazyPages(currentPage);
  }
});
document.getElementById("zoomOutBtn").addEventListener("click", () => {
  if (currentScale > 0.75) {
    currentScale -= 0.25;
    setupLazyPages(currentPage);
  }
});
document.getElementById("pageJumpInput")?.addEventListener("change", (e) => {
  const val = parseInt(e.target.value, 10);
  if (!isNaN(val) && pdfDoc) {
    scrollToPage(val, true);
  }
});
window.addEventListener("pagehide", () => saveProgressNow());
loadProtectedPdf();