import test from "node:test";
import assert from "node:assert/strict";
import { createInitialGuacoldaData } from "../data/seedGuacolda";
import {
  autoGenerateSchedule,
  blockHasCustomDaySchedule,
  deleteCourseFromSchoolData,
  getBlockScheduleForDay,
  getCourseCoverageStats,
  getCurrentTimeInsertionIndex,
  getDayTimeSpan,
  getSortedBlocksForDay,
  parseTimeToMinutes,
  shiftTimeString,
  updateBlockDaySchedule,
  validateAssignment,
  validateFullSchedule,
} from "./schedulerRules";
import { normalizeSchoolData, parseSchoolDataBackupJson } from "./storage";

test("official Plan de Estudio Guacolda assigns exactly 42 pedagogical hours per course (20h General + 22h Especialidad in 3º–4º)", () => {
  const data = createInitialGuacoldaData();
  assert.equal(data.courses.length, 8);

  for (const course of data.courses) {
    const cov = getCourseCoverageStats(data, course.id);
    assert.equal(
      cov.totalRequired,
      42,
      `Expected ${course.name} to require 42 weekly hours, got ${cov.totalRequired}`
    );
    assert.equal(
      cov.totalAssigned,
      42,
      `Expected ${course.name} to have all 42 weekly hours placed, got ${cov.totalAssigned}`
    );
    assert.equal(cov.percent, 100, `Expected 100% coverage for ${course.name}`);

    if (course.grade >= 3) {
      assert.equal(
        cov.planGeneralHours,
        20,
        `Expected ${course.name} Plan General = 20h, got ${cov.planGeneralHours}`
      );
      assert.equal(
        cov.specialtyHours,
        22,
        `Expected ${course.name} Plan Especialidad = 22h, got ${cov.specialtyHours}`
      );
    }
  }
});

test("initial Guacolda auto-generated schedule places all 336 pedagogical hours with zero errors and zero over-capacity warnings", () => {
  const data = createInitialGuacoldaData();
  const blockHours = new Map(data.blocks.map((b) => [b.id, b.pedagogicalHours]));
  const totalPlacedHours = data.entries.reduce(
    (sum, e) => sum + (blockHours.get(e.blockId) ?? 0),
    0
  );
  assert.equal(
    totalPlacedHours,
    336,
    `Expected 336 total pedagogical hours across 8 courses, got ${totalPlacedHours}`
  );

  const violations = validateFullSchedule(data);
  const errors = violations.filter((v) => v.severity === "error");
  assert.equal(
    errors.length,
    0,
    `Expected 0 hard violations in seed schedule, found: ${errors.map((e) => e.message).join(" | ")}`
  );

  const warnings = violations.filter((v) => v.severity === "warning");
  assert.equal(
    warnings.length,
    0,
    `Expected 0 capacity warnings in seed schedule, found: ${warnings.map((w) => w.message).join(" | ")}`
  );
});

test("blocks assigning a teacher outside their registered availability", () => {
  const data = createInitialGuacoldaData();
  // Prof. Claudia Neculqueo (t-his-1) does NOT attend on Viernes
  const violations = validateAssignment(data, {
    courseId: "1A",
    day: "viernes",
    blockId: "b1",
    subjectId: "sub-his",
    teacherId: "t-his-1",
  });
  assert.ok(
    violations.some((v) => v.code === "TEACHER_UNAVAILABLE"),
    "Should reject teacher scheduled on unavailable day"
  );
});

test("blocks same teacher teaching same subject twice on same day to same course", () => {
  const data = createInitialGuacoldaData();
  data.entries = [
    {
      id: "e1",
      courseId: "1A",
      day: "lunes",
      blockId: "b1",
      subjectId: "sub-map",
      teacherId: "t-map-1",
    },
  ];

  const violations = validateAssignment(data, {
    courseId: "1A",
    day: "lunes",
    blockId: "b4",
    subjectId: "sub-map",
    teacherId: "t-map-1",
  });
  assert.ok(
    violations.some((v) => v.code === "SAME_SUBJECT_SAME_DAY"),
    "Should block same teacher teaching same subject twice same day to same course (even 2h + 1h)"
  );
});

