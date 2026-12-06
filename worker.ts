import { createClient, type Client } from "@libsql/client/web";
import { GoogleGenAI } from "@google/genai";
import { createTursoRepository } from "./server/db/tursoCore.ts";
import {
  createSignedOAuthState,
  verifySignedOAuthState,
} from "./server/auth/oauthState.ts";
import {
  normalizeChileanGrade,
  validateStudentInput,
} from "./src/utils/gradebook.ts";
import {
  canTeacherManageCourseSubject,
  isDirectiveRole,
  resolveLinkedTeacher,
} from "./src/utils/rbac.ts";
import type {
  AttendanceStatus,
  SemesterNumber,
  UserProfile,
  UserRole,
} from "./src/types/academic.ts";
import type { SchoolData } from "./src/types/schedule.ts";

interface AssetsBinding {
  fetch(request: Request | string): Promise<Response>;
}

export interface Env {
  ASSETS?: AssetsBinding;
  TURSO_DATABASE_URL?: string;
  TURSO_AUTH_TOKEN?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GEMINI_API_KEY?: string;
  APP_URL?: string;
  SESSION_SECRET?: string;
}

type TursoRepo = ReturnType<typeof createTursoRepository>;

let cachedRepoKey = "";
let cachedRepo: TursoRepo | null = null;

function isGoogleOAuthConfigured(env: Env): boolean {
  const id = env.GOOGLE_CLIENT_ID?.trim();
  const secret = env.GOOGLE_CLIENT_SECRET?.trim();
  return Boolean(id && secret && id !== "MY_GOOGLE_CLIENT_ID");
}

function getTursoUrl(env: Env): string {
  return env.TURSO_DATABASE_URL?.trim() || "";
}

function getRepo(env: Env): TursoRepo {
  const url = getTursoUrl(env);
  if (!url) {
    throw new Error("MISSING_TURSO_DATABASE_URL");
  }
  const authToken = env.TURSO_AUTH_TOKEN?.trim() || "";
  const googleKey = isGoogleOAuthConfigured(env) ? "1" : "0";
  const key = `${url}::${authToken.length}::${googleKey}`;

  if (cachedRepo && cachedRepoKey === key) {
    return cachedRepo;
  }

  let clientInstance: Client | null = null;
  const getClient = (): Client => {
    if (!clientInstance) {
      clientInstance = createClient({
        url,
        authToken: authToken || undefined,
      });
    }
    return clientInstance;
  };

  cachedRepo = createTursoRepository(getClient, {
    getMode: () => "turso",
    isGoogleConfigured: () => isGoogleOAuthConfigured(env),
  });
  cachedRepoKey = key;
  return cachedRepo;
}

function getAppBaseUrl(request: Request, env: Env): string {
  const configured = env.APP_URL?.trim();
  if (
    configured &&
    (configured.startsWith("https://") || configured.startsWith("http://")) &&
    configured !== "MY_APP_URL"
  ) {
    return configured.replace(/\/+$/, "");
  }
  return new URL(request.url).origin;
}

function getOAuthCallbackUrls(request: Request, env: Env) {
  const base = getAppBaseUrl(request, env);
  const callback = `${base}/auth/google/callback`;
  return {
    dev: callback,
    shared: callback,
  };
}

function getOAuthStateSecret(env: Env): string {
  return env.SESSION_SECRET?.trim() || env.GOOGLE_CLIENT_SECRET?.trim() || "";
}

function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (!auth || !auth.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  return token || null;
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

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function parseJsonBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (!text.trim()) return {};
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  return parsed as Record<string, unknown>;
}

const SEED_TEACHER_FALLBACK_SCOPES: Record<
  string,
  { courseIds: string[]; subjectIds: string[] }
> = {
  "t-len-1": {
    courseIds: ["1A", "2A", "3A", "3B"],
    subjectIds: ["sub-len", "sub-cco"],
  },
  "t-len-2": {
    courseIds: ["4A", "4B", "4C", "4D"],
    subjectIds: ["sub-len", "sub-fil"],
  },
  "t-mat-1": {
    courseIds: ["1A", "2A", "3A", "3B"],
    subjectIds: ["sub-mat", "sub-cco"],
  },
  "t-mat-2": {
    courseIds: ["4A", "4B", "4C", "4D"],
    subjectIds: ["sub-mat", "sub-ccp"],
  },
  "t-pie-1": {
    courseIds: ["1A", "2A", "3A", "3B", "4A", "4B", "4C", "4D"],
    subjectIds: ["sub-len", "sub-his", "sub-ciu", "sub-map"],
  },
  "t-pie-2": {
    courseIds: ["1A", "2A", "3A", "3B", "4A", "4B", "4C", "4D"],
    subjectIds: ["sub-mat", "sub-bio", "sub-fis", "sub-qui", "sub-ccp"],
  },
  "t-pie-3": {
    courseIds: ["3A", "3B", "4A", "4B", "4C", "4D"],
    subjectIds: [
      "sub-g3-baj",
      "sub-g3-hig",
      "sub-g4-chi",
      "sub-g4-int",
      "sub-e3-cui",
      "sub-e3-par",
      "sub-e4-iih",
      "sub-e4-urg",
      "sub-a4-rem",
      "sub-a4-dot",
      "sub-p4-act",
      "sub-p4-hig",
      "sub-tp-emp",
      "sub-tp-int",
      "sub-len",
    ],
  },
};

const RUBRIC_PEDAGOGICAL = [
  "Deficiente: concentración severa de asignaturas pesadas, grandes vacíos o conflictos normativos.",
  "Básico: cumple lo mínimo pero requiere redistribuir bloques y mejorar pausas o carga diaria.",
  "Aceptable: distribución funcional con oportunidades puntuales de equilibrio entre mañana y tarde.",
  "Bueno: organización sólida de asignaturas troncales, módulos TP y acompañamiento diferencial.",
  "Óptimo: equilibrio pedagógico sobresaliente, distribución armónica semanal y cobertura integral.",
];

