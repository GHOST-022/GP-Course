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
let allPdfs = [];
let allCourses = [];
let allStudentCourses = [];
let allCoursePdfs = [];
let currentEditingStudentId = null;
let currentEditingCourseId = null;
let currentResetPassStudent = null;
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
  }, 5500);
}
function getUniqueCategories() {
  return [
    ...new Set(allPdfs.map((p) => (p.category || "عام").trim() || "عام")),
  ];
}
// دالة مساعدة لبناء قائمة ملفات مجمّعة حسب التصنيف داخل أي Modal
function renderGroupedPdfCheckboxes(containerEl, checkedPdfIdsSet) {
  if (allPdfs.length === 0) {
    containerEl.innerHTML = `<p style="color: var(--muted); text-align: center; padding: 14px;">لا توجد ملفات PDF مضافة في المكتبة بعد.</p>`;
    return;
  }
  const grouped = {};
  allPdfs.forEach((pdf) => {
    const cat = (pdf.category || "عام").trim() || "عام";
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(pdf);
  });
  containerEl.innerHTML = "";
  Object.entries(grouped).forEach(([cat, pdfsInCat]) => {
    const groupBox = document.createElement("div");
    groupBox.style.cssText =
      "background: #fff; border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px;";
    const header = document.createElement("div");
    header.style.cssText =
      "display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; padding-bottom: 6px; border-bottom: 1px solid var(--border);";
    header.innerHTML = `
      <span class="badge">${escapeHtml(cat)} (${pdfsInCat.length})</span>
      <button type="button" class="btn btn-secondary btn-sm toggle-cat-group-btn" style="padding: 3px 10px; font-size: 0.76rem;">تحديد / إلغاء المجموعة</button>
    `;
    const listWrap = document.createElement("div");
    listWrap.style.cssText = "display: flex; flex-direction: column; gap: 6px;";
    pdfsInCat.forEach((pdf) => {
      const row = document.createElement("label");
      row.style.cssText =
        "display: flex; align-items: center; gap: 10px; padding: 5px 6px; border-radius: 6px; cursor: pointer; margin-bottom: 0; font-size: 0.88rem;";
      row.innerHTML = `
        <input type="checkbox" value="${pdf.id}" ${checkedPdfIdsSet.has(pdf.id) ? "checked" : ""} style="width: 17px; height: 17px; accent-color: var(--primary); cursor: pointer;" />
        <span style="font-weight: 600; color: var(--text);">${escapeHtml(pdf.title)}</span>
      `;
      listWrap.appendChild(row);
    });
    header
      .querySelector(".toggle-cat-group-btn")
      .addEventListener("click", () => {
        const boxes = [...listWrap.querySelectorAll('input[type="checkbox"]')];
        const allChecked = boxes.every((b) => b.checked);
        boxes.forEach((b) => (b.checked = !allChecked));
      });
    groupBox.appendChild(header);
    groupBox.appendChild(listWrap);
    containerEl.appendChild(groupBox);
  });
}
// تحديث القوائم المنسدلة (الصلاحية الأولية + فلتر الكورسات + كورسات إضافة الملف)
function refreshDynamicControls() {
  const categories = getUniqueCategories();
  // 1. اقتراحات التصنيف عند إضافة PDF
  const datalist = document.getElementById("categorySuggestions");
  if (datalist) {
    datalist.innerHTML = categories
      .map((cat) => `<option value="${escapeHtml(cat)}"></option>`)
      .join("");
  }
  // 2. قائمة الكورسات / الصلاحية الأولية عند إضافة طالب جديد
  const initialSelect = document.getElementById("stuInitialAccess");
  if (initialSelect) {
    const prevVal = initialSelect.value;
    initialSelect.innerHTML = `<option value="none">بدون ملفات (تخصيص لاحقاً)</option>`;
    if (allCourses.length > 0) {
      const courseGroup = document.createElement("optgroup");
      courseGroup.label = "الاشتراك في كورس محدد";
      allCourses.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = `course:${c.id}`;
        opt.textContent = `كورس: ${c.name}`;
        courseGroup.appendChild(opt);
      });
      initialSelect.appendChild(courseGroup);
    }
    const generalGroup = document.createElement("optgroup");
    generalGroup.label = "خيارات عامة";
    generalGroup.innerHTML = `
      <option value="all_categories">كل التصنيفات الحالية (تلقائي)</option>
      <option value="all_pdfs">كل الملفات الحالية فقط</option>
    `;
    initialSelect.appendChild(generalGroup);
    if (categories.length > 0) {
      const catGroup = document.createElement("optgroup");
      catGroup.label = "الاشتراك في تصنيف محدد";
      categories.forEach((cat) => {
        const opt = document.createElement("option");
        opt.value = `cat:${cat}`;
        opt.textContent = `تصنيف: ${cat}`;
        catGroup.appendChild(opt);
      });
      initialSelect.appendChild(catGroup);
    }
    if ([...initialSelect.options].some((o) => o.value === prevVal)) {
      initialSelect.value = prevVal;
    }
  }
  // 3. فلتر الكورسات في جدول الطلاب
  const filterSelect = document.getElementById("studentCourseFilter");
  if (filterSelect) {
    const prevFilter = filterSelect.value;
    filterSelect.innerHTML = `
      <option value="all">كل الكورسات</option>
      <option value="none">غير مشترك في كورس</option>
    `;
    allCourses.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = `كورس: ${c.name}`;
      filterSelect.appendChild(opt);
    });
    if ([...filterSelect.options].some((o) => o.value === prevFilter)) {
      filterSelect.value = prevFilter;
    }
  }
  // 4. مربعات اختيار الكورسات السريعة عند إضافة PDF جديد
  const newPdfSection = document.getElementById("newPdfCoursesSection");
  const newPdfList = document.getElementById("newPdfCoursesList");
  if (newPdfSection && newPdfList) {
    if (allCourses.length === 0) {
      newPdfSection.style.display = "none";
      newPdfList.innerHTML = "";
    } else {
      newPdfSection.style.display = "block";
      newPdfList.innerHTML = "";
      allCourses.forEach((c) => {
        const pill = document.createElement("label");
        pill.style.cssText =
          "display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px; background: var(--bg); border: 1.5px solid var(--border); border-radius: 999px; cursor: pointer; margin-bottom: 0; font-size: 0.84rem; font-weight: 700;";
        pill.innerHTML = `
          <input type="checkbox" class="new-pdf-course-cb" value="${c.id}" style="width: 15px; height: 15px; accent-color: var(--primary); cursor: pointer;" />
          <span>${escapeHtml(c.name)}</span>
        `;
        newPdfList.appendChild(pill);
      });
    }
  }
}
// ==========================================
// 1. إدارة الكورسات (Courses)
// ==========================================
async function loadCourses() {
  const tbody = document.getElementById("coursesTableBody");
  const [coursesRes, cpRes, scRes] = await Promise.all([
    window.sb
      .from("courses")
      .select("*")
      .order("created_at", { ascending: false }),
    window.sb.from("course_pdfs").select("course_id, pdf_id"),
    window.sb.from("student_courses").select("course_id, student_id"),
  ]);
  if (coursesRes.error) {
    tbody.innerHTML = `<tr><td colspan="5" style="color: var(--danger);">خطأ في تحميل الكورسات: ${escapeHtml(coursesRes.error.message)}</td></tr>`;
    return;
  }
  allCourses = coursesRes.data || [];
  allCoursePdfs = cpRes.data || [];
  allStudentCourses = scRes.data || [];
  refreshDynamicControls();
  if (allCourses.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="color: var(--muted); text-align: center; padding: 24px;">لا توجد كورسات بعد. أضف أول كورس من النموذج بالأعلى (مثل: GIT أو Resp).</td></tr>`;
    return;
  }
  tbody.innerHTML = "";
  allCourses.forEach((course) => {
    const studentsCount = allStudentCourses.filter(
      (sc) => sc.course_id === course.id,
    ).length;
    const pdfsCount = allCoursePdfs.filter(
      (cp) => cp.course_id === course.id,
    ).length;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td style="font-weight: 800; color: var(--primary);">${escapeHtml(course.name)}</td>
      <td style="color: var(--muted);">${escapeHtml(course.description || "—")}</td>
      <td><span class="badge">${studentsCount} طالب</span></td>
      <td><span class="badge badge-success">${pdfsCount} ملف</span></td>
      <td>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button class="btn btn-primary btn-sm edit-course-pdfs-btn" data-id="${course.id}">
            ملفات الكورس
          </button>
          <button class="btn btn-danger btn-sm del-course-btn" data-id="${course.id}" data-name="${escapeHtml(course.name)}">
            حذف
          </button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
  tbody.querySelectorAll(".edit-course-pdfs-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const course = allCourses.find((c) => c.id === btn.dataset.id);
      if (course) openCoursePdfsModal(course);
    });
  });
  tbody.querySelectorAll(".del-course-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (
        !confirm(
          `متأكد من حذف كورس (${btn.dataset.name})؟ لن يتم حذف الطلاب أو الملفات نفسها.`,
        )
      )
        return;
      const { error } = await window.sb
        .from("courses")
        .delete()
        .eq("id", btn.dataset.id);
      if (error) {
        showAlert("فشل حذف الكورس: " + error.message, "error");
      } else {
        showAlert(`تم حذف كورس (${btn.dataset.name}) بنجاح.`);
        await loadCourses();
        renderStudentsTable();
      }
    });
  });
}
// إضافة كورس جديد
document
  .getElementById("addCourseForm")
  .addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("addCourseBtn");
    btn.disabled = true;
    const name = document.getElementById("courseName").value.trim();
    const description = document.getElementById("courseDesc").value.trim();
    const { error } = await window.sb
      .from("courses")
      .insert({ name, description });
    btn.disabled = false;
    if (error) {
      if (error.code === "23505") {
        showAlert("يوجد كورس بنفس الاسم بالفعل.", "error");
      } else {
        showAlert("خطأ في إضافة الكورس: " + error.message, "error");
      }
    } else {
      e.target.reset();
      showAlert(
        `تمت إضافة كورس (${name}) بنجاح. اضغط على «ملفات الكورس» لتحديد ملفاته.`,
      );
      await loadCourses();
      renderStudentsTable();
    }
  });
// ==========================================
// نافذة تحديد ملفات الكورس
// ==========================================
const coursePdfsModal = document.getElementById("coursePdfsModal");
const coursePdfsModalAlert = document.getElementById("coursePdfsModalAlert");
const coursePdfsList = document.getElementById("coursePdfsList");
const saveCoursePdfsBtn = document.getElementById("saveCoursePdfsBtn");
function closeCoursePdfsModal() {
  coursePdfsModal.classList.remove("open");
  coursePdfsModalAlert.className = "alert";
  currentEditingCourseId = null;
}
document
  .getElementById("closeCoursePdfsModalBtn")
  .addEventListener("click", closeCoursePdfsModal);
coursePdfsModal.addEventListener("click", (e) => {
  if (e.target === coursePdfsModal) closeCoursePdfsModal();
});
document
  .getElementById("selectAllCoursePdfsBtn")
  .addEventListener("click", () => {
    coursePdfsList
      .querySelectorAll('input[type="checkbox"]')
      .forEach((cb) => (cb.checked = true));
  });
document
  .getElementById("clearAllCoursePdfsBtn")
  .addEventListener("click", () => {
    coursePdfsList
      .querySelectorAll('input[type="checkbox"]')
      .forEach((cb) => (cb.checked = false));
  });
function openCoursePdfsModal(course) {
  currentEditingCourseId = course.id;
  document.getElementById("coursePdfsModalTitle").textContent =
    `ملفات كورس: ${course.name}`;
  coursePdfsModalAlert.className = "alert";
  const assignedSet = new Set(
    allCoursePdfs
      .filter((cp) => cp.course_id === course.id)
      .map((cp) => cp.pdf_id),
  );
  renderGroupedPdfCheckboxes(coursePdfsList, assignedSet);
  coursePdfsModal.classList.add("open");
}
saveCoursePdfsBtn.addEventListener("click", async () => {
  if (!currentEditingCourseId) return;
  saveCoursePdfsBtn.disabled = true;
  saveCoursePdfsBtn.textContent = "جاري الحفظ...";
  coursePdfsModalAlert.className = "alert";
  try {
    const { error: delErr } = await window.sb
      .from("course_pdfs")
      .delete()
      .eq("course_id", currentEditingCourseId);
    if (delErr) throw new Error(delErr.message);
    const selectedRows = Array.from(
      coursePdfsList.querySelectorAll('input[type="checkbox"]:checked'),
    ).map((cb) => ({
      course_id: currentEditingCourseId,
      pdf_id: cb.value,
    }));
    if (selectedRows.length > 0) {
      const { error: insErr } = await window.sb
        .from("course_pdfs")
        .insert(selectedRows);
      if (insErr) throw new Error(insErr.message);
    }
    closeCoursePdfsModal();
    showAlert(
      "تم تحديث ملفات الكورس بنجاح. التغيير ظهر تلقائياً لجميع طلاب الكورس.",
    );
    await loadCourses();
  } catch (err) {
    coursePdfsModalAlert.className = "alert error";
    coursePdfsModalAlert.textContent = "خطأ أثناء الحفظ: " + err.message;
  } finally {
    saveCoursePdfsBtn.disabled = false;
    saveCoursePdfsBtn.textContent = "حفظ ملفات الكورس";
  }
});
// ==========================================
// 2. جدول الطلاب والاشتراكات والكورسات
// ==========================================
function getSubscriptionBadge(expiresAt) {
  if (!expiresAt) return `<span class="badge">مفتوح</span>`;
  const expDate = new Date(expiresAt);
  const now = new Date();
  const formatted = expDate.toLocaleDateString("en-CA");
  if (expDate < now) {
    return `<span class="badge badge-danger">منتهي (${formatted})</span>`;
  }
  const daysLeft = Math.ceil((expDate - now) / (1000 * 60 * 60 * 24));
  if (daysLeft <= 5) {
    return `<span class="badge" style="background: var(--gold-soft); color: var(--gold); border-color: var(--gold-border);">ينتهي قريباً (${formatted})</span>`;
  }
  return `<span class="badge badge-success">حتى ${formatted}</span>`;
}
function getStudentCourseIds(studentId) {
  return allStudentCourses
    .filter((sc) => sc.student_id === studentId)
    .map((sc) => sc.course_id);
}
function renderStudentsTable() {
  const tbody = document.getElementById("studentsTableBody");
  const query = (document.getElementById("studentSearchInput")?.value || "")
    .trim()
    .toLowerCase();
  const courseFilter =
    document.getElementById("studentCourseFilter")?.value || "all";
  const courseNameMap = new Map(allCourses.map((c) => [c.id, c.name]));
  const filtered = allStudents.filter((stu) => {
    const matchSearch =
      !query ||
      (stu.full_name || "").toLowerCase().includes(query) ||
      (stu.username || "").toLowerCase().includes(query);
    const stuCourseIds = getStudentCourseIds(stu.id);
    let matchCourse = true;
    if (courseFilter === "none") {
      matchCourse = stuCourseIds.length === 0;
    } else if (courseFilter !== "all") {
      matchCourse = stuCourseIds.includes(courseFilter);
    }
    return matchSearch && matchCourse;
  });
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="color: var(--muted); text-align: center; padding: 28px;">لا توجد نتائج مطابقة.</td></tr>`;
    return;
  }
  tbody.innerHTML = "";
  filtered.forEach((stu) => {
    const tr = document.createElement("tr");
    const isLocked = Boolean(stu.locked_device_id);
    const stuCourseNames = getStudentCourseIds(stu.id)
      .map((id) => courseNameMap.get(id))
      .filter(Boolean);
    const coursesHtml =
      stuCourseNames.length > 0
        ? `<div style="display: flex; gap: 4px; flex-wrap: wrap;">${stuCourseNames
            .map((name) => `<span class="badge">${escapeHtml(name)}</span>`)
            .join("")}</div>`
        : `<span style="color: var(--muted); font-size: 0.82rem;">—</span>`;
    tr.innerHTML = `
      <td style="font-weight: 700;">${escapeHtml(stu.full_name)}</td>
      <td><code>${escapeHtml(stu.username)}</code></td>
      <td>${coursesHtml}</td>
      <td>${getSubscriptionBadge(stu.subscription_expires_at)}</td>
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
        <div style="display: flex; gap: 6px; flex-wrap: wrap;">
          <button class="btn btn-primary btn-sm access-btn" data-id="${stu.id}">
            الكورسات والاشتراك
          </button>
          <button class="btn btn-secondary btn-sm reset-btn" data-id="${stu.id}" ${!isLocked ? "disabled" : ""}>
            فك القفل
          </button>
          <button class="btn btn-secondary btn-sm reset-pass-btn" data-id="${stu.id}" data-name="${escapeHtml(stu.full_name)}">
            كلمة المرور
          </button>
          <button class="btn btn-sm ${stu.is_active ? "btn-danger" : "btn-secondary"} toggle-btn"
                  data-id="${stu.id}" data-active="${stu.is_active}">
            ${stu.is_active ? "إيقاف" : "تفعيل"}
          </button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
  tbody.querySelectorAll(".access-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const stu = allStudents.find((s) => s.id === btn.dataset.id);
      if (stu) openAccessModal(stu);
    });
  });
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
        showAlert("تم فك قفل الجهاز بنجاح.");
        loadStudents();
      }
    });
  });
  tbody.querySelectorAll(".reset-pass-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      openResetPassModal(btn.dataset.id, btn.dataset.name);
    });
  });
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
// ==========================================
// نافذة إدارة الاشتراك والكورسات والملفات للطالب
// ==========================================
const accessModal = document.getElementById("accessModal");
const accessModalAlert = document.getElementById("accessModalAlert");
const accessExpiryDate = document.getElementById("accessExpiryDate");
const accessCourseList = document.getElementById("accessCourseList");
const accessCategoryList = document.getElementById("accessCategoryList");
const accessPdfList = document.getElementById("accessPdfList");
const saveAccessBtn = document.getElementById("saveAccessBtn");
function closeAccessModal() {
  accessModal.classList.remove("open");
  accessModalAlert.className = "alert";
  currentEditingStudentId = null;
}
document
  .getElementById("closeAccessModalBtn")
  .addEventListener("click", closeAccessModal);
accessModal.addEventListener("click", (e) => {
  if (e.target === accessModal) closeAccessModal();
});
document.querySelectorAll(".quick-days-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const days = parseInt(btn.dataset.days, 10);
    if (days === 0) {
      accessExpiryDate.value = "";
      return;
    }
    const baseDate = accessExpiryDate.value
      ? new Date(accessExpiryDate.value)
      : new Date();
    if (baseDate < new Date()) baseDate.setTime(Date.now());
    baseDate.setDate(baseDate.getDate() + days);
    accessExpiryDate.value = baseDate.toISOString().split("T")[0];
  });
});
document.getElementById("selectAllCoursesBtn").addEventListener("click", () => {
  accessCourseList
    .querySelectorAll('input[type="checkbox"]')
    .forEach((cb) => (cb.checked = true));
});
document.getElementById("clearAllCoursesBtn").addEventListener("click", () => {
  accessCourseList
    .querySelectorAll('input[type="checkbox"]')
    .forEach((cb) => (cb.checked = false));
});
document.getElementById("selectAllCatsBtn").addEventListener("click", () => {
  accessCategoryList
    .querySelectorAll('input[type="checkbox"]')
    .forEach((cb) => (cb.checked = true));
});
document.getElementById("clearAllCatsBtn").addEventListener("click", () => {
  accessCategoryList
    .querySelectorAll('input[type="checkbox"]')
    .forEach((cb) => (cb.checked = false));
});
document.getElementById("selectAllPdfsBtn").addEventListener("click", () => {
  accessPdfList
    .querySelectorAll('input[type="checkbox"]')
    .forEach((cb) => (cb.checked = true));
});
document.getElementById("clearAllPdfsBtn").addEventListener("click", () => {
  accessPdfList
    .querySelectorAll('input[type="checkbox"]')
    .forEach((cb) => (cb.checked = false));
});
async function openAccessModal(student) {
  currentEditingStudentId = student.id;
  document.getElementById("accessModalTitle").textContent =
    `إدارة صلاحيات: ${student.full_name}`;
  accessModalAlert.className = "alert";
  if (student.subscription_expires_at) {
    accessExpiryDate.value = new Date(student.subscription_expires_at)
      .toISOString()
      .split("T")[0];
  } else {
    accessExpiryDate.value = "";
  }
  accessCourseList.innerHTML = `<span style="color: var(--muted); font-size: 0.85rem;">جاري التحميل...</span>`;
  accessCategoryList.innerHTML = `<span style="color: var(--muted); font-size: 0.85rem;">جاري التحميل...</span>`;
  accessPdfList.innerHTML = `<p style="color: var(--muted); text-align: center; padding: 14px;">جاري تحميل الملفات...</p>`;
  accessModal.classList.add("open");
  const [courseRes, catRes, pdfRes] = await Promise.all([
    window.sb
      .from("student_courses")
      .select("course_id")
      .eq("student_id", student.id),
    window.sb
      .from("student_category_access")
      .select("category")
      .eq("student_id", student.id),
    window.sb
      .from("student_pdf_access")
      .select("pdf_id")
      .eq("student_id", student.id),
  ]);
  if (courseRes.error || catRes.error || pdfRes.error) {
    const errMsg =
      courseRes.error?.message ||
      catRes.error?.message ||
      pdfRes.error?.message;
    accessPdfList.innerHTML = `<p style="color: var(--danger);">تعذر تحميل الصلاحيات: ${escapeHtml(errMsg)}</p>`;
    return;
  }
  const assignedCourses = new Set(
    (courseRes.data || []).map((r) => r.course_id),
  );
  const assignedCats = new Set((catRes.data || []).map((r) => r.category));
  const assignedPdfs = new Set((pdfRes.data || []).map((r) => r.pdf_id));
  // 1. الكورسات
  if (allCourses.length === 0) {
    accessCourseList.innerHTML = `<span style="color: var(--muted); font-size: 0.85rem;">لا توجد كورسات مضافة بعد.</span>`;
  } else {
    accessCourseList.innerHTML = "";
    allCourses.forEach((course) => {
      const pill = document.createElement("label");
      pill.style.cssText =
        "display: inline-flex; align-items: center; gap: 8px; padding: 7px 14px; background: #fff; border: 1.5px solid var(--primary-border); border-radius: 999px; cursor: pointer; margin-bottom: 0; font-size: 0.86rem; font-weight: 700; color: var(--primary);";
      pill.innerHTML = `
        <input type="checkbox" value="${course.id}" ${assignedCourses.has(course.id) ? "checked" : ""} style="width: 16px; height: 16px; accent-color: var(--primary); cursor: pointer;" />
        <span>${escapeHtml(course.name)}</span>
      `;
      accessCourseList.appendChild(pill);
    });
  }
  // 2. التصنيفات الكاملة
  const allCategories = [
    ...new Set([...getUniqueCategories(), ...assignedCats]),
  ];
  if (allCategories.length === 0) {
    accessCategoryList.innerHTML = `<span style="color: var(--muted); font-size: 0.85rem;">لا توجد تصنيفات بعد.</span>`;
  } else {
    accessCategoryList.innerHTML = "";
    allCategories.forEach((cat) => {
      const pill = document.createElement("label");
      pill.style.cssText =
        "display: inline-flex; align-items: center; gap: 8px; padding: 7px 13px; background: #fff; border: 1.5px solid var(--border); border-radius: 999px; cursor: pointer; margin-bottom: 0; font-size: 0.85rem; font-weight: 700;";
      pill.innerHTML = `
        <input type="checkbox" value="${escapeHtml(cat)}" ${assignedCats.has(cat) ? "checked" : ""} style="width: 16px; height: 16px; accent-color: var(--primary); cursor: pointer;" />
        <span>${escapeHtml(cat)}</span>
      `;
      accessCategoryList.appendChild(pill);
    });
  }
  // 3. الملفات الفردية مجمّعة حسب التصنيف
  renderGroupedPdfCheckboxes(accessPdfList, assignedPdfs);
}
saveAccessBtn.addEventListener("click", async () => {
  if (!currentEditingStudentId) return;
  saveAccessBtn.disabled = true;
  saveAccessBtn.textContent = "جاري الحفظ...";
  accessModalAlert.className = "alert";
  try {
    // 1. تاريخ الاشتراك
    const dateVal = accessExpiryDate.value;
    const newExpiry = dateVal ? `${dateVal}T23:59:59Z` : null;
    const { error: profErr } = await window.sb
      .from("profiles")
      .update({ subscription_expires_at: newExpiry })
      .eq("id", currentEditingStudentId);
    if (profErr) throw new Error(profErr.message);
    // 2. الكورسات المشترك فيها
    const { error: delCourseErr } = await window.sb
      .from("student_courses")
      .delete()
      .eq("student_id", currentEditingStudentId);
    if (delCourseErr) throw new Error(delCourseErr.message);
    const selectedCourses = Array.from(
      accessCourseList.querySelectorAll('input[type="checkbox"]:checked'),
    ).map((cb) => ({
      student_id: currentEditingStudentId,
      course_id: cb.value,
    }));
    if (selectedCourses.length > 0) {
      const { error: insCourseErr } = await window.sb
        .from("student_courses")
        .insert(selectedCourses);
      if (insCourseErr) throw new Error(insCourseErr.message);
    }
    // 3. التصنيفات الكاملة
    const { error: delCatErr } = await window.sb
      .from("student_category_access")
      .delete()
      .eq("student_id", currentEditingStudentId);
    if (delCatErr) throw new Error(delCatErr.message);
    const selectedCats = Array.from(
      accessCategoryList.querySelectorAll('input[type="checkbox"]:checked'),
    ).map((cb) => ({
      student_id: currentEditingStudentId,
      category: cb.value,
    }));
    if (selectedCats.length > 0) {
      const { error: insCatErr } = await window.sb
        .from("student_category_access")
        .insert(selectedCats);
      if (insCatErr) throw new Error(insCatErr.message);
    }
    // 4. الملفات الفردية
    const { error: delPdfErr } = await window.sb
      .from("student_pdf_access")
      .delete()
      .eq("student_id", currentEditingStudentId);
    if (delPdfErr) throw new Error(delPdfErr.message);
    const selectedPdfs = Array.from(
      accessPdfList.querySelectorAll('input[type="checkbox"]:checked'),
    ).map((cb) => ({
      student_id: currentEditingStudentId,
      pdf_id: cb.value,
    }));
    if (selectedPdfs.length > 0) {
      const { error: insPdfErr } = await window.sb
        .from("student_pdf_access")
        .insert(selectedPdfs);
      if (insPdfErr) throw new Error(insPdfErr.message);
    }
    closeAccessModal();
    showAlert("تم حفظ الاشتراك والكورسات والصلاحيات بنجاح.");
    await loadCourses();
    await loadStudents();
  } catch (err) {
    accessModalAlert.className = "alert error";
    accessModalAlert.textContent = "خطأ أثناء الحفظ: " + err.message;
  } finally {
    saveAccessBtn.disabled = false;
    saveAccessBtn.textContent = "حفظ التغييرات";
  }
});
// ==========================================
// نافذة إعادة تعيين كلمة المرور للطالب
// ==========================================
const resetPassModal = document.getElementById("resetPassModal");
const resetPassAlert = document.getElementById("resetPassAlert");
const resetPassForm = document.getElementById("resetPassForm");
const confirmResetPassBtn = document.getElementById("confirmResetPassBtn");
function openResetPassModal(studentId, studentName) {
  currentResetPassStudent = { id: studentId, name: studentName };
  document.getElementById("resetPassModalTitle").textContent =
    `تغيير كلمة مرور: ${studentName}`;
  resetPassForm.reset();
  resetPassAlert.className = "alert";
  resetPassModal.classList.add("open");
}
function closeResetPassModal() {
  resetPassModal.classList.remove("open");
  currentResetPassStudent = null;
}
document
  .getElementById("closeResetPassModalBtn")
  .addEventListener("click", closeResetPassModal);
resetPassModal.addEventListener("click", (e) => {
  if (e.target === resetPassModal) closeResetPassModal();
});
resetPassForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentResetPassStudent) return;
  const newPassword = document
    .getElementById("adminNewPasswordInput")
    .value.trim();
  if (newPassword.length < 6) {
    resetPassAlert.className = "alert error";
    resetPassAlert.textContent = "كلمة المرور يجب أن تكون 6 أحرف على الأقل.";
    return;
  }
  confirmResetPassBtn.disabled = true;
  confirmResetPassBtn.textContent = "جاري التحديث...";
  const { error: rpcErr } = await window.sb.rpc(
    "admin_reset_student_password",
    {
      p_student_id: currentResetPassStudent.id,
      p_new_password: newPassword,
    },
  );
  confirmResetPassBtn.disabled = false;
  confirmResetPassBtn.textContent = "تحديث كلمة المرور";
  if (rpcErr) {
    resetPassAlert.className = "alert error";
    resetPassAlert.textContent = "فشل التحديث: " + rpcErr.message;
  } else {
    const name = currentResetPassStudent.name;
    closeResetPassModal();
    showAlert(`تم تغيير كلمة المرور للطالب (${name}) بنجاح.`);
  }
});
// ==========================================
// 3. تحميل الطلاب وتحديث الإحصائيات
// ==========================================
async function loadStudents() {
  const tbody = document.getElementById("studentsTableBody");
  const [stuRes, scRes] = await Promise.all([
    window.sb
      .from("profiles")
      .select(
        "id, username, full_name, locked_device_id, device_info, is_active, subscription_expires_at",
      )
      .eq("role", "student")
      .order("created_at", { ascending: false }),
    window.sb.from("student_courses").select("course_id, student_id"),
  ]);
  if (stuRes.error) {
    tbody.innerHTML = `<tr><td colspan="7" style="color: var(--danger);">خطأ في تحميل الطلاب: ${escapeHtml(stuRes.error.message)}</td></tr>`;
    return;
  }
  allStudents = stuRes.data || [];
  if (!scRes.error) {
    allStudentCourses = scRes.data || [];
  }
  const now = new Date();
  document.getElementById("statTotalStudents").textContent = allStudents.length;
  document.getElementById("statActiveStudents").textContent =
    allStudents.filter(
      (s) =>
        s.is_active &&
        (!s.subscription_expires_at ||
          new Date(s.subscription_expires_at) > now),
    ).length;
  document.getElementById("statLockedDevices").textContent = allStudents.filter(
    (s) => Boolean(s.locked_device_id),
  ).length;
  renderStudentsTable();
}
// إضافة طالب جديد (مع الكورس أو الصلاحية الأولية)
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
    const daysVal = document.getElementById("stuDays").value.trim();
    const initialAccess = document.getElementById("stuInitialAccess").value;
    try {
      if (!/^[a-z0-9._-]+$/.test(username)) {
        throw new Error(
          "اسم المستخدم يجب أن يكون بحروف إنجليزية وأرقام فقط بدون مسافات.",
        );
      }
      const email = `${username}@${window.APP_CONFIG.EMAIL_DOMAIN}`;
      const { data: authData, error: signUpErr } =
        await signupClient.auth.signUp({
          email,
          password,
        });
      if (signUpErr || !authData?.user) {
        throw new Error(signUpErr?.message || "تعذر إنشاء الحساب في Auth");
      }
      let expiresAt = null;
      if (daysVal && parseInt(daysVal, 10) > 0) {
        const d = new Date();
        d.setDate(d.getDate() + parseInt(daysVal, 10));
        expiresAt = d.toISOString();
      }
      const newStudentId = authData.user.id;
      const { error: profErr } = await window.sb.from("profiles").insert({
        id: newStudentId,
        username,
        full_name: fullName,
        role: "student",
        subscription_expires_at: expiresAt,
      });
      if (profErr) throw new Error(profErr.message);
      // تطبيق الكورس أو الصلاحية الأولية
      if (initialAccess.startsWith("course:")) {
        const chosenCourseId = initialAccess.slice(7);
        await window.sb.from("student_courses").insert({
          student_id: newStudentId,
          course_id: chosenCourseId,
        });
      } else if (initialAccess === "all_categories") {
        const cats = getUniqueCategories().map((category) => ({
          student_id: newStudentId,
          category,
        }));
        if (cats.length > 0) {
          await window.sb.from("student_category_access").insert(cats);
        }
      } else if (initialAccess === "all_pdfs") {
        const pdfRows = allPdfs.map((p) => ({
          student_id: newStudentId,
          pdf_id: p.id,
        }));
        if (pdfRows.length > 0) {
          await window.sb.from("student_pdf_access").insert(pdfRows);
        }
      } else if (initialAccess.startsWith("cat:")) {
        const chosenCat = initialAccess.slice(4);
        await window.sb.from("student_category_access").insert({
          student_id: newStudentId,
          category: chosenCat,
        });
      }
      e.target.reset();
      showAlert(`تم إنشاء حساب (${username}) وتفعيل صلاحياته بنجاح.`);
      await loadCourses();
      await loadStudents();
    } catch (err) {
      showAlert("خطأ: " + err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });
// ==========================================
// 4. تحميل وإدارة ملفات الـ PDF
// ==========================================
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
  allPdfs = data || [];
  document.getElementById("statTotalPdfs").textContent = allPdfs.length;
  refreshDynamicControls();
  if (allPdfs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="color: var(--muted); text-align: center; padding: 28px;">لا توجد ملفات مضافة بعد.</td></tr>`;
    return;
  }
  tbody.innerHTML = "";
  allPdfs.forEach((pdf) => {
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
        <div style="display: flex; gap: 6px; flex-wrap: wrap;">
          <button class="btn btn-secondary btn-sm grant-all-btn" data-id="${pdf.id}" data-title="${escapeHtml(pdf.title)}">
            توزيع للنشطين
          </button>
          <a href="viewer.html?id=${encodeURIComponent(pdf.id)}" class="btn btn-secondary btn-sm">معاينة</a>
          <button class="btn btn-danger btn-sm del-pdf-btn" data-id="${pdf.id}">حذف</button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
  tbody.querySelectorAll(".grant-all-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const { data: count, error: rpcErr } = await window.sb.rpc(
        "grant_pdf_to_all_active_students",
        { p_pdf_id: btn.dataset.id },
      );
      btn.disabled = false;
      if (rpcErr) {
        showAlert("فشل التوزيع: " + rpcErr.message, "error");
      } else {
        showAlert(
          `تم إتاحة الملف (${btn.dataset.title}) لعدد ${count} طالب جديد بنجاح.`,
        );
      }
    });
  });
  tbody.querySelectorAll(".del-pdf-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("متأكد من حذف الملف نهائياً من المكتبة ومن التخزين؟"))
        return;
      const pdfObj = allPdfs.find((p) => p.id === btn.dataset.id);
      const { error: delErr } = await window.sb
        .from("pdfs")
        .delete()
        .eq("id", btn.dataset.id);
      if (delErr) {
        showAlert("فشل الحذف: " + delErr.message, "error");
      } else {
        // حذف الملف الفعلي من Supabase Storage لتوفير المساحة
        if (pdfObj?.r2_file_key) {
          await window.sb.storage.from("pdfs").remove([pdfObj.r2_file_key]);
        }
        showAlert("تم حذف الملف من المكتبة ومن التخزين بنجاح.");
        await loadPdfs();
        await loadCourses();
      }
    });
  });
}
// تعبئة عنوان الملف تلقائياً من اسم الملف المختار لو خانة العنوان فاضية
document.getElementById("pdfFileInput").addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  const titleInput = document.getElementById("pdfTitle");
  if (file && !titleInput.value.trim()) {
    titleInput.value = file.name.replace(/\.pdf$/i, "");
  }
});
// إضافة ورفع ملف PDF جديد مباشرة إلى Supabase Storage (مع ربطه بالكورسات المختارة)
document.getElementById("addPdfForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("addPdfBtn");
  const originalBtnHtml = btn.innerHTML;
  const title = document.getElementById("pdfTitle").value.trim();
  const category = document.getElementById("pdfCategory").value.trim() || "عام";
  const description = document.getElementById("pdfDesc").value.trim();
  const grantAll = document.getElementById("pdfGrantAllActive").checked;
  const fileInput = document.getElementById("pdfFileInput");
  const file = fileInput.files?.[0];
  if (!file) {
    showAlert("يرجى اختيار ملف PDF أولاً.", "error");
    return;
  }
  if (
    file.type !== "application/pdf" &&
    !file.name.toLowerCase().endsWith(".pdf")
  ) {
    showAlert("الملف المختار يجب أن يكون بصيغة PDF فقط.", "error");
    return;
  }
  if (file.size > 50 * 1024 * 1024) {
    showAlert(
      "حجم الملف أكبر من 50 ميجابايت (الحد الأقصى للباقة المجانية).",
      "error",
    );
    return;
  }
  const selectedCourseIds = Array.from(
    document.querySelectorAll(".new-pdf-course-cb:checked"),
  ).map((cb) => cb.value);
  btn.disabled = true;
  btn.textContent = "جاري رفع الملف...";
  // تجهيز اسم ملف آمن بالإنجليزية عشان Supabase Storage لا يرفض الحروف العربية أو المسافات
  const cleanBaseName =
    file.name
      .replace(/\.pdf$/i, "")
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .replace(/_+/g, "_")
      .slice(0, 40) || "document";
  const storageKey = `${Date.now()}_${cleanBaseName}.pdf`;
  try {
    // 1. رفع الملف إلى Supabase Storage
    const { error: uploadErr } = await window.sb.storage
      .from("pdfs")
      .upload(storageKey, file, {
        contentType: "application/pdf",
        upsert: false,
      });
    if (uploadErr) {
      throw new Error("فشل رفع الملف للتخزين: " + uploadErr.message);
    }
    btn.textContent = "جاري حفظ البيانات...";
    // 2. تسجيل بيانات الملف في جدول pdfs
    const { data: insertedPdf, error: dbErr } = await window.sb
      .from("pdfs")
      .insert({
        title,
        category,
        r2_file_key: storageKey,
        description,
        is_published: true,
      })
      .select("id")
      .single();
    if (dbErr) {
      // لو فشل الحفظ في الجدول، امسح الملف من التخزين عشان ما يفضلش معلق
      await window.sb.storage.from("pdfs").remove([storageKey]);
      throw new Error("فشل حفظ بيانات الملف: " + dbErr.message);
    }
    let extraMsg = "";
    if (insertedPdf?.id) {
      if (selectedCourseIds.length > 0) {
        const courseRows = selectedCourseIds.map((courseId) => ({
          course_id: courseId,
          pdf_id: insertedPdf.id,
        }));
        const { error: cpErr } = await window.sb
          .from("course_pdfs")
          .insert(courseRows);
        if (!cpErr) {
          extraMsg += ` وتم ربطه بـ ${selectedCourseIds.length} كورس.`;
        }
      }
      if (grantAll) {
        const { data: count, error: rpcErr } = await window.sb.rpc(
          "grant_pdf_to_all_active_students",
          { p_pdf_id: insertedPdf.id },
        );
        if (!rpcErr) {
          extraMsg += ` وتم توزيعه على ${count} طالب نشط.`;
        }
      }
    }
    e.target.reset();
    showAlert(`تم رفع وإضافة الملف للمكتبة بنجاح.${extraMsg}`);
    await loadPdfs();
    await loadCourses();
  } catch (err) {
    showAlert(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalBtnHtml;
  }
});
// ==========================================
// 5. سجل المشاهدات والنشاط (Access Logs)
// ==========================================
let allAccessLogs = [];
function renderAccessLogsTable() {
  const tbody = document.getElementById("accessLogsTableBody");
  if (!tbody) return;
  const query = (document.getElementById("logSearchInput")?.value || "")
    .trim()
    .toLowerCase();
  const filtered = allAccessLogs.filter((log) => {
    if (!query) return true;
    const stuName = (log.profiles?.full_name || "").toLowerCase();
    const stuUser = (log.profiles?.username || "").toLowerCase();
    const pdfTitle = (log.pdfs?.title || "").toLowerCase();
    const pdfCat = (log.pdfs?.category || "").toLowerCase();
    return (
      stuName.includes(query) ||
      stuUser.includes(query) ||
      pdfTitle.includes(query) ||
      pdfCat.includes(query)
    );
  });
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="color: var(--muted); text-align: center; padding: 24px;">لا توجد مشاهدات مسجلة حتى الآن.</td></tr>`;
    return;
  }
  tbody.innerHTML = "";
  filtered.forEach((log) => {
    const dt = new Date(log.accessed_at);
    const formattedTime = dt.toLocaleString("ar-EG", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td style="font-weight: 700;">${escapeHtml(log.profiles?.full_name || "طالب محذوف")}</td>
      <td><code>${escapeHtml(log.profiles?.username || "—")}</code></td>
      <td style="font-weight: 600;">${escapeHtml(log.pdfs?.title || "ملف محذوف")}</td>
      <td><span class="badge">${escapeHtml(log.pdfs?.category || "عام")}</span></td>
      <td style="color: var(--muted); font-size: 0.85rem;">${escapeHtml(formattedTime)}</td>
    `;
    tbody.appendChild(tr);
  });
}
async function loadAccessLogs() {
  const tbody = document.getElementById("accessLogsTableBody");
  if (!tbody) return;
  const { data, error } = await window.sb
    .from("pdf_access_logs")
    .select(
      "id, accessed_at, student_id, pdf_id, profiles(full_name, username), pdfs(title, category)",
    )
    .order("accessed_at", { ascending: false })
    .limit(150);
  if (error) {
    tbody.innerHTML = `<tr><td colspan="5" style="color: var(--danger);">تعذر تحميل السجل: ${escapeHtml(error.message)}</td></tr>`;
    return;
  }
  allAccessLogs = data || [];
  // حساب إحصائيات آخر 24 ساعة واكتشاف النشاط غير الطبيعي
  const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
  let views24h = 0;
  const pdfCounts = new Map();
  const student24hCounts = new Map();
  allAccessLogs.forEach((log) => {
    const title = log.pdfs?.title || "ملف";
    pdfCounts.set(title, (pdfCounts.get(title) || 0) + 1);
    if (new Date(log.accessed_at).getTime() >= oneDayAgo) {
      views24h += 1;
      const key = `${log.profiles?.full_name || "طالب"} (${log.profiles?.username || "-"})`;
      student24hCounts.set(key, (student24hCounts.get(key) || 0) + 1);
    }
  });
  document.getElementById("logsCount24h").textContent = views24h;
  // أكثر ملف مشاهدة
  let topPdfName = "—";
  let topPdfMax = 0;
  pdfCounts.forEach((count, title) => {
    if (count > topPdfMax) {
      topPdfMax = count;
      topPdfName = `${title} (${count})`;
    }
  });
  document.getElementById("logsTopPdf").textContent = topPdfName;
  // تنبيه لو طالب فتح الملفات 20 مرة أو أكثر خلال 24 ساعة
  const alertBadge = document.getElementById("logsAlertBadge");
  const suspicious = [];
  student24hCounts.forEach((count, label) => {
    if (count >= 20) suspicious.push(`${label}: ${count} فتحة`);
  });
  if (suspicious.length > 0) {
    alertBadge.style.display = "inline-flex";
    alertBadge.textContent = `تنبيه نشاط مرتفع (24س): ${suspicious.join(" | ")}`;
  } else {
    alertBadge.style.display = "none";
  }
  renderAccessLogsTable();
}
document
  .getElementById("refreshLogsBtn")
  ?.addEventListener("click", loadAccessLogs);
