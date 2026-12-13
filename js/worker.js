export default {
  async fetch(request, env) {
    const allowedOrigin = env.ALLOWED_ORIGIN || "*";

    // إعدادات الـ CORS
    const corsHeaders = {
      "Access-Control-Allow-Origin": allowedOrigin,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, X-Device-Id, Content-Type",
      "Access-Control-Expose-Headers": "X-Watermark-Text, X-PDF-Title",
    };

    // الرد على طلبات Preflight من المتصفح
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== "GET") {
      return jsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
    }

    // 1. استخراج البيانات المطلوبة من الطلب
    const url = new URL(request.url);
    const pdfId = url.searchParams.get("pdf_id");
    const authHeader = request.headers.get("Authorization");
    const deviceId = request.headers.get("X-Device-Id");

    if (!pdfId || !authHeader || !deviceId) {
      return jsonResponse({ error: "Missing required parameters or headers" }, 400, corsHeaders);
    }

    try {
      // 2. التحقق من التوكن + الجهاز + صلاحية الملف عبر Supabase RPC
      const rpcResponse = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/verify_pdf_access`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": env.SUPABASE_ANON_KEY,
          "Authorization": authHeader,
        },
        body: JSON.stringify({
          p_device_id: deviceId,
          p_pdf_id: pdfId,
        }),
      });

      if (!rpcResponse.ok) {
        return jsonResponse({ error: "Authentication failed" }, 401, corsHeaders);
      }

      const accessData = await rpcResponse.json();

      if (!accessData || accessData.allowed !== true) {
        return jsonResponse(
          { error: accessData?.reason || "Access denied" },
          403,
          corsHeaders
        );
      }

      // 3. سحب الملف من Cloudflare R2
      const object = await env.PDF_BUCKET.get(accessData.r2_file_key);

      if (!object) {
        return jsonResponse({ error: "File not found in storage" }, 404, corsHeaders);
      }

      // 4. إرسال الملف للمتصفح مع منع التخزين المؤقت (No-Cache)
      const responseHeaders = new Headers(corsHeaders);
      responseHeaders.set("Content-Type", "application/pdf");
      responseHeaders.set("Content-Disposition", "inline");
      responseHeaders.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
      responseHeaders.set("Pragma", "no-cache");
      // ترميز النص العربي في الـ Headers عشان ما يحصلش خطأ
      responseHeaders.set("X-Watermark-Text", encodeURIComponent(accessData.watermark || ""));
      responseHeaders.set("X-PDF-Title", encodeURIComponent(accessData.title || ""));

      return new Response(object.body, {
        status: 200,
        headers: responseHeaders,
      });
    } catch (err) {
      return jsonResponse({ error: "Internal server error" }, 500, corsHeaders);
    }
  },
};

function jsonResponse(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
  });
}