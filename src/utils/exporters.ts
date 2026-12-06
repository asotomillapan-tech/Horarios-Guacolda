import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import {
  Course,
  DAYS_OF_WEEK,
  SPECIALTY_LABELS,
  SchoolData,
  Teacher,
} from "../types/schedule";
import {
  getHomeroomTeacherForCourse,
  getSortedBlocks,
  getTeacherAssignedBlocks,
} from "./schedulerRules";

function formatDateCl(): string {
  return new Date().toLocaleDateString("es-CL", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function buildCourseMatrixRows(data: SchoolData, course: Course): string[][] {
  const sortedBlocks = getSortedBlocks(data.blocks);
  return sortedBlocks.map((block) => {
    const timeLabel = `${block.label}\n${block.startTime} - ${block.endTime}`;
    if (block.kind !== "class") {
      const pauseText = block.kind === "lunch" ? "ALMUERZO" : "RECREO";
      return [timeLabel, pauseText, pauseText, pauseText, pauseText, pauseText];
    }

    const row: string[] = [timeLabel];
    for (const day of DAYS_OF_WEEK) {
      const entry = data.entries.find(
        (e) =>
          e.courseId === course.id && e.day === day.id && e.blockId === block.id
      );
      if (!entry) {
        row.push("—");
        continue;
      }
      const subject = data.subjects.find((s) => s.id === entry.subjectId);
      const teacher = data.teachers.find((t) => t.id === entry.teacherId);
      const support = entry.supportTeacherId
        ? data.teachers.find((t) => t.id === entry.supportTeacherId)
        : undefined;

      const lines = [
        subject?.name ?? entry.subjectId,
        teacher?.name ?? entry.teacherId,
      ];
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

function buildTeacherMatrixRows(data: SchoolData, teacher: Teacher): string[][] {
  const sortedBlocks = getSortedBlocks(data.blocks);
  return sortedBlocks.map((block) => {
    const timeLabel = `${block.label}\n${block.startTime} - ${block.endTime}`;
    if (block.kind !== "class") {
      const pauseText = block.kind === "lunch" ? "ALMUERZO" : "RECREO";
      return [timeLabel, pauseText, pauseText, pauseText, pauseText, pauseText];
    }

    const row: string[] = [timeLabel];
    for (const day of DAYS_OF_WEEK) {
      const available = (teacher.availability[day.id] ?? []).includes(block.id);
      const entry = data.entries.find(
        (e) =>
          e.day === day.id &&
          e.blockId === block.id &&
          (e.teacherId === teacher.id || e.supportTeacherId === teacher.id)
      );

      if (!entry) {
        row.push(available ? "Disponible" : "No asiste");
        continue;
      }

      const course = data.courses.find((c) => c.id === entry.courseId);
      const subject = data.subjects.find((s) => s.id === entry.subjectId);
      const isSupport = entry.supportTeacherId === teacher.id;

      const lines = [
        `${course?.name ?? entry.courseId} · ${subject?.code ?? ""}`,
        subject?.name ?? entry.subjectId,
        isSupport ? "Acompañamiento PIE" : "Docente Titular",
      ];
      if (entry.room) lines.push(entry.room);
      row.push(lines.join("\n"));
    }
    return row;
  });
}

function renderPdfHeader(
  doc: jsPDF,
  data: SchoolData,
  title: string,
  subtitle: string
) {
  doc.setFillColor(14, 77, 100);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 24, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(`${data.institutionName} · Comuna de ${data.commune}`, 14, 10.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(`Año Escolar ${data.academicYear} · Emitido el ${formatDateCl()}`, 14, 17.5);

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(title, 14, 33);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(subtitle, 14, 39);
}

export function exportCourseSchedulePDF(data: SchoolData, courseId: string): void {
  const course = data.courses.find((c) => c.id === courseId);
  if (!course) return;

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const homeroom = getHomeroomTeacherForCourse(data.teachers, course.id);
  const subtitle = `${SPECIALTY_LABELS[course.specialty]}  ·  Sala base: ${course.room}  ·  Profesor Jefe: ${homeroom?.name ?? "Sin asignar"}`;

  renderPdfHeader(doc, data, `Horario de Clases — ${course.name}`, subtitle);

  autoTable(doc, {
    startY: 44,
    head: [["Jornada", ...DAYS_OF_WEEK.map((d) => d.label)]],
    body: buildCourseMatrixRows(data, course),
    theme: "grid",
    styles: {
      fontSize: 7.5,
      cellPadding: 2.4,
      valign: "middle",
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [14, 77, 100],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    columnStyles: {
      0: { cellWidth: 32, fontStyle: "bold", fillColor: [248, 250, 252] },
    },
    didParseCell(hookData) {
      if (
        hookData.section === "body" &&
        (hookData.cell.raw === "RECREO" || hookData.cell.raw === "ALMUERZO")
      ) {
        hookData.cell.styles.fillColor = [241, 245, 249];
        hookData.cell.styles.textColor = [100, 116, 139];
        hookData.cell.styles.halign = "center";
        hookData.cell.styles.fontStyle = "bold";
      }
    },
  });

  const safeCourse = `${course.grade}${course.section}`.replace(/[^a-zA-Z0-9]+/g, "");
  doc.save(`Horario_${safeCourse}_Liceo_TP_Guacolda.pdf`);
}

export function exportAllCoursesPDF(data: SchoolData): void {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  data.courses.forEach((course, index) => {
    if (index > 0) doc.addPage();
    const homeroom = getHomeroomTeacherForCourse(data.teachers, course.id);
    const subtitle = `${SPECIALTY_LABELS[course.specialty]}  ·  Sala base: ${course.room}  ·  Profesor Jefe: ${homeroom?.name ?? "Sin asignar"}`;
    renderPdfHeader(doc, data, `Horario de Clases — ${course.name}`, subtitle);

    autoTable(doc, {
      startY: 44,
      head: [["Jornada", ...DAYS_OF_WEEK.map((d) => d.label)]],
      body: buildCourseMatrixRows(data, course),
      theme: "grid",
      styles: {
        fontSize: 7.5,
        cellPadding: 2.3,
        valign: "middle",
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        textColor: [15, 23, 42],
      },
      headStyles: {
        fillColor: [14, 77, 100],
        textColor: [255, 255, 255],
        fontStyle: "bold",
        halign: "center",
      },
      columnStyles: {
        0: { cellWidth: 32, fontStyle: "bold", fillColor: [248, 250, 252] },
      },
      didParseCell(hookData) {
        if (
          hookData.section === "body" &&
          (hookData.cell.raw === "RECREO" || hookData.cell.raw === "ALMUERZO")
        ) {
          hookData.cell.styles.fillColor = [241, 245, 249];
          hookData.cell.styles.textColor = [100, 116, 139];
          hookData.cell.styles.halign = "center";
          hookData.cell.styles.fontStyle = "bold";
        }
      },
    });
  });

  doc.save(`Horarios_Todos_Los_Cursos_Liceo_TP_Guacolda.pdf`);
}

export function exportTeacherSchedulePDF(data: SchoolData, teacherId: string): void {
  const teacher = data.teachers.find((t) => t.id === teacherId);
  if (!teacher) return;

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const assigned = getTeacherAssignedBlocks(data.entries, teacher.id);
  const roleLabel =
    teacher.role === "diferencial"
      ? "Profesor/a de Educación Diferencial (PIE)"
      : "Profesor/a de Asignatura";
  const homeroomCourse = teacher.homeroomCourseId
    ? data.courses.find((c) => c.id === teacher.homeroomCourseId)
    : undefined;

  const subtitle = `${roleLabel}${homeroomCourse ? `  ·  Jefatura: ${homeroomCourse.name}` : ""}  ·  Bloques asignados: ${assigned.length} / ${teacher.maxWeeklyBlocks}`;
  renderPdfHeader(doc, data, `Horario Docente — ${teacher.name}`, subtitle);

  autoTable(doc, {
    startY: 44,
    head: [["Jornada", ...DAYS_OF_WEEK.map((d) => d.label)]],
    body: buildTeacherMatrixRows(data, teacher),
    theme: "grid",
    styles: {
      fontSize: 7.5,
      cellPadding: 2.4,
      valign: "middle",
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [14, 77, 100],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    columnStyles: {
      0: { cellWidth: 32, fontStyle: "bold", fillColor: [248, 250, 252] },
    },
    didParseCell(hookData) {
      if (hookData.section === "body") {
        if (hookData.cell.raw === "RECREO" || hookData.cell.raw === "ALMUERZO") {
          hookData.cell.styles.fillColor = [241, 245, 249];
          hookData.cell.styles.textColor = [100, 116, 139];
          hookData.cell.styles.halign = "center";
          hookData.cell.styles.fontStyle = "bold";
        } else if (hookData.cell.raw === "No asiste") {
          hookData.cell.styles.fillColor = [248, 250, 252];
          hookData.cell.styles.textColor = [148, 163, 184];
          hookData.cell.styles.halign = "center";
        }
      }
    },
  });

  const safeName = teacher.name.replace(/[^a-zA-Z0-9]+/g, "_");
  doc.save(`Horario_Docente_${safeName}.pdf`);
}

export function exportAllTeachersPDF(data: SchoolData): void {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  data.teachers.forEach((teacher, index) => {
    if (index > 0) doc.addPage();
    const assigned = getTeacherAssignedBlocks(data.entries, teacher.id);
    const roleLabel =
      teacher.role === "diferencial"
        ? "Profesor/a de Educación Diferencial (PIE)"
        : "Profesor/a de Asignatura";
    const homeroomCourse = teacher.homeroomCourseId
      ? data.courses.find((c) => c.id === teacher.homeroomCourseId)
      : undefined;

    const subtitle = `${roleLabel}${homeroomCourse ? `  ·  Jefatura: ${homeroomCourse.name}` : ""}  ·  Bloques asignados: ${assigned.length} / ${teacher.maxWeeklyBlocks}`;
    renderPdfHeader(doc, data, `Horario Docente — ${teacher.name}`, subtitle);

    autoTable(doc, {
      startY: 44,
      head: [["Jornada", ...DAYS_OF_WEEK.map((d) => d.label)]],
      body: buildTeacherMatrixRows(data, teacher),
      theme: "grid",
      styles: {
        fontSize: 7.5,
        cellPadding: 2.3,
        valign: "middle",
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        textColor: [15, 23, 42],
      },
      headStyles: {
        fillColor: [14, 77, 100],
        textColor: [255, 255, 255],
        fontStyle: "bold",
        halign: "center",
      },
      columnStyles: {
        0: { cellWidth: 32, fontStyle: "bold", fillColor: [248, 250, 252] },
      },
    });
  });

  doc.save(`Horarios_Todos_Los_Profesores_Liceo_TP_Guacolda.pdf`);
}

export function exportSchoolWorkbookExcel(
  data: SchoolData,
  options?: { courseId?: string; teacherId?: string }
): void {
  const wb = XLSX.utils.book_new();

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
    ws["!cols"] = [
      { wch: 20 },
      { wch: 28 },
      { wch: 28 },
      { wch: 28 },
      { wch: 28 },
      { wch: 28 },
    ];
    const safeCourse = `${course.grade}${course.section}`.replace(/[^a-zA-Z0-9]+/g, "");
    XLSX.utils.book_append_sheet(wb, ws, safeCourse.slice(0, 31));
    XLSX.writeFile(wb, `Horario_${safeCourse}_Liceo_TP_Guacolda.xlsx`);
    return;
  }

  if (options?.teacherId) {
    const teacher = data.teachers.find((t) => t.id === options.teacherId);
    if (!teacher) return;
    const aoa: string[][] = [
      [`${data.institutionName} · Comuna de ${data.commune}`],
      [
        `Horario Docente: ${teacher.name}`,
        teacher.role === "diferencial"
          ? "Educación Diferencial (PIE)"
          : "Profesor de Asignatura",
      ],
      [],
      ["Jornada", ...DAYS_OF_WEEK.map((d) => d.label)],
      ...buildTeacherMatrixRows(data, teacher),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [
      { wch: 20 },
      { wch: 28 },
      { wch: 28 },
      { wch: 28 },
      { wch: 28 },
      { wch: 28 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, "Horario_Docente");
    const safeName = teacher.name.replace(/[^a-zA-Z0-9]+/g, "_");
    XLSX.writeFile(wb, `Horario_Docente_${safeName}.xlsx`);
    return;
  }

  // Full consolidated institutional workbook:
  // 1) Resumen Docente y Carga Horaria
  const summaryRows = data.teachers.map((t) => {
    const assigned = getTeacherAssignedBlocks(data.entries, t.id);
    const totalAvail = DAYS_OF_WEEK.reduce(
      (sum, d) => sum + (t.availability[d.id]?.length ?? 0),
      0
    );
    const homeroom = t.homeroomCourseId
      ? data.courses.find((c) => c.id === t.homeroomCourseId)?.name ?? ""
      : "—";
    const subjectsList = t.subjectIds
      .map((sid) => data.subjects.find((s) => s.id === sid)?.name ?? sid)
      .join(", ");
    const coursesList = (t.courseIds ?? [])
      .map((cid) => data.courses.find((c) => c.id === cid)?.name ?? cid)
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
    ws["!cols"] = [
      { wch: 20 },
      { wch: 28 },
      { wch: 28 },
      { wch: 28 },
      { wch: 28 },
      { wch: 28 },
    ];
    const safeSheet = `Curso_${course.grade}${course.section}`.replace(/[^a-zA-Z0-9_]+/g, "");
    XLSX.utils.book_append_sheet(wb, ws, safeSheet.slice(0, 31));
  }

  // 3) Flat master table for pivot tables
  const masterRows = data.entries.map((e) => {
    const course = data.courses.find((c) => c.id === e.courseId);
    const block = data.blocks.find((b) => b.id === e.blockId);
    const subject = data.subjects.find((s) => s.id === e.subjectId);
    const teacher = data.teachers.find((t) => t.id === e.teacherId);
    const support = e.supportTeacherId
      ? data.teachers.find((t) => t.id === e.supportTeacherId)
      : undefined;
    return {
      Curso: course?.name ?? e.courseId,
      Especialidad: course ? SPECIALTY_LABELS[course.specialty] : "",
      Día: DAYS_OF_WEEK.find((d) => d.id === e.day)?.label ?? e.day,
      Bloque: block?.label ?? e.blockId,
      Horario: block ? `${block.startTime} - ${block.endTime}` : "",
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

  XLSX.writeFile(wb, `Horarios_Consolidado_Liceo_TP_Guacolda_${data.academicYear}.xlsx`);
}

export function exportGradebookCourseExcel(params: {
  institutionName: string;
  course: Course;
  semester: 1 | 2;
  subjects: { id: string; code: string; name: string }[];
  rows: {
    rut: string;
    fullName: string;
    pieSupport: boolean;
    subjectAverages: Record<string, number | null>;
    overallAverage: number | null;
  }[];
}): void {
  const wb = XLSX.utils.book_new();
  const headers = [
    "RUT",
    "Estudiante",
    "PIE",
    ...params.subjects.map((s) => `${s.code} - ${s.name}`),
    "Promedio General",
  ];
  const body = params.rows.map((r) => [
    r.rut,
    r.fullName,
    r.pieSupport ? "Sí" : "No",
    ...params.subjects.map((s) => {
      const val = r.subjectAverages[s.id];
      return typeof val === "number" ? val.toFixed(1).replace(".", ",") : "—";
    }),
    typeof r.overallAverage === "number"
      ? r.overallAverage.toFixed(1).replace(".", ",")
      : "—",
  ]);

  const aoa = [
    [`${params.institutionName} · Libro de Notas`],
    [`${params.course.name} · Semestre ${params.semester}`],
    [],
    headers,
    ...body,
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [
    { wch: 15 },
    { wch: 28 },
    { wch: 6 },
    ...params.subjects.map(() => ({ wch: 14 })),
    { wch: 18 },
  ];
  const safeName = `${params.course.grade}${params.course.section}_S${params.semester}`.replace(
    /[^a-zA-Z0-9_]+/g,
    ""
  );
  XLSX.utils.book_append_sheet(wb, ws, `Notas_${safeName}`.slice(0, 31));
  XLSX.writeFile(wb, `Libro_Notas_${safeName}_Guacolda.xlsx`);
}

export function exportGradebookCoursePDF(params: {
  data: SchoolData;
  course: Course;
  semester: 1 | 2;
  subjects: { id: string; code: string; name: string }[];
  rows: {
    rut: string;
    fullName: string;
    subjectAverages: Record<string, number | null>;
    overallAverage: number | null;
  }[];
}): void {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  renderPdfHeader(
    doc,
    params.data,
    `Libro de Notas — ${params.course.name}`,
    `Semestre ${params.semester}  ·  ${SPECIALTY_LABELS[params.course.specialty]}  ·  Escala chilena 1,0 a 7,0`
  );

  autoTable(doc, {
    startY: 44,
    head: [
      [
        "RUT",
        "Estudiante",
        ...params.subjects.map((s) => s.code),
        "Prom.",
      ],
    ],
    body: params.rows.map((r) => [
      r.rut,
      r.fullName,
      ...params.subjects.map((s) => {
        const val = r.subjectAverages[s.id];
        return typeof val === "number" ? val.toFixed(1).replace(".", ",") : "—";
      }),
      typeof r.overallAverage === "number"
        ? r.overallAverage.toFixed(1).replace(".", ",")
        : "—",
    ]),
    theme: "grid",
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      valign: "middle",
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      textColor: [17, 19, 24],
    },
    headStyles: {
      fillColor: [17, 19, 24],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
  });

  const safeName = `${params.course.grade}${params.course.section}_S${params.semester}`.replace(
    /[^a-zA-Z0-9_]+/g,
    ""
  );
  doc.save(`Libro_Notas_${safeName}_Guacolda.pdf`);
}

