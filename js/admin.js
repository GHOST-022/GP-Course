// ==========================================
// منطق لوحة تحكم الأدمن
// ==========================================

const signupClient = window.supabase.createClient(
  window.APP_CONFIG.SUPABASE_URL,
  window.APP_CONFIG.SUPABASE_ANON_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  },
);

const globalAlert = document.getElementById("globalAlert");
let allStudents = [];

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showAlert(msg, type = "success") {
  globalAlert.className = `alert ${type}`;
  globalAlert.textContent = msg;
  setTimeout(() => {
    globalAlert.className = "alert";
  }, 4500);
}

// رسم جدول الطلاب بناءً على البحث
function renderStudentsTable() {
  const tbody = document.getElementById("studentsTableBody");
  const query = (document.getElementById("studentSearchInput")?.value || "")
    .trim()
    .toLowerCase();

  const filtered = allStudents.filter((stu) => {
    if (!query) return true;
    return (
      (stu.full_name || "").toLowerCase().includes(query) ||
      (stu.username || "").toLowerCase().includes(query)
    );
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="color: var(--muted); text-align: center; padding: 28px;">لا توجد نتائج مطابقة.</td></tr>`;
    return;
  }

  tbody.innerHTML = "";
  filtered.forEach((stu) => {
    const tr = document.createElement("tr");
    const isLocked = Boolean(stu.locked_device_id);

    tr.innerHTML = `
      <td style="font-weight: 700;">${escapeHtml(stu.full_name)}</td>
      <td><code>${escapeHtml(stu.username)}</code></td>
      <td>
        ${
          isLocked
            ? `<span class="badge badge-danger" title="${escapeHtml(stu.device_info || "")}">مربوط بجهاز</span>`
            : `<span class="badge badge-success">غير مربوط</span>`
        }
      </td>
      <td>
        ${
          stu.is_active
            ? `<span class="badge badge-success">نشط</span>`
            : `<span class="badge badge-danger">موقوف</span>`
        }
      </td>
      <td>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button class="btn btn-secondary btn-sm reset-btn" data-id="${stu.id}" ${!isLocked ? "disabled" : ""}>
            فك القفل
          </button>
          <button class="btn btn-secondary btn-sm reset-pass-btn" data-id="${stu.id}" data-name="${escapeHtml(stu.full_name)}">
            تغيير الباسورد
          </button>
          <button class="btn btn-sm ${stu.is_active ? "btn-danger" : "btn-primary"} toggle-btn"
                  data-id="${stu.id}" data-active="${stu.is_active}">
            ${stu.is_active ? "إيقاف" : "تفعيل"}
          </button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });

  // ربط أزرار فك القفل
  tbody.querySelectorAll(".reset-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const studentId = btn.dataset.id;
      btn.disabled = true;
      const { error: rpcErr } = await window.sb.rpc("reset_student_device", {
        p_student_id: studentId,
      });
      if (rpcErr) {
        showAlert("فشل فك قفل الجهاز: " + rpcErr.message, "error");
        btn.disabled = false;
      } else {
        showAlert(
          "تم فك قفل الجهاز بنجاح. يمكن للطالب الدخول من جهاز جديد الآن.",
        );
        loadStudents();
      }
    });
  });

  // ربط أزرار إعادة تعيين كلمة المرور
  tbody.querySelectorAll(".reset-pass-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const studentId = btn.dataset.id;
      const studentName = btn.dataset.name;
      const newPassword = prompt(
        `أدخل كلمة المرور الجديدة للطالب (${studentName}) - 6 أحرف على الأقل:`,
      );

      if (newPassword === null) return;
      if (newPassword.trim().length < 6) {
        showAlert("كلمة المرور يجب أن تكون 6 أحرف على الأقل.", "error");
        return;
      }

      btn.disabled = true;
      const { error: rpcErr } = await window.sb.rpc(
        "admin_reset_student_password",
        {
          p_student_id: studentId,
          p_new_password: newPassword.trim(),
        },
      );
      btn.disabled = false;

      if (rpcErr) {
        showAlert("فشل تغيير كلمة المرور: " + rpcErr.message, "error");
      } else {
        showAlert(`تم تغيير كلمة المرور للطالب (${studentName}) بنجاح.`);
      }
    });
  });
  // ربط أزرار إيقاف/تفعيل الحساب
  tbody.querySelectorAll(".toggle-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const studentId = btn.dataset.id;
      const nextState = btn.dataset.active !== "true";
      btn.disabled = true;
      const { error: updErr } = await window.sb
        .from("profiles")
        .update({ is_active: nextState })
        .eq("id", studentId);

      if (updErr) {
        showAlert("فشل تحديث حالة الحساب: " + updErr.message, "error");
        btn.disabled = false;
      } else {
        showAlert(nextState ? "تم تفعيل الحساب بنجاح." : "تم إيقاف الحساب.");
        loadStudents();
      }
    });
  });
}

