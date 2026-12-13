// ==========================================
// إدارة بصمة الجهاز (Device Lock) والمصادقة
// ==========================================
const DEVICE_STORAGE_KEY = "pdf_platform_device_id";
const IDB_NAME = "pdf_platform_secure_store";
const IDB_STORE = "meta";

// قراءة/كتابة IndexedDB كنسخة احتياطية لبصمة الجهاز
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

// توليد أو استرجاع بصمة الجهاز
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
    // ضمان التزامن بين الاثنين
    await idbSet(DEVICE_STORAGE_KEY, id);
  }

  return id;
}

// معلومات بسيطة عن الجهاز تظهر للأدمن
function getDeviceInfo() {
  const ua = navigator.userAgent || "Unknown";
  const screenRes = `${window.screen.width}x${window.screen.height}`;
  return `${ua.slice(0, 120)} | ${screenRes}`;
}

// تحويل اسم المستخدم لإيميل داخلي
function usernameToEmail(username) {
  const clean = username.trim().toLowerCase();
  return clean.includes("@") ? clean : `${clean}@${window.APP_CONFIG.EMAIL_DOMAIN}`;
}

// ترجمة أسباب الرفض لرسائل واضحة
function getAuthErrorMessage(reason) {
  const messages = {
    device_mismatch: "هذا الحساب مرتبط بجهاز آخر. تواصل مع الإدارة لإعادة تعيين الجهاز.",
    account_disabled: "تم إيقاف هذا الحساب. تواصل مع الإدارة.",
    profile_not_found: "بيانات الحساب غير مكتملة في النظام.",
    not_authenticated: "انتهت الجلسة، يرجى تسجيل الدخول مرة أخرى.",
  };
  return messages[reason] || "حدث خطأ أثناء التحقق من الحساب.";
}

// تسجيل الدخول + التحقق من الجهاز
async function loginWithUsername(username, password) {
  const email = usernameToEmail(username);
  const { data, error } = await window.sb.auth.signInWithPassword({ email, password });

  if (error) {
    throw new Error("اسم المستخدم أو كلمة المرور غير صحيحة.");
  }

  const deviceId = await getOrCreateDeviceId();
  const { data: verifyData, error: rpcError } = await window.sb.rpc("bind_or_verify_device", {
    p_device_id: deviceId,
    p_device_info: getDeviceInfo(),
  });

  if (rpcError || !verifyData || !verifyData.allowed) {
    await window.sb.auth.signOut();
    throw new Error(getAuthErrorMessage(verifyData?.reason));
  }

  return { session: data.session, profile: verifyData };
}

// حماية أي صفحة محمية (library / viewer / admin)
async function requireAuth({ adminOnly = false } = {}) {
  const {
    data: { session },
  } = await window.sb.auth.getSession();

  if (!session) {
    window.location.replace("index.html");
    return null;
  }

  const deviceId = await getOrCreateDeviceId();
  const { data: verifyData, error } = await window.sb.rpc("bind_or_verify_device", {
    p_device_id: deviceId,
    p_device_info: getDeviceInfo(),
  });

  if (error || !verifyData || !verifyData.allowed) {
    await window.sb.auth.signOut();
    alert(getAuthErrorMessage(verifyData?.reason));
    window.location.replace("index.html");
    return null;
  }

  if (adminOnly && verifyData.role !== "admin") {
    window.location.replace("library.html");
    return null;
  }

  return { session, profile: verifyData, deviceId };
}

// تسجيل الخروج
async function logout() {
  await window.sb.auth.signOut();
  window.location.replace("index.html");
}

window.AuthHelper = {
  getOrCreateDeviceId,
  loginWithUsername,
  requireAuth,
  logout,
};