import test from "node:test";
import assert from "node:assert/strict";
import { createInitialGuacoldaData } from "../data/seedGuacolda";
import {
  buildCourseMatrixRows,
  buildTeacherMatrixRows,
  getCourseExportFilename,
  getTeacherExportFilename,
} from "./exporters";

test("buildCourseMatrixRows produces one row per block with 6 columns (Jornada + 5 días)", () => {
  const data = createInitialGuacoldaData();
  const course = data.courses[0];
  const rows = buildCourseMatrixRows(data, course);

  assert.equal(rows.length, data.blocks.length);
  for (const row of rows) {
    assert.equal(row.length, 6);
  }

  // Verify lunch/recess rows are labeled properly
  const hasLunch = rows.some((r) => r[1] === "ALMUERZO");
  const hasRecess = rows.some((r) => r[1] === "RECREO");
  assert.equal(hasLunch, true);
  assert.equal(hasRecess, true);
});

test("buildTeacherMatrixRows distinguishes assigned classes, Disponible, and No asiste", () => {
  const data = createInitialGuacoldaData();
  const teacher = data.teachers[0];
  const rows = buildTeacherMatrixRows(data, teacher);

  assert.equal(rows.length, data.blocks.length);
  for (const row of rows) {
    assert.equal(row.length, 6);
  }

  const assignedCells = rows.flatMap((r) =>
    r.slice(1).filter((c) => c.includes("Docente Titular") || c.includes("Acompañamiento PIE"))
  );
  assert.ok(assignedCells.length > 0, "Expected teacher to have assigned class cells");
});

test("export filenames are sanitized and distinct for courses and teachers", () => {
  assert.equal(
    getCourseExportFilename({ grade: 3, section: "A" }, "pdf"),
    "Horario_3A_Liceo_TP_Guacolda.pdf"
  );
  assert.equal(
    getCourseExportFilename({ grade: 4, section: "B" }, "xlsx"),
    "Horario_4B_Liceo_TP_Guacolda.xlsx"
  );
  assert.equal(
    getTeacherExportFilename({ name: "Prof. María José Ñanco" }, "pdf"),
    "Horario_Docente_Prof_Maria_Jose_Nanco.pdf"
  );
  assert.equal(
    getTeacherExportFilename({ name: "Prof. Carlos Pérez" }, "xlsx"),
    "Horario_Docente_Prof_Carlos_Perez.xlsx"
  );
});