// 1. تحميل جدول الطلاب وتحديث الإحصائيات
async function loadStudents() {
  const tbody = document.getElementById("studentsTableBody");
  const { data, error } = await window.sb
    .from("profiles")
    .select("id, username, full_name, locked_device_id, device_info, is_active")
    .eq("role", "student")
    .order("created_at", { ascending: false });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="5" style="color: var(--danger);">خطأ في تحميل الطلاب: ${escapeHtml(error.message)}</td></tr>`;
    return;
  }

  allStudents = data || [];

  // تحديث كروت الإحصائيات
  document.getElementById("statTotalStudents").textContent = allStudents.length;
  document.getElementById("statActiveStudents").textContent =
    allStudents.filter((s) => s.is_active).length;
  document.getElementById("statLockedDevices").textContent = allStudents.filter(
    (s) => Boolean(s.locked_device_id),
  ).length;

  renderStudentsTable();
}

// 2. إضافة طالب جديد
document
  .getElementById("addStudentForm")
  .addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("addStudentBtn");
    btn.disabled = true;

    const fullName = document.getElementById("stuFullName").value.trim();
    const username = document
      .getElementById("stuUsername")
      .value.trim()
      .toLowerCase();
    const password = document.getElementById("stuPassword").value;
    const email = `${username}@${window.APP_CONFIG.EMAIL_DOMAIN}`;

    try {
      const { data: authData, error: signUpErr } =
        await signupClient.auth.signUp({
          email,
          password,
        });

      if (signUpErr || !authData?.user) {
        throw new Error(signUpErr?.message || "تعذر إنشاء الحساب في Auth");
      }

      const { error: profErr } = await window.sb.from("profiles").insert({
        id: authData.user.id,
        username,
        full_name: fullName,
        role: "student",
      });

      if (profErr) {
        throw new Error(profErr.message);
      }

      e.target.reset();
      showAlert(`تم إنشاء حساب الطالب (${username}) بنجاح.`);
      loadStudents();
    } catch (err) {
      showAlert("خطأ: " + err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });

// 3. تحميل جدول ملفات الـ PDF
async function loadPdfs() {
  const tbody = document.getElementById("pdfsTableBody");
  const { data, error } = await window.sb
    .from("pdfs")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="5" style="color: var(--danger);">خطأ في تحميل الملفات: ${escapeHtml(error.message)}</td></tr>`;
    return;
  }

  const pdfs = data || [];
  document.getElementById("statTotalPdfs").textContent = pdfs.length;

  if (pdfs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="color: var(--muted); text-align: center; padding: 28px;">لا توجد ملفات مضافة بعد.</td></tr>`;
    return;
  }

  tbody.innerHTML = "";
  pdfs.forEach((pdf) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td style="font-weight: 700;">${escapeHtml(pdf.title)}</td>
      <td><span class="badge">${escapeHtml(pdf.category || "عام")}</span></td>
      <td><code>${escapeHtml(pdf.r2_file_key)}</code></td>
      <td>
        ${
          pdf.is_published
            ? `<span class="badge badge-success">منشور</span>`
            : `<span class="badge badge-danger">مخفي</span>`
        }
      </td>
      <td>
        <div style="display: flex; gap: 8px;">
          <a href="viewer.html?id=${encodeURIComponent(pdf.id)}" class="btn btn-secondary btn-sm">معاينة</a>
          <button class="btn btn-danger btn-sm del-pdf-btn" data-id="${pdf.id}">حذف</button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll(".del-pdf-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("متأكد من حذف سجل الملف من المكتبة؟")) return;
      const { error: delErr } = await window.sb
        .from("pdfs")
        .delete()
        .eq("id", btn.dataset.id);
      if (delErr) {
        showAlert("فشل الحذف: " + delErr.message, "error");
      } else {
        showAlert("تم حذف الملف من القائمة.");
        loadPdfs();
      }
    });
  });
}

// 4. إضافة ملف PDF جديد
document.getElementById("addPdfForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("addPdfBtn");
  btn.disabled = true;

  const title = document.getElementById("pdfTitle").value.trim();
  const category = document.getElementById("pdfCategory").value.trim() || "عام";
  const r2_file_key = document.getElementById("pdfR2Key").value.trim();
  const description = document.getElementById("pdfDesc").value.trim();

  const { error } = await window.sb.from("pdfs").insert({
    title,
    category,
    r2_file_key,
    description,
    is_published: true,
  });

  btn.disabled = false;

  if (error) {
    showAlert("خطأ في إضافة الملف: " + error.message, "error");
  } else {
    e.target.reset();
    showAlert("تمت إضافة الملف للمكتبة بنجاح.");
    loadPdfs();
  }
});

// الأحداث والتشغيل
document
  .getElementById("logoutBtn")
  .addEventListener("click", () => window.AuthHelper.logout());
document
  .getElementById("refreshStudentsBtn")
  .addEventListener("click", loadStudents);
document
  .getElementById("studentSearchInput")
  .addEventListener("input", renderStudentsTable);

(async () => {
  const auth = await window.AuthHelper.requireAuth({ adminOnly: true });
  if (!auth) return;
  loadStudents();
  loadPdfs();
})();