test("blocks Profesor Jefe having Consejo de curso/Orientación (1º-2º) on same day they teach their subject", () => {
  const data = createInitialGuacoldaData();
  // Prof. Andrea Huenchumil (t-len-1) is Profesor Jefe of 1A and teaches Lenguaje (sub-len)
  data.entries = [
    {
      id: "e-len-mon",
      courseId: "1A",
      day: "lunes",
      blockId: "b1",
      subjectId: "sub-len",
      teacherId: "t-len-1",
    },
  ];

  // Direction 1: Adding Consejo de curso/Orientación on Lunes when Prof. Jefe teaches Lenguaje on Lunes
  const v1 = validateAssignment(data, {
    courseId: "1A",
    day: "lunes",
    blockId: "b5",
    subjectId: "sub-cco",
    teacherId: "t-len-1",
  });
  assert.ok(
    v1.some((v) => v.code === "HOMEROOM_CONSEJO_CONFLICT"),
    "Should reject Consejo de curso/Orientación on same day homeroom teacher teaches their subject"
  );

  // Direction 2: Consejo de curso/Orientación exists on Martes -> homeroom teacher tries to teach Lenguaje on Martes
  data.entries = [
    {
      id: "e-cco-tue",
      courseId: "1A",
      day: "martes",
      blockId: "b5",
      subjectId: "sub-cco",
      teacherId: "t-len-1",
    },
  ];
  const v2 = validateAssignment(data, {
    courseId: "1A",
    day: "martes",
    blockId: "b1",
    subjectId: "sub-len",
    teacherId: "t-len-1",
  });
  assert.ok(
    v2.some((v) => v.code === "HOMEROOM_CONSEJO_CONFLICT"),
    "Should reject homeroom teacher teaching regular subject on same day as Consejo de curso/Orientación"
  );
});

test("blocks Profesor Jefe having Consejo de curso (3º-4º) on same day as TP module and validates grade-specific Consejo subject", () => {
  const data = createInitialGuacoldaData();
  // Chef Carmen Nahuelpán (t-gas-1) is Profesor Jefe of 3A (Gastronomía)
  data.entries = [
    {
      id: "e-gas-wed",
      courseId: "3A",
      day: "miercoles",
      blockId: "b2",
      subjectId: "sub-g3-baj",
      teacherId: "t-gas-1",
    },
  ];

  const conflict = validateAssignment(data, {
    courseId: "3A",
    day: "miercoles",
    blockId: "b4",
    subjectId: "sub-ccu",
    teacherId: "t-gas-1",
  });
  assert.ok(
    conflict.some((v) => v.code === "HOMEROOM_CONSEJO_CONFLICT"),
    "Should block Consejo de curso for 3º Medio on day homeroom teacher teaches TP subject"
  );

  // Wrong Consejo subject for 3º Medio (sub-cco is only for 1º-2º)
  const wrongGrade = validateAssignment(data, {
    courseId: "3A",
    day: "jueves",
    blockId: "b5",
    subjectId: "sub-cco",
    teacherId: "t-gas-1",
  });
  assert.ok(
    wrongGrade.some((v) => v.code === "WRONG_JEFATURA_GRADE"),
    "Should enforce Consejo de curso (not Consejo de curso/Orientación) for 3º y 4º Medio"
  );
});

test("validates Educación Diferencial (PIE) co-teaching clashes and availability", () => {
  const data = createInitialGuacoldaData();
  // Prof. Ed. Dif. Diego Marileo (t-pie-2) is unavailable on Viernes and supports 1A on Lunes b1
  data.entries = [
    {
      id: "e-pie-1",
      courseId: "1A",
      day: "lunes",
      blockId: "b1",
      subjectId: "sub-mat",
      teacherId: "t-mat-1",
      supportTeacherId: "t-pie-2",
    },
  ];

  const clash = validateAssignment(data, {
    courseId: "2A",
    day: "lunes",
    blockId: "b1",
    subjectId: "sub-bio",
    teacherId: "t-cie-1",
    supportTeacherId: "t-pie-2",
  });
  assert.ok(
    clash.some((v) => v.code === "SUPPORT_TEACHER_CLASH"),
    "Should block PIE differential teacher double-booked in same block"
  );

  const unavail = validateAssignment(data, {
    courseId: "2A",
    day: "viernes",
    blockId: "b1",
    subjectId: "sub-bio",
    teacherId: "t-cie-1",
    supportTeacherId: "t-pie-2",
  });
  assert.ok(
    unavail.some((v) => v.code === "SUPPORT_TEACHER_UNAVAILABLE"),
    "Should block PIE differential teacher on unavailable day"
  );
});