const RUBRIC_WELLBEING = [
  "Crítico: jornadas docentes sobrecargadas, múltiples ventanas muertas o incompatibilidad horaria.",
  "Tensionado: carga desigual entre días con bloques aislados que dificultan la labor docente.",
  "Razonable: jornada manejable con algunos bloques dispersos que podrían agruparse mejor.",
  "Equilibrado: buena agrupación de horas docentes, respeto de disponibilidad y carga sostenible.",
  "Óptimo: distribución docente sumamente eficiente, coherente con disponibilidad y jefaturas.",
];

const IMPACT_RUBRIC = [
  "Impacto mínimo: se resuelve ajustando un bloque sin afectar otros cursos.",
  "Impacto bajo: requiere permutar 1 o 2 bloques dentro de la misma jornada.",
  "Impacto moderado: involucra disponibilidad de otro docente o cambio de día.",
  "Impacto alto: afecta jefatura, Consejo de Curso o talleres de especialidad TP.",
  "Impacto crítico: requiere reorganización amplia del horario semanal.",
];

function getDecisionsClient(env: Env): GoogleGenAI {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error("MISSING_GEMINI_API_KEY");
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function requireAuthenticated(
  request: Request,
  repo: TursoRepo
): Promise<{ ok: true; user: UserProfile } | { ok: false; response: Response }> {
  const token = extractBearerToken(request);
  const user = await repo.getUserBySessionToken(token);
  if (!user) {
    return {
      ok: false,
      response: jsonResponse(
        { error: "Inicia sesión para acceder a la información del establecimiento." },
        401
      ),
    };
  }
  return { ok: true, user };
}

async function requireDirective(
  request: Request,
  env: Env,
  repo: TursoRepo
): Promise<{ ok: true; user: UserProfile | null } | { ok: false; response: Response }> {
  const token = extractBearerToken(request);
  const user = await repo.getUserBySessionToken(token);
  if (isGoogleOAuthConfigured(env) && !user) {
    return {
      ok: false,
      response: jsonResponse({ error: "Autenticación institucional requerida." }, 401),
    };
  }
  if (user && !isDirectiveRole(user.role)) {
    return {
      ok: false,
      response: jsonResponse(
        { error: "Acceso denegado: esta acción está reservada a Dirección o UTP." },
        403
      ),
    };
  }
  return { ok: true, user };
}

async function authorizeTeacherScope(
  request: Request,
  env: Env,
  repo: TursoRepo,
  pairs: Array<{ courseId: string; subjectId: string }>
): Promise<{ ok: true; user: UserProfile | null } | { ok: false; response: Response }> {
  const token = extractBearerToken(request);
  const user = await repo.getUserBySessionToken(token);
  if (isGoogleOAuthConfigured(env) && !user) {
    return {
      ok: false,
      response: jsonResponse({ error: "Autenticación institucional requerida." }, 401),
    };
  }
  if (!user || isDirectiveRole(user.role)) {
    return { ok: true, user };
  }

  const stateRow = await repo.getSchoolStateFromDb();
  let schoolData: SchoolData | null = null;
  if (stateRow) {
    try {
      schoolData = JSON.parse(stateRow.payloadJson) as SchoolData;
    } catch {
      schoolData = null;
    }
  }

  if (schoolData && Array.isArray(schoolData.teachers)) {
    const teacher = resolveLinkedTeacher(user, schoolData.teachers);
    if (!teacher) {
      return {
        ok: false,
        response: jsonResponse(
          {
            error:
              "Tu perfil docente no está vinculado a cursos asignados. Solicita configuración a Dirección o UTP.",
          },
          403
        ),
      };
    }
    for (const pair of pairs) {
      if (!canTeacherManageCourseSubject(teacher, pair.courseId, pair.subjectId, schoolData)) {
        return {
          ok: false,
          response: jsonResponse(
            {
              error:
                "Acceso denegado: solo puedes registrar calificaciones o asistencia en tus cursos y asignaturas asignadas.",
            },
            403
          ),
        };
      }
    }
    return { ok: true, user };
  }

  const fallbackScope = user.linkedTeacherId
    ? SEED_TEACHER_FALLBACK_SCOPES[user.linkedTeacherId]
    : undefined;
  if (!fallbackScope) {
    return {
      ok: false,
      response: jsonResponse(
        {
          error:
            "Tu perfil docente no tiene cursos vinculados en el sistema. Solicita asignación a Dirección o UTP.",
        },
        403
      ),
    };
  }

  for (const pair of pairs) {
    const courseOk = !pair.courseId || fallbackScope.courseIds.includes(pair.courseId);
    const subjectOk = fallbackScope.subjectIds.includes(pair.subjectId);
    if (!courseOk || !subjectOk) {
      return {
        ok: false,
        response: jsonResponse(
          {
            error:
              "Acceso denegado: solo puedes registrar calificaciones o asistencia en tus cursos y asignaturas asignadas.",
          },
          403
        ),
      };
    }
  }
  return { ok: true, user };
}

function handleDatabaseError(err: unknown, fallbackMessage: string): Response {
  if (err instanceof Error && err.message === "MISSING_TURSO_DATABASE_URL") {
    return jsonResponse(
      {
        error:
          "Base de datos Turso no configurada en Cloudflare. Agrega los secretos TURSO_DATABASE_URL y TURSO_AUTH_TOKEN.",
      },
      503
    );
  }
  return jsonResponse({ error: fallbackMessage }, 500);
}

async function handleApiAndAuth(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  // --- Health check ---
  if (method === "GET" && pathname === "/api/health") {
    return jsonResponse({
      ok: true,
      runtime: "cloudflare-workers",
      tursoConfigured: Boolean(getTursoUrl(env)),
      googleConfigured: isGoogleOAuthConfigured(env),
    });
  }

  // --- Auth & Profile ---
  if (method === "GET" && pathname === "/api/auth/me") {
    const callbackUrls = getOAuthCallbackUrls(request, env);
    if (!getTursoUrl(env)) {
      return jsonResponse({
        user: null,
        authConfig: {
          googleConfigured: isGoogleOAuthConfigured(env),
          tursoMode: "turso",
          tursoConnected: false,
          callbackUrls,
        },
      });
    }
    try {
      const repo = getRepo(env);
      const token = extractBearerToken(request);
      const user = await repo.getUserBySessionToken(token);
      const dbStatus = await repo.getDatabaseStatus();
      return jsonResponse({
        user,
        authConfig: {
          googleConfigured: isGoogleOAuthConfigured(env),
          tursoMode: dbStatus.mode,
          tursoConnected: dbStatus.connected,
          callbackUrls,
        },
      });
    } catch {
      return jsonResponse({ error: "No se pudo consultar la sesión actual." }, 500);
    }
  }

  if (method === "GET" && pathname === "/api/auth/google/url") {
    const callbackUrls = getOAuthCallbackUrls(request, env);
    if (!isGoogleOAuthConfigured(env)) {
      return jsonResponse({ configured: false, callbackUrls });
    }
    try {
      const state = await createSignedOAuthState(getOAuthStateSecret(env));
      const params = new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID!.trim(),
        redirect_uri: callbackUrls.dev,
        response_type: "code",
        scope: "openid email profile",
        access_type: "online",
        prompt: "select_account",
        state,
      });
      return jsonResponse({
        configured: true,
        url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
        callbackUrls,
      });
    } catch {
      return jsonResponse(
        { error: "No se pudo iniciar la URL de autenticación con Google." },
        500
      );
    }
  }

  if (
    method === "GET" &&
    (pathname === "/auth/google/callback" || pathname === "/auth/google/callback/")
  ) {
    try {
      const code = url.searchParams.get("code") || "";
      const state = url.searchParams.get("state") || "";

      if (!isGoogleOAuthConfigured(env)) {
        return htmlResponse(
          "<html><body><p>Google OAuth no está configurado en el servidor.</p></body></html>",
          503
        );
      }

      const validState = await verifySignedOAuthState(state, getOAuthStateSecret(env));
      if (!code || !state || !validState) {
        return htmlResponse(
          "<html><body><p>Solicitud de autenticación inválida o expirada. Cierra esta ventana e intenta nuevamente.</p></body></html>",
          400
        );
      }

      const redirectUri = getOAuthCallbackUrls(request, env).dev;
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: env.GOOGLE_CLIENT_ID!.trim(),
          client_secret: env.GOOGLE_CLIENT_SECRET!.trim(),
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }),
      });

      if (!tokenRes.ok) {
        return htmlResponse(
          "<html><body><p>No se pudo validar el código con Google. Verifica las URLs autorizadas.</p></body></html>",
          401
        );
      }

      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      if (!tokenJson.access_token) {
        return htmlResponse(
          "<html><body><p>Google no devolvió un token de acceso válido.</p></body></html>",
          401
        );
      }

      const profileRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      if (!profileRes.ok) {
        return htmlResponse(
          "<html><body><p>No se pudo obtener el perfil de usuario desde Google.</p></body></html>",
          401
        );
      }

      const profile = (await profileRes.json()) as {
        sub?: string;
        email?: string;
        name?: string;
        picture?: string;
      };
      if (!profile.email) {
        return htmlResponse(
          "<html><body><p>La cuenta de Google no proporcionó correo electrónico.</p></body></html>",
          400
        );
      }

      const repo = getRepo(env);
      const user = await repo.upsertUserFromAuth({
        googleSub: profile.sub ?? null,
        email: profile.email,
        name: profile.name || profile.email.split("@")[0],
        avatarUrl: profile.picture ?? null,
        authProvider: "google",
      });
      const sessionToken = await repo.createUserSession(user.id);
      const safePayload = JSON.stringify({
        type: "OAUTH_AUTH_SUCCESS",
        token: sessionToken,
        user,
      }).replace(/</g, "\\u003c");

      return htmlResponse(`<!doctype html>
<html lang="es">
  <head><meta charset="utf-8" /><title>Sesión iniciada</title></head>
  <body style="font-family:sans-serif;padding:24px;color:#111318;">
    <p>Autenticación exitosa para ${escapeHtmlAttr(user.name)}. Redirigiendo...</p>
    <script>
      const payload = ${safePayload};
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage(payload, "*");
        window.close();
      } else {
        window.location.replace("/?oauth_token=" + encodeURIComponent(payload.token));
      }
    </script>
  </body>
</html>`);
    } catch (err) {
      return htmlResponse(
        `<html><body style="font-family:sans-serif;padding:24px;"><h3>Error en callback Google OAuth:</h3><pre>${escapeHtmlAttr(
          err instanceof Error ? `${err.name}: ${err.message}` : String(err)
        )}</pre></body></html>`,
        500
      );
    }
  }

  if (method === "POST" && pathname === "/api/auth/local-profile") {
    try {
      if (isGoogleOAuthConfigured(env)) {
        return jsonResponse(
          {
            error:
              "Google OAuth está activo. Inicia sesión directamente con tu cuenta de Google.",
          },
          403
        );
      }
      const body = await parseJsonBody(request);
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const email = typeof body.email === "string" ? body.email.trim() : "";
      const department =
        typeof body.department === "string"
          ? body.department.trim()
          : "Dirección / UTP Guacolda";

      if (!name || !email || !email.includes("@")) {
        return jsonResponse(
          { error: "Ingresa un nombre completo y un correo electrónico válido." },
          400
        );
      }

      const repo = getRepo(env);
      const user = await repo.upsertUserFromAuth({
        email,
        name,
        authProvider: "local",
      });
      const updated = (await repo.updateUserProfile(user.id, { department })) ?? user;
      const token = await repo.createUserSession(updated.id);
      return jsonResponse({ token, user: updated });
    } catch (err) {
      return handleDatabaseError(
        err,
        "No se pudo activar el perfil institucional en la base de datos."
      );
    }
  }

  if (method === "POST" && pathname === "/api/auth/logout") {
    const token = extractBearerToken(request);
    if (token && getTursoUrl(env)) {
      await getRepo(env).revokeSessionToken(token).catch(() => {});
    }
    return jsonResponse({ ok: true });
  }

  if (method === "GET" && pathname === "/api/auth/preview-accounts") {
    try {
      if (isGoogleOAuthConfigured(env)) {
        return jsonResponse({ enabled: false, accounts: [] });
      }
      const repo = getRepo(env);
      const accounts = await repo.listAllUsers();
      return jsonResponse({ enabled: true, accounts });
    } catch (err) {
      return handleDatabaseError(err, "No se pudieron cargar las cuentas de vista previa.");
    }
  }

  if (method === "POST" && pathname === "/api/auth/preview-switch") {
    try {
      if (isGoogleOAuthConfigured(env)) {
        return jsonResponse(
          {
            error: "El cambio rápido de perfil está deshabilitado con Google OAuth activo.",
          },
          403
        );
      }
      const body = await parseJsonBody(request);
      const userId = typeof body.userId === "string" ? body.userId.trim() : "";
      if (!userId) {
        return jsonResponse({ error: "Selecciona un perfil institucional." }, 400);
      }
      const repo = getRepo(env);
      const user = await repo.getUserById(userId);
      if (!user) {
        return jsonResponse({ error: "Perfil institucional no encontrado." }, 404);
      }
      const token = await repo.createUserSession(user.id);
      return jsonResponse({ token, user });
    } catch (err) {
      return handleDatabaseError(err, "No se pudo cambiar el perfil activo.");
    }
  }

  if (method === "PATCH" && pathname === "/api/profile") {
    try {
      const repo = getRepo(env);
      const token = extractBearerToken(request);
      const user = await repo.getUserBySessionToken(token);
      if (!user) {
        return jsonResponse({ error: "Debes iniciar sesión para editar tu perfil." }, 401);
      }
      const body = await parseJsonBody(request);
      const allowedRoles: UserRole[] = ["admin", "utp", "docente", "pie"];
      const requestedRole =
        typeof body.role === "string" && allowedRoles.includes(body.role as UserRole)
          ? (body.role as UserRole)
          : undefined;

      const updated = await repo.updateUserProfile(user.id, {
        name: typeof body.name === "string" ? body.name : undefined,
        department: typeof body.department === "string" ? body.department : undefined,
        phone: typeof body.phone === "string" ? body.phone : undefined,
        role: user.role === "admin" ? requestedRole : undefined,
      });
      return jsonResponse({ user: updated });
    } catch (err) {
      return handleDatabaseError(err, "No se pudo actualizar el perfil.");
    }
  }

  // --- Directive-only Users & Roles ---
  if (method === "GET" && pathname === "/api/users") {
    try {
      const repo = getRepo(env);
      const auth = await requireDirective(request, env, repo);
      if (!auth.ok) return auth.response;
      const users = await repo.listAllUsers();
      return jsonResponse({ users });
    } catch (err) {
      return handleDatabaseError(err, "No se pudo consultar el directorio de perfiles.");
    }
  }

  if (method === "POST" && pathname === "/api/users") {
    try {
      const repo = getRepo(env);
      const auth = await requireDirective(request, env, repo);
      if (!auth.ok) return auth.response;
      const body = await parseJsonBody(request);
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const email = typeof body.email === "string" ? body.email.trim() : "";
      const allowedRoles: UserRole[] = ["admin", "utp", "docente", "pie"];
      const role =
        typeof body.role === "string" && allowedRoles.includes(body.role as UserRole)
          ? (body.role as UserRole)
          : "docente";
      if (!name || !email || !email.includes("@")) {
        return jsonResponse(
          {
            error: "Ingresa un nombre completo y un correo electrónico institucional válido.",
          },
          400
        );
      }
      const created = await repo.createUserByAdmin({
        name,
        email,
        role,
        department: typeof body.department === "string" ? body.department : undefined,
        phone: typeof body.phone === "string" ? body.phone : undefined,
        linkedTeacherId:
          typeof body.linkedTeacherId === "string" && body.linkedTeacherId.trim()
            ? body.linkedTeacherId.trim()
            : null,
      });
      return jsonResponse({ user: created }, 201);
    } catch (err) {
      if (err instanceof Error && err.message === "DUPLICATE_EMAIL") {
        return jsonResponse(
          { error: "Ya existe un usuario registrado con ese correo." },
          409
        );
      }
      return handleDatabaseError(err, "No se pudo registrar el usuario.");
    }
  }

  const userIdMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
  if (userIdMatch && method === "PATCH") {
    try {
      const repo = getRepo(env);
      const auth = await requireDirective(request, env, repo);
      if (!auth.ok) return auth.response;
      const id = decodeURIComponent(userIdMatch[1]).trim();
      if (!id) {
        return jsonResponse({ error: "ID de usuario requerido." }, 400);
      }
      const body = await parseJsonBody(request);
      const allowedRoles: UserRole[] = ["admin", "utp", "docente", "pie"];
      const role =
        typeof body.role === "string" && allowedRoles.includes(body.role as UserRole)
          ? (body.role as UserRole)
          : undefined;
      const updated = await repo.updateUserAdmin(id, {
        name: typeof body.name === "string" ? body.name : undefined,
        role,
        department: typeof body.department === "string" ? body.department : undefined,
        phone: typeof body.phone === "string" ? body.phone : undefined,
        linkedTeacherId:
          body.linkedTeacherId !== undefined
            ? body.linkedTeacherId
              ? String(body.linkedTeacherId)
              : null
            : undefined,
      });
      if (!updated) {
        return jsonResponse({ error: "Usuario no encontrado." }, 404);
      }
      return jsonResponse({ user: updated });
    } catch (err) {
      if (err instanceof Error && err.message === "LAST_ADMIN_PROTECTED") {
        return jsonResponse(
          { error: "Debe existir al menos un usuario con rol Directora / Administrador." },
          400
        );
      }
      return handleDatabaseError(err, "No se pudo actualizar el rol del usuario.");
    }
  }

  if (userIdMatch && method === "DELETE") {
    try {
      const repo = getRepo(env);
      const auth = await requireDirective(request, env, repo);
      if (!auth.ok) return auth.response;
      const id = decodeURIComponent(userIdMatch[1]).trim();
      if (!id) {
        return jsonResponse({ error: "ID de usuario requerido." }, 400);
      }
      if (auth.user && auth.user.id === id) {
        return jsonResponse({ error: "No puedes eliminar tu propia cuenta activa." }, 400);
      }
      const deleted = await repo.deleteUserByAdmin(id);
      if (!deleted) {
        return jsonResponse({ error: "Usuario no encontrado." }, 404);
      }
      return jsonResponse({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === "LAST_ADMIN_PROTECTED") {
        return jsonResponse(
          { error: "No se puede eliminar el último administrador del establecimiento." },
          400
        );
      }
      return handleDatabaseError(err, "No se pudo eliminar el usuario.");
    }
  }

  // --- Turso Database Status & School State ---
  if (method === "GET" && pathname === "/api/db/status") {
    if (!getTursoUrl(env)) {
      return jsonResponse({
        mode: "turso",
        connected: false,
        counts: { users: 0, students: 0, grades: 0, attendance: 0, hasSchoolState: false },
        lastSchoolSyncAt: null,
      });
    }
    try {
      const repo = getRepo(env);
      const auth = await requireAuthenticated(request, repo);
      if (!auth.ok) return auth.response;
      const status = await repo.getDatabaseStatus();
      return jsonResponse(status);
    } catch {
      return jsonResponse(
        {
          mode: "turso",
          connected: false,
          counts: { users: 0, students: 0, grades: 0, attendance: 0, hasSchoolState: false },
          lastSchoolSyncAt: null,
        },
        500
      );
    }
  }

  if (method === "GET" && pathname === "/api/school-state") {
    try {
      const repo = getRepo(env);
      const auth = await requireAuthenticated(request, repo);
      if (!auth.ok) return auth.response;
      const row = await repo.getSchoolStateFromDb();
      if (!row) {
        return jsonResponse({ data: null, updatedAt: null });
      }
      return jsonResponse({
        data: JSON.parse(row.payloadJson),
        updatedAt: row.updatedAt,
      });
    } catch (err) {
      return handleDatabaseError(err, "No se pudo cargar el horario desde Turso.");
    }
  }

  if (method === "PUT" && pathname === "/api/school-state") {
    try {
      const repo = getRepo(env);
      const auth = await requireDirective(request, env, repo);
      if (!auth.ok) return auth.response;
      const body = await parseJsonBody(request);
      const payload = body.data as Record<string, unknown> | undefined;
      if (!payload || typeof payload !== "object" || !Array.isArray(payload.courses)) {
        return jsonResponse({ error: "Formato de datos de horario inválido." }, 400);
      }
      const updatedAt = await repo.saveSchoolStateToDb(
        JSON.stringify(payload),
        auth.user?.email ?? "local-device"
      );
      return jsonResponse({ updatedAt });
    } catch (err) {
      return handleDatabaseError(err, "No se pudo guardar el horario en Turso.");
    }
  }

  // --- Students Database ---
  if (method === "GET" && pathname === "/api/students") {
    try {
      const repo = getRepo(env);
      const auth = await requireAuthenticated(request, repo);
      if (!auth.ok) return auth.response;
      const courseId = url.searchParams.get("courseId")?.trim() || undefined;
      const students = await repo.listStudentsFromDb(courseId);
      return jsonResponse({ students });
    } catch (err) {
      return handleDatabaseError(err, "No se pudo cargar la nómina de alumnos.");
    }
  }

  if (method === "POST" && pathname === "/api/students") {
    try {
      const repo = getRepo(env);
      const auth = await requireDirective(request, env, repo);
      if (!auth.ok) return auth.response;
      const body = await parseJsonBody(request);
      const errMsg = validateStudentInput({
        rut: String(body.rut ?? ""),
        firstName: String(body.firstName ?? ""),
        lastName: String(body.lastName ?? ""),
        courseId: String(body.courseId ?? ""),
      });
      if (errMsg) {
        return jsonResponse({ error: errMsg }, 400);
      }
      const student = await repo.createStudentInDb({
        rut: String(body.rut),
        firstName: String(body.firstName),
        lastName: String(body.lastName),
        courseId: String(body.courseId),
        email: typeof body.email === "string" ? body.email : "",
        guardianName: typeof body.guardianName === "string" ? body.guardianName : "",
        guardianPhone: typeof body.guardianPhone === "string" ? body.guardianPhone : "",
        pieSupport: Boolean(body.pieSupport),
      });
      return jsonResponse({ student }, 201);
    } catch (err) {
      return handleDatabaseError(err, "No se pudo registrar al estudiante.");
    }
  }

  const studentIdMatch = pathname.match(/^\/api\/students\/([^/]+)$/);
  if (studentIdMatch && method === "PATCH") {
    try {
      const repo = getRepo(env);
      const auth = await requireDirective(request, env, repo);
      if (!auth.ok) return auth.response;
      const id = decodeURIComponent(studentIdMatch[1]).trim();
      if (!id) {
        return jsonResponse({ error: "ID de estudiante requerido." }, 400);
      }
      const body = await parseJsonBody(request);
      const updated = await repo.updateStudentInDb(id, {
        rut: typeof body.rut === "string" ? body.rut : undefined,
        firstName: typeof body.firstName === "string" ? body.firstName : undefined,
        lastName: typeof body.lastName === "string" ? body.lastName : undefined,
        courseId: typeof body.courseId === "string" ? body.courseId : undefined,
        email: typeof body.email === "string" ? body.email : undefined,
        guardianName: typeof body.guardianName === "string" ? body.guardianName : undefined,
        guardianPhone: typeof body.guardianPhone === "string" ? body.guardianPhone : undefined,
        pieSupport: typeof body.pieSupport === "boolean" ? body.pieSupport : undefined,
        status:
          body.status === "activo" ||
          body.status === "retirado" ||
          body.status === "trasladado"
            ? body.status
            : undefined,
      });
      if (!updated) {
        return jsonResponse({ error: "Estudiante no encontrado." }, 404);
      }
      return jsonResponse({ student: updated });
    } catch (err) {
      return handleDatabaseError(err, "No se pudo actualizar al estudiante.");
    }
  }

  if (studentIdMatch && method === "DELETE") {
    try {
      const repo = getRepo(env);
      const auth = await requireDirective(request, env, repo);
      if (!auth.ok) return auth.response;
      const id = decodeURIComponent(studentIdMatch[1]).trim();
      if (!id) {
        return jsonResponse({ error: "ID de estudiante requerido." }, 400);
      }
      const deleted = await repo.deleteStudentFromDb(id);
      if (!deleted) {
        return jsonResponse({ error: "Estudiante no encontrado." }, 404);
      }
      return jsonResponse({ ok: true });
    } catch (err) {
      return handleDatabaseError(err, "No se pudo eliminar al estudiante.");
    }
  }

  // --- Gradebook ---
  if (method === "GET" && pathname === "/api/grades") {
    try {
      const repo = getRepo(env);
      const auth = await requireAuthenticated(request, repo);
      if (!auth.ok) return auth.response;
      const courseId = url.searchParams.get("courseId")?.trim() || undefined;
      const subjectId = url.searchParams.get("subjectId")?.trim() || undefined;
      const semNum = Number(url.searchParams.get("semester"));
      const semester: SemesterNumber | undefined =
        semNum === 1 || semNum === 2 ? semNum : undefined;
      const grades = await repo.listGradesFromDb({ courseId, subjectId, semester });
      return jsonResponse({ grades });
    } catch (err) {
      return handleDatabaseError(err, "No se pudieron cargar las calificaciones.");
    }
  }

  if (method === "PUT" && pathname === "/api/grades") {
    try {
      const body = await parseJsonBody(request);
      const studentId = String(body.studentId ?? "").trim();
      const courseId = String(body.courseId ?? "").trim();
      const subjectId = String(body.subjectId ?? "").trim();
      const semester: SemesterNumber = Number(body.semester) === 2 ? 2 : 1;
      const slotIndex = Number(body.slotIndex);
      const isExam = Boolean(body.isExam) || slotIndex === 99;
      const normalizedScore =
        typeof body.score === "string" || typeof body.score === "number"
          ? normalizeChileanGrade(body.score)
          : null;

      if (!studentId || !courseId || !subjectId) {
        return jsonResponse(
          { error: "Faltan datos obligatorios (alumno, curso o asignatura)." },
          400
        );
      }
      if (!Number.isInteger(slotIndex) || slotIndex < 1 || (slotIndex > 8 && slotIndex !== 99)) {
        return jsonResponse({ error: "Posición de nota inválida (1–8 o examen)." }, 400);
      }
      if (normalizedScore === null) {
        return jsonResponse(
          { error: "La calificación debe estar en la escala chilena de 1,0 a 7,0." },
          400
        );
      }

      const repo = getRepo(env);
      const auth = await authorizeTeacherScope(request, env, repo, [{ courseId, subjectId }]);
      if (!auth.ok) return auth.response;

      const grade = await repo.upsertGradeInDb({
        studentId,
        courseId,
        subjectId,
        semester,
        slotIndex: isExam ? 99 : slotIndex,
        evaluationTitle:
          typeof body.evaluationTitle === "string"
            ? body.evaluationTitle
            : isExam
              ? "Examen Semestral"
              : `Nota ${slotIndex}`,
        score: normalizedScore,
        isExam,
        updatedBy: auth.user?.email ?? "docente",
      });
      return jsonResponse({ grade });
    } catch (err) {
      return handleDatabaseError(err, "No se pudo guardar la calificación.");
    }
  }

  if (method === "DELETE" && pathname === "/api/grades") {
    try {
      const body = await parseJsonBody(request);
      const studentId = String(body.studentId ?? "").trim();
      const courseId = String(body.courseId ?? "").trim();
      const subjectId = String(body.subjectId ?? "").trim();
      const semester: SemesterNumber = Number(body.semester) === 2 ? 2 : 1;
      const slotIndex = Number(body.slotIndex);
      if (!studentId || !subjectId || !Number.isInteger(slotIndex)) {
        return jsonResponse({ error: "Parámetros inválidos para eliminar nota." }, 400);
      }

      const repo = getRepo(env);
      const auth = await authorizeTeacherScope(request, env, repo, [{ courseId, subjectId }]);
      if (!auth.ok) return auth.response;

      await repo.deleteGradeFromDb({ studentId, subjectId, semester, slotIndex });
      return jsonResponse({ ok: true });
    } catch (err) {
      return handleDatabaseError(err, "No se pudo eliminar la calificación.");
    }
  }

  // --- Attendance ---
  if (method === "GET" && pathname === "/api/attendance") {
    try {
      const repo = getRepo(env);
      const auth = await requireAuthenticated(request, repo);
      if (!auth.ok) return auth.response;
      const courseId = url.searchParams.get("courseId")?.trim() || undefined;
      const subjectId = url.searchParams.get("subjectId")?.trim() || undefined;
      const date = url.searchParams.get("date")?.trim() || undefined;
      const attendance = await repo.listAttendanceFromDb({ courseId, subjectId, date });
      return jsonResponse({ attendance });
    } catch (err) {
      return handleDatabaseError(err, "No se pudo cargar el registro de asistencia.");
    }
  }

  if (method === "PUT" && pathname === "/api/attendance") {
    try {
      const body = await parseJsonBody(request);
      const rawRecords = Array.isArray(body.records) ? body.records : [];
      if (rawRecords.length === 0) {
        return jsonResponse({ error: "Debe enviar al menos un registro de asistencia." }, 400);
      }
      const allowedStatuses: AttendanceStatus[] = [
        "presente",
        "ausente",
        "atrasado",
        "justificado",
      ];
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      const parsed: Array<{
        studentId: string;
        courseId: string;
        subjectId: string;
        date: string;
        status: AttendanceStatus;
        note?: string;
      }> = [];
      const uniquePairs = new Map<string, { courseId: string; subjectId: string }>();

      for (const rawItem of rawRecords) {
        const item = (rawItem ?? {}) as Record<string, unknown>;
        const studentId = String(item.studentId ?? "").trim();
        const courseId = String(item.courseId ?? "").trim();
        const subjectId = String(item.subjectId ?? "").trim();
        const date = String(item.date ?? "").trim();
        const status = String(item.status ?? "").trim() as AttendanceStatus;
        const note = typeof item.note === "string" ? item.note : "";

        if (!studentId || !courseId || !subjectId || !dateRegex.test(date)) {
          return jsonResponse({ error: "Registro de asistencia con formato inválido." }, 400);
        }
        if (!allowedStatuses.includes(status)) {
          return jsonResponse({ error: "Estado de asistencia no reconocido." }, 400);
        }
        parsed.push({ studentId, courseId, subjectId, date, status, note });
        uniquePairs.set(`${courseId}::${subjectId}`, { courseId, subjectId });
      }

      const repo = getRepo(env);
      const auth = await authorizeTeacherScope(
        request,
        env,
        repo,
        Array.from(uniquePairs.values())
      );
      if (!auth.ok) return auth.response;

      const saved = await repo.upsertAttendanceBatchInDb(parsed, auth.user?.email ?? "docente");
      return jsonResponse({ attendance: saved });
    } catch (err) {
      return handleDatabaseError(err, "No se pudo guardar la asistencia.");
    }
  }

  // --- Gemini Decisions API (Directive only) ---
  if (method === "POST" && pathname === "/api/decisions/evaluate-schedule") {
    try {
      const repo = getRepo(env);
      const auth = await requireDirective(request, env, repo);
      if (!auth.ok) return auth.response;
      const body = await parseJsonBody(request);
      const { scopeLabel, summary } = body;
      if (!summary || typeof summary !== "object") {
        return jsonResponse(
          { error: "Debe proporcionar el resumen estructurado del horario a evaluar." },
          400
        );
      }

      const decisionsAi = getDecisionsClient(env);
      const payloadText = JSON.stringify({
        establecimiento: "Liceo Técnico Profesional Guacolda de Chol-Chol",
        alcance: typeof scopeLabel === "string" ? scopeLabel : "Horario general",
        datos_horario: summary,
      });

      const result = await decisionsAi.decisions.create({
        model: "gemini-decision-1",
        input: [{ type: "text", text: payloadText }],
        questions: {
          cumple_equilibrio_cognitivo: {
            type: "noul",
            instructions:
              "Considerando la distribución de bloques horarios en `datos_horario`, ¿se mantiene un equilibrio cognitivo saludable evitando concentrar asignaturas altamente demandantes (como Matemática, Lengua y Literatura, Ciencias o talleres TP extensos) exclusivamente en los últimos bloques de la tarde?",
            criteria: {
              true_description:
                "Las asignaturas exigentes están bien distribuidas durante la semana y aprovechan mayoritariamente bloques de mañana o alternan con talleres/asignaturas más prácticas.",
              false_description:
                "Hay sobrecarga evidente de asignaturas de alta demanda al final de la jornada o concentración excesiva en un solo día.",
            },
          },
          cobertura_pie_adecuada: {
            type: "noul",
            instructions:
              "Evaluando el acompañamiento de Educación Diferencial (PIE) en `datos_horario`, ¿existe una cobertura pertinente en asignaturas troncales o módulos clave distribuida durante la semana?",
            criteria: {
              true_description:
                "Hay presencia efectiva de docentes de Educación Diferencial acompañando en asignaturas clave (como Lengua y Literatura, Matemática o módulos TP) de forma balanceada.",
              false_description:
                "El acompañamiento de Educación Diferencial es nulo, muy escaso para el alcance evaluado o está concentrado sin equilibrio.",
            },
          },
          apto_publicacion: {
            type: "noul",
            instructions:
              "En base a `datos_horario` (incluyendo cero infracciones normativas, cobertura de bloques requeridos, respeto de disponibilidad docente y regla de Profesor Jefe/Consejo de Curso), ¿este horario está listo para publicación oficial a la comunidad escolar?",
            criteria: {
              true_description:
                "Sin conflictos normativos graves, alta cobertura del plan de estudios y estructura horaria coherente lista para emitir.",
              false_description:
                "Presenta conflictos normativos activos, vacíos relevantes de cobertura o desbalances que requieren corrección previa.",
            },
          },
          prioridad_ajuste: {
            type: "choice",
            instructions:
              "Según `datos_horario`, ¿cuál es el área prioritaria de intervención o mejora para el administrador de horarios?",
            criteria: {
              resolucion_conflictos:
                "Existen infracciones de reglas (choques docentes, misma asignatura repetida el mismo día o conflicto de jefatura con Consejo de Curso).",
              cobertura_plan:
                "Faltan bloques obligatorios por asignar del Plan General o Plan Diferenciado TP.",
              cobertura_diferencial:
                "Falta incorporar o equilibrar el acompañamiento de profesores de Educación Diferencial (PIE).",
              equilibrio_jornada:
                "El horario cumple reglas y cobertura, pero conviene redistribuir asignaturas entre mañana y tarde.",
              sin_ajustes_urgentes:
                "El horario cumple todas las reglas, cobertura y equilibrio pedagógico sin ajustes urgentes.",
            },
          },
          calidad_pedagogica: {
            type: "score",
            instructions:
              "Evalúa la calidad pedagógica global de la organización horaria mostrada en `datos_horario` para el Liceo TP Guacolda.",
            criteria: RUBRIC_PEDAGOGICAL,
          },
          bienestar_docente: {
            type: "score",
            instructions:
              "Evalúa la sostenibilidad y el bienestar de la carga horaria docente (agrupación de bloques, respeto de disponibilidad parcial y balance diario) en `datos_horario`.",
            criteria: RUBRIC_WELLBEING,
          },
        },
      });

      if (!result.answers) {
        return jsonResponse(
          {
            error: "La evaluación no produjo resultados válidos.",
            prompt_feedback: result.prompt_feedback ?? null,
          },
          400
        );
      }

      return jsonResponse({
        answers: result.answers,
        rubrics: {
          calidad_pedagogica: RUBRIC_PEDAGOGICAL,
          bienestar_docente: RUBRIC_WELLBEING,
        },
        evaluatedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Error desconocido al evaluar el horario.";
      if (message === "MISSING_GEMINI_API_KEY") {
        return jsonResponse(
          {
            error:
              "No está configurada la clave GEMINI_API_KEY en el servidor para ejecutar la evaluación calibrada.",
          },
          503
        );
      }
      if (message === "MISSING_TURSO_DATABASE_URL") {
        return handleDatabaseError(err, message);
      }
      const status =
        typeof (err as { status?: number })?.status === "number"
          ? (err as { status: number }).status
          : 500;
      return jsonResponse(
        { error: `No se pudo completar la evaluación calibrada del horario: ${message}` },
        status >= 400 && status < 600 ? status : 500
      );
    }
  }

  if (method === "POST" && pathname === "/api/decisions/evaluate-request") {
    try {
      const repo = getRepo(env);
      const auth = await requireDirective(request, env, repo);
      if (!auth.ok) return auth.response;
      const body = await parseJsonBody(request);
      const { teacherName, teacherRole, requestText, scheduleContext } = body;
      if (!requestText || typeof requestText !== "string" || !requestText.trim()) {
        return jsonResponse(
          { error: "Debe ingresar el texto de la solicitud o restricción docente a clasificar." },
          400
        );
      }

      const decisionsAi = getDecisionsClient(env);
      const inputJson = JSON.stringify({
        docente: typeof teacherName === "string" ? teacherName : "Docente",
        rol:
          teacherRole === "diferencial"
            ? "Educación Diferencial (PIE)"
            : "Profesor de Asignatura",
        solicitud: requestText.trim(),
        contexto_actual: scheduleContext ?? {},
      });

      const result = await decisionsAi.decisions.create({
        model: "gemini-decision-1",
        input: [{ type: "text", text: inputJson }],
        questions: {
          requiere_cambio_disponibilidad: {
            type: "noul",
            instructions:
              "Según `solicitud`, ¿el docente está pidiendo modificar los días o bloques en que asiste al establecimiento (su matriz de disponibilidad)?",
            criteria: {
              true_description:
                "Solicita no asistir ciertos días, llegar más tarde, retirarse antes o bloquear bloques fijos.",
              false_description:
                "Solo solicita permuta puntual, cambio de sala, acompañamiento PIE o preferencia de asignatura sin restringir asistencia.",
            },
          },
          afecta_regla_jefatura: {
            type: "noul",
            instructions:
              "Según `solicitud` y `contexto_actual`, ¿este cambio puede entrar en conflicto con la regla de Profesor Jefe y Consejo de Curso / Orientación?",
            criteria: {
              true_description:
                "Menciona Consejo de Curso, Orientación, jefatura o mover asignaturas del profesor jefe al mismo día del consejo.",
              false_description: "No involucra jefatura ni Consejo de Curso.",
            },
          },
          categoria_solicitud: {
            type: "choice",
            instructions:
              "Clasifica el tipo de gestión administrativa que corresponde a `solicitud`.",
            criteria: {
              disponibilidad_horaria:
                "Restricción de días o bloques de asistencia del docente.",
              permuta_bloque:
                "Intercambio o traslado de una clase específica a otro día o bloque.",
              co_docencia_pie:
                "Coordinación o ajuste de acompañamiento de Educación Diferencial.",
              jefatura_consejo:
                "Ajuste relacionado con Consejo de Curso, Orientación o rol de Profesor Jefe.",
              especialidad_tp:
                "Ajuste vinculado a talleres de Gastronomía, Atención de Enfermería, Administración mención Recursos Humanos o Atención de Párvulos.",
              otra_consulta: "Otra solicitud administrativa fuera de estas categorías.",
            },
          },
          impacto_operativo: {
            type: "score",
            instructions:
              "Estima el nivel de impacto operativo en el horario escolar al atender esta `solicitud`.",
            criteria: IMPACT_RUBRIC,
          },
        },
      });

      if (!result.answers) {
        return jsonResponse(
          {
            error: "La clasificación no devolvió resultados.",
            prompt_feedback: result.prompt_feedback ?? null,
          },
          400
        );
      }

      return jsonResponse({
        answers: result.answers,
        rubrics: { impacto_operativo: IMPACT_RUBRIC },
        evaluatedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Error desconocido al clasificar la solicitud.";
      if (message === "MISSING_GEMINI_API_KEY") {
        return jsonResponse(
          {
            error:
              "No está configurada la clave GEMINI_API_KEY en el servidor para clasificar solicitudes.",
          },
          503
        );
      }
      if (message === "MISSING_TURSO_DATABASE_URL") {
        return handleDatabaseError(err, message);
      }
      const status =
        typeof (err as { status?: number })?.status === "number"
          ? (err as { status: number }).status
          : 500;
      return jsonResponse(
        { error: `No se pudo clasificar la solicitud docente: ${message}` },
        status >= 400 && status < 600 ? status : 500
      );
    }
  }

  return jsonResponse({ error: "Ruta API no encontrada." }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (
      url.pathname.startsWith("/api/") ||
      url.pathname === "/auth/google/callback" ||
      url.pathname === "/auth/google/callback/"
    ) {
      try {
        return await handleApiAndAuth(request, env);
      } catch (err) {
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
