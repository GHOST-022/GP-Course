// ==========================================
// إعدادات المشروع (عدّل القيم دي ببياناتك)
// ==========================================
window.APP_CONFIG = {
  SUPABASE_URL: "https://fqoznkhiirtxicfnaekp.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_s8dBqWmCZMlS1gCogu5ipg_1D2GFbuD",
  WORKER_URL: "https://YOUR_WORKER_NAME.YOUR_SUBDOMAIN.workers.dev",
  // الدومين الوهمي لتحويل الـ username لإيميل داخلي في Supabase Auth
  EMAIL_DOMAIN: "gp.com",
};

// تهيئة عميل Supabase (يتطلب تحميل مكتبة supabase-js من الـ CDN في صفحات HTML)
window.sb = window.supabase.createClient(
  window.APP_CONFIG.SUPABASE_URL,
  window.APP_CONFIG.SUPABASE_ANON_KEY
);