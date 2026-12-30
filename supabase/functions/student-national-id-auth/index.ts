import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// This is a public student sign-in/registration endpoint. Allow browser requests
// from any site so users are not blocked by temporary hosting domains, previews,
// or a mistyped hostname. CORS is not authentication: API-key validation,
// password checks, admin/student authorization, approval state, and server-side
// rate limits below remain the actual security controls. No cookie credentials
// are enabled, so the wildcard origin is safe for this bearer/API-key endpoint.
function corsHeadersFor(_req: Request): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Access-Control-Expose-Headers": "Retry-After",
  };
}

const json = (req: Request, body: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeadersFor(req), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store, private, max-age=0", "Pragma": "no-cache", "X-Content-Type-Options": "nosniff", ...extraHeaders },
  });

const REGISTRATION_ACK_MESSAGE = "درخواست شما دریافت شد. اگر حسابی با این مشخصات از قبل وجود داشته باشد، وضعیت آن از مسیر ورود یا مدیریت مدرسه قابل پیگیری است.";

function getClientIp(req: Request): string {
  // Trust only headers set by the edge proxy. X-Forwarded-For is intentionally
  // ignored because a caller may be able to supply or append spoofed values.
  const cfIp = (req.headers.get("cf-connecting-ip") || "").trim();
  if (cfIp && cfIp.length <= 64) return cfIp;
  const realIp = (req.headers.get("x-real-ip") || "").trim();
  if (realIp && realIp.length <= 64) return realIp;
  return "unknown";
}

async function hmacBucketHash(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function consumeRateLimit(
  admin: any,
  secret: string,
  bucketScope: string,
  identifier: string,
  action: string,
  maxAttempts: number,
  windowSeconds: number,
) {
  const bucketHash = await hmacBucketHash(secret, `${bucketScope}:${identifier}`);
  const { data, error } = await admin.rpc("consume_student_auth_rate_limit", {
    p_bucket_hash: bucketHash,
    p_action: action,
    p_max_attempts: maxAttempts,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("Student auth rate-limit RPC failed:", error.message);
    return { configured: false as const, allowed: false, retryAfterSeconds: 60 };
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.allowed !== "boolean") {
    console.error("Student auth rate-limit RPC returned an invalid response.");
    return { configured: false as const, allowed: false, retryAfterSeconds: 60 };
  }
  return {
    configured: true as const,
    allowed: row.allowed as boolean,
    retryAfterSeconds: Math.max(1, Number(row.retry_after_seconds) || 1),
  };
}

async function enforceStudentRateLimits(admin: any, req: Request, action: "register" | "login", nationalId: string, secret: string) {
  const ip = getClientIp(req);
  const rules: Array<{ scope: string; identifier: string; key: string; max: number; seconds: number }> = [];

  // Check the per-account bucket first so repeated retries for one account do not
  // consume the shared school-network bucket after that account is already blocked.
  if (action === "register") {
    rules.push({ scope: "national-id", identifier: nationalId, key: "student-register-id-day", max: 3, seconds: 86400 });
  } else {
    rules.push({ scope: "national-id", identifier: nationalId, key: "student-login-id-15m", max: 8, seconds: 900 });
  }

  // IP thresholds deliberately allow a whole school to register/login behind one shared network.
  if (ip !== "unknown") {
    if (action === "register") {
      rules.push(
        { scope: "ip", identifier: ip, key: "student-register-ip-hour", max: 300, seconds: 3600 },
        { scope: "ip", identifier: ip, key: "student-register-ip-day", max: 600, seconds: 86400 },
      );
    } else {
      rules.push({ scope: "ip", identifier: ip, key: "student-login-ip-15m", max: 600, seconds: 900 });
    }
  }

  for (const rule of rules) {
    const result = await consumeRateLimit(admin, secret, rule.scope, rule.identifier, rule.key, rule.max, rule.seconds);
    if (!result.configured) return { configured: false as const, allowed: false, retryAfterSeconds: result.retryAfterSeconds };
    if (!result.allowed) return { configured: true as const, allowed: false, retryAfterSeconds: result.retryAfterSeconds };
  }
  return { configured: true as const, allowed: true, retryAfterSeconds: 0 };
}

async function readRequestBodyLimited(req: Request, maxBytes: number): Promise<string | null> {
  const reader = req.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const joined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(joined);
}

function parseKeyMap(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "string") return [parsed];
    if (parsed && typeof parsed === "object") {
      return Object.values(parsed).filter((value): value is string => typeof value === "string" && value.length > 0);
    }
  } catch (error) {
    console.error("Could not parse Supabase key map.");
  }
  return [];
}

