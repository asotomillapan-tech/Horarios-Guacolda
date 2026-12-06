import type { Client } from "@libsql/client";
import type {
  AttendanceRecord,
  AttendanceStatus,
  GradeRecord,
  SemesterNumber,
  Student,
  StudentStatus,
  TursoDatabaseStatus,
  UserProfile,
  UserRole,
} from "../../src/types/academic.ts";

interface SeedCourseRoster {
  courseId: string;
  baseYearRut: number;
  subjects: string[];
  students: Array<{
    firstName: string;
    lastName: string;
    guardian: string;
    pie?: boolean;
  }>;
}

const INITIAL_ROSTERS: SeedCourseRoster[] = [
  {
    courseId: "1A",
    baseYearRut: 23410100,
    subjects: ["sub-len", "sub-map", "sub-ing", "sub-mat", "sub-his", "sub-bio"],
    students: [
      { firstName: "Martina", lastName: "Antilaf Calfuqueo", guardian: "Rosa Calfuqueo" },
      { firstName: "Benjamín", lastName: "Cayul Huenchul", guardian: "Pedro Cayul", pie: true },
      { firstName: "Sofía", lastName: "Curinao Paredes", guardian: "Elena Paredes" },
      { firstName: "Lucas", lastName: "Huaiquilao Muñoz", guardian: "Carlos Huaiquilao" },
      { firstName: "Antonia", lastName: "Millaleo Soto", guardian: "Patricia Soto", pie: true },
      { firstName: "Vicente", lastName: "Ñancupil Vargas", guardian: "Mónica Vargas" },
    ],
  },
  {
    courseId: "2A",
    baseYearRut: 22940200,
    subjects: ["sub-len", "sub-map", "sub-ing", "sub-mat", "sub-his", "sub-qui"],
    students: [
      { firstName: "Isidora", lastName: "Catrilaf Mora", guardian: "Claudia Mora" },
      { firstName: "Matías", lastName: "Cheuquepán Ríos", guardian: "Jorge Cheuquepán" },
      { firstName: "Emilia", lastName: "Llanquileo Díaz", guardian: "Sandra Díaz", pie: true },
      { firstName: "Tomás", lastName: "Marilao Figueroa", guardian: "Luis Marilao" },
      { firstName: "Florencia", lastName: "Painemal Riquelme", guardian: "Andrea Riquelme" },
      { firstName: "Joaquín", lastName: "Quidel Alarcón", guardian: "Marcela Alarcón" },
    ],
  },
  {
    courseId: "3A",
    baseYearRut: 22480300,
    subjects: ["sub-len", "sub-mat", "sub-g3-baj", "sub-g3-hig", "sub-g3-map"],
    students: [
      { firstName: "Catalina", lastName: "Ancamilla Torres", guardian: "Verónica Torres" },
      { firstName: "Agustín", lastName: "Calfunao Morales", guardian: "Héctor Calfunao" },
      { firstName: "Maite", lastName: "Huenulef Castro", guardian: "Lorena Castro", pie: true },
      { firstName: "Diego", lastName: "Levio Sanhueza", guardian: "Roberto Levio" },
      { firstName: "Trinidad", lastName: "Nahuelpán Vega", guardian: "Carmen Vega" },
      { firstName: "Bastián", lastName: "Painequeo Bravo", guardian: "Sergio Painequeo" },
    ],
  },
  {
    courseId: "3B",
    baseYearRut: 22490400,
    subjects: ["sub-len", "sub-mat", "sub-e3-cui", "sub-e3-med", "sub-e3-map"],
    students: [
      { firstName: "Amanda", lastName: "Colimil Fuentes", guardian: "Gladys Fuentes" },
      { firstName: "Cristóbal", lastName: "Curiqueo Lagos", guardian: "Manuel Curiqueo" },
      { firstName: "Josefa", lastName: "Huenchumil Vera", guardian: "Silvia Vera" },
      { firstName: "Maximiliano", lastName: "Melinao Rojas", guardian: "Fabián Melinao", pie: true },
      { firstName: "Fernanda", lastName: "Neculqueo Palma", guardian: "Ingrid Palma" },
      { firstName: "Gabriel", lastName: "Paillalef Pino", guardian: "Eduardo Paillalef" },
    ],
  },
  {
    courseId: "4A",
    baseYearRut: 21910500,
    subjects: ["sub-len", "sub-mat", "sub-g4-chi", "sub-g4-int", "sub-tp-int"],
    students: [
      { firstName: "Constanza", lastName: "Aillapán Ortiz", guardian: "Marisol Ortiz" },
      { firstName: "Ignacio", lastName: "Cañiupán Herrera", guardian: "René Cañiupán" },
      { firstName: "Javiera", lastName: "Huircán Sepúlveda", guardian: "Pamela Sepúlveda" },
      { firstName: "Nicolás", lastName: "Liempi Molina", guardian: "Raúl Liempi" },
      { firstName: "Paloma", lastName: "Mariqueo Salazar", guardian: "Susana Salazar", pie: true },
      { firstName: "Sebastián", lastName: "Raimán Cortés", guardian: "José Raimán" },
    ],
  },
  {
    courseId: "4B",
    baseYearRut: 21920600,
    subjects: ["sub-len", "sub-mat", "sub-e4-pci", "sub-e4-urg", "sub-e4-map"],
    students: [
      { firstName: "Belén", lastName: "Calbucura Araya", guardian: "Lucía Araya" },
      { firstName: "Daniel", lastName: "Chihuaicura Tapia", guardian: "Óscar Chihuaicura" },
      { firstName: "Francisca", lastName: "Lincopi Gallardo", guardian: "Margarita Gallardo" },
      { firstName: "Felipe", lastName: "Millapán Jara", guardian: "Claudio Millapán" },
      { firstName: "Rocío", lastName: "Nahuelfil Núñez", guardian: "Teresa Núñez" },
      { firstName: "Rodrigo", lastName: "Quilapán Reyes", guardian: "Miguel Quilapán", pie: true },
    ],
  },
  {
    courseId: "4C",
    baseYearRut: 21930700,
    subjects: ["sub-len", "sub-mat", "sub-a4-rem", "sub-a4-leg", "sub-tp-int"],
    students: [
      { firstName: "Camila", lastName: "Alcapán Méndez", guardian: "Beatriz Méndez" },
      { firstName: "Esteban", lastName: "Cayupán Navarro", guardian: "Arturo Cayupán" },
      { firstName: "Gabriela", lastName: "Huichalaf Valdés", guardian: "Miriam Valdés" },
      { firstName: "Javier", lastName: "Manquilef Campos", guardian: "Francisco Manquilef" },
      { firstName: "Millaray", lastName: "Pichún Flores", guardian: "Juana Flores", pie: true },
      { firstName: "Samuel", lastName: "Tranamil Guzmán", guardian: "Alfredo Tranamil" },
    ],
  },
  {
    courseId: "4D",
    baseYearRut: 21940800,
    subjects: ["sub-len", "sub-mat", "sub-p4-act", "sub-p4-map", "sub-tp-int"],
    students: [
      { firstName: "Aylen", lastName: "Calfuqueo Romero", guardian: "Cecilia Romero" },
      { firstName: "Danae", lastName: "Huenchullán Silva", guardian: "Paola Silva" },
      { firstName: "Katalina", lastName: "Llancamil Peña", guardian: "Estela Peña" },
      { firstName: "Maura", lastName: "Ñanco Espinoza", guardian: "Rosa Espinoza", pie: true },
      { firstName: "Rayen", lastName: "Paillao Sandoval", guardian: "Gloria Sandoval" },
      { firstName: "Valeria", lastName: "Quinelen Morales", guardian: "Yolanda Morales" },
    ],
  },
];

