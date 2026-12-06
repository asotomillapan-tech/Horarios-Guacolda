import "dotenv/config";
import express from "express";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import {
  createStudentInDb,
  createUserByAdmin,
  createUserSession,
  deleteGradeFromDb,
  deleteStudentFromDb,
  deleteUserByAdmin,
  ensureTursoInitialized,
  getDatabaseStatus,
  getSchoolStateFromDb,
  getTursoMode,
  getUserById,
  getUserBySessionToken,
  listAllUsers,
  listAttendanceFromDb,
  listGradesFromDb,
  listStudentsFromDb,
  revokeSessionToken,
  saveSchoolStateToDb,
  updateStudentInDb,
  updateUserAdmin,
  updateUserProfile,
  upsertAttendanceBatchInDb,
  upsertGradeInDb,
  upsertUserFromAuth,
} from "./server/db/turso.ts";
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";
const OAUTH_STATE_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString("hex");

const DEV_APP_FALLBACK =
  "https://ais-dev-hlou6znmly2yng3o46a4lv-736365598371.us-east1.run.app";
const SHARED_APP_FALLBACK =
  "https://ais-pre-hlou6znmly2yng3o46a4lv-736365598371.us-east1.run.app";

function getAppBaseUrl(): string {
  const raw = process.env.APP_URL?.trim();
  if (raw && (raw.startsWith("https://") || raw.startsWith("http://"))) {
    return raw.replace(/\/+$/, "");
  }
  return DEV_APP_FALLBACK;
}

function getOAuthCallbackUrls() {
  const base = getAppBaseUrl();
  return {
    dev: `${base}/auth/google/callback`,
    shared: `${SHARED_APP_FALLBACK}/auth/google/callback`,
  };
}

function isGoogleOAuthConfigured(): boolean {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return Boolean(id && secret && id !== "MY_GOOGLE_CLIENT_ID");
}

function signOAuthState(nonce: string): string {
  const sig = crypto
    .createHmac("sha256", OAUTH_STATE_SECRET)
    .update(nonce)
    .digest("base64url");
  return `${nonce}.${sig}`;
}

function verifyOAuthState(state: string): boolean {
  const parts = state.split(".");
  if (parts.length !== 2) return false;
  const [nonce, sig] = parts;
  const expected = crypto
    .createHmac("sha256", OAUTH_STATE_SECRET)
    .update(nonce)
    .digest("base64url");
  if (sig.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

function extractBearerToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  return token || null;
}

// Minimal fallback scope table when school_state has not been synced to Turso yet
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

async function requireAuthenticated(
  req: express.Request,
  res: express.Response
): Promise<{ ok: true; user: UserProfile } | { ok: false }> {
  const token = extractBearerToken(req);
  const user = await getUserBySessionToken(token);
  if (!user) {
    res.status(401).json({
      error: "Inicia sesión para acceder a la información del establecimiento.",
    });
    return { ok: false };
  }
  return { ok: true, user };
}

async function requireDirective(
  req: express.Request,
  res: express.Response
): Promise<{ ok: true; user: UserProfile | null } | { ok: false }> {
  const token = extractBearerToken(req);
  const user = await getUserBySessionToken(token);
  if (isGoogleOAuthConfigured() && !user) {
    res.status(401).json({ error: "Autenticación institucional requerida." });
    return { ok: false };
  }
  if (user && !isDirectiveRole(user.role)) {
    res.status(403).json({
      error: "Acceso denegado: esta acción está reservada a Dirección o UTP.",
    });
    return { ok: false };
  }
  return { ok: true, user };
}

async function authorizeTeacherScope(
  req: express.Request,
  res: express.Response,
  pairs: Array<{ courseId: string; subjectId: string }>
): Promise<{ ok: true; user: UserProfile | null } | { ok: false }> {
  const token = extractBearerToken(req);
  const user = await getUserBySessionToken(token);
  if (isGoogleOAuthConfigured() && !user) {
    res.status(401).json({ error: "Autenticación institucional requerida." });
    return { ok: false };
  }
  if (!user || isDirectiveRole(user.role)) {
    return { ok: true, user };
  }

  const stateRow = await getSchoolStateFromDb();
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
      res.status(403).json({
        error:
          "Tu perfil docente no está vinculado a cursos asignados. Solicita configuración a Dirección o UTP.",
      });
      return { ok: false };
    }
    for (const pair of pairs) {
      if (!canTeacherManageCourseSubject(teacher, pair.courseId, pair.subjectId, schoolData)) {
        res.status(403).json({
          error:
            "Acceso denegado: solo puedes registrar calificaciones o asistencia en tus cursos y asignaturas asignadas.",
        });
        return { ok: false };
      }
    }
    return { ok: true, user };
  }

  // Fallback when school_state hasn't been synced yet
  const fallbackScope = user.linkedTeacherId
    ? SEED_TEACHER_FALLBACK_SCOPES[user.linkedTeacherId]
    : undefined;
  if (!fallbackScope) {
    res.status(403).json({
      error:
        "Tu perfil docente no tiene cursos vinculados en el sistema. Solicita asignación a Dirección o UTP.",
    });
    return { ok: false };
  }
  for (const pair of pairs) {
    const courseOk =
      !pair.courseId || fallbackScope.courseIds.includes(pair.courseId);
    const subjectOk = fallbackScope.subjectIds.includes(pair.subjectId);
    if (!courseOk || !subjectOk) {
      res.status(403).json({
        error:
          "Acceso denegado: solo puedes registrar calificaciones o asistencia en tus cursos y asignaturas asignadas.",
      });
      return { ok: false };
    }
  }
  return { ok: true, user };
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getDecisionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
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

