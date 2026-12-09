import {
  CourseSubjectRequirement,
  DAYS_OF_WEEK,
  DayBlockSchedule,
  DayOfWeek,
  SchoolData,
  Subject,
  SubjectPlanType,
  TimeBlock,
} from "../types/schedule";
import { createInitialGuacoldaData } from "../data/seedGuacolda";
import { isBlockEnabledOnDay, parseTimeToMinutes } from "./schedulerRules";

const STORAGE_KEY = "liceo_guacolda_horarios_v4";
const META_KEY = "liceo_guacolda_horarios_meta_v4";
const SNAPSHOTS_KEY = "liceo_guacolda_snapshots_v1";

const IDB_NAME = "LiceoGuacoldaHorariosDB";
const IDB_VERSION = 1;
const IDB_STORE = "kv";
const IDB_CURRENT_KEY = "current_state";
const IDB_SNAPSHOTS_KEY = "snapshots";
const MAX_LOCAL_SNAPSHOTS = 12;

export interface LocalSnapshot {
  id: string;
  name: string;
  savedAt: string;
  courseCount: number;
  teacherCount: number;
  entryCount: number;
  data: SchoolData;
}

export interface PersistedEnvelope {
  data: SchoolData;
  savedAt: string;
}

/**
 * Pure validator & normalizer for SchoolData loaded from localStorage, IndexedDB, or JSON backup files.
 * Safely migrates legacy schemas (planType -> planTypes, weeklyBlocks -> weeklyHours, missing courseIds).
 */