function formatSeedRut(base: number, idx: number): string {
  const num = base + idx * 137;
  const digits = String(num);
  const formatted = `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
  const dvTable = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "K"];
  return `${formatted}-${dvTable[(num + idx) % dvTable.length]}`;
}

function deterministicGrade(seed: number): number {
  const palette = [
    6.8, 6.4, 5.9, 6.2, 5.5, 4.8, 6.6, 5.2, 3.7, 6.1, 5.7, 4.4, 6.9, 5.3, 6.0, 3.5,
  ];
  return palette[Math.abs(seed) % palette.length];
}

function getRecentSchoolWeekdays(count: number): string[] {
  const dates: string[] = [];
  const cursor = new Date();
  while (dates.length < count) {
    const day = cursor.getDay();
    if (day >= 1 && day <= 5) {
      const y = cursor.getFullYear();
      const m = String(cursor.getMonth() + 1).padStart(2, "0");
      const d = String(cursor.getDate()).padStart(2, "0");
      dates.push(`${y}-${m}-${d}`);
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return dates.reverse();
}

function deterministicAttendanceStatus(seed: number): AttendanceStatus {
  const mod = Math.abs(seed) % 20;
  if (mod === 0) return "ausente";
  if (mod === 1) return "atrasado";
  if (mod === 2) return "justificado";
  if (mod === 13) return "ausente";
  return "presente";
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function hashToken(rawToken: string): Promise<string> {
  const encoded = new TextEncoder().encode(rawToken);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
  return bytesToHex(new Uint8Array(digest));
}

function generateSecureToken(byteLength = 32): string {
  const buf = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(buf);
  return bytesToBase64Url(buf);
}

function mapUserRow(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    role: (String(row.role) as UserRole) || "docente",
    department: String(row.department ?? "Unidad Técnico Pedagógica"),
    phone: String(row.phone ?? ""),
    linkedTeacherId: row.linked_teacher_id ? String(row.linked_teacher_id) : null,
    authProvider: String(row.auth_provider) === "local" ? "local" : "google",
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapAttendanceRow(row: Record<string, unknown>): AttendanceRecord {
  const rawStatus = String(row.status);
  const status: AttendanceStatus =
    rawStatus === "ausente" || rawStatus === "atrasado" || rawStatus === "justificado"
      ? rawStatus
      : "presente";
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    courseId: String(row.course_id),
    subjectId: String(row.subject_id),
    date: String(row.date),
    status,
    note: String(row.note ?? ""),
    updatedAt: String(row.updated_at),
  };
}

function mapStudentRow(row: Record<string, unknown>): Student {
  return {
    id: String(row.id),
    rut: String(row.rut),
    firstName: String(row.first_name),
    lastName: String(row.last_name),
    courseId: String(row.course_id),
    email: String(row.email ?? ""),
    guardianName: String(row.guardian_name ?? ""),
    guardianPhone: String(row.guardian_phone ?? ""),
    pieSupport: Number(row.pie_support ?? 0) === 1,
    status: (String(row.status) as StudentStatus) || "activo",
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapGradeRow(row: Record<string, unknown>): GradeRecord {
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    courseId: String(row.course_id),
    subjectId: String(row.subject_id),
    semester: Number(row.semester) === 2 ? 2 : 1,
    slotIndex: Number(row.slot_index),
    evaluationTitle: String(row.evaluation_title),
    score: Number(row.score),
    isExam: Number(row.is_exam ?? 0) === 1,
    updatedAt: String(row.updated_at),
  };
}

export interface TursoRepositoryOptions {
  getMode: () => "turso" | "local_libsql";
  isGoogleConfigured: () => boolean;
}

export function createTursoRepository(
  getClient: () => Client,
  options: TursoRepositoryOptions
) {
  let initPromise: Promise<void> | null = null;

  async function seedInstitutionalUsersIfEmpty(db: Client): Promise<void> {
    const countRes = await db.execute("SELECT COUNT(*) AS cnt FROM users");
    const count = Number(countRes.rows[0]?.cnt ?? 0);
    if (count > 0 && options.isGoogleConfigured()) return;

    const now = new Date().toISOString();
    const seededUsers: Array<{
      id: string;
      email: string;
      name: string;
      role: UserRole;
      department: string;
      linkedTeacherId: string | null;
    }> = [
      {
        id: "usr-dir-guacolda",
        email: "directora@liceoguacolda.cl",
        name: "Directora Patricia Nahuelpán",
        role: "admin",
        department: "Dirección · Liceo TP Guacolda",
        linkedTeacherId: null,
      },
      {
        id: "usr-utp-guacolda",
        email: "utp@liceoguacolda.cl",
        name: "Jefa UTP Carmen Riquelme",
        role: "utp",
        department: "Unidad Técnico Pedagógica",
        linkedTeacherId: null,
      },
      {
        id: "usr-doc-andrea",
        email: "a.huenchumil@liceoguacolda.cl",
        name: "Prof. Andrea Huenchumil",
        role: "docente",
        department: "Depto. Lenguaje · Prof. Jefe 1ºA",
        linkedTeacherId: "t-len-1",
      },
      {
        id: "usr-pie-pamela",
        email: "p.levio@liceoguacolda.cl",
        name: "Prof. Ed. Dif. Pamela Levio",
        role: "pie",
        department: "Programa de Integración Escolar (PIE)",
        linkedTeacherId: "t-pie-1",
      },
    ];

    const statements = seededUsers.map((u) => ({
      sql: `INSERT OR IGNORE INTO users (
        id, google_sub, email, name, avatar_url, role, department, phone, linked_teacher_id, auth_provider, created_at, updated_at
      ) VALUES (?, NULL, ?, ?, NULL, ?, ?, '', ?, 'local', ?, ?)`,
      args: [u.id, u.email, u.name, u.role, u.department, u.linkedTeacherId, now, now],
    }));

    await db.batch(statements, "write");
  }

  async function seedStudentsAndGradesIfEmpty(db: Client): Promise<void> {
    const countRes = await db.execute("SELECT COUNT(*) AS cnt FROM students");
    const count = Number(countRes.rows[0]?.cnt ?? 0);
    if (count > 0) return;

    const now = new Date().toISOString();
    const evalTitles = [
      "Evaluación Diagnóstica",
      "Taller Práctico 1",
      "Prueba Unidad 1",
      "Trabajo Intercultural",
      "Evaluación Sumativa 2",
    ];

    const statements: Array<{ sql: string; args: Array<string | number | null> }> = [];

    for (let cIdx = 0; cIdx < INITIAL_ROSTERS.length; cIdx++) {
      const roster = INITIAL_ROSTERS[cIdx];
      for (let sIdx = 0; sIdx < roster.students.length; sIdx++) {
        const st = roster.students[sIdx];
        const studentId = `st-${roster.courseId.toLowerCase()}-${sIdx + 1}`;
        const rut = formatSeedRut(roster.baseYearRut, sIdx);
        const emailSlug = `${st.firstName}.${st.lastName.split(" ")[0]}`
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z.]/g, "");
        const phoneTail = String(4100 + cIdx * 100 + sIdx * 13);

        statements.push({
          sql: `INSERT OR IGNORE INTO students (
            id, rut, first_name, last_name, course_id, email,
            guardian_name, guardian_phone, pie_support, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'activo', ?, ?)`,
          args: [
            studentId,
            rut,
            st.firstName,
            st.lastName,
            roster.courseId,
            `${emailSlug}@estudiantes.liceoguacolda.cl`,
            st.guardian,
            `+56 9 8${phoneTail.slice(0, 3)} ${phoneTail.slice(0, 4)}`,
            st.pie ? 1 : 0,
            now,
            now,
          ],
        });

        for (let subIdx = 0; subIdx < roster.subjects.length; subIdx++) {
          const subjectId = roster.subjects[subIdx];
          for (let slot = 1; slot <= 5; slot++) {
            const score = deterministicGrade(cIdx * 31 + sIdx * 17 + subIdx * 7 + slot * 5);
            statements.push({
              sql: `INSERT OR IGNORE INTO grades (
                id, student_id, course_id, subject_id, semester, slot_index,
                evaluation_title, score, is_exam, updated_at, updated_by
              ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, 0, ?, 'seed')`,
              args: [
                `gr-${studentId}-${subjectId}-s1-${slot}`,
                studentId,
                roster.courseId,
                subjectId,
                slot,
                evalTitles[slot - 1],
                score,
                now,
              ],
            });
          }
          if (subIdx < 2) {
            const examScore = deterministicGrade(cIdx * 19 + sIdx * 11 + subIdx * 13 + 3);
            statements.push({
              sql: `INSERT OR IGNORE INTO grades (
                id, student_id, course_id, subject_id, semester, slot_index,
                evaluation_title, score, is_exam, updated_at, updated_by
              ) VALUES (?, ?, ?, ?, 1, 99, 'Examen Semestral', ?, 1, ?, 'seed')`,
              args: [
                `gr-${studentId}-${subjectId}-s1-exam`,
                studentId,
                roster.courseId,
                subjectId,
                examScore,
                now,
              ],
            });
          }
        }
      }
    }

    await db.batch(statements, "write");
  }

  async function seedAttendanceIfEmpty(db: Client): Promise<void> {
    const countRes = await db.execute("SELECT COUNT(*) AS cnt FROM attendance");
    const count = Number(countRes.rows[0]?.cnt ?? 0);
    if (count > 0) return;

    const weekdays = getRecentSchoolWeekdays(5);
    const now = new Date().toISOString();
    const statements: Array<{ sql: string; args: Array<string | number | null> }> = [];

    for (let cIdx = 0; cIdx < INITIAL_ROSTERS.length; cIdx++) {
      const roster = INITIAL_ROSTERS[cIdx];
      const trackedSubjects = roster.subjects.slice(0, 3);
      for (let sIdx = 0; sIdx < roster.students.length; sIdx++) {
        const studentId = `st-${roster.courseId.toLowerCase()}-${sIdx + 1}`;
        for (let subIdx = 0; subIdx < trackedSubjects.length; subIdx++) {
          const subjectId = trackedSubjects[subIdx];
          for (let dIdx = 0; dIdx < weekdays.length; dIdx++) {
            const date = weekdays[dIdx];
            const status = deterministicAttendanceStatus(
              cIdx * 43 + sIdx * 19 + subIdx * 11 + dIdx * 7
            );
            statements.push({
              sql: `INSERT OR IGNORE INTO attendance (
                id, student_id, course_id, subject_id, date, status, note, updated_at, updated_by
              ) VALUES (?, ?, ?, ?, ?, ?, '', ?, 'seed')`,
              args: [
                `att-${studentId}-${subjectId}-${date}`,
                studentId,
                roster.courseId,
                subjectId,
                date,
                status,
                now,
              ],
            });
          }
        }
      }
    }

    if (statements.length > 0) {
      await db.batch(statements, "write");
    }
  }

  async function ensureTursoInitialized(): Promise<Client> {
    const db = getClient();
    if (!initPromise) {
      initPromise = (async () => {
        await db.execute(`
          CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            google_sub TEXT UNIQUE,
            email TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            avatar_url TEXT,
            role TEXT NOT NULL DEFAULT 'docente',
            department TEXT NOT NULL DEFAULT 'Unidad Técnico Pedagógica',
            phone TEXT NOT NULL DEFAULT '',
            linked_teacher_id TEXT,
            auth_provider TEXT NOT NULL DEFAULT 'google',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          )
        `);

        try {
          await db.execute("ALTER TABLE users ADD COLUMN linked_teacher_id TEXT");
        } catch {
          // Column already exists
        }

        await db.execute(`
          CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          )
        `);

        await db.execute(`
          CREATE TABLE IF NOT EXISTS school_state (
            id TEXT PRIMARY KEY,
            payload_json TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            updated_by TEXT
          )
        `);

        await db.execute(`
          CREATE TABLE IF NOT EXISTS students (
            id TEXT PRIMARY KEY,
            rut TEXT NOT NULL,
            first_name TEXT NOT NULL,
            last_name TEXT NOT NULL,
            course_id TEXT NOT NULL,
            email TEXT NOT NULL DEFAULT '',
            guardian_name TEXT NOT NULL DEFAULT '',
            guardian_phone TEXT NOT NULL DEFAULT '',
            pie_support INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'activo',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          )
        `);

        await db.execute(`
          CREATE INDEX IF NOT EXISTS idx_students_course ON students(course_id)
        `);

        await db.execute(`
          CREATE TABLE IF NOT EXISTS grades (
            id TEXT PRIMARY KEY,
            student_id TEXT NOT NULL,
            course_id TEXT NOT NULL,
            subject_id TEXT NOT NULL,
            semester INTEGER NOT NULL,
            slot_index INTEGER NOT NULL,
            evaluation_title TEXT NOT NULL,
            score REAL NOT NULL,
            is_exam INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            updated_by TEXT,
            UNIQUE(student_id, subject_id, semester, slot_index),
            FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
          )
        `);

        await db.execute(`
          CREATE INDEX IF NOT EXISTS idx_grades_course_subject ON grades(course_id, subject_id, semester)
        `);

        await db.execute(`
          CREATE TABLE IF NOT EXISTS attendance (
            id TEXT PRIMARY KEY,
            student_id TEXT NOT NULL,
            course_id TEXT NOT NULL,
            subject_id TEXT NOT NULL,
            date TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'presente',
            note TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL,
            updated_by TEXT,
            UNIQUE(student_id, course_id, subject_id, date),
            FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
          )
        `);

        await db.execute(`
          CREATE INDEX IF NOT EXISTS idx_attendance_course_subject_date ON attendance(course_id, subject_id, date)
        `);

        await seedInstitutionalUsersIfEmpty(db);
        await seedStudentsAndGradesIfEmpty(db);
        await seedAttendanceIfEmpty(db);
      })().catch((err) => {
        initPromise = null;
        throw err;
      });
    }
    await initPromise;
    return db;
  }

  async function upsertUserFromAuth(input: {
    googleSub?: string | null;
    email: string;
    name: string;
    avatarUrl?: string | null;
    authProvider: "google" | "local";
  }): Promise<UserProfile> {
    const db = await ensureTursoInitialized();
    const email = input.email.trim().toLowerCase();
    const now = new Date().toISOString();

    const existing = await db.execute({
      sql: "SELECT * FROM users WHERE email = ? LIMIT 1",
      args: [email],
    });

    if (existing.rows.length > 0) {
      const current = existing.rows[0];
      await db.execute({
        sql: `UPDATE users
              SET name = ?, avatar_url = COALESCE(?, avatar_url), google_sub = COALESCE(?, google_sub),
                  auth_provider = ?, updated_at = ?
              WHERE id = ?`,
        args: [
          input.name.trim() || String(current.name),
          input.avatarUrl ?? null,
          input.googleSub ?? null,
          input.authProvider,
          now,
          String(current.id),
        ],
      });
      const updated = await db.execute({
        sql: "SELECT * FROM users WHERE id = ? LIMIT 1",
        args: [String(current.id)],
      });
      return mapUserRow(updated.rows[0] as unknown as Record<string, unknown>);
    }

    const countRes = await db.execute("SELECT COUNT(*) AS cnt FROM users");
    const isFirstUser = Number(countRes.rows[0]?.cnt ?? 0) === 0;
    const userId = `usr-${globalThis.crypto.randomUUID()}`;
    const defaultRole: UserRole = isFirstUser ? "admin" : "docente";

    await db.execute({
      sql: `INSERT INTO users (
        id, google_sub, email, name, avatar_url, role, department, phone, auth_provider, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`,
      args: [
        userId,
        input.googleSub ?? null,
        email,
        input.name.trim() || email.split("@")[0],
        input.avatarUrl ?? null,
        defaultRole,
        isFirstUser ? "Dirección / UTP Guacolda" : "Equipo Docente",
        input.authProvider,
        now,
        now,
      ],
    });

    const created = await db.execute({
      sql: "SELECT * FROM users WHERE id = ? LIMIT 1",
      args: [userId],
    });
    return mapUserRow(created.rows[0] as unknown as Record<string, unknown>);
  }

  async function createUserSession(userId: string): Promise<string> {
    const db = await ensureTursoInitialized();
    const rawToken = generateSecureToken(32);
    const tokenHash = await hashToken(rawToken);
    const now = new Date();
    const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 7);

    await db.execute({
      sql: `INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
            VALUES (?, ?, ?, ?)`,
      args: [tokenHash, userId, expires.toISOString(), now.toISOString()],
    });
    return rawToken;
  }

  async function getUserBySessionToken(
    rawToken: string | null | undefined
  ): Promise<UserProfile | null> {
    if (!rawToken || !rawToken.trim()) return null;
    const db = await ensureTursoInitialized();
    const tokenHash = await hashToken(rawToken.trim());
    const now = new Date().toISOString();

    const res = await db.execute({
      sql: `SELECT u.*
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = ? AND s.expires_at > ?
            LIMIT 1`,
      args: [tokenHash, now],
    });

    if (res.rows.length === 0) return null;
    return mapUserRow(res.rows[0] as unknown as Record<string, unknown>);
  }

  async function revokeSessionToken(rawToken: string): Promise<void> {
    const db = await ensureTursoInitialized();
    const tokenHash = await hashToken(rawToken.trim());
    await db.execute({
      sql: "DELETE FROM sessions WHERE token_hash = ?",
      args: [tokenHash],
    });
  }

  async function updateUserProfile(
    userId: string,
    patch: {
      name?: string;
      department?: string;
      phone?: string;
      role?: UserRole;
    }
  ): Promise<UserProfile | null> {
    const db = await ensureTursoInitialized();
    const existing = await db.execute({
      sql: "SELECT * FROM users WHERE id = ? LIMIT 1",
      args: [userId],
    });
    if (existing.rows.length === 0) return null;
    const current = mapUserRow(existing.rows[0] as unknown as Record<string, unknown>);
    const allowedRoles: UserRole[] = ["admin", "utp", "docente", "pie"];
    const nextRole =
      patch.role && allowedRoles.includes(patch.role) ? patch.role : current.role;
    const now = new Date().toISOString();

    await db.execute({
      sql: `UPDATE users
            SET name = ?, department = ?, phone = ?, role = ?, updated_at = ?
            WHERE id = ?`,
      args: [
        patch.name?.trim() || current.name,
        patch.department?.trim() ?? current.department,
        patch.phone?.trim() ?? current.phone,
        nextRole,
        now,
        userId,
      ],
    });

    const updated = await db.execute({
      sql: "SELECT * FROM users WHERE id = ? LIMIT 1",
      args: [userId],
    });
    return mapUserRow(updated.rows[0] as unknown as Record<string, unknown>);
  }

  async function listAllUsers(): Promise<UserProfile[]> {
    const db = await ensureTursoInitialized();
    const res = await db.execute("SELECT * FROM users ORDER BY created_at ASC");
    return res.rows.map((r) => mapUserRow(r as unknown as Record<string, unknown>));
  }

  async function getUserById(userId: string): Promise<UserProfile | null> {
    const db = await ensureTursoInitialized();
    const res = await db.execute({
      sql: "SELECT * FROM users WHERE id = ? LIMIT 1",
      args: [userId],
    });
    if (res.rows.length === 0) return null;
    return mapUserRow(res.rows[0] as unknown as Record<string, unknown>);
  }

  async function createUserByAdmin(input: {
    email: string;
    name: string;
    role: UserRole;
    department?: string;
    phone?: string;
    linkedTeacherId?: string | null;
  }): Promise<UserProfile> {
    const db = await ensureTursoInitialized();
    const email = input.email.trim().toLowerCase();
    const existing = await db.execute({
      sql: "SELECT id FROM users WHERE email = ? LIMIT 1",
      args: [email],
    });
    if (existing.rows.length > 0) {
      throw new Error("DUPLICATE_EMAIL");
    }

    const allowedRoles: UserRole[] = ["admin", "utp", "docente", "pie"];
    const role: UserRole = allowedRoles.includes(input.role) ? input.role : "docente";
    const now = new Date().toISOString();
    const id = `usr-${globalThis.crypto.randomUUID().slice(0, 12)}`;

    await db.execute({
      sql: `INSERT INTO users (
        id, google_sub, email, name, avatar_url, role, department, phone, linked_teacher_id, auth_provider, created_at, updated_at
      ) VALUES (?, NULL, ?, ?, NULL, ?, ?, ?, ?, 'google', ?, ?)`,
      args: [
        id,
        email,
        input.name.trim(),
        role,
        (input.department ?? "").trim() ||
          (role === "admin"
            ? "Dirección"
            : role === "utp"
              ? "Unidad Técnico Pedagógica"
              : role === "pie"
                ? "Programa PIE"
                : "Equipo Docente"),
        (input.phone ?? "").trim(),
        input.linkedTeacherId ? input.linkedTeacherId.trim() : null,
        now,
        now,
      ],
    });

    const created = await db.execute({
      sql: "SELECT * FROM users WHERE id = ? LIMIT 1",
      args: [id],
    });
    return mapUserRow(created.rows[0] as unknown as Record<string, unknown>);
  }

  async function updateUserAdmin(
    userId: string,
    patch: {
      name?: string;
      role?: UserRole;
      department?: string;
      phone?: string;
      linkedTeacherId?: string | null;
    }
  ): Promise<UserProfile | null> {
    const db = await ensureTursoInitialized();
    const existing = await db.execute({
      sql: "SELECT * FROM users WHERE id = ? LIMIT 1",
      args: [userId],
    });
    if (existing.rows.length === 0) return null;
    const current = mapUserRow(existing.rows[0] as unknown as Record<string, unknown>);
    const allowedRoles: UserRole[] = ["admin", "utp", "docente", "pie"];
    const nextRole =
      patch.role && allowedRoles.includes(patch.role) ? patch.role : current.role;

    if (current.role === "admin" && nextRole !== "admin") {
      const adminsRes = await db.execute(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'"
      );
      if (Number(adminsRes.rows[0]?.cnt ?? 0) <= 1) {
        throw new Error("LAST_ADMIN_PROTECTED");
      }
    }

    const nextLinkedTeacherId =
      patch.linkedTeacherId !== undefined
        ? patch.linkedTeacherId && patch.linkedTeacherId.trim()
          ? patch.linkedTeacherId.trim()
          : null
        : current.linkedTeacherId;

    const now = new Date().toISOString();
    await db.execute({
      sql: `UPDATE users
            SET name = ?, role = ?, department = ?, phone = ?, linked_teacher_id = ?, updated_at = ?
            WHERE id = ?`,
      args: [
        patch.name?.trim() || current.name,
        nextRole,
        patch.department !== undefined ? patch.department.trim() : current.department,
        patch.phone !== undefined ? patch.phone.trim() : current.phone,
        nextLinkedTeacherId,
        now,
        userId,
      ],
    });

    const updated = await db.execute({
      sql: "SELECT * FROM users WHERE id = ? LIMIT 1",
      args: [userId],
    });
    return mapUserRow(updated.rows[0] as unknown as Record<string, unknown>);
  }

  async function deleteUserByAdmin(userId: string): Promise<boolean> {
    const db = await ensureTursoInitialized();
    const existing = await db.execute({
      sql: "SELECT role FROM users WHERE id = ? LIMIT 1",
      args: [userId],
    });
    if (existing.rows.length === 0) return false;
    if (String(existing.rows[0].role) === "admin") {
      const adminsRes = await db.execute(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'"
      );
      if (Number(adminsRes.rows[0]?.cnt ?? 0) <= 1) {
        throw new Error("LAST_ADMIN_PROTECTED");
      }
    }
    await db.execute({ sql: "DELETE FROM sessions WHERE user_id = ?", args: [userId] });
    const res = await db.execute({ sql: "DELETE FROM users WHERE id = ?", args: [userId] });
    return (res.rowsAffected ?? 0) > 0;
  }

  async function getSchoolStateFromDb(): Promise<{
    payloadJson: string;
    updatedAt: string;
  } | null> {
    const db = await ensureTursoInitialized();
    const res = await db.execute({
      sql: "SELECT payload_json, updated_at FROM school_state WHERE id = 'primary' LIMIT 1",
      args: [],
    });
    if (res.rows.length === 0) return null;
    return {
      payloadJson: String(res.rows[0].payload_json),
      updatedAt: String(res.rows[0].updated_at),
    };
  }

  async function saveSchoolStateToDb(
    payloadJson: string,
    updatedBy: string | null
  ): Promise<string> {
    const db = await ensureTursoInitialized();
    const now = new Date().toISOString();
    await db.execute({
      sql: `INSERT INTO school_state (id, payload_json, updated_at, updated_by)
            VALUES ('primary', ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              payload_json = excluded.payload_json,
              updated_at = excluded.updated_at,
              updated_by = excluded.updated_by`,
      args: [payloadJson, now, updatedBy],
    });
    return now;
  }

  async function listStudentsFromDb(courseId?: string): Promise<Student[]> {
    const db = await ensureTursoInitialized();
    const res = courseId
      ? await db.execute({
          sql: "SELECT * FROM students WHERE course_id = ? ORDER BY last_name ASC, first_name ASC",
          args: [courseId],
        })
      : await db.execute(
          "SELECT * FROM students ORDER BY course_id ASC, last_name ASC, first_name ASC"
        );
    return res.rows.map((r) => mapStudentRow(r as unknown as Record<string, unknown>));
  }

  async function createStudentInDb(input: {
    rut: string;
    firstName: string;
    lastName: string;
    courseId: string;
    email?: string;
    guardianName?: string;
    guardianPhone?: string;
    pieSupport?: boolean;
    status?: StudentStatus;
  }): Promise<Student> {
    const db = await ensureTursoInitialized();
    const id = `st-${globalThis.crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const status: StudentStatus =
      input.status === "retirado" || input.status === "trasladado"
        ? input.status
        : "activo";

    await db.execute({
      sql: `INSERT INTO students (
        id, rut, first_name, last_name, course_id, email,
        guardian_name, guardian_phone, pie_support, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        id,
        input.rut.trim(),
        input.firstName.trim(),
        input.lastName.trim(),
        input.courseId.trim(),
        (input.email ?? "").trim(),
        (input.guardianName ?? "").trim(),
        (input.guardianPhone ?? "").trim(),
        input.pieSupport ? 1 : 0,
        status,
        now,
        now,
      ],
    });

    const res = await db.execute({
      sql: "SELECT * FROM students WHERE id = ? LIMIT 1",
      args: [id],
    });
    return mapStudentRow(res.rows[0] as unknown as Record<string, unknown>);
  }

  async function updateStudentInDb(
    id: string,
    patch: {
      rut?: string;
      firstName?: string;
      lastName?: string;
      courseId?: string;
      email?: string;
      guardianName?: string;
      guardianPhone?: string;
      pieSupport?: boolean;
      status?: StudentStatus;
    }
  ): Promise<Student | null> {
    const db = await ensureTursoInitialized();
    const existing = await db.execute({
      sql: "SELECT * FROM students WHERE id = ? LIMIT 1",
      args: [id],
    });
    if (existing.rows.length === 0) return null;
    const cur = mapStudentRow(existing.rows[0] as unknown as Record<string, unknown>);
    const now = new Date().toISOString();
    const nextStatus: StudentStatus =
      patch.status === "activo" ||
      patch.status === "retirado" ||
      patch.status === "trasladado"
        ? patch.status
        : cur.status;

    await db.execute({
      sql: `UPDATE students
            SET rut = ?, first_name = ?, last_name = ?, course_id = ?, email = ?,
                guardian_name = ?, guardian_phone = ?, pie_support = ?, status = ?, updated_at = ?
            WHERE id = ?`,
      args: [
        patch.rut?.trim() || cur.rut,
        patch.firstName?.trim() || cur.firstName,
        patch.lastName?.trim() || cur.lastName,
        patch.courseId?.trim() || cur.courseId,
        patch.email !== undefined ? patch.email.trim() : cur.email,
        patch.guardianName !== undefined ? patch.guardianName.trim() : cur.guardianName,
        patch.guardianPhone !== undefined ? patch.guardianPhone.trim() : cur.guardianPhone,
        patch.pieSupport !== undefined ? (patch.pieSupport ? 1 : 0) : cur.pieSupport ? 1 : 0,
        nextStatus,
        now,
        id,
      ],
    });

    const updated = await db.execute({
      sql: "SELECT * FROM students WHERE id = ? LIMIT 1",
      args: [id],
    });
    return mapStudentRow(updated.rows[0] as unknown as Record<string, unknown>);
  }

  async function deleteStudentFromDb(id: string): Promise<boolean> {
    const db = await ensureTursoInitialized();
    await db.execute({ sql: "DELETE FROM grades WHERE student_id = ?", args: [id] });
    await db.execute({ sql: "DELETE FROM attendance WHERE student_id = ?", args: [id] });
    const res = await db.execute({ sql: "DELETE FROM students WHERE id = ?", args: [id] });
    return (res.rowsAffected ?? 0) > 0;
  }

  async function listGradesFromDb(filters?: {
    courseId?: string;
    subjectId?: string;
    semester?: SemesterNumber;
  }): Promise<GradeRecord[]> {
    const db = await ensureTursoInitialized();
    const clauses: string[] = [];
    const args: Array<string | number> = [];

    if (filters?.courseId) {
      clauses.push("course_id = ?");
      args.push(filters.courseId);
    }
    if (filters?.subjectId) {
      clauses.push("subject_id = ?");
      args.push(filters.subjectId);
    }
    if (filters?.semester) {
      clauses.push("semester = ?");
      args.push(filters.semester);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const res = await db.execute({
      sql: `SELECT * FROM grades ${where} ORDER BY student_id ASC, slot_index ASC`,
      args,
    });
    return res.rows.map((r) => mapGradeRow(r as unknown as Record<string, unknown>));
  }

  async function upsertGradeInDb(input: {
    studentId: string;
    courseId: string;
    subjectId: string;
    semester: SemesterNumber;
    slotIndex: number;
    evaluationTitle: string;
    score: number;
    isExam: boolean;
    updatedBy: string | null;
  }): Promise<GradeRecord> {
    const db = await ensureTursoInitialized();
    const now = new Date().toISOString();
    const id = `gr-${input.studentId}-${input.subjectId}-s${input.semester}-${input.slotIndex}`;

    await db.execute({
      sql: `INSERT INTO grades (
        id, student_id, course_id, subject_id, semester, slot_index,
        evaluation_title, score, is_exam, updated_at, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(student_id, subject_id, semester, slot_index) DO UPDATE SET
        course_id = excluded.course_id,
        evaluation_title = excluded.evaluation_title,
        score = excluded.score,
        is_exam = excluded.is_exam,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by`,
      args: [
        id,
        input.studentId,
        input.courseId,
        input.subjectId,
        input.semester,
        input.slotIndex,
        input.evaluationTitle.trim() ||
          (input.isExam ? "Examen Semestral" : `Evaluación ${input.slotIndex}`),
        Math.round(input.score * 10) / 10,
        input.isExam ? 1 : 0,
        now,
        input.updatedBy,
      ],
    });

    const res = await db.execute({
      sql: `SELECT * FROM grades
            WHERE student_id = ? AND subject_id = ? AND semester = ? AND slot_index = ?
            LIMIT 1`,
      args: [input.studentId, input.subjectId, input.semester, input.slotIndex],
    });
    return mapGradeRow(res.rows[0] as unknown as Record<string, unknown>);
  }

  async function deleteGradeFromDb(input: {
    studentId: string;
    subjectId: string;
    semester: SemesterNumber;
    slotIndex: number;
  }): Promise<boolean> {
    const db = await ensureTursoInitialized();
    const res = await db.execute({
      sql: `DELETE FROM grades
            WHERE student_id = ? AND subject_id = ? AND semester = ? AND slot_index = ?`,
      args: [input.studentId, input.subjectId, input.semester, input.slotIndex],
    });
    return (res.rowsAffected ?? 0) > 0;
  }

  async function listAttendanceFromDb(filters?: {
    courseId?: string;
    subjectId?: string;
    date?: string;
    studentId?: string;
  }): Promise<AttendanceRecord[]> {
    const db = await ensureTursoInitialized();
    const clauses: string[] = [];
    const args: Array<string> = [];

    if (filters?.courseId) {
      clauses.push("course_id = ?");
      args.push(filters.courseId);
    }
    if (filters?.subjectId) {
      clauses.push("subject_id = ?");
      args.push(filters.subjectId);
    }
    if (filters?.date) {
      clauses.push("date = ?");
      args.push(filters.date);
    }
    if (filters?.studentId) {
      clauses.push("student_id = ?");
      args.push(filters.studentId);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const res = await db.execute({
      sql: `SELECT * FROM attendance ${where} ORDER BY date DESC, student_id ASC`,
      args,
    });
    return res.rows.map((r) => mapAttendanceRow(r as unknown as Record<string, unknown>));
  }

  async function upsertAttendanceBatchInDb(
    records: Array<{
      studentId: string;
      courseId: string;
      subjectId: string;
      date: string;
      status: AttendanceStatus;
      note?: string;
    }>,
    updatedBy: string | null
  ): Promise<AttendanceRecord[]> {
    const db = await ensureTursoInitialized();
    if (records.length === 0) return [];
    const now = new Date().toISOString();

    const statements = records.map((rec) => {
      const id = `att-${rec.studentId}-${rec.subjectId}-${rec.date}`;
      return {
        sql: `INSERT INTO attendance (
          id, student_id, course_id, subject_id, date, status, note, updated_at, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(student_id, course_id, subject_id, date) DO UPDATE SET
          status = excluded.status,
          note = excluded.note,
          updated_at = excluded.updated_at,
          updated_by = excluded.updated_by`,
        args: [
          id,
          rec.studentId,
          rec.courseId,
          rec.subjectId,
          rec.date,
          rec.status,
          (rec.note ?? "").trim(),
          now,
          updatedBy,
        ],
      };
    });

    await db.batch(statements, "write");

    return records.map((rec) => ({
      id: `att-${rec.studentId}-${rec.subjectId}-${rec.date}`,
      studentId: rec.studentId,
      courseId: rec.courseId,
      subjectId: rec.subjectId,
      date: rec.date,
      status: rec.status,
      note: (rec.note ?? "").trim(),
      updatedAt: now,
    }));
  }

  async function getDatabaseStatus(): Promise<TursoDatabaseStatus> {
    try {
      const db = await ensureTursoInitialized();
      const [uRes, sRes, gRes, aRes, stateRes] = await Promise.all([
        db.execute("SELECT COUNT(*) AS cnt FROM users"),
        db.execute("SELECT COUNT(*) AS cnt FROM students"),
        db.execute("SELECT COUNT(*) AS cnt FROM grades"),
        db.execute("SELECT COUNT(*) AS cnt FROM attendance"),
        db.execute("SELECT updated_at FROM school_state WHERE id = 'primary' LIMIT 1"),
      ]);
      return {
        mode: options.getMode(),
        connected: true,
        counts: {
          users: Number(uRes.rows[0]?.cnt ?? 0),
          students: Number(sRes.rows[0]?.cnt ?? 0),
          grades: Number(gRes.rows[0]?.cnt ?? 0),
          attendance: Number(aRes.rows[0]?.cnt ?? 0),
          hasSchoolState: stateRes.rows.length > 0,
        },
        lastSchoolSyncAt:
          stateRes.rows.length > 0 ? String(stateRes.rows[0].updated_at) : null,
      };
    } catch {
      return {
        mode: options.getMode(),
        connected: false,
        counts: { users: 0, students: 0, grades: 0, attendance: 0, hasSchoolState: false },
        lastSchoolSyncAt: null,
      };
    }
  }

  return {
    ensureTursoInitialized,
    upsertUserFromAuth,
    createUserSession,
    getUserBySessionToken,
    revokeSessionToken,
    updateUserProfile,
    listAllUsers,
    getUserById,
    createUserByAdmin,
    updateUserAdmin,
    deleteUserByAdmin,
    getSchoolStateFromDb,
    saveSchoolStateToDb,
    listStudentsFromDb,
    createStudentInDb,
    updateStudentInDb,
    deleteStudentFromDb,
    listGradesFromDb,
    upsertGradeInDb,
    deleteGradeFromDb,
    listAttendanceFromDb,
    upsertAttendanceBatchInDb,
    getDatabaseStatus,
  };
}