test("autoGenerateSchedule rebuilds all 8 Guacolda courses (odd-hour and even-hour subjects) with 0 unplaced and 0 errors", () => {
  const data = createInitialGuacoldaData();

  const grade3Specs = new Set(
    data.courses.filter((c) => c.grade === 3).map((c) => c.specialty)
  );
  assert.deepEqual(
    [...grade3Specs].sort(),
    ["atencion_enfermeria", "gastronomia_cocina"]
  );

  const grade4Specs = new Set(
    data.courses.filter((c) => c.grade === 4).map((c) => c.specialty)
  );
  assert.deepEqual(
    [...grade4Specs].sort(),
    [
      "administracion_rrhh",
      "atencion_enfermeria",
      "atencion_parvulos",
      "gastronomia_cocina",
    ]
  );

  data.entries = [];
  const res = autoGenerateSchedule(data);
  assert.equal(res.unplacedCount, 0, `Expected 0 unplaced blocks, got ${res.unplacedCount}`);
  const check = validateFullSchedule({ ...data, entries: res.entries }).filter(
    (v) => v.severity === "error"
  );
  assert.equal(check.length, 0);

  // Verify odd-hour subjects (Lengua Mapuche 5h in 1A, Religión 1h & Consejo 1h in 4C) use 1-hour blocks accurately
  const map1A = res.entries.filter((e) => e.courseId === "1A" && e.subjectId === "sub-map");
  assert.equal(map1A.length, 3, "Lengua Mapuche (5h) in 1A should occupy 3 sessions (2h + 2h + 1h)");
  assert.equal(new Set(map1A.map((e) => e.day)).size, 3, "Lengua Mapuche sessions must be on 3 distinct days");

  const rel4C = res.entries.filter((e) => e.courseId === "4C" && e.subjectId === "sub-rel");
  assert.equal(rel4C.length, 1);
  assert.equal(rel4C[0].blockId, "b4", "Religión (1h) in 4C should use the 1-hour block b4");

  const pieCount = res.entries.filter((e) => Boolean(e.supportTeacherId)).length;
  assert.ok(pieCount >= 18, `Expected at least 18 PIE accompanied blocks, got ${pieCount}`);
});

test("blocks Profesor Jefe of 4ºC (Administración RR.HH.) and 4ºD (Atención de Párvulos) having Consejo de curso on specialty class day", () => {
  const data = createInitialGuacoldaData();
  data.entries = [
    {
      id: "e-adm-lun",
      courseId: "4C",
      day: "lunes",
      blockId: "b1",
      subjectId: "sub-a4-rem",
      teacherId: "t-adm-1",
    },
    {
      id: "e-par-mar",
      courseId: "4D",
      day: "martes",
      blockId: "b1",
      subjectId: "sub-p4-act",
      teacherId: "t-par-1",
    },
  ];

  const v4C = validateAssignment(data, {
    courseId: "4C",
    day: "lunes",
    blockId: "b4",
    subjectId: "sub-ccu",
    teacherId: "t-adm-1",
  });
  assert.ok(v4C.some((v) => v.code === "HOMEROOM_CONSEJO_CONFLICT"));

  const v4D = validateAssignment(data, {
    courseId: "4D",
    day: "martes",
    blockId: "b4",
    subjectId: "sub-ccu",
    teacherId: "t-par-1",
  });
  assert.ok(v4D.some((v) => v.code === "HOMEROOM_CONSEJO_CONFLICT"));
});

test("includes multi-plan official intercultural and transversal TP modules", () => {
  const data = createInitialGuacoldaData();

  const intercultural = data.subjects.find((s) => s.id === "sub-tp-int");
  assert.ok(intercultural, "Interculturalidad y Desarrollo must be in catalog");
  assert.deepEqual(
    [...intercultural.planTypes].sort(),
    ["administracion_rrhh", "atencion_parvulos", "gastronomia_cocina"]
  );

  const culturaMapuche = data.subjects.find((s) => s.id === "sub-tp-csm");
  assert.ok(culturaMapuche, "Cultura y Sociedad Mapuche must be in catalog");
  assert.deepEqual(
    [...culturaMapuche.planTypes].sort(),
    ["administracion_rrhh", "atencion_parvulos"]
  );

  const emprendimiento = data.subjects.find((s) => s.id === "sub-tp-emp");
  assert.ok(emprendimiento, "Emprendimiento y Empleabilidad must be in catalog");
  assert.equal(emprendimiento.planTypes.length, 4);
});

