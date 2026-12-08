import { GoogleGenAI } from "@google/genai";

export const MAX_REQUEST_TEXT_LENGTH = 2000;
export const MAX_SCOPE_LABEL_LENGTH = 200;
export const MAX_API_BODY_BYTES = 512 * 1024; // 512 KB

export const RUBRIC_PEDAGOGICAL = [
  "Deficiente: concentración severa de asignaturas pesadas, grandes vacíos o conflictos normativos.",
  "Básico: cumple lo mínimo pero requiere redistribuir bloques y mejorar pausas o carga diaria.",
  "Aceptable: distribución funcional con oportunidades puntuales de equilibrio entre mañana y tarde.",
  "Bueno: organización sólida de asignaturas troncales, módulos TP y acompañamiento diferencial.",
  "Óptimo: equilibrio pedagógico sobresaliente, distribución armónica semanal y cobertura integral.",
];

export const RUBRIC_WELLBEING = [
  "Crítico: jornadas docentes sobrecargadas, múltiples ventanas muertas o incompatibilidad horaria.",
  "Tensionado: carga desigual entre días con bloques aislados que dificultan la labor docente.",
  "Razonable: jornada manejable con algunos bloques dispersos que podrían agruparse mejor.",
  "Equilibrado: buena agrupación de horas docentes, respeto de disponibilidad y carga sostenible.",
  "Óptimo: distribución docente sumamente eficiente, coherente con disponibilidad y jefaturas.",
];

export const IMPACT_RUBRIC = [
  "Impacto mínimo: se resuelve ajustando un bloque sin afectar otros cursos.",
  "Impacto bajo: requiere permutar 1 o 2 bloques dentro de la misma jornada.",
  "Impacto moderado: involucra disponibilidad de otro docente o cambio de día.",
  "Impacto alto: afecta jefatura, Consejo de Curso o talleres de especialidad TP.",
  "Impacto crítico: requiere reorganización amplia del horario semanal.",
];

export interface DecisionApiResult {
  status: number;
  body: Record<string, unknown>;
}

export function isValidGeminiApiKey(raw: string | undefined): boolean {
  const key = raw?.trim() ?? "";
  return Boolean(key && key !== "MY_GEMINI_API_KEY");
}

function createDecisionsClient(apiKey: string | undefined): GoogleGenAI {
  if (!isValidGeminiApiKey(apiKey)) {
    throw new Error("MISSING_GEMINI_API_KEY");
  }
  return new GoogleGenAI({
    apiKey: apiKey!.trim(),
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export function validateEvaluateScheduleInput(
  body: unknown
):
  | { ok: true; scopeLabel: string; summary: Record<string, unknown> }
  | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      ok: false,
      error: "Debe proporcionar el resumen estructurado del horario a evaluar.",
    };
  }
  const record = body as Record<string, unknown>;
  const { scopeLabel, summary } = record;
  if (!summary || typeof summary !== "object" || Array.isArray(summary)) {
    return {
      ok: false,
      error: "Debe proporcionar el resumen estructurado del horario a evaluar.",
    };
  }

  const normalizedScope =
    typeof scopeLabel === "string" && scopeLabel.trim()
      ? scopeLabel.trim().slice(0, MAX_SCOPE_LABEL_LENGTH)
      : "Horario general";

  return {
    ok: true,
    scopeLabel: normalizedScope,
    summary: summary as Record<string, unknown>,
  };
}

export function validateEvaluateRequestInput(
  body: unknown
):
  | {
      ok: true;
      teacherName: string;
      teacherRole: "diferencial" | "asignatura";
      requestText: string;
      scheduleContext: Record<string, unknown>;
    }
  | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      ok: false,
      error:
        "Debe ingresar el texto de la solicitud o restricción docente a clasificar.",
    };
  }
  const record = body as Record<string, unknown>;
  const { teacherName, teacherRole, requestText, scheduleContext } = record;

  if (
    typeof requestText !== "string" ||
    !requestText.trim()
  ) {
    return {
      ok: false,
      error:
        "Debe ingresar el texto de la solicitud o restricción docente a clasificar.",
    };
  }
  if (requestText.trim().length > MAX_REQUEST_TEXT_LENGTH) {
    return {
      ok: false,
      error: `El texto de la solicitud no puede superar los ${MAX_REQUEST_TEXT_LENGTH} caracteres.`,
    };
  }

  const safeTeacherName =
    typeof teacherName === "string" && teacherName.trim()
      ? teacherName.trim().slice(0, 120)
      : "Docente";

  const safeContext =
    scheduleContext &&
    typeof scheduleContext === "object" &&
    !Array.isArray(scheduleContext)
      ? (scheduleContext as Record<string, unknown>)
      : {};

  return {
    ok: true,
    teacherName: safeTeacherName,
    teacherRole: teacherRole === "diferencial" ? "diferencial" : "asignatura",
    requestText: requestText.trim(),
    scheduleContext: safeContext,
  };
}

