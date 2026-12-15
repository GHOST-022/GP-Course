const DEVICE_STORAGE_KEY = "pdf_platform_device_id";
const IDB_NAME = "pdf_platform_secure_store";
const IDB_STORE = "meta";
let realtimeChannel = null;
let isForceLoggingOut = false;
let lastVisibilityCheck = 0;
function idbGet(key) {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
      req.onsuccess = () => {
        const tx = req.result.transaction(IDB_STORE, "readonly");
        const getReq = tx.objectStore(IDB_STORE).get(key);
        getReq.onsuccess = () => resolve(getReq.result || null);
        getReq.onerror = () => resolve(null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
function idbSet(key, value) {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
      req.onsuccess = () => {
        const tx = req.result.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(value, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      };
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}
async function getOrCreateDeviceId() {
  let id = localStorage.getItem(DEVICE_STORAGE_KEY);
  if (!id) {
    id = await idbGet(DEVICE_STORAGE_KEY);
    if (id) localStorage.setItem(DEVICE_STORAGE_KEY, id);
  }
  if (!id) {
    id =
      (crypto.randomUUID && crypto.randomUUID()) ||
      "dev-" + Date.now() + "-" + Math.random().toString(36).slice(2, 12);
    localStorage.setItem(DEVICE_STORAGE_KEY, id);
    await idbSet(DEVICE_STORAGE_KEY, id);
  } else {
    await idbSet(DEVICE_STORAGE_KEY, id);
  }
  return id;
}
function getDeviceInfo() {
  const ua = navigator.userAgent || "Unknown";
  const screenRes = `${window.screen.width}x${window.screen.height}`;
  return `${ua.slice(0, 120)} | ${screenRes}`;
}
function usernameToEmail(username) {
  const clean = username.trim().toLowerCase();
  return clean.includes("@")
    ? clean
    : `${clean}@${window.APP_CONFIG.EMAIL_DOMAIN}`;
}
function getAuthErrorMessage(reason) {
  const messages = {
    device_mismatch:
      "هذا الحساب مرتبط بجهاز آخر. تواصل مع الإدارة لإعادة تعيين الجهاز.",
    device_reset:
      "تم فك قفل الجهاز من قِبل الإدارة. يرجى تسجيل الدخول مرة أخرى.",
    account_disabled: "تم إيقاف هذا الحساب. تواصل مع الإدارة.",
    subscription_expired:
      "انتهت مدة اشتراكك. تواصل مع الإدارة لتجديد الاشتراك.",
    profile_not_found: "بيانات الحساب غير مكتملة في النظام.",
    not_authenticated: "انتهت الجلسة، يرجى تسجيل الدخول مرة أخرى.",
  };
  return messages[reason] || "حدث خطأ أثناء التحقق من الحساب.";
}
function showForceLogoutModal(message) {
  const canvasContainer = document.getElementById("canvasContainer");
  if (canvasContainer) canvasContainer.innerHTML = "";
  const existing = document.getElementById("forceLogoutOverlay");
  if (existing) existing.remove();
  const overlay = document.createElement("div");
  overlay.id = "forceLogoutOverlay";
  overlay.style.cssText =
    "position:fixed;inset:0;background:rgba(15,23,42,0.75);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:16px;z-index:99999;direction:rtl;";
  overlay.innerHTML = `
    <div style="background:#fff;border-radius:16px;max-width:420px;width:100%;padding:28px 24px;text-align:center;box-shadow:0 20px 50px rgba(15,23,42,0.28);font-family:inherit;">
      <div style="width:56px;height:56px;margin:0 auto 14px;border-radius:14px;background:#fef2f2;color:#dc2626;display:flex;align-items:center;justify-content:center;border:1px solid #fecaca;">
        <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
      </div>
      <h3 style="margin:0 0 8px;font-size:1.1rem;font-weight:800;color:#0f172a;">تم إنهاء الجلسة</h3>
      <p style="margin:0 0 20px;font-size:0.92rem;line-height:1.6;color:#475569;"></p>
      <button type="button" id="forceLogoutGoBtn" style="width:100%;padding:11px 16px;border:none;border-radius:10px;background:#2563eb;color:#fff;font-weight:700;font-size:0.92rem;cursor:pointer;font-family:inherit;">
        العودة لصفحة تسجيل الدخول
      </button>
    </div>
  `;
  overlay.querySelector("p").textContent = message;
  document.body.appendChild(overlay);
  const goLogin = () => window.location.replace("index.html");
  document
    .getElementById("forceLogoutGoBtn")
    .addEventListener("click", goLogin);
  setTimeout(goLogin, 3500);
}
async function triggerForceLogout(reason) {
  if (isForceLoggingOut) return;
  isForceLoggingOut = true;
  if (realtimeChannel) {
    window.sb.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
  try {
    await window.sb.auth.signOut();
  } catch {
  }
  showForceLogoutModal(getAuthErrorMessage(reason));
}
function evaluateProfileChange(row, currentDeviceId) {
  if (!row) return;
  if (row.is_active === false) {
    triggerForceLogout("account_disabled");
    return;
  }
  if (
    row.subscription_expires_at &&
    new Date(row.subscription_expires_at) < new Date()
  ) {
    triggerForceLogout("subscription_expired");
    return;
  }
  if (!row.locked_device_id) {
    triggerForceLogout("device_reset");
    return;
  }
  if (row.locked_device_id !== currentDeviceId) {
    triggerForceLogout("device_mismatch");
  }
}
function startRealtimeSessionGuard(userId, deviceId) {
  if (realtimeChannel || !userId) return;
  realtimeChannel = window.sb
    .channel(`force-logout-${userId}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "profiles",
        filter: `id=eq.${userId}`,
      },
      (payload) => {
        evaluateProfileChange(payload.new, deviceId);
      },
    )
    .subscribe();
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden || isForceLoggingOut) return;
    const now = Date.now();
    if (now - lastVisibilityCheck < 10000) return;
    lastVisibilityCheck = now;
    const { data: row } = await window.sb
      .from("profiles")
      .select("is_active, locked_device_id, subscription_expires_at")
      .eq("id", userId)
      .maybeSingle();
    if (row) {
      evaluateProfileChange(row, deviceId);
    }
  });
}
async function loginWithUsername(username, password) {
  const email = usernameToEmail(username);
  const { data, error } = await window.sb.auth.signInWithPassword({
    email,
    password,
  });
  if (error) {
    throw new Error("اسم المستخدم أو كلمة المرور غير صحيحة.");
  }
  const deviceId = await getOrCreateDeviceId();
  const { data: verifyData, error: rpcError } = await window.sb.rpc(
    "bind_or_verify_device",
    {
      p_device_id: deviceId,
      p_device_info: getDeviceInfo(),
    },
  );
  if (rpcError || !verifyData || !verifyData.allowed) {
    await window.sb.auth.signOut();
    throw new Error(getAuthErrorMessage(verifyData?.reason));
  }
  return { session: data.session, profile: verifyData };
}
async function requireAuth({ adminOnly = false } = {}) {
  const {
    data: { session },
  } = await window.sb.auth.getSession();
  if (!session) {
    window.location.replace("index.html");
    return null;
  }
  const deviceId = await getOrCreateDeviceId();
  const { data: verifyData, error } = await window.sb.rpc(
    "bind_or_verify_device",
    {
      p_device_id: deviceId,
      p_device_info: getDeviceInfo(),
    },
  );
  if (error || !verifyData || !verifyData.allowed) {
    await window.sb.auth.signOut();
    showForceLogoutModal(getAuthErrorMessage(verifyData?.reason));
    return null;
  }
  if (adminOnly && verifyData.role !== "admin") {
    window.location.replace("library.html");
    return null;
  }
  if (verifyData.role !== "admin") {
    startRealtimeSessionGuard(session.user.id, deviceId);
  }
  return { session, profile: verifyData, deviceId };
}
async function logout() {
  if (realtimeChannel) {
    window.sb.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
  await window.sb.auth.signOut();
  window.location.replace("index.html");
}
window.AuthHelper = {
  getOrCreateDeviceId,
  loginWithUsername,
  requireAuth,
  logout,
};
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const navActions = document.querySelector(".nav-actions");
  if (!navActions || document.getElementById("pwaInstallBtn")) return;
  const installBtn = document.createElement("button");
  installBtn.id = "pwaInstallBtn";
  installBtn.type = "button";
  installBtn.className = "btn btn-primary btn-sm";
  installBtn.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
      <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4" />
    </svg>
    <span>تثبيت التطبيق</span>
  `;
  installBtn.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === "accepted") {
      installBtn.remove();
    }
    deferredInstallPrompt = null;
  });
  navActions.prepend(installBtn);
});
