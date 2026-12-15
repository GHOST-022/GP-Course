window.APP_CONFIG = {
  SUPABASE_URL: "https://fqoznkhiirtxicfnaekp.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_s8dBqWmCZMlS1gCogu5ipg_1D2GFbuD",
  WORKER_URL: "https://YOUR_WORKER_NAME.YOUR_SUBDOMAIN.workers.dev",
  EMAIL_DOMAIN: "gp.com",
};
window.sb = window.supabase.createClient(
  window.APP_CONFIG.SUPABASE_URL,
  window.APP_CONFIG.SUPABASE_ANON_KEY
);