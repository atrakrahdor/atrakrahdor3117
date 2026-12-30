import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_RETURN_URL = "https://atrakrahdor.github.io/atrakrahdor3117/";

type ParsedPaymentCallback = {
  eventId: string;
  eventType: string;
  orderId: string;
  authority: string;
};

type PaymentVerification = {
  paid: boolean;
  providerReference?: string;
  amountIrr?: number;
};

type PaymentProviderAdapter = {
  name: string;
  parseCallback(input: {
    method: string;
    url: URL;
    headers: Headers;
    rawBody: string;
  }): Promise<ParsedPaymentCallback>;
  verifyPayment(input: {
    orderId: string;
    authority: string;
    expectedAmountIrr: number;
  }): Promise<PaymentVerification>;
};

// Provider-specific signature parsing and verification are deliberately absent
// until the gateway is selected. All callbacks fail closed until an adapter exists.
function getPaymentProviderAdapter(): PaymentProviderAdapter | null {
  return null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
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

async function readText(req: Request, maxBytes: number): Promise<string | null> {
  const reader = req.body?.getReader();
  if (!reader) return "";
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
  return new TextDecoder().decode(bytes);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST" && req.method !== "GET") {
    return json({ ok: false, code: "method_not_allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = getSecretKey();
  if (!supabaseUrl || !serviceKey) return json({ ok: false, code: "server_configuration" }, 500);

  const enabled = Deno.env.get("ATRAK_PAYMENT_ENABLED") === "true";
  const providerName = (Deno.env.get("ATRAK_PAYMENT_PROVIDER") || "").trim().toLowerCase();
  const adapter = getPaymentProviderAdapter();
  if (!enabled || !providerName || !adapter || adapter.name !== providerName) {
    return json({
      ok: false,
      code: "payment_webhook_not_configured",
      message: "Payment callback endpoint is provisioned but intentionally closed until the gateway adapter is installed.",
    }, 503);
  }

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(contentLength) && contentLength > 16_384) {
    return json({ ok: false, code: "body_too_large" }, 413);
  }
  const rawBody = await readText(req, 16_384);
  if (rawBody === null) return json({ ok: false, code: "body_too_large" }, 413);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let callback: ParsedPaymentCallback;
  try {
    // The provider adapter must validate any signed callback headers before returning.
    callback = await adapter.parseCallback({
      method: req.method,
      url: new URL(req.url),
      headers: req.headers,
      rawBody,
    });
  } catch {
    return json({ ok: false, code: "invalid_provider_callback" }, 401);
  }

  if (typeof callback.eventId !== "string" ||
      callback.eventId.trim().length < 1 || callback.eventId.length > 180 ||
      !isUuid(callback.orderId) ||
      typeof callback.authority !== "string" ||
      callback.authority.trim().length < 1 || callback.authority.length > 180) {
    return json({ ok: false, code: "incomplete_provider_callback" }, 400);
  }

  try {
    const digest = await sha256Hex(rawBody);
    const { data: inserted, error: eventError } = await admin.rpc(
      "atrak_record_external_payment_webhook_event",
      {
        p_provider: providerName,
        p_event_id: callback.eventId,
        p_event_type: callback.eventType,
        p_order_id: callback.orderId,
        p_payload_sha256: digest,
      },
    );
    if (eventError) throw eventError;
    if (inserted !== true) return json({ ok: true, duplicate: true });

    const { data: order, error: orderError } = await admin.rpc(
      "atrak_get_external_payment_order_for_provider",
      { p_order_id: callback.orderId },
    );
    if (orderError) throw orderError;
    if (!order || order.provider !== providerName || order.provider_authority !== callback.authority) {
      await admin.rpc("atrak_update_external_payment_webhook_event", {
        p_provider: providerName,
        p_event_id: callback.eventId,
        p_status: "ignored",
        p_order_id: callback.orderId,
        p_error_code: "order_or_authority_mismatch",
      });
      return json({ ok: false, code: "payment_order_mismatch" }, 403);
    }

    const verification = await adapter.verifyPayment({
      orderId: order.order_id,
      authority: order.provider_authority,
      expectedAmountIrr: Number(order.amount_irr),
    });

    if (!isVerifiedProviderPayment(verification, Number(order.amount_irr))) {
      await admin.rpc("atrak_update_external_payment_webhook_event", {
        p_provider: providerName,
        p_event_id: callback.eventId,
        p_status: "failed",
        p_order_id: callback.orderId,
        p_error_code: "provider_verification_failed",
      });
      return json({ ok: false, code: "payment_not_verified" }, 409);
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

    await admin.rpc("atrak_update_external_payment_webhook_event", {
      p_provider: providerName,
      p_event_id: callback.eventId,
      p_status: "processed",
      p_order_id: callback.orderId,
      p_error_code: null,
    });
    return json({ ok: true, payment: finalized });
  } catch (error) {
    await admin.rpc("atrak_update_external_payment_webhook_event", {
      p_provider: providerName,
      p_event_id: callback.eventId,
      p_status: "failed",
      p_order_id: callback.orderId,
      p_error_code: "webhook_processing_failed",
    });
    console.error("Payment webhook processing failed:", error instanceof Error ? error.message : "unknown");
    return json({ ok: false, code: "webhook_processing_failed" }, 500);
  }
});