export function normalizeSchoolData(raw: unknown): SchoolData | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = raw as Partial<SchoolData>;
  if (
    !Array.isArray(parsed.blocks) ||
    !Array.isArray(parsed.courses) ||
    !Array.isArray(parsed.subjects) ||
    !Array.isArray(parsed.teachers) ||
    !Array.isArray(parsed.requirements) ||
    !Array.isArray(parsed.entries)
  ) {
    return null;
  }

  const validDayIds = new Set<DayOfWeek>(DAYS_OF_WEEK.map((d) => d.id));

  const validBlocks: TimeBlock[] = parsed.blocks
    .filter(
      (b): b is TimeBlock =>
        Boolean(
          b &&
            typeof b === "object" &&
            typeof b.id === "string" &&
            b.id.trim() &&
            typeof b.startTime === "string" &&
            typeof b.endTime === "string"
        )
    )
    .map((b) => {
      if (!b.daySchedules || typeof b.daySchedules !== "object") {
        const { daySchedules: _ignored, ...rest } = b;
        return rest;
      }
      const cleanDaySchedules: Partial<Record<DayOfWeek, DayBlockSchedule>> = {};
      for (const [dayKey, rawEntry] of Object.entries(b.daySchedules)) {
        if (!validDayIds.has(dayKey as DayOfWeek)) continue;
        if (!rawEntry || typeof rawEntry !== "object") continue;
        const entry = rawEntry as Partial<DayBlockSchedule>;
        const startTime =
          typeof entry.startTime === "string" &&
          parseTimeToMinutes(entry.startTime) !== null
            ? entry.startTime
            : b.startTime;
        const endTime =
          typeof entry.endTime === "string" &&
          parseTimeToMinutes(entry.endTime) !== null
            ? entry.endTime
            : b.endTime;
        cleanDaySchedules[dayKey as DayOfWeek] = {
          startTime,
          endTime,
          enabled: entry.enabled === false ? false : true,
        };
      }
      return Object.keys(cleanDaySchedules).length > 0
        ? { ...b, daySchedules: cleanDaySchedules }
        : {
            id: b.id,
            label: b.label,
            startTime: b.startTime,
            endTime: b.endTime,
            kind: b.kind,
            pedagogicalHours: b.pedagogicalHours,
            order: b.order,
          };
    });

  const validCourses = parsed.courses.filter(
    (c): c is SchoolData["courses"][number] =>
      Boolean(
        c &&
          typeof c === "object" &&
          typeof c.id === "string" &&
          c.id.trim() &&
          typeof c.name === "string"
      )
  );
  if (validBlocks.length === 0 || validCourses.length === 0) {
    return null;
  }

  const getDefaultClassBlockIdsForDay = (day: DayOfWeek) =>
    validBlocks
      .filter((b) => b.kind === "class" && isBlockEnabledOnDay(b, day))
      .map((b) => b.id);

  const normalizedSubjects: Subject[] = parsed.subjects
    .filter(
      (s): s is Subject =>
        Boolean(
          s &&
            typeof s === "object" &&
            typeof s.id === "string" &&
            s.id.trim() &&
            typeof s.name === "string"
        )
    )
    .map((s) => {
      const legacy = s as unknown as { planType?: SubjectPlanType };
      const planTypes: SubjectPlanType[] =
        Array.isArray(s.planTypes) && s.planTypes.length > 0
          ? s.planTypes
          : legacy.planType
            ? [legacy.planType]
            : ["plan_general"];
      return {
        ...s,
        code: typeof s.code === "string" ? s.code : s.name.slice(0, 4).toUpperCase(),
        accentColor: typeof s.accentColor === "string" ? s.accentColor : "#111318",
        planTypes,
        usesSpecialtyWorkshop: s.usesSpecialtyWorkshop === true ? true : undefined,
        consecutiveHours: s.consecutiveHours === true ? true : undefined,
        preferAfternoon: s.preferAfternoon === true ? true : undefined,
      };
    });

  const normalizedTeachers = parsed.teachers
    .filter(
      (t): t is SchoolData["teachers"][number] =>
        Boolean(
          t &&
            typeof t === "object" &&
            typeof t.id === "string" &&
            t.id.trim() &&
            typeof t.name === "string"
        )
    )
    .map((t) => {
      const rawAvail =
        t.availability && typeof t.availability === "object"
          ? t.availability
          : ({} as Partial<Record<string, unknown>>);
      const safeDay = (dayKey: DayOfWeek) => {
        const list = (rawAvail as Record<string, unknown>)[dayKey];
        if (!Array.isArray(list)) return getDefaultClassBlockIdsForDay(dayKey);
        return list.filter((id): id is string => typeof id === "string");
      };
      return {
        ...t,
        email: typeof t.email === "string" ? t.email : "",
        role: t.role === "diferencial" ? ("diferencial" as const) : ("asignatura" as const),
        subjectIds: Array.isArray(t.subjectIds)
          ? t.subjectIds.filter((id): id is string => typeof id === "string")
          : [],
        courseIds: Array.isArray(t.courseIds)
          ? t.courseIds.filter((id): id is string => typeof id === "string")
          : [],
        homeroomCourseId:
          t.role === "diferencial"
            ? null
            : typeof t.homeroomCourseId === "string" && t.homeroomCourseId.trim()
              ? t.homeroomCourseId
              : null,
        maxWeeklyBlocks:
          typeof t.maxWeeklyBlocks === "number" && t.maxWeeklyBlocks > 0
            ? Math.min(40, Math.round(t.maxWeeklyBlocks))
            : 16,
        availability: {
          lunes: safeDay("lunes"),
          martes: safeDay("martes"),
          miercoles: safeDay("miercoles"),
          jueves: safeDay("jueves"),
          viernes: safeDay("viernes"),
        },
      };
    });

  const normalizedRequirements: CourseSubjectRequirement[] = parsed.requirements
    .filter(
      (r): r is CourseSubjectRequirement =>
        Boolean(
          r &&
            typeof r === "object" &&
            typeof r.courseId === "string" &&
            typeof r.subjectId === "string"
        )
    )
    .map((r) => {
      const legacy = r as unknown as { weeklyBlocks?: number };
      const weeklyHours =
        typeof r.weeklyHours === "number" && r.weeklyHours > 0
          ? r.weeklyHours
          : typeof legacy.weeklyBlocks === "number" && legacy.weeklyBlocks > 0
            ? legacy.weeklyBlocks * 2
            : 2;
      return {
        courseId: r.courseId,
        subjectId: r.subjectId,
        weeklyHours,
        preferredTeacherId: r.preferredTeacherId,
        supportTeacherId: r.supportTeacherId,
      };
    });

  const normalizedEntries = parsed.entries.filter(
    (e): e is SchoolData["entries"][number] =>
      Boolean(
        e &&
          typeof e === "object" &&
          typeof e.id === "string" &&
          typeof e.courseId === "string" &&
          typeof e.day === "string" &&
          typeof e.blockId === "string" &&
          typeof e.subjectId === "string" &&
          typeof e.teacherId === "string"
      )
  );

  return {
    institutionName:
      typeof parsed.institutionName === "string" && parsed.institutionName.trim()
        ? parsed.institutionName
        : "Liceo Intercultural Técnico Profesional Guacolda",
    commune:
      typeof parsed.commune === "string" && parsed.commune.trim()
        ? parsed.commune
        : "Chol-Chol",
    academicYear:
      typeof parsed.academicYear === "number" && parsed.academicYear >= 2020
        ? parsed.academicYear
        : 2026,
    blocks: validBlocks,
    courses: validCourses,
    subjects: normalizedSubjects,
    teachers: normalizedTeachers,
    requirements: normalizedRequirements,
    entries: normalizedEntries,
  };
}

