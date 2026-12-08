import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { BlockKind, SchoolData, TimeBlock } from "../types/schedule";
import { getSortedBlocks, parseTimeToMinutes } from "../utils/schedulerRules";

interface BellScheduleViewProps {
  data: SchoolData;
  onUpdateBlocks: (blocks: TimeBlock[]) => void;
}

const KIND_LABELS: Record<BlockKind, string> = {
  class: "Bloque de clase",
  break: "Recreo",
  lunch: "Almuerzo",
};

export function BellScheduleView({
  data,
  onUpdateBlocks,
}: BellScheduleViewProps) {
  const sorted = useMemo(() => getSortedBlocks(data.blocks), [data.blocks]);

  const [newLabel, setNewLabel] = useState("Bloque 7");
  const [newStart, setNewStart] = useState("17:30");
  const [newEnd, setNewEnd] = useState("18:15");
  const [newKind, setNewKind] = useState<BlockKind>("class");
  const [newPedHours, setNewPedHours] = useState(1);
  const [blockError, setBlockError] = useState<string | null>(null);

  const classBlocks = sorted.filter((b) => b.kind === "class");
  const totalDailyHours = classBlocks.reduce(
    (sum, b) => sum + b.pedagogicalHours,
    0
  );

  const updateBlock = (id: string, patch: Partial<TimeBlock>) => {
    const updated = sorted.map((b) => (b.id === id ? { ...b, ...patch } : b));
    onUpdateBlocks(updated);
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
    const block: TimeBlock = {
      id: `blk-${Date.now()}`,
      label: newLabel.trim(),
      startTime: newStart,
      endTime: newEnd,
      kind: newKind,
      pedagogicalHours: newKind === "class" ? Math.max(1, newPedHours) : 0,
      order: sorted.length + 1,
    };
    onUpdateBlocks([...sorted, block]);
    setNewLabel(`Bloque ${classBlocks.length + 2}`);
  };

  return (
    <div className="space-y-6">
      {/* Summary Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Configuración de Jornada Escolar (JEC)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Define los bloques lectivos, recreos y horario de almuerzo que estructuran la grilla semanal de Lunes a Viernes.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600 font-mono tabular-nums">
          <span>{classBlocks.length} bloques lectivos/día</span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>{totalDailyHours} hrs pedagógicas/día</span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>{totalDailyHours * 5} hrs ped./semana</span>
        </div>
      </div>

      {/* Blocks Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[700px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3 w-20">Orden</th>
                <th className="px-4 py-3">Nombre del bloque</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Inicio</th>
                <th className="px-4 py-3">Término</th>
                <th className="px-4 py-3 w-32">Hrs Ped.</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {sorted.map((block, index) => (
                <tr
                  key={block.id}
                  className={
                    block.kind !== "class" ? "bg-slate-50/70" : "hover:bg-slate-50/50"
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
                    <input
                      type="text"
                      aria-label={`Nombre de ${block.label}`}
                      value={block.label}
                      onChange={(e) =>
                        updateBlock(block.id, { label: e.target.value })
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
                        updateBlock(block.id, {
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
                      aria-label={`Hora de inicio de ${block.label}`}
                      value={block.startTime}
                      onChange={(e) =>
                        updateBlock(block.id, { startTime: e.target.value })
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono tabular-nums text-slate-900"
                    />
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      type="time"
                      aria-label={`Hora de término de ${block.label}`}
                      value={block.endTime}
                      onChange={(e) =>
                        updateBlock(block.id, { endTime: e.target.value })
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono tabular-nums text-slate-900"
                    />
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
                          updateBlock(block.id, {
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
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add New Time Block */}
      <form
        onSubmit={handleAddBlock}
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
      >
        <h3 className="text-sm font-bold text-slate-900">
          Agregar bloque horario o pausa
        </h3>
        {blockError && (
          <p
            role="alert"
            className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
          >
            {blockError}
          </p>
        )}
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