document
  .getElementById("logSearchInput")
  ?.addEventListener("input", renderAccessLogsTable);
document
  .getElementById("pruneOldLogsBtn")
  ?.addEventListener("click", async () => {
    if (!confirm("هل تريد حذف جميع السجلات الأقدم من 30 يوماً؟")) return;
    const cutoff = new Date(
      Date.now() - 30 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const { error } = await window.sb
      .from("pdf_access_logs")
      .delete()
      .lt("accessed_at", cutoff);
    if (error) {
      showAlert("تعذر تنظيف السجلات القديمة: " + error.message, "error");
    } else {
      showAlert("تم حذف السجلات الأقدم من 30 يوماً بنجاح.");
      loadAccessLogs();
    }
  });
// الأحداث والتشغيل
document
  .getElementById("logoutBtn")
  .addEventListener("click", () => window.AuthHelper.logout());
document
  .getElementById("refreshStudentsBtn")
  .addEventListener("click", async () => {
    await loadCourses();
    await loadStudents();
  });
document
  .getElementById("studentSearchInput")
  .addEventListener("input", renderStudentsTable);
document
  .getElementById("studentCourseFilter")
  .addEventListener("change", renderStudentsTable);
(async () => {
  const auth = await window.AuthHelper.requireAuth({ adminOnly: true });
  if (!auth) return;
  await loadPdfs();
  await loadCourses();
  await loadStudents();
  await loadAccessLogs();
})();
