import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://atrakrahdor.github.io",
  "https://atrak-rahedor.ir",
  "https://www.atrak-rahedor.ir",
  "http://127.0.0.1:8765",
  "http://localhost:8765",
]);

type PaymentVerification = {
  paid: boolean;
  providerReference?: string;
  amountIrr?: number;
  receipt?: Record<string, unknown>;
};

type PaymentProviderAdapter = {
  name: string;
  checkoutHosts: string[];
  createCheckout(input: {
    orderId: string;
    amountIrr: number;
    currencyCode: "IRR";
    callbackUrl: string;
    returnUrl: string;
  }): Promise<{ authority: string; checkoutUrl: string }>;
  verifyPayment(input: {
    orderId: string;
    authority: string;
    expectedAmountIrr: number;
  }): Promise<PaymentVerification>;
};

// Intentionally returns null until the owner selects a gateway and its official
// API contract is implemented. No payment can be initiated by an unconfigured adapter.
function getPaymentProviderAdapter(): PaymentProviderAdapter | null {
  return null;
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function parseKeyList(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    if (typeof value === "string") return [value];
    if (value && typeof value === "object") {
      return Object.values(value).filter((entry): entry is string =>
        typeof entry === "string" && entry.length > 0
      );
    }
  } catch {
    return [];
  }
  return [];
}

function getSecretKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (legacy) return legacy;
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS") || "";
  if (!raw) return "";
  try {
    const value = JSON.parse(raw);
    if (typeof value === "string") return value;
    if (value && typeof value === "object" &&
        typeof (value as Record<string, unknown>).default === "string") {
      return String((value as Record<string, unknown>).default);
    }
  } catch {
    return "";
  }
  return "";
}