function mapDecisionError(
  err: unknown,
  missingKeyMessage: string,
  genericMessage: string
): DecisionApiResult {
  const message = err instanceof Error ? err.message : "";
  if (message === "MISSING_GEMINI_API_KEY") {
    return {
      status: 503,
      body: { error: missingKeyMessage },
    };
  }
  const rawStatus = (err as { status?: unknown })?.status;
  const status =
    typeof rawStatus === "number" && rawStatus >= 400 && rawStatus < 600
      ? rawStatus
      : 500;
  if (status === 429) {
    return {
      status: 429,
      body: {
        error:
          "El servicio de evaluación está temporalmente ocupado. Intenta nuevamente en unos segundos.",
      },
    };
  }
  return {
    status,
    body: { error: genericMessage },
  };
}

export async function runEvaluateSchedule(
  body: unknown,
  apiKey: string | undefined
): Promise<DecisionApiResult> {
  const validated = validateEvaluateScheduleInput(body);
  if (!validated.ok) {
    return { status: 400, body: { error: validated.error } };
  }

  try {
    const decisionsAi = createDecisionsClient(apiKey);
    const payloadText = JSON.stringify({
      establecimiento: "Liceo Técnico Profesional Guacolda de Chol-Chol",
      alcance: validated.scopeLabel,
      datos_horario: validated.summary,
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
      return {
        status: 400,
        body: {
          error: "La evaluación no produjo resultados válidos.",
          prompt_feedback: result.prompt_feedback ?? null,
        },
      };
    }

    return {
      status: 200,
      body: {
        answers: result.answers,
        rubrics: {
          calidad_pedagogica: RUBRIC_PEDAGOGICAL,
          bienestar_docente: RUBRIC_WELLBEING,
        },
        evaluatedAt: new Date().toISOString(),
      },
    };
  } catch (err: unknown) {
    return mapDecisionError(
      err,
      "No está configurada la clave GEMINI_API_KEY en el servidor para ejecutar la evaluación calibrada.",
      "No se pudo completar la evaluación calibrada del horario. Verifica la conexión o intenta más tarde."
    );
  }
}

export async function runEvaluateRequest(
  body: unknown,
  apiKey: string | undefined
): Promise<DecisionApiResult> {
  const validated = validateEvaluateRequestInput(body);
  if (!validated.ok) {
    return { status: 400, body: { error: validated.error } };
  }

  try {
    const decisionsAi = createDecisionsClient(apiKey);
    const inputJson = JSON.stringify({
      docente: validated.teacherName,
      rol:
        validated.teacherRole === "diferencial"
          ? "Educación Diferencial (PIE)"
          : "Profesor de Asignatura",
      solicitud: validated.requestText,
      contexto_actual: validated.scheduleContext,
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
            otra_consulta:
              "Otra solicitud administrativa fuera de estas categorías.",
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
      return {
        status: 400,
        body: {
          error: "La clasificación no devolvió resultados.",
          prompt_feedback: result.prompt_feedback ?? null,
        },
      };
    }

    return {
      status: 200,
      body: {
        answers: result.answers,
        rubrics: { impacto_operativo: IMPACT_RUBRIC },
        evaluatedAt: new Date().toISOString(),
      },
    };
  } catch (err: unknown) {
    return mapDecisionError(
      err,
      "No está configurada la clave GEMINI_API_KEY en el servidor para clasificar solicitudes.",
      "No se pudo clasificar la solicitud docente. Verifica la conexión o intenta más tarde."
    );
  }
}
