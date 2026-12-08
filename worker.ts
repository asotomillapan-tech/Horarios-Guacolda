import {
  MAX_API_BODY_BYTES,
  isValidGeminiApiKey,
  runEvaluateRequest,
  runEvaluateSchedule,
} from "./server/decisions";

interface AssetsBinding {
  fetch(request: Request | string): Promise<Response>;
}

export interface Env {
  ASSETS?: AssetsBinding;
  GEMINI_API_KEY?: string;
}

class PayloadTooLargeError extends Error {
  constructor() {
    super("PAYLOAD_TOO_LARGE");
  }
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function parseJsonBody(
  request: Request
): Promise<Record<string, unknown>> {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > MAX_API_BODY_BYTES) {
    throw new PayloadTooLargeError();
  }
  const text = await request.text();
  if (text.length > MAX_API_BODY_BYTES) {
    throw new PayloadTooLargeError();
  }
  if (!text.trim()) return {};
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  return parsed as Record<string, unknown>;
}

async function handleApi(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  if (method === "GET" && pathname === "/api/health") {
    return jsonResponse({
      ok: true,
      runtime: "cloudflare-workers",
      mode: "open-local-cache",
      geminiConfigured: isValidGeminiApiKey(env.GEMINI_API_KEY),
    });
  }

  if (method === "POST" && pathname === "/api/decisions/evaluate-schedule") {
    const body = await parseJsonBody(request);
    const result = await runEvaluateSchedule(body, env.GEMINI_API_KEY);
    return jsonResponse(result.body, result.status);
  }

  if (method === "POST" && pathname === "/api/decisions/evaluate-request") {
    const body = await parseJsonBody(request);
    const result = await runEvaluateRequest(body, env.GEMINI_API_KEY);
    return jsonResponse(result.body, result.status);
  }

  return jsonResponse({ error: "Ruta API no encontrada." }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env);
      } catch (err) {
        if (err instanceof PayloadTooLargeError) {
          return jsonResponse(
            { error: "La solicitud excede el tamaño máximo permitido." },
            413
          );
        }
        if (err instanceof SyntaxError) {
          return jsonResponse({ error: "Cuerpo JSON malformado." }, 400);
        }
        return jsonResponse({ error: "Error interno del servidor." }, 500);
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not Found", { status: 404 });
  },
};
