import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Copy,
  Plus,
  Trash2,
} from "lucide-react";
import {
  BlockKind,
  DAYS_OF_WEEK,
  DayBlockSchedule,
  DayOfWeek,
  SchoolData,
  TimeBlock,
} from "../types/schedule";
import {
  getBlockScheduleForDay,
  getDayTimeSpan,
  getSortedBlocks,
  isBlockEnabledOnDay,
  parseTimeToMinutes,
  shiftTimeString,
  updateBlockDaySchedule,
} from "../utils/schedulerRules";

interface BellScheduleViewProps {
  data: SchoolData;
  onUpdateBlocks: (blocks: TimeBlock[]) => void;
}

const KIND_LABELS: Record<BlockKind, string> = {
  class: "Bloque de clase",
  break: "Recreo",
  lunch: "Almuerzo",
};

function isDayDifferentFromMonday(blocks: TimeBlock[], day: DayOfWeek): boolean {
  if (day === "lunes") return false;
  return blocks.some((block) => {
    const mon = getBlockScheduleForDay(block, "lunes");
    const cur = getBlockScheduleForDay(block, day);
    return (
      mon.enabled !== cur.enabled ||
      mon.startTime !== cur.startTime ||
      mon.endTime !== cur.endTime
    );
  });
}

export function BellScheduleView({
  data,
  onUpdateBlocks,
}: BellScheduleViewProps) {
  const sorted = useMemo(() => getSortedBlocks(data.blocks), [data.blocks]);
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>("lunes");
  const [copySourceDay, setCopySourceDay] = useState<DayOfWeek>("lunes");
  const [feedback, setFeedback] = useState<string | null>(null);

  const [newLabel, setNewLabel] = useState("Bloque 7");
  const [newStart, setNewStart] = useState("17:30");
  const [newEnd, setNewEnd] = useState("18:15");
  const [newKind, setNewKind] = useState<BlockKind>("class");
  const [newPedHours, setNewPedHours] = useState(1);
  const [newOnlySelectedDay, setNewOnlySelectedDay] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);

  const selectedDayInfo =
    DAYS_OF_WEEK.find((d) => d.id === selectedDay) ?? DAYS_OF_WEEK[0];

  const classBlocks = sorted.filter((b) => b.kind === "class");

  const daySpans = useMemo(
    () =>
      DAYS_OF_WEEK.map((d) => ({
        day: d,
        span: getDayTimeSpan(sorted, d.id),
        differsFromMonday: isDayDifferentFromMonday(sorted, d.id),
      })),
    [sorted]
  );

  const selectedSpan =
    daySpans.find((d) => d.day.id === selectedDay)?.span ?? null;

  const totalWeeklyPedHours = daySpans.reduce(
    (sum, d) => sum + (d.span?.pedagogicalHours ?? 0),
    0
  );

  const totalActiveClassSlotsInWeek = useMemo(() => {
    let count = 0;
    for (const day of DAYS_OF_WEEK) {
      for (const blk of classBlocks) {
        if (isBlockEnabledOnDay(blk, day.id)) count++;
      }
    }
    return count;
  }, [classBlocks]);

  const showInlineFeedback = (message: string) => {
    setFeedback(message);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === message ? null : prev));
    }, 4000);
  };

  const updateBlockGlobal = (id: string, patch: Partial<TimeBlock>) => {
    const updated = sorted.map((b) => (b.id === id ? { ...b, ...patch } : b));
    onUpdateBlocks(updated);
  };

  const updateBlockForSelectedDay = (
    id: string,
    patch: Partial<DayBlockSchedule>
  ) => {
    const target = sorted.find((b) => b.id === id);
    if (!target) return;

    if (
      patch.enabled === false &&
      target.kind === "class" &&
      isBlockEnabledOnDay(target, selectedDay) &&
      totalActiveClassSlotsInWeek <= 1
    ) {
      setBlockError(
        "Debe mantenerse al menos un bloque lectivo activo en la semana."
      );
      return;
    }

    setBlockError(null);
    const updated = sorted.map((b) =>
      b.id === id ? updateBlockDaySchedule(b, selectedDay, patch) : b
    );
    onUpdateBlocks(updated);
  };

  const handleShiftSelectedDay = (deltaMinutes: number) => {
    const activeBlocks = sorted.filter((b) =>
      isBlockEnabledOnDay(b, selectedDay)
    );
    if (activeBlocks.length === 0) return;

    const shiftedMap = new Map<string, { startTime: string; endTime: string }>();
    for (const block of activeBlocks) {
      const sched = getBlockScheduleForDay(block, selectedDay);
      const nextStart = shiftTimeString(sched.startTime, deltaMinutes);
      const nextEnd = shiftTimeString(sched.endTime, deltaMinutes);
      if (!nextStart || !nextEnd) {
        setBlockError(
          "No es posible desplazar fuera del rango diario permitido (00:00 a 23:59)."
        );
        return;
      }
      const startMin = parseTimeToMinutes(nextStart);
      const endMin = parseTimeToMinutes(nextEnd);
      if (
        startMin === null ||
        endMin === null ||
        startMin < 6 * 60 ||
        endMin > 22 * 60 + 30
      ) {
        setBlockError(
          "El desplazamiento excede el rango escolar recomendado (06:00 a 22:30)."
        );
        return;
      }
      shiftedMap.set(block.id, { startTime: nextStart, endTime: nextEnd });
    }

    setBlockError(null);
    const updated = sorted.map((b) => {
      const shifted = shiftedMap.get(b.id);
      if (!shifted) return b;
      return updateBlockDaySchedule(b, selectedDay, {
        startTime: shifted.startTime,
        endTime: shifted.endTime,
      });
    });
    onUpdateBlocks(updated);
    const sign = deltaMinutes > 0 ? `+${deltaMinutes}` : `${deltaMinutes}`;
    showInlineFeedback(
      `Jornada del ${selectedDayInfo.label} desplazada ${sign} min.`
    );
  };

  const handleCopyFromDay = (sourceDay: DayOfWeek) => {
    if (sourceDay === selectedDay) return;
    const updated = sorted.map((b) => {
      const src = getBlockScheduleForDay(b, sourceDay);
      return updateBlockDaySchedule(b, selectedDay, {
        startTime: src.startTime,
        endTime: src.endTime,
        enabled: src.enabled,
      });
    });

    const remainingActiveClassSlots = DAYS_OF_WEEK.reduce(
      (sum, d) =>
        sum +
        updated.filter(
          (b) => b.kind === "class" && isBlockEnabledOnDay(b, d.id)
        ).length,
      0
    );
    if (remainingActiveClassSlots < 1) {
      setBlockError(
        "No se puede copiar porque dejaría la semana sin bloques lectivos activos."
      );
      return;
    }

    setBlockError(null);
    onUpdateBlocks(updated);
    const srcLabel =
      DAYS_OF_WEEK.find((d) => d.id === sourceDay)?.label ?? sourceDay;
    showInlineFeedback(
      `Horario de ${srcLabel} copiado al día ${selectedDayInfo.label}.`
    );
  };

  const handleApplySelectedDayToWeek = () => {
    const activeClassOnSelected = classBlocks.filter((b) =>
      isBlockEnabledOnDay(b, selectedDay)
    );
    if (activeClassOnSelected.length === 0) {
      setBlockError(
        `El día ${selectedDayInfo.label} no tiene bloques lectivos activos para aplicar a toda la semana.`
      );
      return;
    }

    setBlockError(null);
    const updated = sorted.map((b) => {
      const src = getBlockScheduleForDay(b, selectedDay);
      if (src.enabled) {
        const { daySchedules: _cleared, ...rest } = b;
        return {
          ...rest,
          startTime: src.startTime,
          endTime: src.endTime,
        };
      }
      const allDisabled: Partial<Record<DayOfWeek, DayBlockSchedule>> = {};
      for (const d of DAYS_OF_WEEK) {
        allDisabled[d.id] = {
          startTime: src.startTime,
          endTime: src.endTime,
          enabled: false,
        };
      }
      return {
        ...b,
        startTime: src.startTime,
        endTime: src.endTime,
        daySchedules: allDisabled,
      };
    });
    onUpdateBlocks(updated);
    showInlineFeedback(
      `Jornada de ${selectedDayInfo.label} aplicada de Lunes a Viernes.`
    );
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sorted.length) return;
    const copy = [...sorted];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onUpdateBlocks(copy.map((b, i) => ({ ...b, order: i + 1 })));
  };

  const removeBlock = (id: string) => {
    const target = sorted.find((b) => b.id === id);
    if (target?.kind === "class" && classBlocks.length <= 1) {
      return;
    }
    const filtered = sorted
      .filter((b) => b.id !== id)
      .map((b, i) => ({ ...b, order: i + 1 }));
    onUpdateBlocks(filtered);
  };

  const handleAddBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim() || !newStart || !newEnd) {
      setBlockError("Completa el nombre, hora de inicio y hora de término.");
      return;
    }
    const startMin = parseTimeToMinutes(newStart);
    const endMin = parseTimeToMinutes(newEnd);
    if (startMin === null || endMin === null || startMin >= endMin) {
      setBlockError(
        "La hora de término debe ser posterior a la hora de inicio."
      );
      return;
    }
    setBlockError(null);

    let daySchedules: Partial<Record<DayOfWeek, DayBlockSchedule>> | undefined;
    if (newOnlySelectedDay) {
      daySchedules = {};
      for (const d of DAYS_OF_WEEK) {
        daySchedules[d.id] = {
          startTime: newStart,
          endTime: newEnd,
          enabled: d.id === selectedDay,
        };
      }
    }

    const block: TimeBlock = {
      id: `blk-${Date.now()}`,
      label: newLabel.trim(),
      startTime: newStart,
      endTime: newEnd,
      kind: newKind,
      pedagogicalHours: newKind === "class" ? Math.max(1, newPedHours) : 0,
      order: sorted.length + 1,
      ...(daySchedules ? { daySchedules } : {}),
    };
    onUpdateBlocks([...sorted, block]);
    setNewLabel(`Bloque ${classBlocks.length + 2}`);
    showInlineFeedback(
      newOnlySelectedDay
        ? `${block.label} agregado solo para el día ${selectedDayInfo.label}.`
        : `${block.label} agregado de Lunes a Viernes.`
    );
  };

  const otherDays = DAYS_OF_WEEK.filter((d) => d.id !== selectedDay);
  const effectiveCopySource =
    copySourceDay === selectedDay ? otherDays[0].id : copySourceDay;

  return (
    <div className="space-y-6">
      {/* Summary Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#111318]">
            Configuración de Jornada Escolar por Día (JEC)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Ajusta la hora de entrada, salida, bloques lectivos y pausas de forma independiente para cada día de la semana.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono tabular-nums">
          <span>
            {selectedDayInfo.label}:{" "}
            <strong className="text-[#111318]">
              {selectedSpan
                ? `${selectedSpan.startTime}–${selectedSpan.endTime}`
                : "Sin jornada"}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>
            {selectedSpan?.pedagogicalHours ?? 0} hrs ped. ({selectedDayInfo.short})
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="font-semibold text-[#111318]">
            {totalWeeklyPedHours} hrs ped./semana
          </span>
        </div>
      </div>

      {/* Weekday Tabs with Entry/Exit Summary */}
      <div
        role="tablist"
        aria-label="Seleccionar día para configurar jornada"
        className="grid grid-cols-2 sm:grid-cols-5 gap-2.5"
      >
        {daySpans.map(({ day, span, differsFromMonday }) => {
          const active = selectedDay === day.id;
          return (
            <button
              key={day.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setSelectedDay(day.id);
                setBlockError(null);
              }}
              className={`text-left rounded-2xl border px-3.5 py-3 transition-all ${
                active
                  ? "bg-[#111318] border-[#111318] text-white shadow-sm"
                  : "bg-white border-slate-200 text-[#111318] hover:border-slate-300 hover:bg-[#F6F7F9]"
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-bold">{day.label}</span>
                {differsFromMonday && (
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                      active
                        ? "bg-white/15 text-white"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    Distinto
                  </span>
                )}
              </div>
              <p
                className={`font-mono text-xs tabular-nums mt-1.5 ${
                  active ? "text-white/90" : "text-slate-700"
                }`}
              >
                {span ? `${span.startTime} – ${span.endTime}` : "Sin jornada"}
              </p>
              <p
                className={`text-[11px] tabular-nums mt-0.5 ${
                  active ? "text-white/65" : "text-slate-500"
                }`}
              >
                {span
                  ? `${span.classBlockCount} blq. · ${span.pedagogicalHours} hrs ped.`
                  : "0 bloques activos"}
              </p>
            </button>
          );
        })}
      </div>

      {/* Selected Day Actions Strip */}
      <div className="bg-[#F6F7F9] border border-black/6 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[#111318]">
          <Clock className="h-4 w-4 text-[#6B7280] shrink-0" aria-hidden="true" />
          <span>
            Editando bloques del{" "}
            <strong className="font-bold">{selectedDayInfo.label}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl bg-white border border-black/8 overflow-hidden">
            <button
              type="button"
              onClick={() => handleShiftSelectedDay(-15)}
              aria-label={`Adelantar 15 minutos toda la jornada del ${selectedDayInfo.label}`}
              className="px-2.5 py-1.5 text-xs font-semibold text-[#111318] hover:bg-slate-100 transition-colors font-mono tabular-nums"
            >
              -15 min
            </button>
            <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
            <button
              type="button"
              onClick={() => handleShiftSelectedDay(15)}
              aria-label={`Retrasar 15 minutos toda la jornada del ${selectedDayInfo.label}`}
              className="px-2.5 py-1.5 text-xs font-semibold text-[#111318] hover:bg-slate-100 transition-colors font-mono tabular-nums"
            >
              +15 min
            </button>
          </div>

          <div className="inline-flex items-center gap-1.5 bg-white border border-black/8 rounded-xl px-2.5 py-1">
            <label
              htmlFor="copy-day-source"
              className="text-[11px] text-slate-500 whitespace-nowrap"
            >
              Copiar de:
            </label>
            <select
              id="copy-day-source"
              value={effectiveCopySource}
              onChange={(e) => setCopySourceDay(e.target.value as DayOfWeek)}
              className="bg-transparent text-xs font-semibold text-[#111318] focus:outline-none"
            >
              {otherDays.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => handleCopyFromDay(effectiveCopySource)}
              className="px-2 py-0.5 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[11px] font-semibold text-[#111318] transition-colors"
            >
              Copiar
            </button>
          </div>

          <button
            type="button"
            onClick={handleApplySelectedDayToWeek}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-black/8 hover:bg-black/5 text-xs font-semibold text-[#111318] transition-colors whitespace-nowrap"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Aplicar {selectedDayInfo.label} a toda la semana</span>
          </button>
        </div>
      </div>

      {/* Inline Feedback or Validation Error */}
      {feedback && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900"
        >
          <Check className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      {blockError && (
        <p
          role="alert"
          className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5"
        >
          {blockError}
        </p>
      )}

      {/* Blocks Table for Selected Day */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3 w-20">Orden</th>
                <th className="px-4 py-3 w-28">Activo ({selectedDayInfo.short})</th>
                <th className="px-4 py-3">Nombre del bloque</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Inicio ({selectedDayInfo.short})</th>
                <th className="px-4 py-3">Término ({selectedDayInfo.short})</th>
                <th className="px-4 py-3 w-24">Hrs Ped.</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {sorted.map((block, index) => {
                const daySched = getBlockScheduleForDay(block, selectedDay);
                const startMin = parseTimeToMinutes(daySched.startTime);
                const endMin = parseTimeToMinutes(daySched.endTime);
                const invalidRange =
                  daySched.enabled &&
                  (startMin === null || endMin === null || startMin >= endMin);
                const isLastActiveClass =
                  block.kind === "class" &&
                  daySched.enabled &&
                  totalActiveClassSlotsInWeek <= 1;

                return (
                  <tr
                    key={block.id}
                    className={
                      !daySched.enabled
                        ? "bg-slate-50/90 opacity-65"
                        : block.kind !== "class"
                          ? "bg-slate-50/50"
                          : "hover:bg-slate-50/50"
                    }
                  >
                    <td className="px-4 py-2.5">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => moveBlock(index, -1)}
                          aria-label={`Subir ${block.label}`}
                          className="p-1 rounded text-slate-500 hover:bg-slate-200/70 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === sorted.length - 1}
                          onClick={() => moveBlock(index, 1)}
                          aria-label={`Bajar ${block.label}`}
                          className="p-1 rounded text-slate-500 hover:bg-slate-200/70 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={daySched.enabled}
                          disabled={isLastActiveClass}
                          onChange={(e) =>
                            updateBlockForSelectedDay(block.id, {
                              enabled: e.target.checked,
                            })
                          }
                          aria-label={`Habilitar ${block.label} el ${selectedDayInfo.label}`}
                          className="h-4 w-4 rounded border-slate-300 text-[#111318] focus:ring-[#111318] disabled:opacity-40"
                        />
                        <span
                          className={`text-[11px] font-semibold ${
                            daySched.enabled ? "text-emerald-700" : "text-slate-400"
                          }`}
                        >
                          {daySched.enabled ? "Activo" : "Libre"}
                        </span>
                      </label>
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="text"
                        aria-label={`Nombre de ${block.label}`}
                        value={block.label}
                        onChange={(e) =>
                          updateBlockGlobal(block.id, { label: e.target.value })
                        }
                        className="w-40 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <select
                        aria-label={`Tipo de ${block.label}`}
                        value={block.kind}
                        onChange={(e) => {
                          const kind = e.target.value as BlockKind;
                          updateBlockGlobal(block.id, {
                            kind,
                            pedagogicalHours:
                              kind === "class"
                                ? Math.max(1, block.pedagogicalHours || 2)
                                : 0,
                          });
                        }}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
                      >
                        {(Object.keys(KIND_LABELS) as BlockKind[]).map((k) => (
                          <option key={k} value={k}>
                            {KIND_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="time"
                        disabled={!daySched.enabled}
                        aria-label={`Hora de inicio de ${block.label} el ${selectedDayInfo.label}`}
                        value={daySched.startTime}
                        onChange={(e) =>
                          updateBlockForSelectedDay(block.id, {
                            startTime: e.target.value,
                          })
                        }
                        className={`rounded border px-2 py-1 text-xs font-mono tabular-nums disabled:bg-slate-100 disabled:text-slate-400 ${
                          invalidRange
                            ? "border-amber-400 bg-amber-50 text-amber-900"
                            : "border-slate-300 bg-white text-slate-900"
                        }`}
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="time"
                          disabled={!daySched.enabled}
                          aria-label={`Hora de término de ${block.label} el ${selectedDayInfo.label}`}
                          value={daySched.endTime}
                          onChange={(e) =>
                            updateBlockForSelectedDay(block.id, {
                              endTime: e.target.value,
                            })
                          }
                          className={`rounded border px-2 py-1 text-xs font-mono tabular-nums disabled:bg-slate-100 disabled:text-slate-400 ${
                            invalidRange
                              ? "border-amber-400 bg-amber-50 text-amber-900"
                              : "border-slate-300 bg-white text-slate-900"
                          }`}
                        />
                        {invalidRange && (
                          <span className="text-[10px] font-semibold text-amber-700 whitespace-nowrap">
                            Revisar rango
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {block.kind === "class" ? (
                        <input
                          type="number"
                          min={1}
                          max={4}
                          aria-label={`Horas pedagógicas de ${block.label}`}
                          value={block.pedagogicalHours}
                          onChange={(e) =>
                            updateBlockGlobal(block.id, {
                              pedagogicalHours: Math.max(
                                1,
                                Number(e.target.value) || 1
                              ),
                            })
                          }
                          className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono tabular-nums text-slate-900"
                        />
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={
                          block.kind === "class" && classBlocks.length <= 1
                        }
                        onClick={() => removeBlock(block.id)}
                        aria-label={
                          block.kind === "class" && classBlocks.length <= 1
                            ? "Debe mantenerse al menos un bloque de clase"
                            : `Eliminar ${block.label}`
                        }
                        title={
                          block.kind === "class" && classBlocks.length <= 1
                            ? "Debe mantenerse al menos un bloque de clase"
                            : undefined
                        }
                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md disabled:opacity-30 disabled:pointer-events-none"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-100 text-[11px] text-slate-500">
          Los horarios de inicio, término y estado activo se guardan de forma independiente para{" "}
          <strong className="text-slate-700">{selectedDayInfo.label}</strong>. Al desactivar un bloque de clase en un día, se liberan automáticamente las clases asignadas en ese día y bloque.
        </div>
      </div>

      {/* Add New Time Block */}
      <form
        onSubmit={handleAddBlock}
        className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#111318]">
            Agregar bloque horario o pausa
          </h3>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={newOnlySelectedDay}
              onChange={(e) => setNewOnlySelectedDay(e.target.checked)}
              className="rounded border-slate-300 text-[#111318] focus:ring-[#111318]"
            />
            <span>Activar solo el día {selectedDayInfo.label}</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
          <div>
            <label
              htmlFor="new-blk-label"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Nombre
            </label>
            <input
              id="new-blk-label"
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div>
            <label
              htmlFor="new-blk-kind"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Tipo
            </label>
            <select
              id="new-blk-kind"
              value={newKind}
              onChange={(e) => setNewKind(e.target.value as BlockKind)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="class">Bloque de clase</option>
              <option value="break">Recreo</option>
              <option value="lunch">Almuerzo</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="new-blk-start"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Inicio
            </label>
            <input
              id="new-blk-start"
              type="time"
              value={newStart}
              onChange={(e) => setNewStart(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs font-mono tabular-nums"
            />
          </div>
          <div>
            <label
              htmlFor="new-blk-end"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Término
            </label>
            <input
              id="new-blk-end"
              type="time"
              value={newEnd}
              onChange={(e) => setNewEnd(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs font-mono tabular-nums"
            />
          </div>
          <div>
            <label
              htmlFor="new-blk-hrs"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Hrs Ped.
            </label>
            <input
              id="new-blk-hrs"
              type="number"
              min={1}
              max={4}
              disabled={newKind !== "class"}
              value={newKind === "class" ? newPedHours : 0}
              onChange={(e) =>
                setNewPedHours(Math.max(1, Number(e.target.value) || 1))
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums disabled:bg-slate-100"
            />
          </div>
          <div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#111318] rounded-xl hover:bg-[#262932]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Agregar</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
