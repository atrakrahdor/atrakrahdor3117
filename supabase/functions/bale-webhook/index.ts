// Secure Bale webhook for Atrak.
// The webhook fails closed unless a high-entropy shared secret is configured.
// The secret is accepted as a header (preferred) or as the existing query parameter
// for compatibility with Bale webhook URLs configured before this hardening.

const MAX_BODY_BYTES = 16 * 1024;

function getServiceKey() {
  const direct = Deno.env.get("SUPABASE_SECRET_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (direct) return direct;
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS") || "";
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed === "string") return parsed;
      if (parsed && typeof parsed === "object") {
        return String(parsed.service_role || parsed.default || Object.values(parsed)[0] || "");
      }
    } catch { /* use no key rather than guessing */ }
  }
  return "";
}

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function constantTimeEqual(left, right) {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function readJsonBody(req) {
  const contentType = (req.headers.get("content-type") || "").toLowerCase();
  if (contentType && !contentType.includes("application/json")) return null;

  const declaredLength = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) return null;

  const reader = req.body && req.body.getReader ? req.body.getReader() : null;
  if (!reader) return null;
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      if (!part.value) continue;
      total += part.value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(part.value);
    }
  } catch {
    return null;
  } finally {
    try { reader.releaseLock(); } catch { /* already released */ }
  }

  if (!total) return null;
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  if (req.method !== "POST") return json(405, { ok: false, error: "Method not allowed" });

  const expectedSecret = String(Deno.env.get("BALE_WEBHOOK_SECRET") || "").trim();
  if (new TextEncoder().encode(expectedSecret).length < 32) {
    console.error("Bale webhook disabled: BALE_WEBHOOK_SECRET is missing or too short.");
    return json(503, { ok: false, error: "Webhook authentication is not configured." });
  }

  const url = new URL(req.url);
  const providedSecret = String(
    req.headers.get("x-bale-webhook-secret") || url.searchParams.get("secret") || ""
  );
  if (!constantTimeEqual(providedSecret, expectedSecret)) {
    return json(401, { ok: false, error: "Unauthorized" });
  }

  const update = await readJsonBody(req);
  if (!update) return json(400, { ok: false, error: "Invalid or oversized JSON body." });

  const message = update.message;
  const replyTo = message && message.reply_to_message;
  const messageText = typeof (message && message.text) === "string" ? message.text.trim() : "";
  const originalText = typeof (replyTo && replyTo.text) === "string" ? replyTo.text : "";

  if (!messageText || messageText.length > 2000 || !originalText) {
    return json(200, { ok: true, ignored: true });
  }

  // Only accept replies to messages created by the Atrak chat relay.
  const match = originalText.match(/^پیام جدید از سایت\s+\(([A-Za-z0-9_-]{1,80})\):/);
  if (!match) return json(200, { ok: true, ignored: true });
  const sessionId = match[1];

  const supabaseUrl = String(Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, "");
  const serviceKey = getServiceKey();
  if (!supabaseUrl || !serviceKey) {
    console.error("Bale webhook is missing Supabase server configuration.");
    return json(503, { ok: false, error: "Webhook storage is unavailable." });
  }

  const headers = {
    apikey: serviceKey,
    "Content-Type": "application/json",
    Prefer: "return=minimal",
  };
  if (!serviceKey.startsWith("sb_secret_")) headers.Authorization = "Bearer " + serviceKey;

  try {
    const response = await fetch(supabaseUrl + "/rest/v1/site_comments", {
      method: "POST",
      headers,
      body: JSON.stringify([{
        page_key: "live_chat_reply",
        commenter_name: sessionId,
        content: messageText,
        status: "approved",
      }]),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      console.error("Bale webhook comment insert failed. HTTP status:", response.status);
      return json(503, { ok: false, error: "Reply could not be stored." });
    }
    return json(200, { ok: true });
  } catch (error) {
    console.error("Bale webhook storage request failed:", error instanceof Error ? error.message : "unknown");
    return json(503, { ok: false, error: "Reply could not be stored." });
  }
});