function hasValidApiKey(req: Request): boolean {
  const supplied = req.headers.get("apikey") || "";
  const allowed = [
    Deno.env.get("SUPABASE_ANON_KEY") || "",
    ...parseKeyList(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")),
  ].filter(Boolean);
  return !!supplied && allowed.includes(supplied);
}

function getBearer(req: Request): string {
  const match = (req.headers.get("authorization") || "").match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

async function readBody(req: Request, maxBytes: number): Promise<any | null> {
  const reader = req.body?.getReader();
  if (!reader) return {};
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      if (!part.value) continue;
      size += part.value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isVerifiedProviderPayment(
  verification: PaymentVerification,
  expectedAmountIrr: number,
): boolean {
  return verification.paid === true &&
    typeof verification.providerReference === "string" &&
    verification.providerReference.trim().length >= 1 &&
    verification.providerReference.length <= 180 &&
    Number.isSafeInteger(verification.amountIrr) &&
    Number(verification.amountIrr) === expectedAmountIrr;
}

function callbackUrl(): string {
  const base = (Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, "");
  return base ? base + "/functions/v1/external-payment-webhook" : "";
}

function frontendReturnUrl(orderId: string, requestedOrigin: string): string {
  const allowed = new Map<string, string>([
    ["https://atrakrahdor.github.io", "/atrakrahdor3117/"],
    ["https://atrak-rahedor.ir", "/"],
    ["https://www.atrak-rahedor.ir", "/"],
  ]);
  const fallbackOrigin = "https://atrakrahdor.github.io";
  const origin = allowed.has(requestedOrigin) ? requestedOrigin : fallbackOrigin;
  const url = new URL(allowed.get(origin) || "/atrakrahdor3117/", origin);
  url.searchParams.set("payment_return", "1");
  url.searchParams.set("payment_order", orderId);
  return url.toString();
}

async function recordAttempt(
  admin: any,
  orderId: string | null,
  provider: string,
  action: string,
  outcome: "started" | "succeeded" | "failed" | "duplicate" | "rejected",
  errorCode: string | null = null,
  httpStatus: number | null = null,
) {
  try {
    await admin.rpc("atrak_record_external_payment_attempt", {
      p_order_id: orderId,
      p_provider: provider,
      p_action: action,
      p_outcome: outcome,
      p_http_status: httpStatus,
      p_error_code: errorCode,
    });
  } catch {
    // Logging must never turn an otherwise safe payment response into an unsafe one.
  }
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") {
    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return new Response(null, { status: 403, headers: corsHeaders(req) });
    }
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }
  if (req.method !== "POST") {
    return json(req, { ok: false, code: "method_not_allowed" }, 405);
  }
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return json(req, { ok: false, code: "origin_not_allowed" }, 403);
  }
  if (!hasValidApiKey(req)) {
    return json(req, { ok: false, code: "invalid_api_key" }, 401);
  }

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(contentLength) && contentLength > 12_288) {
    return json(req, { ok: false, code: "body_too_large" }, 413);
  }
  const body = await readBody(req, 12_288);
  if (body === null) return json(req, { ok: false, code: "body_too_large" }, 413);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json(req, { ok: false, code: "invalid_body" }, 400);
  }

  const token = getBearer(req);
  if (!token) return json(req, { ok: false, code: "missing_session" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = getSecretKey();
  if (!supabaseUrl || !serviceKey) {
    return json(req, { ok: false, code: "server_configuration" }, 500);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    const user = authData?.user;
    if (authError || !user?.id) return json(req, { ok: false, code: "invalid_session" }, 401);
    if (!user.email_confirmed_at && !user.confirmed_at) {
      return json(req, { ok: false, code: "email_not_confirmed" }, 403);
    }

    const action = String(body.action || "");
    const providerName = (Deno.env.get("ATRAK_PAYMENT_PROVIDER") || "").trim().toLowerCase();
    const enabled = Deno.env.get("ATRAK_PAYMENT_ENABLED") === "true";
    const adapter = getPaymentProviderAdapter();

    if (action === "catalog" || action === "readiness") {
      const { data: plansData, error: plansError } = await admin.rpc("atrak_list_external_payment_plans");
      if (plansError) throw plansError;
      const plans = Array.isArray(plansData) ? plansData : [];
      const providerReady = enabled && !!providerName && !!adapter && adapter.name === providerName;
      const requestedPlanCode = String(body.plan_code || "");
      const selectedPlan = requestedPlanCode
        ? plans.find((item: any) => item.plan_code === requestedPlanCode) || null
        : plans.find((item: any) => item.plan_code === "lifetime") || plans[0] || null;
      const ready = providerReady && selectedPlan?.is_active === true && selectedPlan?.configured === true;
      return json(req, {
        ok: true, ready, provider_ready: providerReady,
        provider_configured: !!providerName && !!adapter && adapter.name === providerName,
        payment_enabled: enabled,
        plan_configured: selectedPlan?.configured === true && selectedPlan?.is_active === true,
        plan: selectedPlan, plans,
        message: ready ? "درگاه آمادهٔ دریافت پرداخت است." :
          "درگاه یا تعرفهٔ این طرح هنوز برای خرید فعال نشده است؛ هیچ تراکنشی ایجاد نمی‌شود.",
      });
    }
    if (action === "order_status") {
      if (!isUuid(body.order_id)) return json(req, { ok: false, code: "invalid_order_id" }, 400);
      const { data, error } = await admin.rpc("atrak_get_external_payment_order", {
        p_order_id: body.order_id,
        p_user_id: user.id,
      });
      if (error) throw error;
      if (!data) return json(req, { ok: false, code: "order_not_found" }, 404);
      return json(req, { ok: true, order: data });
    }

    if (action === "checkout_create") {
      if (!isUuid(body.idempotency_key)) {
        return json(req, { ok: false, code: "invalid_idempotency_key" }, 400);
      }
      const planCode = String(body.plan_code || "").trim();
      if (!/^[a-z0-9_-]{2,40}$/.test(planCode)) {
        return json(req, { ok: false, code: "invalid_plan" }, 400);
      }

      const { data: plan, error: planError } = await admin.rpc(
        "atrak_get_external_payment_plan_config",
        { p_plan_code: planCode },
      );
      if (planError) throw planError;

      if (!enabled || !providerName || !adapter || adapter.name !== providerName ||
          plan?.active !== true || plan?.configured !== true) {
        return json(req, {
          ok: false,
          code: "payment_not_configured",
          message: "پرداخت هنوز فعال نشده است. پس از انتخاب و تنظیم درگاه، همین مسیر پرداخت فعال می‌شود.",
        }, 503);
      }

      const { data: created, error: createError } = await admin.rpc(
        "atrak_create_external_payment_order",
        {
          p_user_id: user.id,
          p_plan_code: planCode,
          p_provider: providerName,
          p_idempotency_key: body.idempotency_key,
        },
      );
      if (createError) throw createError;
      if (created?.status === "verified") {
        return json(req, {
          ok: false,
          code: "payment_already_verified",
          message: "این سفارش قبلاً با موفقیت تأیید شده است.",
        }, 409);
      }
      if (created?.status === "failed" || created?.status === "refunded") {
        return json(req, {
          ok: false,
          code: "idempotency_key_consumed",
          message: "این درخواست پرداخت قابل استفادهٔ مجدد نیست؛ صفحه را تازه‌سازی و دوباره تلاش کنید.",
        }, 409);
      }
      if (created?.checkout_url && created?.status === "pending") {
        return json(req, { ok: true, order_id: created.order_id, checkout_url: created.checkout_url });
      }
      if (created?.status !== "created") {
        return json(req, { ok: false, code: "invalid_order_state" }, 409);
      }

      await recordAttempt(admin, created.order_id, providerName, "checkout_create", "started");
      try {
        const callback = callbackUrl();
        if (!callback) throw new Error("callback_url_missing");
        const checkout = await adapter.createCheckout({
          orderId: created.order_id,
          amountIrr: Number(created.amount_irr),
          currencyCode: "IRR",
          callbackUrl: callback,
          returnUrl: frontendReturnUrl(created.order_id, String(body.return_origin || "")),
        });
        const checkoutUrl = new URL(checkout.checkoutUrl);
        if (checkoutUrl.protocol !== "https:" ||
            !adapter.checkoutHosts.includes(checkoutUrl.hostname) ||
            !checkout.authority || checkout.authority.length > 180) {
          throw new Error("provider_checkout_response_invalid");
        }

        const { data: saved, error: saveError } = await admin.rpc(
          "atrak_set_external_payment_checkout",
          {
            p_order_id: created.order_id,
            p_user_id: user.id,
            p_provider: providerName,
            p_provider_authority: checkout.authority,
            p_checkout_url: checkoutUrl.toString(),
          },
        );
        if (saveError) throw saveError;
        await recordAttempt(admin, created.order_id, providerName, "checkout_create", "succeeded", null, 200);
        return json(req, {
          ok: true,
          order_id: created.order_id,
          checkout_url: saved.checkout_url,
        });
      } catch (error) {
        await admin.rpc("atrak_mark_external_payment_failed", {
          p_order_id: created.order_id,
          p_provider: providerName,
          p_error_code: error instanceof Error ? error.message : "provider_error",
          p_http_status: null,
        });
        await recordAttempt(admin, created.order_id, providerName, "checkout_create", "failed", "provider_error");
        console.error("Payment checkout initialization failed.");
        return json(req, {
          ok: false,
          code: "checkout_initialization_failed",
          message: "ساخت صفحهٔ پرداخت انجام نشد؛ مبلغی از حساب شما کسر نشده است.",
        }, 502);
      }
    }

    if (action === "verify_return") {
      if (!isUuid(body.order_id) || typeof body.authority !== "string" ||
          body.authority.trim().length < 1 || body.authority.length > 180) {
        return json(req, { ok: false, code: "invalid_return_data" }, 400);
      }
      if (!enabled || !providerName || !adapter || adapter.name !== providerName) {
        return json(req, { ok: false, code: "payment_provider_not_configured" }, 503);
      }
      const { data: order, error: orderError } = await admin.rpc(
        "atrak_get_external_payment_order_for_provider",
        { p_order_id: body.order_id },
      );
      if (orderError) throw orderError;
      if (!order || order.user_id !== user.id || order.provider !== providerName ||
          order.provider_authority !== body.authority) {
        return json(req, { ok: false, code: "payment_order_mismatch" }, 403);
      }
      const verification = await adapter.verifyPayment({
        orderId: order.order_id,
        authority: order.provider_authority,
        expectedAmountIrr: Number(order.amount_irr),
      });
      if (!isVerifiedProviderPayment(verification, Number(order.amount_irr))) {
        // Keep a potentially pending order open; do not poison it with a transient negative response.
        await recordAttempt(admin, order.order_id, providerName, "payment_verify", "rejected", "provider_not_confirmed", 200);
        return json(req, { ok: false, code: "payment_not_verified" }, 409);
      }

      const { data: finalized, error: finalizeError } = await admin.rpc(
        "atrak_finalize_external_payment_order",
        {
          p_order_id: order.order_id,
          p_provider: providerName,
          p_provider_reference: verification.providerReference,
          p_verified_amount_irr: Number(verification.amountIrr),
          p_verification_payload: {
            verification_method: "server_provider_api",
            provider: providerName,
            currency_code: order.currency_code,
          },
        },
      );
      if (finalizeError) throw finalizeError;
      await recordAttempt(admin, order.order_id, providerName, "payment_verify", "succeeded", null, 200);
      return json(req, { ok: true, payment: finalized });
    }

    return json(req, { ok: false, code: "invalid_action" }, 400);
  } catch (error) {
    console.error("External payment endpoint failed:", error instanceof Error ? error.message : "unknown");
    return json(req, { ok: false, code: "payment_request_failed", message: "درخواست پرداخت انجام نشد. دوباره تلاش کنید." }, 500);
  }
});