test("blocks assigning a teacher or PIE support teacher to a course outside their assigned courseIds", () => {
  const data = createInitialGuacoldaData();
  data.entries = [];

  // Prof. Javiera Quidel (t-len-2) is assigned only to 4º Medio ["4A", "4B", "4C", "4D"]
  const vTitular = validateAssignment(data, {
    courseId: "1A",
    day: "lunes",
    blockId: "b1",
    subjectId: "sub-len",
    teacherId: "t-len-2",
  });
  assert.ok(
    vTitular.some((v) => v.code === "TEACHER_NOT_ASSIGNED_TO_COURSE"),
    "Should block titular teacher assigned to a course outside courseIds"
  );

  // Prof. Ed. Dif. Valentina Huaiquil (t-pie-3) is assigned to 3º y 4º Medio only (not 1A)
  const vSupport = validateAssignment(data, {
    courseId: "1A",
    day: "lunes",
    blockId: "b1",
    subjectId: "sub-len",
    teacherId: "t-len-1",
    supportTeacherId: "t-pie-3",
  });
  assert.ok(
    vSupport.some((v) => v.code === "SUPPORT_TEACHER_NOT_ASSIGNED_TO_COURSE"),
    "Should block PIE differential teacher assigned to a course outside courseIds"
  );
});

test("parseSchoolDataBackupJson validates valid backups, migrates legacy fields, and rejects corrupt JSON", () => {
  const seed = createInitialGuacoldaData();
  const roundTrip = parseSchoolDataBackupJson(JSON.stringify(seed));
  assert.ok(roundTrip, "Valid SchoolData JSON should parse cleanly");
  assert.equal(roundTrip.courses.length, seed.courses.length);
  assert.equal(roundTrip.entries.length, seed.entries.length);

  // Legacy migration: planType -> planTypes, weeklyBlocks -> weeklyHours, missing courseIds
  const legacyPayload = {
    blocks: seed.blocks,
    courses: seed.courses,
    subjects: [{ id: "s1", code: "MAT", name: "Matemática", planType: "plan_general", accentColor: "#0E4D64" }],
    teachers: [{ id: "t1", name: "Prof. Test", email: "t@liceo.cl", role: "asignatura", subjectIds: ["s1"], homeroomCourseId: null, maxWeeklyBlocks: 12, availability: { lunes: [], martes: [], miercoles: [], jueves: [], viernes: [] } }],
    requirements: [{ courseId: "1A", subjectId: "s1", weeklyBlocks: 3 }],
    entries: [],
  };
  const migrated = normalizeSchoolData(legacyPayload);
  assert.ok(migrated, "Legacy backup should normalize without errors");
  assert.deepEqual(migrated.subjects[0].planTypes, ["plan_general"]);
  assert.equal(migrated.requirements[0].weeklyHours, 6);
  assert.deepEqual(migrated.teachers[0].courseIds, []);

  assert.equal(parseSchoolDataBackupJson("{not valid json"), null);
  assert.equal(normalizeSchoolData({ courses: [] }), null);
});

test("parseTimeToMinutes and getCurrentTimeInsertionIndex accurately position the live timeline clock", () => {
  assert.equal(parseTimeToMinutes("08:30"), 510);
  assert.equal(parseTimeToMinutes("23:59"), 1439);
  assert.equal(parseTimeToMinutes("25:00"), null);
  assert.equal(parseTimeToMinutes("invalid"), null);

  const seed = createInitialGuacoldaData();
  const blocks = [...seed.blocks].sort((a, b) => a.order - b.order);

  // Outside school day window -> null (no spurious line before 08:30 or after last block)
  assert.equal(getCurrentTimeInsertionIndex(blocks, 7 * 60 + 30), null);
  assert.equal(getCurrentTimeInsertionIndex(blocks, 20 * 60), null);

  // During first block (09:00 = 540) -> right before index 1 (first recess at 10:00)
  assert.equal(getCurrentTimeInsertionIndex(blocks, 9 * 60), 1);

  // Mid-day at 10:15 (start of b2) -> right before the next block after b2
  const b2Index = blocks.findIndex((b) => b.id === "b2");
  assert.equal(getCurrentTimeInsertionIndex(blocks, 10 * 60 + 15), b2Index + 1);

  // During last block -> sortedBlocks.length
  const lastStart = parseTimeToMinutes(blocks[blocks.length - 1].startTime)!;
  assert.equal(getCurrentTimeInsertionIndex(blocks, lastStart + 5), blocks.length);
});

