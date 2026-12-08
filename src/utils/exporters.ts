import type { jsPDF as JsPDFType } from "jspdf";
import {
  Course,
  DAYS_OF_WEEK,
  SPECIALTY_LABELS,
  ScheduleEntry,
  SchoolData,
  Subject,
  Teacher,
} from "../types/schedule";
import {
  blockHasCustomDaySchedule,
  getBlockScheduleForDay,
  getHomeroomTeacherForCourse,
  getSortedBlocks,
  getTeacherAssignedBlocks,
} from "./schedulerRules";

// Lazy-load heavy PDF & Excel libraries only when the user triggers a download
async function loadPdfTools() {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  return { jsPDF, autoTable };
}

async function loadXlsx() {
  return import("xlsx");
}

function formatDateCl(): string {
  return new Date().toLocaleDateString("es-CL", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

export function getCourseExportFilename(
  course: Pick<Course, "grade" | "section">,
  ext: "pdf" | "xlsx"
): string {
  const safeCourse = `${course.grade}${course.section}`.replace(
    /[^a-zA-Z0-9]+/g,
    ""
  );
  return `Horario_${safeCourse}_Liceo_TP_Guacolda.${ext}`;
}

export function getTeacherExportFilename(
  teacher: Pick<Teacher, "name">,
  ext: "pdf" | "xlsx"
): string {
  const safeName = teacher.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `Horario_Docente_${safeName || "Profesor"}.${ext}`;
}

export function buildCourseMatrixRows(
  data: SchoolData,
  course: Course
): string[][] {
  const sortedBlocks = getSortedBlocks(data.blocks);
  const subjectMap = new Map<string, Subject>(
    data.subjects.map((s) => [s.id, s])
  );
  const teacherMap = new Map<string, Teacher>(
    data.teachers.map((t) => [t.id, t])
  );
  const entryMap = new Map<string, ScheduleEntry>();
  for (const e of data.entries) {
    if (e.courseId === course.id) {
      entryMap.set(`${e.day}:${e.blockId}`, e);
    }
  }

  return sortedBlocks.map((block) => {
    const customDay = blockHasCustomDaySchedule(block);
    const uniformSched = getBlockScheduleForDay(block, "lunes");
    const timeLabel = customDay
      ? `${block.label}\n(Según día)`
      : `${block.label}\n${uniformSched.startTime} - ${uniformSched.endTime}`;

    if (block.kind !== "class") {
      const pauseText = block.kind === "lunch" ? "ALMUERZO" : "RECREO";
      if (!customDay) {
        return [
          timeLabel,
          pauseText,
          pauseText,
          pauseText,
          pauseText,
          pauseText,
        ];
      }
      return [
        timeLabel,
        ...DAYS_OF_WEEK.map((day) => {
          const sched = getBlockScheduleForDay(block, day.id);
          if (!sched.enabled) return "Sin jornada";
          return `${pauseText}\n${sched.startTime} - ${sched.endTime}`;
        }),
      ];
    }

    const row: string[] = [timeLabel];
    for (const day of DAYS_OF_WEEK) {
      const sched = getBlockScheduleForDay(block, day.id);
      if (!sched.enabled) {
        row.push("Sin jornada");
        continue;
      }
      const entry = entryMap.get(`${day.id}:${block.id}`);
      if (!entry) {
        row.push(customDay ? `${sched.startTime} - ${sched.endTime}\n—` : "—");
        continue;
      }
      const subject = subjectMap.get(entry.subjectId);
      const teacher = teacherMap.get(entry.teacherId);
      const support = entry.supportTeacherId
        ? teacherMap.get(entry.supportTeacherId)
        : undefined;

      const lines: string[] = [];
      if (customDay) {
        lines.push(`${sched.startTime} - ${sched.endTime}`);
      }
      lines.push(
        subject?.name ?? entry.subjectId,
        teacher?.name ?? entry.teacherId
      );
      if (support) {
        lines.push(`PIE: ${support.name}`);
      }
      if (entry.room) {
        lines.push(entry.room);
      }
      row.push(lines.join("\n"));
    }
    return row;
  });
}

export function buildTeacherMatrixRows(
  data: SchoolData,
  teacher: Teacher
): string[][] {
  const sortedBlocks = getSortedBlocks(data.blocks);
  const courseMap = new Map<string, Course>(
    data.courses.map((c) => [c.id, c])
  );
  const subjectMap = new Map<string, Subject>(
    data.subjects.map((s) => [s.id, s])
  );
  const entryMap = new Map<string, ScheduleEntry>();
  for (const e of data.entries) {
    if (e.teacherId === teacher.id || e.supportTeacherId === teacher.id) {
      entryMap.set(`${e.day}:${e.blockId}`, e);
    }
  }

  return sortedBlocks.map((block) => {
    const customDay = blockHasCustomDaySchedule(block);
    const uniformSched = getBlockScheduleForDay(block, "lunes");
    const timeLabel = customDay
      ? `${block.label}\n(Según día)`
      : `${block.label}\n${uniformSched.startTime} - ${uniformSched.endTime}`;

    if (block.kind !== "class") {
      const pauseText = block.kind === "lunch" ? "ALMUERZO" : "RECREO";
      if (!customDay) {
        return [
          timeLabel,
          pauseText,
          pauseText,
          pauseText,
          pauseText,
          pauseText,
        ];
      }
      return [
        timeLabel,
        ...DAYS_OF_WEEK.map((day) => {
          const sched = getBlockScheduleForDay(block, day.id);
          if (!sched.enabled) return "Sin jornada";
          return `${pauseText}\n${sched.startTime} - ${sched.endTime}`;
        }),
      ];
    }

    const row: string[] = [timeLabel];
    for (const day of DAYS_OF_WEEK) {
      const sched = getBlockScheduleForDay(block, day.id);
      if (!sched.enabled) {
        row.push("Sin jornada");
        continue;
      }
      const available = (teacher.availability[day.id] ?? []).includes(block.id);
      const entry = entryMap.get(`${day.id}:${block.id}`);

      if (!entry) {
        const status = available ? "Disponible" : "No asiste";
        row.push(
          customDay ? `${sched.startTime} - ${sched.endTime}\n${status}` : status
        );
        continue;
      }

      const course = courseMap.get(entry.courseId);
      const subject = subjectMap.get(entry.subjectId);
      const isSupport = entry.supportTeacherId === teacher.id;

      const lines: string[] = [];
      if (customDay) {
        lines.push(`${sched.startTime} - ${sched.endTime}`);
      }
      lines.push(
        `${course?.name ?? entry.courseId} · ${subject?.code ?? ""}`,
        subject?.name ?? entry.subjectId,
        isSupport ? "Acompañamiento PIE" : "Docente Titular"
      );
      if (entry.room) lines.push(entry.room);
      row.push(lines.join("\n"));
    }
    return row;
  });
}

function renderPdfHeader(
  doc: JsPDFType,
  data: SchoolData,
  title: string,
  subtitle: string
) {
  doc.setFillColor(165, 0, 14);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 24, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(`${data.institutionName} · Comuna de ${data.commune}`, 14, 10.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(
    `Año Escolar ${data.academicYear} · Emitido el ${formatDateCl()}`,
    14,
    17.5
  );

  doc.setTextColor(17, 19, 24);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(title, 14, 33);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(75, 85, 99);
  doc.text(subtitle, 14, 39);
}

function renderScheduleAutoTable(
  doc: JsPDFType,
  autoTable: Awaited<ReturnType<typeof loadPdfTools>>["autoTable"],
  body: string[][],
  highlightUnavailable = false
) {
  autoTable(doc, {
    startY: 44,
    head: [["Jornada", ...DAYS_OF_WEEK.map((d) => d.label)]],
    body,
    theme: "grid",
    styles: {
      fontSize: 7.5,
      cellPadding: 2.3,
      valign: "middle",
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [17, 19, 24],
    },
    headStyles: {
      fillColor: [17, 19, 24],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    columnStyles: {
      0: { cellWidth: 32, fontStyle: "bold", fillColor: [248, 250, 252] },
    },
    didParseCell(hookData) {
      if (hookData.section !== "body") return;
      const rawText = String(hookData.cell.raw ?? "");
      if (
        rawText === "RECREO" ||
        rawText === "ALMUERZO" ||
        rawText.startsWith("RECREO\n") ||
        rawText.startsWith("ALMUERZO\n")
      ) {
        hookData.cell.styles.fillColor = [241, 245, 249];
        hookData.cell.styles.textColor = [100, 116, 139];
        hookData.cell.styles.halign = "center";
        hookData.cell.styles.fontStyle = "bold";
      } else if (
        rawText === "Sin jornada" ||
        (highlightUnavailable &&
          (rawText === "No asiste" || rawText.endsWith("\nNo asiste")))
      ) {
        hookData.cell.styles.fillColor = [248, 250, 252];
        hookData.cell.styles.textColor = [148, 163, 184];
        hookData.cell.styles.halign = "center";
      }
    },
  });
}

function formatTeacherPdfSubtitle(data: SchoolData, teacher: Teacher): string {
  const assigned = getTeacherAssignedBlocks(data.entries, teacher.id);
  const roleLabel =
    teacher.role === "diferencial"
      ? "Profesor/a de Educación Diferencial (PIE)"
      : "Profesor/a de Asignatura";
  const homeroomCourse = teacher.homeroomCourseId
    ? data.courses.find((c) => c.id === teacher.homeroomCourseId)
    : undefined;
  return `${roleLabel}${homeroomCourse ? `  ·  Jefatura: ${homeroomCourse.name}` : ""}  ·  Bloques asignados: ${assigned.length} / ${teacher.maxWeeklyBlocks}`;
}

export async function exportCourseSchedulePDF(
  data: SchoolData,
  courseId: string
): Promise<void> {
  const course = data.courses.find((c) => c.id === courseId);
  if (!course) return;

  const { jsPDF, autoTable } = await loadPdfTools();
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const homeroom = getHomeroomTeacherForCourse(data.teachers, course.id);
  const subtitle = `${SPECIALTY_LABELS[course.specialty]}  ·  Sala base: ${course.room}  ·  Profesor Jefe: ${homeroom?.name ?? "Sin asignar"}`;

  renderPdfHeader(doc, data, `Horario de Clases — ${course.name}`, subtitle);
  renderScheduleAutoTable(doc, autoTable, buildCourseMatrixRows(data, course));
  doc.save(getCourseExportFilename(course, "pdf"));
}

export async function exportCourseScheduleExcel(
  data: SchoolData,
  courseId: string
): Promise<void> {
  await exportSchoolWorkbookExcel(data, { courseId });
}

export async function exportAllCoursesPDF(data: SchoolData): Promise<void> {
  if (data.courses.length === 0) return;
  const { jsPDF, autoTable } = await loadPdfTools();
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  data.courses.forEach((course, index) => {
    if (index > 0) doc.addPage();
    const homeroom = getHomeroomTeacherForCourse(data.teachers, course.id);
    const subtitle = `${SPECIALTY_LABELS[course.specialty]}  ·  Sala base: ${course.room}  ·  Profesor Jefe: ${homeroom?.name ?? "Sin asignar"}`;
    renderPdfHeader(doc, data, `Horario de Clases — ${course.name}`, subtitle);
    renderScheduleAutoTable(doc, autoTable, buildCourseMatrixRows(data, course));
  });

  doc.save("Horarios_Todos_Los_Cursos_Liceo_TP_Guacolda.pdf");
}

export async function exportTeacherSchedulePDF(
  data: SchoolData,
  teacherId: string
): Promise<void> {
  const teacher = data.teachers.find((t) => t.id === teacherId);
  if (!teacher) return;

  const { jsPDF, autoTable } = await loadPdfTools();
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  renderPdfHeader(
    doc,
    data,
    `Horario Docente — ${teacher.name}`,
    formatTeacherPdfSubtitle(data, teacher)
  );
  renderScheduleAutoTable(
    doc,
    autoTable,
    buildTeacherMatrixRows(data, teacher),
    true
  );
  doc.save(getTeacherExportFilename(teacher, "pdf"));
}

export async function exportTeacherScheduleExcel(
  data: SchoolData,
  teacherId: string
): Promise<void> {
  await exportSchoolWorkbookExcel(data, { teacherId });
}

export async function exportAllTeachersPDF(data: SchoolData): Promise<void> {
  if (data.teachers.length === 0) return;
  const { jsPDF, autoTable } = await loadPdfTools();
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  data.teachers.forEach((teacher, index) => {
    if (index > 0) doc.addPage();
    renderPdfHeader(
      doc,
      data,
      `Horario Docente — ${teacher.name}`,
      formatTeacherPdfSubtitle(data, teacher)
    );
    renderScheduleAutoTable(
      doc,
      autoTable,
      buildTeacherMatrixRows(data, teacher),
      true
    );
  });

  doc.save("Horarios_Todos_Los_Profesores_Liceo_TP_Guacolda.pdf");
}

export async function exportSchoolWorkbookExcel(
  data: SchoolData,
  options?: { courseId?: string; teacherId?: string }
): Promise<void> {
  const XLSX = await loadXlsx();
  const wb = XLSX.utils.book_new();
  const scheduleCols = [
    { wch: 20 },
    { wch: 28 },
    { wch: 28 },
    { wch: 28 },
    { wch: 28 },
    { wch: 28 },
  ];

  if (options?.courseId) {
    const course = data.courses.find((c) => c.id === options.courseId);
    if (!course) return;
    const homeroom = getHomeroomTeacherForCourse(data.teachers, course.id);
    const aoa: string[][] = [
      [`${data.institutionName} · Comuna de ${data.commune}`],
      [
        `Horario ${course.name}`,
        SPECIALTY_LABELS[course.specialty],
        `Profesor Jefe: ${homeroom?.name ?? "Sin asignar"}`,
      ],
      [],
      ["Jornada", ...DAYS_OF_WEEK.map((d) => d.label)],
      ...buildCourseMatrixRows(data, course),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = scheduleCols;
    const safeCourse = `${course.grade}${course.section}`.replace(
      /[^a-zA-Z0-9]+/g,
      ""
    );
    XLSX.utils.book_append_sheet(wb, ws, (safeCourse || "Curso").slice(0, 31));
    XLSX.writeFile(wb, getCourseExportFilename(course, "xlsx"));
    return;
  }

  if (options?.teacherId) {
    const teacher = data.teachers.find((t) => t.id === options.teacherId);
    if (!teacher) return;
    const homeroom = teacher.homeroomCourseId
      ? data.courses.find((c) => c.id === teacher.homeroomCourseId)?.name
      : null;
    const aoa: string[][] = [
      [`${data.institutionName} · Comuna de ${data.commune}`],
      [
        `Horario Docente: ${teacher.name}`,
        teacher.role === "diferencial"
          ? "Educación Diferencial (PIE)"
          : "Profesor de Asignatura",
        homeroom ? `Jefatura: ${homeroom}` : "",
      ],
      [],
      ["Jornada", ...DAYS_OF_WEEK.map((d) => d.label)],
      ...buildTeacherMatrixRows(data, teacher),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = scheduleCols;
    XLSX.utils.book_append_sheet(wb, ws, "Horario_Docente");
    XLSX.writeFile(wb, getTeacherExportFilename(teacher, "xlsx"));
    return;
  }

  const courseMap = new Map(data.courses.map((c) => [c.id, c]));
  const subjectMap = new Map(data.subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(data.teachers.map((t) => [t.id, t]));
  const blockMap = new Map(data.blocks.map((b) => [b.id, b]));
  const dayMap = new Map(DAYS_OF_WEEK.map((d) => [d.id, d.label]));

  // 1) Resumen Docente y Carga Horaria
  const summaryRows = data.teachers.map((t) => {
    const assigned = getTeacherAssignedBlocks(data.entries, t.id);
    const totalAvail = DAYS_OF_WEEK.reduce(
      (sum, d) => sum + (t.availability[d.id]?.length ?? 0),
      0
    );
    const homeroom = t.homeroomCourseId
      ? courseMap.get(t.homeroomCourseId)?.name ?? ""
      : "—";
    const subjectsList = t.subjectIds
      .map((sid) => subjectMap.get(sid)?.name ?? sid)
      .join(", ");
    const coursesList = (t.courseIds ?? [])
      .map((cid) => courseMap.get(cid)?.name ?? cid)
      .join(", ");
    return {
      Docente: t.name,
      Tipo:
        t.role === "diferencial"
          ? "Educación Diferencial (PIE)"
          : "Profesor de Asignatura",
      Jefatura: homeroom,
      "Cursos Asignados": coursesList || "Todos los cursos",
      Asignaturas: subjectsList,
      "Bloques Asignados": assigned.length,
      "Máx. Bloques Semanales": t.maxWeeklyBlocks,
      "Bloques Disponibles": totalAvail,
      Observaciones: t.notes ?? "",
    };
  });
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary["!cols"] = [
    { wch: 28 },
    { wch: 26 },
    { wch: 16 },
    { wch: 30 },
    { wch: 42 },
    { wch: 18 },
    { wch: 22 },
    { wch: 20 },
    { wch: 40 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, "Resumen_Docentes");

  // 2) One sheet per course
  for (const course of data.courses) {
    const homeroom = getHomeroomTeacherForCourse(data.teachers, course.id);
    const aoa: string[][] = [
      [`${data.institutionName} · Comuna de ${data.commune}`],
      [
        course.name,
        SPECIALTY_LABELS[course.specialty],
        `Profesor Jefe: ${homeroom?.name ?? "Sin asignar"}`,
      ],
      [],
      ["Jornada", ...DAYS_OF_WEEK.map((d) => d.label)],
      ...buildCourseMatrixRows(data, course),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = scheduleCols;
    const safeSheet = `Curso_${course.grade}${course.section}`.replace(
      /[^a-zA-Z0-9_]+/g,
      ""
    );
    XLSX.utils.book_append_sheet(wb, ws, safeSheet.slice(0, 31));
  }

  // 3) Flat master table for pivot tables
  const masterRows = data.entries.map((e) => {
    const course = courseMap.get(e.courseId);
    const block = blockMap.get(e.blockId);
    const subject = subjectMap.get(e.subjectId);
    const teacher = teacherMap.get(e.teacherId);
    const support = e.supportTeacherId
      ? teacherMap.get(e.supportTeacherId)
      : undefined;
    const daySched = block ? getBlockScheduleForDay(block, e.day) : null;
    return {
      Curso: course?.name ?? e.courseId,
      Especialidad: course ? SPECIALTY_LABELS[course.specialty] : "",
      Día: dayMap.get(e.day) ?? e.day,
      Bloque: block?.label ?? e.blockId,
      Horario: daySched ? `${daySched.startTime} - ${daySched.endTime}` : "",
      "Hrs Ped.": block?.pedagogicalHours ?? 2,
      Asignatura: subject?.name ?? e.subjectId,
      "Profesor Titular": teacher?.name ?? e.teacherId,
      "Ed. Diferencial (PIE)": support?.name ?? "—",
      Sala: e.room ?? "",
    };
  });
  const wsMaster = XLSX.utils.json_to_sheet(masterRows);
  wsMaster["!cols"] = [
    { wch: 15 },
    { wch: 32 },
    { wch: 12 },
    { wch: 12 },
    { wch: 15 },
    { wch: 10 },
    { wch: 34 },
    { wch: 26 },
    { wch: 26 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMaster, "Base_Consolidada");

  XLSX.writeFile(
    wb,
    `Horarios_Consolidado_Liceo_TP_Guacolda_${data.academicYear}.xlsx`
  );
}