export function parseSchoolDataBackupJson(jsonText: string): SchoolData | null {
  try {
    const parsed = JSON.parse(jsonText);
    return normalizeSchoolData(parsed);
  } catch {
    return null;
  }
}

function openLocalDB(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openLocalDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const db = await openLocalDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      store.put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export function getLastSavedAt(): string | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: string };
    return typeof parsed.savedAt === "string" ? parsed.savedAt : null;
  } catch {
    return null;
  }
}

export function loadSchoolData(): SchoolData {
  try {
    if (typeof window === "undefined") {
      return createInitialGuacoldaData();
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createInitialGuacoldaData();
    }
    const normalized = normalizeSchoolData(JSON.parse(raw));
    return normalized ?? createInitialGuacoldaData();
  } catch {
    return createInitialGuacoldaData();
  }
}

/**
 * Checks IndexedDB on startup to recover saved state if localStorage was evicted
 * or if IndexedDB contains a more recent timestamp.
 */
export async function hydrateSchoolDataFromLocalDB(): Promise<PersistedEnvelope | null> {
  const env = await idbGet<PersistedEnvelope>(IDB_CURRENT_KEY);
  if (!env || !env.data) return null;
  const normalized = normalizeSchoolData(env.data);
  if (!normalized) return null;
  return {
    data: normalized,
    savedAt: env.savedAt,
  };
}

export function saveSchoolData(data: SchoolData): string {
  const savedAt = new Date().toISOString();
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      window.localStorage.setItem(META_KEY, JSON.stringify({ savedAt }));
    }
  } catch {
    // Ignore localStorage quota errors; IndexedDB mirror below handles larger payloads
  }
  void idbSet<PersistedEnvelope>(IDB_CURRENT_KEY, { data, savedAt });
  return savedAt;
}

export function resetSchoolData(): SchoolData {
  const fresh = createInitialGuacoldaData();
  saveSchoolData(fresh);
  return fresh;
}

export async function loadLocalSnapshots(): Promise<LocalSnapshot[]> {
  const fromIdb = await idbGet<LocalSnapshot[]>(IDB_SNAPSHOTS_KEY);
  if (Array.isArray(fromIdb)) {
    return fromIdb;
  }
  try {
    if (typeof window === "undefined") return [];
    const raw = window.localStorage.getItem(SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalSnapshot[]) : [];
  } catch {
    return [];
  }
}

async function persistSnapshots(snapshots: LocalSnapshot[]): Promise<void> {
  const trimmed = snapshots.slice(0, MAX_LOCAL_SNAPSHOTS);
  await idbSet(IDB_SNAPSHOTS_KEY, trimmed);
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(trimmed));
    }
  } catch {
    // IndexedDB holds the authoritative copy if localStorage is tight
  }
}

export async function createLocalSnapshot(
  name: string,
  data: SchoolData
): Promise<LocalSnapshot[]> {
  const existing = await loadLocalSnapshots();
  const label =
    name.trim() ||
    `Respaldo ${new Date().toLocaleDateString("es-CL", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    })}`;
  const snapshot: LocalSnapshot = {
    id: `snap-${Date.now()}`,
    name: label,
    savedAt: new Date().toISOString(),
    courseCount: data.courses.length,
    teacherCount: data.teachers.length,
    entryCount: data.entries.length,
    data: JSON.parse(JSON.stringify(data)) as SchoolData,
  };
  const next = [snapshot, ...existing].slice(0, MAX_LOCAL_SNAPSHOTS);
  await persistSnapshots(next);
  return next;
}

export async function deleteLocalSnapshot(
  snapshotId: string
): Promise<LocalSnapshot[]> {
  const existing = await loadLocalSnapshots();
  const next = existing.filter((s) => s.id !== snapshotId);
  await persistSnapshots(next);
  return next;
}

export function requestPersistentStorage(): void {
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.storage &&
      typeof navigator.storage.persist === "function"
    ) {
      void navigator.storage.persist();
    }
  } catch {
    // Best-effort persistent storage request for Android Chromium
  }
}
