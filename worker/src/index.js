/* ================================================
   API de licencias - Cloudflare Worker + D1
   Reemplaza las Edge Functions de Supabase (activate / validate)
   manteniendo exactamente el mismo formato de respuesta.

   Rutas:
     POST /activate   { code, device_id }          -> { session_token } | { error }
     POST /validate   { session_token, device_id } -> { valid: true } | { valid: false, error }
   (También acepta /functions/v1/activate y /functions/v1/validate)
   =============================================== */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

function now() {
  return new Date().toISOString();
}

function newToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

// Una licencia está bloqueada si su status no es 'active' (p. ej. 'revoked')
function isBlocked(lic) {
  return String(lic.status || "active").toLowerCase() !== "active";
}

async function activate(env, body) {
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const device_id = typeof body.device_id === "string" ? body.device_id.trim() : "";
  if (!code || !device_id) return json({ error: "invalid_code" });

  const lic = await env.DB.prepare("SELECT rowid AS rid, * FROM licenses WHERE code = ? LIMIT 1")
    .bind(code)
    .first();

  if (!lic) return json({ error: "invalid_code" });
  if (isBlocked(lic)) return json({ error: "revoked" });

  // Ya activada en otro dispositivo
  if (lic.device_id && lic.device_id !== device_id) {
    return json({ error: "device_mismatch" });
  }

  // Mismo dispositivo reactivando: devuelve su token actual
  if (lic.device_id === device_id && lic.session_token) {
    await env.DB.prepare("UPDATE licenses SET last_opened = ? WHERE rowid = ?")
      .bind(now(), lic.rid)
      .run();
    return json({ session_token: lic.session_token });
  }

  // Primera activación: vincula el dispositivo y genera token.
  // La condición sobre device_id evita que dos dispositivos activen
  // el mismo código al mismo tiempo.
  const token = newToken();
  const ts = now();
  const res = await env.DB.prepare(
    `UPDATE licenses
        SET device_id = ?, session_token = ?, is_activated = 1,
            activated_at = COALESCE(activated_at, ?), last_opened = ?
      WHERE rowid = ? AND lower(status) = 'active' AND (device_id IS NULL OR device_id = ?)`
  )
    .bind(device_id, token, ts, ts, lic.rid, device_id)
    .run();

  if (!res.meta || res.meta.changes !== 1) {
    return json({ error: "device_mismatch" });
  }
  return json({ session_token: token });
}

async function validate(env, body) {
  const session_token = typeof body.session_token === "string" ? body.session_token : "";
  const device_id = typeof body.device_id === "string" ? body.device_id : "";
  if (!session_token) return json({ valid: false, error: "no_token" });

  const lic = await env.DB.prepare("SELECT rowid AS rid, * FROM licenses WHERE session_token = ? LIMIT 1")
    .bind(session_token)
    .first();

  if (!lic) return json({ valid: false, error: "not_found" });
  if (isBlocked(lic)) return json({ valid: false, error: "revoked" });
  if (lic.device_id && device_id && lic.device_id !== device_id) {
    return json({ valid: false, error: "device_mismatch" });
  }

  await env.DB.prepare("UPDATE licenses SET last_opened = ? WHERE rowid = ?")
    .bind(now(), lic.rid)
    .run();

  return json({ valid: true });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const path = new URL(request.url).pathname.replace(/^\/functions\/v1/, "").replace(/\/+$/, "");

    if (request.method === "GET" && (path === "" || path === "/health")) {
      return json({ ok: true });
    }
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

    try {
      const body = await readBody(request);
      if (path === "/activate") return await activate(env, body);
      if (path === "/validate") return await validate(env, body);
      return json({ error: "not_found" }, 404);
    } catch (err) {
      console.error(err);
      return json({ error: "server_error" }, 500);
    }
  },
};
