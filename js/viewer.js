// ==========================================
// قارئ PDF محمي باستخدام PDF.js + Canvas Watermark
// ==========================================
pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

let pdfDoc = null;
let currentScale = 1.25;
let watermarkText = "";
let isRendering = false;

// 1. تفعيل طبقات الحماية (منع النسخ والطباعة والتغبيش)
function initProtection() {
  // منع كليك يمين والسحب والنسخ
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("dragstart", (e) => e.preventDefault());
  document.addEventListener("copy", (e) => e.preventDefault());

  // تعطيل اختصارات الحفظ والطباعة والفحص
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

  // تغبيش الشاشة فورًا عند الخروج من النافذة أو فتح أداة تصوير شاشة
  window.addEventListener("blur", () =>
    document.body.classList.add("privacy-blur"),
  );
  window.addEventListener("focus", () =>
    document.body.classList.remove("privacy-blur"),
  );
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      document.body.classList.add("privacy-blur");
    } else {
      document.body.classList.remove("privacy-blur");
    }
  });
}

// 2. طباعة العلامة المائية مباشرة داخل الـ Canvas (لا يمكن حذفها من Inspect)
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

// 3. رسم جميع صفحات الـ PDF على عناصر Canvas
async function renderAllPages() {
  if (!pdfDoc || isRendering) return;
  isRendering = true;

  const container = document.getElementById("canvasContainer");
  container.innerHTML = "";
  document.getElementById("zoomLabel").textContent =
    `${Math.round(currentScale * 100)}%`;

  const outputScale = window.devicePixelRatio || 1;

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: currentScale });

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    canvas.width = Math.floor(viewport.width * outputScale);
    canvas.height = Math.floor(viewport.height * outputScale);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;

    const transform =
      outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null;

    await page.render({
      canvasContext: ctx,
      viewport,
      transform,
    }).promise;

    // رسم العلامة المائية فوق الصفحة داخل نفس الـ Canvas
    ctx.setTransform(outputScale, 0, 0, outputScale, 0, 0);
    drawWatermark(ctx, viewport.width, viewport.height, watermarkText);

    container.appendChild(canvas);
  }

  isRendering = false;
}

// 4. جلب الملف من الـ Cloudflare Worker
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

  try {
    // 1. التحقق من الجهاز وصلاحية الملف وجلب اسمه
    const { data: accessData, error: rpcErr } = await window.sb.rpc(
      "verify_pdf_access",
      {
        p_device_id: auth.deviceId,
        p_pdf_id: pdfId,
      },
    );

    if (rpcErr || !accessData || !accessData.allowed) {
      throw new Error("غير مصرح لك بعرض هذا الملف.");
    }

    document.getElementById("pdfTitle").textContent =
      accessData.title || "ملف PDF";
    watermarkText =
      accessData.watermark ||
      `${auth.profile.full_name} (${auth.profile.username})`;

    // 2. سحب الملف مباشرة من Supabase Storage (Private Bucket)
    const { data: fileBlob, error: downloadErr } = await window.sb.storage
      .from("pdfs")
      .download(accessData.r2_file_key);

    if (downloadErr || !fileBlob) {
      throw new Error("تعذر تحميل الملف من التخزين.");
    }

    const pdfBytes = await fileBlob.arrayBuffer();
    pdfDoc = await pdfjsLib.getDocument({ data: pdfBytes }).promise;

    loadingBox.style.display = "none";
    await renderAllPages();
  } catch (err) {
    loadingBox.textContent = `تعذر فتح الملف: ${err.message}`;
  }
}

// أزرار التكبير والتصغير
document.getElementById("zoomInBtn").addEventListener("click", () => {
  if (currentScale < 2.25) {
    currentScale += 0.25;
    renderAllPages();
  }
});

document.getElementById("zoomOutBtn").addEventListener("click", () => {
  if (currentScale > 0.75) {
    currentScale -= 0.25;
    renderAllPages();
  }
});

loadProtectedPdf();