async function startServer() {
  try {
    await ensureTursoInitialized();
  } catch (err) {
    console.error("Aviso: fallo inicial de base de datos, se reintentará bajo demanda:", err);
  }
  const app = express();
  app.use(express.json({ limit: "4mb" }));

  // --- Auth & Profile Routes (Google OAuth 2.0 Popup Flow + Turso Sessions) ---
  app.get("/api/auth/me", async (req, res) => {
    try {
      const token = extractBearerToken(req);
      const user = await getUserBySessionToken(token);
      const dbStatus = await getDatabaseStatus();
      res.json({
        user,
        authConfig: {
          googleConfigured: isGoogleOAuthConfigured(),
          tursoMode: dbStatus.mode,
          tursoConnected: dbStatus.connected,
          callbackUrls: getOAuthCallbackUrls(),
        },
      });
    } catch {
      res.status(500).json({ error: "No se pudo consultar la sesión actual." });
    }
  });

  app.get("/api/auth/google/url", (_req, res) => {
    const callbackUrls = getOAuthCallbackUrls();
    if (!isGoogleOAuthConfigured()) {
      res.json({
        configured: false,
        callbackUrls,
      });
      return;
    }

    const nonce = crypto.randomBytes(16).toString("base64url");
    const state = signOAuthState(nonce);
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      redirect_uri: callbackUrls.dev,
      response_type: "code",
      scope: "openid email profile",
      access_type: "online",
      prompt: "select_account",
      state,
    });

    res.json({
      configured: true,
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      callbackUrls,
    });
  });

  const handleGoogleCallback = async (
    req: express.Request,
    res: express.Response
  ) => {
    try {
      const code = typeof req.query.code === "string" ? req.query.code : "";
      const state = typeof req.query.state === "string" ? req.query.state : "";

      if (!code || !state || !verifyOAuthState(state)) {
        res
          .status(400)
          .send(
            "<html><body><p>Solicitud de autenticación inválida o expirada. Cierra esta ventana e intenta nuevamente.</p></body></html>"
          );
        return;
      }

      if (!isGoogleOAuthConfigured()) {
        res
          .status(503)
          .send(
            "<html><body><p>Google OAuth no está configurado en el servidor.</p></body></html>"
          );
        return;
      }

      const redirectUri = getOAuthCallbackUrls().dev;
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
          client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }),
      });

      if (!tokenRes.ok) {
        res
          .status(401)
          .send(
            "<html><body><p>No se pudo validar el código con Google. Verifica las URLs autorizadas.</p></body></html>"
          );
        return;
      }

      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      if (!tokenJson.access_token) {
        res
          .status(401)
          .send(
            "<html><body><p>Google no devolvió un token de acceso válido.</p></body></html>"
          );
        return;
      }

      const profileRes = await fetch(
        "https://www.googleapis.com/oauth2/v3/userinfo",
        {
          headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        }
      );
      if (!profileRes.ok) {
        res
          .status(401)
          .send(
            "<html><body><p>No se pudo obtener el perfil de usuario desde Google.</p></body></html>"
          );
        return;
      }

      const profile = (await profileRes.json()) as {
        sub?: string;
        email?: string;
        name?: string;
        picture?: string;
      };
      if (!profile.email) {
        res
          .status(400)
          .send(
            "<html><body><p>La cuenta de Google no proporcionó correo electrónico.</p></body></html>"
          );
        return;
      }

      const user = await upsertUserFromAuth({
        googleSub: profile.sub ?? null,
        email: profile.email,
        name: profile.name || profile.email.split("@")[0],
        avatarUrl: profile.picture ?? null,
        authProvider: "google",
      });
      const sessionToken = await createUserSession(user.id);
      const safePayload = JSON.stringify({
        type: "OAUTH_AUTH_SUCCESS",
        token: sessionToken,
        user,
      }).replace(/</g, "\\u003c");

      res.send(`<!doctype html>
<html lang="es">
  <head><meta charset="utf-8" /><title>Sesión iniciada</title></head>
  <body style="font-family:sans-serif;padding:24px;color:#111318;">
    <p>Autenticación exitosa para ${escapeHtmlAttr(user.name)}. Cerrando ventana...</p>
    <script>
      if (window.opener) {
        window.opener.postMessage(${safePayload}, "*");
        window.close();
      } else {
        window.location.href = "/perfil";
      }
    </script>
  </body>
</html>`);
    } catch {
      res
        .status(500)
        .send(
          "<html><body><p>Ocurrió un error al completar el inicio de sesión con Google.</p></body></html>"
        );
    }
  };

  app.get(["/auth/google/callback", "/auth/google/callback/"], handleGoogleCallback);

  // Preview/initial-setup institutional profile activation when Google OAuth Secrets are not yet configured
  app.post("/api/auth/local-profile", async (req, res) => {
    try {
      if (isGoogleOAuthConfigured()) {
        res.status(403).json({
          error:
            "Google OAuth está activo. Inicia sesión directamente con tu cuenta de Google.",
        });
        return;
      }
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
      const department =
        typeof req.body?.department === "string"
          ? req.body.department.trim()
          : "Dirección / UTP Guacolda";

      if (!name || !email || !email.includes("@")) {
        res.status(400).json({
          error: "Ingresa un nombre completo y un correo electrónico válido.",
        });
        return;
      }

      const user = await upsertUserFromAuth({
        email,
        name,
        authProvider: "local",
      });
      const updated =
        (await updateUserProfile(user.id, { department })) ?? user;
      const token = await createUserSession(updated.id);
      res.json({ token, user: updated });
    } catch {
      res
        .status(500)
        .json({ error: "No se pudo activar el perfil institucional en la base de datos." });
    }
  });

  app.post("/api/auth/logout", async (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      await revokeSessionToken(token).catch(() => {});
    }
    res.json({ ok: true });
  });

  // Preview institutional role switcher (strictly disabled when Google OAuth is configured)
  app.get("/api/auth/preview-accounts", async (_req, res) => {
    try {
      if (isGoogleOAuthConfigured()) {
        res.json({ enabled: false, accounts: [] });
        return;
      }
      const accounts = await listAllUsers();
      res.json({ enabled: true, accounts });
    } catch {
      res.status(500).json({ error: "No se pudieron cargar las cuentas de vista previa." });
    }
  });

  app.post("/api/auth/preview-switch", async (req, res) => {
    try {
      if (isGoogleOAuthConfigured()) {
        res.status(403).json({
          error: "El cambio rápido de perfil está deshabilitado con Google OAuth activo.",
        });
        return;
      }
      const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
      if (!userId) {
        res.status(400).json({ error: "Selecciona un perfil institucional." });
        return;
      }
      const user = await getUserById(userId);
      if (!user) {
        res.status(404).json({ error: "Perfil institucional no encontrado." });
        return;
      }
      const token = await createUserSession(user.id);
      res.json({ token, user });
    } catch {
      res.status(500).json({ error: "No se pudo cambiar el perfil activo." });
    }
  });

  app.patch("/api/profile", async (req, res) => {
    try {
      const token = extractBearerToken(req);
      const user = await getUserBySessionToken(token);
      if (!user) {
        res.status(401).json({
          error: "Debes iniciar sesión para editar tu perfil.",
        });
        return;
      }

      const allowedRoles: UserRole[] = ["admin", "utp", "docente", "pie"];
      const requestedRole =
        typeof req.body?.role === "string" &&
        allowedRoles.includes(req.body.role as UserRole)
          ? (req.body.role as UserRole)
          : undefined;

      const updated = await updateUserProfile(user.id, {
        name: typeof req.body?.name === "string" ? req.body.name : undefined,
        department:
          typeof req.body?.department === "string"
            ? req.body.department
            : undefined,
        phone: typeof req.body?.phone === "string" ? req.body.phone : undefined,
        role: user.role === "admin" ? requestedRole : undefined,
      });

      res.json({ user: updated });
    } catch {
      res.status(500).json({ error: "No se pudo actualizar el perfil." });
    }
  });

  // --- Directive-only User & Role Management (Gestión de Usuarios y Roles) ---
  app.get("/api/users", async (req, res) => {
    try {
      const auth = await requireDirective(req, res);
      if (!auth.ok) return;
      const users = await listAllUsers();
      res.json({ users });
    } catch {
      res.status(500).json({ error: "No se pudo consultar el directorio de perfiles." });
    }
  });

  app.post("/api/users", async (req, res) => {
    try {
      const auth = await requireDirective(req, res);
      if (!auth.ok) return;
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
      const allowedRoles: UserRole[] = ["admin", "utp", "docente", "pie"];
      const role =
        typeof req.body?.role === "string" &&
        allowedRoles.includes(req.body.role as UserRole)
          ? (req.body.role as UserRole)
          : "docente";
      if (!name || !email || !email.includes("@")) {
        res.status(400).json({
          error: "Ingresa un nombre completo y un correo electrónico institucional válido.",
        });
        return;
      }
      const created = await createUserByAdmin({
        name,
        email,
        role,
        department: typeof req.body?.department === "string" ? req.body.department : undefined,
        phone: typeof req.body?.phone === "string" ? req.body.phone : undefined,
        linkedTeacherId:
          typeof req.body?.linkedTeacherId === "string" && req.body.linkedTeacherId.trim()
            ? req.body.linkedTeacherId.trim()
            : null,
      });
      res.status(201).json({ user: created });
    } catch (err) {
      if (err instanceof Error && err.message === "DUPLICATE_EMAIL") {
        res.status(409).json({ error: "Ya existe un usuario registrado con ese correo." });
        return;
      }
      res.status(500).json({ error: "No se pudo registrar el usuario." });
    }
  });

  app.patch("/api/users/:id", async (req, res) => {
    try {
      const auth = await requireDirective(req, res);
      if (!auth.ok) return;
      const id = req.params.id?.trim();
      if (!id) {
        res.status(400).json({ error: "ID de usuario requerido." });
        return;
      }
      const allowedRoles: UserRole[] = ["admin", "utp", "docente", "pie"];
      const role =
        typeof req.body?.role === "string" &&
        allowedRoles.includes(req.body.role as UserRole)
          ? (req.body.role as UserRole)
          : undefined;
      const updated = await updateUserAdmin(id, {
        name: typeof req.body?.name === "string" ? req.body.name : undefined,
        role,
        department: typeof req.body?.department === "string" ? req.body.department : undefined,
        phone: typeof req.body?.phone === "string" ? req.body.phone : undefined,
        linkedTeacherId:
          req.body?.linkedTeacherId !== undefined
            ? req.body.linkedTeacherId
              ? String(req.body.linkedTeacherId)
              : null
            : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: "Usuario no encontrado." });
        return;
      }
      res.json({ user: updated });
    } catch (err) {
      if (err instanceof Error && err.message === "LAST_ADMIN_PROTECTED") {
        res.status(400).json({
          error: "Debe existir al menos un usuario con rol Directora / Administrador.",
        });
        return;
      }
      res.status(500).json({ error: "No se pudo actualizar el rol del usuario." });
    }
  });

  app.delete("/api/users/:id", async (req, res) => {
    try {
      const auth = await requireDirective(req, res);
      if (!auth.ok) return;
      const id = req.params.id?.trim();
      if (!id) {
        res.status(400).json({ error: "ID de usuario requerido." });
        return;
      }
      if (auth.user && auth.user.id === id) {
        res.status(400).json({ error: "No puedes eliminar tu propia cuenta activa." });
        return;
      }
      const deleted = await deleteUserByAdmin(id);
      if (!deleted) {
        res.status(404).json({ error: "Usuario no encontrado." });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === "LAST_ADMIN_PROTECTED") {
        res.status(400).json({
          error: "No se puede eliminar el último administrador del establecimiento.",
        });
        return;
      }
      res.status(500).json({ error: "No se pudo eliminar el usuario." });
    }
  });

  // --- Turso Database Status & Timetable State Sync ---
  app.get("/api/db/status", async (req, res) => {
    try {
      const auth = await requireAuthenticated(req, res);
      if (!auth.ok) return;
      const status = await getDatabaseStatus();
      res.json(status);
    } catch {
      res.status(500).json({
        mode: getTursoMode(),
        connected: false,
        counts: { users: 0, students: 0, grades: 0, attendance: 0, hasSchoolState: false },
        lastSchoolSyncAt: null,
      });
    }
  });

  app.get("/api/school-state", async (req, res) => {
    try {
      const auth = await requireAuthenticated(req, res);
      if (!auth.ok) return;
      const row = await getSchoolStateFromDb();
      if (!row) {
        res.json({ data: null, updatedAt: null });
        return;
      }
      res.json({
        data: JSON.parse(row.payloadJson),
        updatedAt: row.updatedAt,
      });
    } catch {
      res.status(500).json({ error: "No se pudo cargar el horario desde Turso." });
    }
  });

  app.put("/api/school-state", async (req, res) => {
    try {
      const auth = await requireDirective(req, res);
      if (!auth.ok) return;
      const payload = req.body?.data;
      if (!payload || typeof payload !== "object" || !Array.isArray(payload.courses)) {
        res.status(400).json({ error: "Formato de datos de horario inválido." });
        return;
      }
      const updatedAt = await saveSchoolStateToDb(
        JSON.stringify(payload),
        auth.user?.email ?? "local-device"
      );
      res.json({ updatedAt });
    } catch {
      res.status(500).json({ error: "No se pudo guardar el horario en Turso." });
    }
  });

  // --- Students Database (Base de Datos de Alumnos) ---
  app.get("/api/students", async (req, res) => {
    try {
      const auth = await requireAuthenticated(req, res);
      if (!auth.ok) return;
      const courseId =
        typeof req.query.courseId === "string" && req.query.courseId.trim()
          ? req.query.courseId.trim()
          : undefined;
      const students = await listStudentsFromDb(courseId);
      res.json({ students });
    } catch {
      res.status(500).json({ error: "No se pudo cargar la nómina de alumnos." });
    }
  });

  app.post("/api/students", async (req, res) => {
    try {
      const auth = await requireDirective(req, res);
      if (!auth.ok) return;
      const body = req.body ?? {};
      const err = validateStudentInput({
        rut: String(body.rut ?? ""),
        firstName: String(body.firstName ?? ""),
        lastName: String(body.lastName ?? ""),
        courseId: String(body.courseId ?? ""),
      });
      if (err) {
        res.status(400).json({ error: err });
        return;
      }
      const student = await createStudentInDb({
        rut: String(body.rut),
        firstName: String(body.firstName),
        lastName: String(body.lastName),
        courseId: String(body.courseId),
        email: typeof body.email === "string" ? body.email : "",
        guardianName: typeof body.guardianName === "string" ? body.guardianName : "",
        guardianPhone: typeof body.guardianPhone === "string" ? body.guardianPhone : "",
        pieSupport: Boolean(body.pieSupport),
      });
      res.status(201).json({ student });
    } catch {
      res.status(500).json({ error: "No se pudo registrar al estudiante." });
    }
  });

  app.patch("/api/students/:id", async (req, res) => {
    try {
      const auth = await requireDirective(req, res);
      if (!auth.ok) return;
      const id = req.params.id?.trim();
      if (!id) {
        res.status(400).json({ error: "ID de estudiante requerido." });
        return;
      }
      const body = req.body ?? {};
      const updated = await updateStudentInDb(id, {
        rut: typeof body.rut === "string" ? body.rut : undefined,
        firstName: typeof body.firstName === "string" ? body.firstName : undefined,
        lastName: typeof body.lastName === "string" ? body.lastName : undefined,
        courseId: typeof body.courseId === "string" ? body.courseId : undefined,
        email: typeof body.email === "string" ? body.email : undefined,
        guardianName:
          typeof body.guardianName === "string" ? body.guardianName : undefined,
        guardianPhone:
          typeof body.guardianPhone === "string" ? body.guardianPhone : undefined,
        pieSupport:
          typeof body.pieSupport === "boolean" ? body.pieSupport : undefined,
        status:
          body.status === "activo" ||
          body.status === "retirado" ||
          body.status === "trasladado"
            ? body.status
            : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: "Estudiante no encontrado." });
        return;
      }
      res.json({ student: updated });
    } catch {
      res.status(500).json({ error: "No se pudo actualizar al estudiante." });
    }
  });

  app.delete("/api/students/:id", async (req, res) => {
    try {
      const auth = await requireDirective(req, res);
      if (!auth.ok) return;
      const id = req.params.id?.trim();
      if (!id) {
        res.status(400).json({ error: "ID de estudiante requerido." });
        return;
      }
      const deleted = await deleteStudentFromDb(id);
      if (!deleted) {
        res.status(404).json({ error: "Estudiante no encontrado." });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: "No se pudo eliminar al estudiante." });
    }
  });

  // --- Gradebook (Libro de Notas) ---
  app.get("/api/grades", async (req, res) => {
    try {
      const auth = await requireAuthenticated(req, res);
      if (!auth.ok) return;
      const courseId =
        typeof req.query.courseId === "string" && req.query.courseId.trim()
          ? req.query.courseId.trim()
          : undefined;
      const subjectId =
        typeof req.query.subjectId === "string" && req.query.subjectId.trim()
          ? req.query.subjectId.trim()
          : undefined;
      const semNum = Number(req.query.semester);
      const semester: SemesterNumber | undefined =
        semNum === 1 || semNum === 2 ? semNum : undefined;

      const grades = await listGradesFromDb({ courseId, subjectId, semester });
      res.json({ grades });
    } catch {
      res.status(500).json({ error: "No se pudieron cargar las calificaciones." });
    }
  });

  app.put("/api/grades", async (req, res) => {
    try {
      const body = req.body ?? {};
      const studentId = String(body.studentId ?? "").trim();
      const courseId = String(body.courseId ?? "").trim();
      const subjectId = String(body.subjectId ?? "").trim();
      const semester: SemesterNumber = Number(body.semester) === 2 ? 2 : 1;
      const slotIndex = Number(body.slotIndex);
      const isExam = Boolean(body.isExam) || slotIndex === 99;
      const normalizedScore = normalizeChileanGrade(body.score);

      if (!studentId || !courseId || !subjectId) {
        res.status(400).json({
          error: "Faltan datos obligatorios (alumno, curso o asignatura).",
        });
        return;
      }
      if (!Number.isInteger(slotIndex) || (slotIndex < 1 || (slotIndex > 8 && slotIndex !== 99))) {
        res.status(400).json({ error: "Posición de nota inválida (1–8 o examen)." });
        return;
      }
      if (normalizedScore === null) {
        res.status(400).json({
          error: "La calificación debe estar en la escala chilena de 1,0 a 7,0.",
        });
        return;
      }

      const auth = await authorizeTeacherScope(req, res, [{ courseId, subjectId }]);
      if (!auth.ok) return;

      const grade = await upsertGradeInDb({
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
      res.json({ grade });
    } catch {
      res.status(500).json({ error: "No se pudo guardar la calificación." });
    }
  });

  app.delete("/api/grades", async (req, res) => {
    try {
      const body = req.body ?? {};
      const studentId = String(body.studentId ?? "").trim();
      const courseId = String(body.courseId ?? "").trim();
      const subjectId = String(body.subjectId ?? "").trim();
      const semester: SemesterNumber = Number(body.semester) === 2 ? 2 : 1;
      const slotIndex = Number(body.slotIndex);
      if (!studentId || !subjectId || !Number.isInteger(slotIndex)) {
        res.status(400).json({ error: "Parámetros inválidos para eliminar nota." });
        return;
      }

      const auth = await authorizeTeacherScope(req, res, [{ courseId, subjectId }]);
      if (!auth.ok) return;

      await deleteGradeFromDb({ studentId, subjectId, semester, slotIndex });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: "No se pudo eliminar la calificación." });
    }
  });

  // --- Attendance (Control de Asistencia por Curso y Asignatura) ---
  app.get("/api/attendance", async (req, res) => {
    try {
      const auth = await requireAuthenticated(req, res);
      if (!auth.ok) return;
      const courseId =
        typeof req.query.courseId === "string" && req.query.courseId.trim()
          ? req.query.courseId.trim()
          : undefined;
      const subjectId =
        typeof req.query.subjectId === "string" && req.query.subjectId.trim()
          ? req.query.subjectId.trim()
          : undefined;
      const date =
        typeof req.query.date === "string" && req.query.date.trim()
          ? req.query.date.trim()
          : undefined;
      const attendance = await listAttendanceFromDb({ courseId, subjectId, date });
      res.json({ attendance });
    } catch {
      res.status(500).json({ error: "No se pudo cargar el registro de asistencia." });
    }
  });

  app.put("/api/attendance", async (req, res) => {
    try {
      const rawRecords = Array.isArray(req.body?.records) ? req.body.records : [];
      if (rawRecords.length === 0) {
        res.status(400).json({ error: "Debe enviar al menos un registro de asistencia." });
        return;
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

      for (const item of rawRecords) {
        const studentId = String(item?.studentId ?? "").trim();
        const courseId = String(item?.courseId ?? "").trim();
        const subjectId = String(item?.subjectId ?? "").trim();
        const date = String(item?.date ?? "").trim();
        const status = String(item?.status ?? "").trim() as AttendanceStatus;
        const note = typeof item?.note === "string" ? item.note : "";

        if (!studentId || !courseId || !subjectId || !dateRegex.test(date)) {
          res.status(400).json({ error: "Registro de asistencia con formato inválido." });
          return;
        }
        if (!allowedStatuses.includes(status)) {
          res.status(400).json({ error: "Estado de asistencia no reconocido." });
          return;
        }
        parsed.push({ studentId, courseId, subjectId, date, status, note });
        uniquePairs.set(`${courseId}::${subjectId}`, { courseId, subjectId });
      }

      const auth = await authorizeTeacherScope(req, res, Array.from(uniquePairs.values()));
      if (!auth.ok) return;

      const saved = await upsertAttendanceBatchInDb(parsed, auth.user?.email ?? "docente");
      res.json({ attendance: saved });
    } catch {
      res.status(500).json({ error: "No se pudo guardar la asistencia." });
    }
  });

  app.post("/api/decisions/evaluate-schedule", async (req, res) => {
    try {
      const auth = await requireDirective(req, res);
      if (!auth.ok) return;
      const { scopeLabel, summary } = req.body ?? {};
      if (!summary || typeof summary !== "object") {
        res.status(400).json({
          error: "Debe proporcionar el resumen estructurado del horario a evaluar.",
        });
        return;
      }

      const decisionsAi = getDecisionsClient();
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
        res.status(400).json({
          error: "La evaluación no produjo resultados válidos.",
          prompt_feedback: result.prompt_feedback ?? null,
        });
        return;
      }

      res.json({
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
        res.status(503).json({
          error:
            "No está configurada la clave GEMINI_API_KEY en el servidor para ejecutar la evaluación calibrada.",
        });
        return;
      }
      const status =
        typeof (err as { status?: number })?.status === "number"
          ? (err as { status: number }).status
          : 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: `No se pudo completar la evaluación calibrada del horario: ${message}`,
      });
    }
  });

  app.post("/api/decisions/evaluate-request", async (req, res) => {
    try {
      const auth = await requireDirective(req, res);
      if (!auth.ok) return;
      const { teacherName, teacherRole, requestText, scheduleContext } = req.body ?? {};
      if (!requestText || typeof requestText !== "string" || !requestText.trim()) {
        res.status(400).json({
          error: "Debe ingresar el texto de la solicitud o restricción docente a clasificar.",
        });
        return;
      }

      const decisionsAi = getDecisionsClient();
      const inputJson = JSON.stringify({
        docente: typeof teacherName === "string" ? teacherName : "Docente",
        rol: teacherRole === "diferencial" ? "Educación Diferencial (PIE)" : "Profesor de Asignatura",
        solicitud: requestText.trim(),
        contexto_actual: scheduleContext ?? {},
      });

      const IMPACT_RUBRIC = [
        "Impacto mínimo: se resuelve ajustando un bloque sin afectar otros cursos.",
        "Impacto bajo: requiere permutar 1 o 2 bloques dentro de la misma jornada.",
        "Impacto moderado: involucra disponibilidad de otro docente o cambio de día.",
        "Impacto alto: afecta jefatura, Consejo de Curso o talleres de especialidad TP.",
        "Impacto crítico: requiere reorganización amplia del horario semanal.",
      ];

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
              false_description:
                "No involucra jefatura ni Consejo de Curso.",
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
        res.status(400).json({
          error: "La clasificación no devolvió resultados.",
          prompt_feedback: result.prompt_feedback ?? null,
        });
        return;
      }

      res.json({
        answers: result.answers,
        rubrics: { impacto_operativo: IMPACT_RUBRIC },
        evaluatedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Error desconocido al clasificar la solicitud.";
      if (message === "MISSING_GEMINI_API_KEY") {
        res.status(503).json({
          error:
            "No está configurada la clave GEMINI_API_KEY en el servidor para clasificar solicitudes.",
        });
        return;
      }
      const status =
        typeof (err as { status?: number })?.status === "number"
          ? (err as { status: number }).status
          : 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: `No se pudo clasificar la solicitud docente: ${message}`,
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    });

    // Vite 8 in middlewareMode still injects /@vite/client which tries to connect to ws://...:24678.
    // Since HMR is disabled behind the HTTPS proxy, serve a clean WebSocket-free client shim
    // that preserves full dev CSS injection (updateStyle/removeStyle) and no-op HMR hooks.
    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript").send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (!url.startsWith(".") && !url.startsWith("/")) return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + hash;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Horarios Liceo TP Guacolda escuchando en http://0.0.0.0:${PORT}`);
  });
}

startServer();