function firstKey(raw: string | undefined): string {
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && typeof parsed.default === "string") return parsed.default;
  } catch (error) {}
  return parseKeyMap(raw)[0] || "";
}

function allowedApiKeys(): string[] {
  return [
    Deno.env.get("SUPABASE_ANON_KEY") || "",
    ...parseKeyMap(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")),
  ].filter(Boolean);
}

function hasValidApiKey(req: Request): boolean {
  const provided = req.headers.get("apikey") || "";
  return !!provided && allowedApiKeys().includes(provided);
}

function cleanNationalId(value: unknown): string {
  // Convert Persian and Arabic-Indic numerals before validation.
  return String(value ?? "")
    .replace(/[\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/\D/g, "");
}

function normalizeFullName(value: unknown): string {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

// Keep national identifiers in the restricted student_access table only.
// Auth user_metadata is copied into access-token claims and is not the source
// of truth for student identity or authorization.
function sanitizeStudentUserMetadata(value: unknown): Record<string, unknown> {
  const source = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const safe = { ...source };
  delete safe.national_id;
  return safe;
}

// Compatibility with the earlier v1069 client-side Auth email derivation.
// Existing rows keep their stored email, while this fallback repairs accounts
// whose Auth user was created before student_access had been written.
function legacyHashedEmail(identifier: string): string {
  const normalized = String(identifier || "")
    .normalize("NFKC")
    .replace(/[\u064A]/g, "\u06cc")
    .replace(/[\u0643]/g, "\u06a9")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
  const seeds = [2166136261, 2246822519, 3266489917, 668265263];
  const hashes = seeds.map((seed, index) => {
    let h = seed >>> 0;
    for (let i = 0; i < normalized.length; i++) {
      h ^= normalized.charCodeAt(i) + index * 17;
      h = Math.imul(h, 16777619) >>> 0;
      h ^= h >>> 13;
    }
    return h.toString(16).padStart(8, "0");
  });
  return `student-${hashes.join("")}@accounts.atrak.invalid`;
}

function getBearerToken(req: Request): string {
  const header = req.headers.get("Authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

async function getVerifiedUser(admin: any, req: Request) {
  const token = getBearerToken(req);
  if (!token) return { user: null, error: "missing_token" as const };
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user?.id) return { user: null, error: "invalid_token" as const };
  return { user: data.user, error: null };
}

async function requireAdmin(admin: any, req: Request) {
  const verified = await getVerifiedUser(admin, req);
  if (!verified.user) return { user: null, response: json(req, { ok: false, message: "برای مدیریت درخواست‌ها ابتدا با حساب مدیر وارد شوید." }, 401) };

  const { data: membership, error } = await admin
    .from("admins")
    .select("user_id")
    .eq("user_id", verified.user.id)
    .maybeSingle();

  if (error) {
    console.error("Admin membership lookup failed:", error.message);
    return { user: null, response: json(req, { ok: false, message: "بررسی مجوز مدیریت انجام نشد. جدول admins را بررسی کنید." }, 500) };
  }
  if (!membership?.user_id) {
    return { user: null, response: json(req, { ok: false, message: "این حساب در فهرست مدیران سامانه ثبت نشده است." }, 403) };
  }
  return { user: verified.user, response: null };
}

/**
 * Keep the student's access row in sync with Auth. Older deployments may
 * already have an auth.users trigger; incomplete deployments may not.
 */
async function saveStudentAccessRow(
  admin: any,
  userId: string,
  nationalId: string,
  email: string,
  fullName: string,
) {
  const fields = {
    national_id: nationalId,
    email,
    full_name: fullName,
    status: "pending",
  };

  const { data: updated, error: updateError } = await admin
    .from("student_access")
    .update(fields)
    .eq("user_id", userId)
    .select("user_id")
    .maybeSingle();

  if (updateError) {
    console.error("student_access update failed:", updateError.message);
    return { ok: false as const };
  }
  if (updated?.user_id) return { ok: true as const };

  const { data: inserted, error: insertError } = await admin
    .from("student_access")
    .insert({ user_id: userId, ...fields })
    .select("user_id")
    .maybeSingle();

  if (!insertError && inserted?.user_id) return { ok: true as const };

  // A trigger/request may have inserted the row between UPDATE and INSERT.
  const { data: retried, error: retryError } = await admin
    .from("student_access")
    .update(fields)
    .eq("user_id", userId)
    .select("user_id")
    .maybeSingle();

  if (!retryError && retried?.user_id) return { ok: true as const };

  console.error(
    "student_access insert failed:",
    insertError?.message || "No row was returned",
    retryError?.message || "",
  );
  return { ok: false as const };
}

Deno.serve(async (req) => {
  // Cross-origin requests are accepted at the browser layer. Every actual
  // POST request still passes through API-key, identity, approval, role,
  // and rate-limit checks below. OPTIONS only answers the browser preflight.
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeadersFor(req) });
  }
  if (req.method !== "POST") return json(req, { ok: false, message: "درخواست نامعتبر است." }, 405);

  // This function handles public student registration/login as well as
  // authenticated student/admin actions. The project publishable key is
  // required for every call; user/admin identity is verified separately.
  if (!hasValidApiKey(req)) {
    return json(req, { ok: false, message: "کلید عمومی اتصال به سامانه معتبر نیست." }, 401);
  }

  const url = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || firstKey(Deno.env.get("SUPABASE_SECRET_KEYS"));
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || firstKey(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS"));
  if (!url || !serviceKey || !anonKey) {
    console.error("Student auth function is missing Supabase server environment variables.");
    return json(req, { ok: false, message: "تنظیمات سرویس ثبت‌نام در سرور کامل نیست. مدیر فنی باید تنظیمات Supabase را بررسی کند." }, 500);
  }

  try {
    const contentLength = Number(req.headers.get("content-length") || 0);
    if (Number.isFinite(contentLength) && contentLength > 16_384) {
      return json(req, { ok: false, message: "حجم درخواست بیش از حد مجاز است." }, 413);
    }

    let body: any;
    try {
      const rawBody = await readRequestBodyLimited(req, 16_384);
      if (rawBody === null) {
        return json(req, { ok: false, message: "حجم درخواست بیش از حد مجاز است." }, 413);
      }
      body = JSON.parse(rawBody);
    } catch (error) {
      return json(req, { ok: false, message: "بدنهٔ درخواست قابل‌خواندن نیست." }, 400);
    }

    const action = String(body?.action || "");
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const publicClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

    // Admin-only request queue and approval actions.
    if (action === "admin_list") {
      const auth = await requireAdmin(admin, req);
      if (auth.response) return auth.response;

      const { data, error } = await admin
        .from("student_access")
        .select("user_id,national_id,full_name,email,status")
        .order("status", { ascending: true })
        .limit(250);

      if (error) {
        console.error("Student approval list failed:", error.message);
        return json(req, { ok: false, message: "خواندن فهرست درخواست‌های دانش‌آموزان ناموفق بود. ساختار جدول student_access را بررسی کنید." }, 500);
      }
      return json(req, { ok: true, students: data || [] });
    }

    if (action === "admin_set_status") {
      const auth = await requireAdmin(admin, req);
      if (auth.response) return auth.response;

      const userId = String(body?.user_id || "").trim();
      const status = String(body?.status || "").trim();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
        return json(req, { ok: false, message: "شناسهٔ حساب دانش‌آموز معتبر نیست." }, 400);
      }
      if (!["pending", "approved", "revoked"].includes(status)) {
        return json(req, { ok: false, message: "وضعیت انتخاب‌شده معتبر نیست." }, 400);
      }

      const { data, error } = await admin
        .from("student_access")
        .update({ status })
        .eq("user_id", userId)
        .select("user_id,national_id,full_name,email,status")
        .maybeSingle();

      if (error) {
        console.error("Student approval update failed:", error.message);
        return json(req, { ok: false, message: "ذخیرهٔ تصمیم مدیریت انجام نشد. گزارش تابع و جدول student_access را بررسی کنید." }, 500);
      }
      if (!data?.user_id) return json(req, { ok: false, message: "درخواست دانش‌آموز پیدا نشد." }, 404);
      return json(req, { ok: true, student: data, message: status === "approved" ? "دسترسی دانش‌آموز تأیید شد." : status === "revoked" ? "دسترسی دانش‌آموز لغو شد." : "درخواست به حالت بررسی بازگشت." });
    }

    // A restored student session is checked against the current approval state.
    if (action === "session_status") {
      const verified = await getVerifiedUser(admin, req);
      if (!verified.user) return json(req, { ok: false, message: "نشست دانش‌آموز معتبر نیست. دوباره وارد شوید." }, 401);

      const { data: row, error } = await admin
        .from("student_access")
        .select("status,full_name")
        .eq("user_id", verified.user.id)
        .maybeSingle();

      if (error) {
        console.error("Student session status lookup failed:", error.message);
        return json(req, { ok: false, message: "بررسی دسترسی دانش‌آموز ناموفق بود." }, 500);
      }
      if (!row || row.status !== "approved") {
        return json(req, { ok: false, status: row?.status || "missing", message: row?.status === "revoked" ? "دسترسی این حساب توسط مدیریت لغو شده است." : "حساب هنوز توسط مدیریت تأیید نشده است." }, 403);
      }
      return json(req, { ok: true, status: "approved", profile: { full_name: row.full_name } });
    }

    const nationalId = cleanNationalId(body?.national_id);
    const password = String(body?.password ?? "");
    const fullName = normalizeFullName(body?.full_name);

    if (!/^\d{10}$/.test(nationalId)) {
      return json(req, { ok: false, message: "کد ملی باید دقیقاً ۱۰ رقم باشد." }, 400);
    }
    if (password.length < 8 || password.length > 128) {
      return json(req, { ok: false, message: "رمز عبور باید بین ۸ تا ۱۲۸ نویسه باشد." }, 400);
    }
    if (action === "register" && (fullName.length < 3 || fullName.length > 80)) {
      return json(req, { ok: false, message: "نام و نام خانوادگی را کامل وارد کنید." }, 400);
    }

    if (action === "register" || action === "login") {
      // HMAC keys are derived from a server-only secret; no raw national ID or IP is stored.
      const rateLimitSecret = Deno.env.get("STUDENT_AUTH_RATE_LIMIT_SECRET") || serviceKey;
      const rateLimit = await enforceStudentRateLimits(admin, req, action, nationalId, rateLimitSecret);
      if (!rateLimit.configured) {
        return json(req, { ok: false, message: "سامانهٔ کنترل امنیتی ثبت‌نام آماده نیست. مدیر فنی باید migration مرحلهٔ دوم را اجرا و تابع را دوباره منتشر کند." }, 503, { "Retry-After": String(rateLimit.retryAfterSeconds) });
      }
      if (!rateLimit.allowed) {
        const retryMinutes = Math.max(1, Math.ceil(rateLimit.retryAfterSeconds / 60));
        return json(req, { ok: false, message: `به دلیل تلاش‌های پیاپی، دسترسی موقتاً محدود شد. حدود ${retryMinutes} دقیقه دیگر دوباره تلاش کنید.` }, 429, { "Retry-After": String(rateLimit.retryAfterSeconds) });
      }
    }

    // A filled honeypot is silently acknowledged but never creates an account.
    if (action === "register" && String(body?.company_website || "").trim()) {
      return json(req, { ok: true, message: REGISTRATION_ACK_MESSAGE }, 202);
    }

    // Preserve the address format used by the original v1069 account records.
    const projectRef = new URL(url).hostname.split(".")[0];
    const internalEmail = `student-${nationalId}@${projectRef}.supabase.co`;

    if (action === "register") {
      const { data: existing, error: existingError } = await admin
        .from("student_access")
        .select("user_id")
        .eq("national_id", nationalId)
        .maybeSingle();

      if (existingError) {
        console.error("student_access duplicate check failed:", existingError.message);
        return json(req, { ok: false, message: "بررسی درخواست ثبت‌نام در سامانه با مشکل روبه‌رو شد. مدیر فنی باید جدول دسترسی دانش‌آموزان را بررسی کند." }, 500);
      }
      if (existing) {
        return json(req, { ok: true, message: REGISTRATION_ACK_MESSAGE }, 202);
      }

      let user: any = null;
      let createdInThisRequest = false;
      const legacyEmail = legacyHashedEmail(nationalId);

      // Reuse old v1069 accounts when the same student had authenticated with
      // the previous hashed-email convention but its access row was not saved.
      const { data: legacyRecovery, error: legacyRecoveryError } = await publicClient.auth.signInWithPassword({
        email: legacyEmail,
        password,
      });
      if (!legacyRecoveryError && legacyRecovery?.user) {
        user = legacyRecovery.user;
        const { error: legacyMetadataError } = await admin.auth.admin.updateUserById(user.id, {
          user_metadata: {
            ...sanitizeStudentUserMetadata(user.user_metadata),
            full_name: fullName,
            profile_version: 3,
          },
        });
        if (legacyMetadataError) console.error("Legacy student metadata repair failed:", legacyMetadataError.message);
      }

      const { data: created, error: createError } = user ? { data: null, error: null } : await admin.auth.admin.createUser({
        email: internalEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, profile_version: 3 },
      });

      if (!user && createError) {
        const duplicateAuthUser = /already registered|already exists|email exists|user already exists/i.test(createError.message || "");
        if (!duplicateAuthUser) {
          console.error("Student Auth createUser failed:", createError.message);
          return json(req, { ok: false, message: "ساخت حساب در سامانه احراز هویت انجام نشد. مدیر فنی باید گزارش تابع ثبت‌نام را بررسی کند." }, 400);
        }

        const { data: recovered, error: recoveryError } = await publicClient.auth.signInWithPassword({ email: internalEmail, password });
        if (recoveryError || !recovered?.user) {
          // Do not disclose whether a national ID is already registered.
          return json(req, { ok: true, message: REGISTRATION_ACK_MESSAGE }, 202);
        }
        user = recovered.user;

        const { error: metadataError } = await admin.auth.admin.updateUserById(user.id, {
          user_metadata: {
            ...sanitizeStudentUserMetadata(user.user_metadata),
            full_name: fullName,
            profile_version: 3,
          },
        });
        if (metadataError) console.error("Student metadata repair failed:", metadataError.message);
      } else if (!user) {
        user = created?.user || null;
        createdInThisRequest = !!user;
      }

      if (!user?.id) return json(req, { ok: false, message: "ساخت حساب انجام نشد. دوباره تلاش کنید." }, 500);

      const savedEmail = String(user.email || (user.id && user.user_metadata?.profile_version === 3 ? internalEmail : legacyEmail));
      const saved = await saveStudentAccessRow(admin, user.id, nationalId, savedEmail, fullName);
      if (!saved.ok) {
        if (createdInThisRequest) {
          const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
          if (deleteError) console.error("Could not roll back incomplete student account:", deleteError.message);
        }
        return json(req, { ok: false, message: "حساب ساخته شد، اما درخواست در فهرست دسترسی ذخیره نشد. مدیر فنی باید ساختار جدول student_access را بررسی کند." }, 500);
      }

      return json(req, { ok: true, message: REGISTRATION_ACK_MESSAGE }, 202);
    }

    if (action === "login") {
      const { data: row, error: rowError } = await admin
        .from("student_access")
        .select("status,email,user_id")
        .eq("national_id", nationalId)
        .maybeSingle();

      if (rowError) {
        console.error("Student access lookup failed:", rowError.message);
        return json(req, { ok: false, message: "بررسی مجوز ورود با مشکل روبه‌رو شد. مدیر فنی باید جدول دسترسی را بررسی کند." }, 500);
      }

      const legacyEmail = legacyHashedEmail(nationalId);
      const emailCandidates = Array.from(new Set([row?.email, internalEmail, legacyEmail].filter((value): value is string => typeof value === "string" && value.length > 0)));

      if (!row) {
        // A few old accounts may exist in Auth without a student_access row.
        // Recover them only when the submitted password proves account ownership,
        // create a pending row, and require the same manager approval as new users.
        for (const candidateEmail of emailCandidates) {
          const { data: recovered, error: recoveryError } = await publicClient.auth.signInWithPassword({ email: candidateEmail, password });
          if (!recoveryError && recovered?.user?.id) {
            const recoveredName = normalizeFullName(recovered.user.user_metadata?.full_name || nationalId);
            const saved = await saveStudentAccessRow(admin, recovered.user.id, nationalId, candidateEmail, recoveredName);
            if (!saved.ok) return json(req, { ok: false, message: "حساب قبلی پیدا شد، اما درخواست تأیید آن ذخیره نشد. مدیر فنی باید جدول student_access را بررسی کند." }, 500);
            return json(req, { ok: false, status: "pending", message: "حساب قبلی بازیابی شد و برای ورود، درخواست تأیید آن برای مدیریت ارسال شد." }, 403);
          }
        }
        return json(req, { ok: false, message: "کد ملی یا رمز عبور نادرست است." }, 401);
      }

      // Verify the password before revealing pending/revoked/approved status.
      // Otherwise anyone who knows a national ID could enumerate account state.
      let authData: any = null;
      for (const candidateEmail of emailCandidates) {
        const attempt = await publicClient.auth.signInWithPassword({ email: candidateEmail, password });
        if (!attempt.error && attempt.data?.session && (!row.user_id || attempt.data.user?.id === row.user_id)) {
          authData = attempt.data;
          break;
        }
      }
      if (!authData?.session) return json(req, { ok: false, message: "کد ملی یا رمز عبور نادرست است." }, 401);

      if (row.status !== "approved") {
        const message = row.status === "pending"
          ? "درخواست شما در انتظار تأیید مدیریت است."
          : row.status === "revoked"
            ? "دسترسی این حساب توسط مدیریت لغو شده است."
            : "درخواست دسترسی تأیید نشده است.";
        return json(req, { ok: false, message }, 403);
      }

      return json(req, { ok: true, session: authData.session });
    }

    return json(req, { ok: false, message: "عملیات نامعتبر است." }, 400);
  } catch (error) {
    const safeMessage = error instanceof Error ? error.message : String(error);
    console.error("student-national-id-auth unexpected error:", safeMessage);
    return json(req, { ok: false, message: "سرویس ثبت‌نام با خطای داخلی روبه‌رو شد. مدیر فنی می‌تواند جزئیات را در گزارش توابع Supabase ببیند." }, 500);
  }
});