test("normalizeSchoolData rejects empty blocks/courses and repairs missing teacher availability or invalid roles", () => {
  const seed = createInitialGuacoldaData();
  const expectedClassIds = seed.blocks
    .filter((b) => b.kind === "class")
    .map((b) => b.id);

  assert.equal(
    normalizeSchoolData({ ...seed, blocks: [] }),
    null,
    "Should reject payload with empty blocks"
  );
  assert.equal(
    normalizeSchoolData({ ...seed, courses: [] }),
    null,
    "Should reject payload with empty courses"
  );

  const repaired = normalizeSchoolData({
    blocks: seed.blocks,
    courses: seed.courses,
    subjects: seed.subjects,
    teachers: [
      {
        id: "t-repair",
        name: "Prof. Reparado",
        email: "r@liceo.cl",
        role: "unknown-role",
        subjectIds: ["sub-len", 123],
        maxWeeklyBlocks: 0,
        availability: { lunes: ["b1"] }, // missing martes..viernes
      },
    ],
    requirements: [],
    entries: [],
  });

  assert.ok(repaired, "Should repair partially malformed teacher record");
  assert.equal(repaired.teachers.length, 1);
  assert.equal(repaired.teachers[0].role, "asignatura");
  assert.deepEqual(repaired.teachers[0].subjectIds, ["sub-len"]);
  assert.equal(repaired.teachers[0].maxWeeklyBlocks, 16);
  assert.deepEqual(repaired.teachers[0].availability.lunes, ["b1"]);
  assert.deepEqual(repaired.teachers[0].availability.martes, expectedClassIds);
  assert.deepEqual(repaired.teachers[0].availability.viernes, expectedClassIds);
});

test("deleteCourseFromSchoolData cascades cleanly across requirements, entries, and teachers and blocks deleting the last course", () => {
  const seed = createInitialGuacoldaData();
  const afterDelete = deleteCourseFromSchoolData(seed, "4D");
  assert.ok(afterDelete, "Should delete existing course 4D");
  assert.equal(afterDelete.courses.length, seed.courses.length - 1);
  assert.ok(!afterDelete.courses.some((c) => c.id === "4D"));
  assert.ok(!afterDelete.requirements.some((r) => r.courseId === "4D"));
  assert.ok(!afterDelete.entries.some((e) => e.courseId === "4D"));

  const formerHomeroom = afterDelete.teachers.find((t) => t.id === "t-par-1");
  assert.ok(formerHomeroom);
  assert.equal(formerHomeroom.homeroomCourseId, null);
  assert.ok(!formerHomeroom.courseIds.includes("4D"));
  assert.ok(
    afterDelete.teachers.every((t) => !t.courseIds.includes("4D")),
    "No teacher should retain deleted courseId"
  );

  const errors = validateFullSchedule(afterDelete).filter(
    (v) => v.severity === "error"
  );
  assert.equal(errors.length, 0, "Remaining schedule should stay valid");
  assert.ok(normalizeSchoolData(afterDelete), "Result should remain normalizable");

  // Unknown course id returns null
  assert.equal(deleteCourseFromSchoolData(seed, "NO_EXISTE"), null);

  // Refuses deleting the last remaining course
  const singleCourseData = { ...seed, courses: [seed.courses[0]] };
  assert.equal(
    deleteCourseFromSchoolData(singleCourseData, seed.courses[0].id),
    null,
    "Should block deleting the last remaining course"
  );
});

test("per-day bell schedule helpers resolve independent weekday times, shifts, and spans", () => {
  const seed = createInitialGuacoldaData();
  const b1 = seed.blocks.find((b) => b.id === "b1")!;
  const b6 = seed.blocks.find((b) => b.id === "b6")!;

  assert.equal(blockHasCustomDaySchedule(b1), false);
  assert.deepEqual(getBlockScheduleForDay(b1, "lunes"), {
    startTime: "08:00",
    endTime: "09:30",
    enabled: true,
  });

  // Shift Monday start to 08:30 without affecting Tuesday..Friday
  const customB1 = updateBlockDaySchedule(b1, "lunes", {
    startTime: "08:30",
    endTime: "10:00",
  });
  assert.equal(blockHasCustomDaySchedule(customB1), true);
  assert.equal(getBlockScheduleForDay(customB1, "lunes").startTime, "08:30");
  assert.equal(getBlockScheduleForDay(customB1, "martes").startTime, "08:00");

  // Disable b6 on Viernes (early exit)
  const customB6 = updateBlockDaySchedule(b6, "viernes", { enabled: false });
  const customBlocks = seed.blocks.map((b) =>
    b.id === "b1" ? customB1 : b.id === "b6" ? customB6 : b
  );

  const mondayBlocks = getSortedBlocksForDay(customBlocks, "lunes");
  const fridayBlocks = getSortedBlocksForDay(customBlocks, "viernes");
  assert.equal(mondayBlocks[0].startTime, "08:30");
  assert.ok(mondayBlocks.some((b) => b.id === "b6"));
  assert.ok(!fridayBlocks.some((b) => b.id === "b6"));

  const monSpan = getDayTimeSpan(customBlocks, "lunes")!;
  const friSpan = getDayTimeSpan(customBlocks, "viernes")!;
  assert.equal(monSpan.startTime, "08:30");
  assert.equal(friSpan.startTime, "08:00");
  assert.ok(friSpan.pedagogicalHours < monSpan.pedagogicalHours);

  assert.equal(shiftTimeString("08:30", -15), "08:15");
  assert.equal(shiftTimeString("17:25", 15), "17:40");
  assert.equal(shiftTimeString("00:05", -15), null);
  assert.equal(shiftTimeString("23:50", 15), null);
});

test("validateAssignment and autoGenerateSchedule respect disabled weekday blocks and normalizeSchoolData preserves daySchedules", () => {
  const seed = createInitialGuacoldaData();
  const customBlocks = seed.blocks.map((b) =>
    b.id === "b6"
      ? updateBlockDaySchedule(b, "viernes", { enabled: false })
      : b.id === "b1"
        ? updateBlockDaySchedule(b, "viernes", {
            startTime: "09:00",
            endTime: "10:30",
          })
        : b
  );

  const dataWithCustomBell = { ...seed, blocks: customBlocks, entries: [] };

  // Direct assignment onto disabled Friday b6 must fail with BLOCK_DISABLED_ON_DAY
  const violations = validateAssignment(dataWithCustomBell, {
    courseId: "1A",
    day: "viernes",
    blockId: "b6",
    subjectId: "sub-len",
    teacherId: "t-len-1",
  });
  assert.ok(
    violations.some((v) => v.code === "BLOCK_DISABLED_ON_DAY"),
    "Should reject scheduling onto a block disabled on Viernes"
  );

  // Auto-generator must never place any class on viernes b6
  const generated = autoGenerateSchedule(dataWithCustomBell);
  assert.equal(
    generated.entries.some((e) => e.day === "viernes" && e.blockId === "b6"),
    false,
    "autoGenerateSchedule must skip disabled day-blocks"
  );
  const fullErrors = validateFullSchedule({
    ...dataWithCustomBell,
    entries: generated.entries,
  }).filter((v) => v.severity === "error");
  assert.equal(fullErrors.length, 0);

  // Storage normalization preserves valid daySchedules and strips malformed day keys
  const rawWithBadKey = {
    ...dataWithCustomBell,
    blocks: customBlocks.map((b) =>
      b.id === "b1"
        ? {
            ...b,
            daySchedules: {
              ...(b.daySchedules ?? {}),
              domingo: { startTime: "10:00", endTime: "11:00", enabled: true },
            },
          }
        : b
    ),
  };
  const normalized = normalizeSchoolData(rawWithBadKey);
  assert.ok(normalized);
  const normB1 = normalized.blocks.find((b) => b.id === "b1")!;
  const normB6 = normalized.blocks.find((b) => b.id === "b6")!;
  assert.equal(getBlockScheduleForDay(normB1, "viernes").startTime, "09:00");
  assert.equal(getBlockScheduleForDay(normB6, "viernes").enabled, false);
  assert.equal(
    "domingo" in (normB1.daySchedules ?? {}),
    false,
    "Invalid weekday key should be stripped during normalization"
  );
});
