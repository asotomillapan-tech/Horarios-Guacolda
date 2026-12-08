import { Link } from "react-router-dom";
import { ArrowLeft, Download, HardDrive, ShieldCheck } from "lucide-react";
import { GuacoldaCrest } from "./GuacoldaCrest";

export function PrivacyPolicyView() {
  return (
    <article className="max-w-3xl mx-auto space-y-8 pb-6">
      {/* Header Banner */}
      <header className="rounded-[28px] bg-[#F6F7F9] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center gap-5">
        <GuacoldaCrest variant="shield" className="h-16 w-auto shrink-0" />
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[#A5000E]">
            Liceo Intercultural Técnico Profesional Guacolda · Chol-Chol
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">
            Política de Privacidad y Uso Local
          </h2>
          <p className="text-sm text-[#6B7280]">
            Última actualización: diciembre de 2026 · Plataforma de uso abierto
            sin cuentas de usuario
          </p>
        </div>
      </header>

      {/* Core Highlights */}
      <section
        aria-label="Resumen de privacidad"
        className="grid grid-cols-1 sm:grid-cols-3 gap-4"
      >
        <div className="rounded-2xl bg-white border border-black/8 p-5 space-y-2">
          <ShieldCheck className="h-5 w-5 text-[#111318]" aria-hidden="true" />
          <h3 className="font-display text-sm font-bold text-[#111318]">
            Sin inicio de sesión
          </h3>
          <p className="text-xs text-[#6B7280] leading-relaxed">
            No solicitamos registro, contraseñas ni autenticación con Google
            OAuth. El acceso a la gestión de horarios es directo y abierto.
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-black/8 p-5 space-y-2">
          <HardDrive className="h-5 w-5 text-[#111318]" aria-hidden="true" />
          <h3 className="font-display text-sm font-bold text-[#111318]">
            Almacenamiento 100% local
          </h3>
          <p className="text-xs text-[#6B7280] leading-relaxed">
            Los horarios, docentes, asignaturas y bloques se guardan
            exclusivamente en el caché local del navegador (
            <code className="font-mono text-[11px]">localStorage</code> e{" "}
            <code className="font-mono text-[11px]">IndexedDB</code>).
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-black/8 p-5 space-y-2">
          <Download className="h-5 w-5 text-[#111318]" aria-hidden="true" />
          <h3 className="font-display text-sm font-bold text-[#111318]">
            Control total de tus datos
          </h3>
          <p className="text-xs text-[#6B7280] leading-relaxed">
            Puedes descargar horarios en PDF o Excel, exportar un respaldo JSON
            completo o restaurar los datos base en cualquier momento.
          </p>
        </div>
      </section>

      {/* Detailed Sections */}
      <div className="rounded-[28px] bg-white border border-black/8 divide-y divide-black/6">
        <section className="p-6 sm:p-7 space-y-2.5">
          <h3 className="font-display text-base font-bold text-[#111318]">
            1. Datos que gestiona la aplicación
          </h3>
          <p className="text-sm text-[#4B5563] leading-relaxed">
            Esta herramienta está diseñada exclusivamente para organizar,
            visualizar y descargar los horarios escolares del{" "}
            <strong className="font-semibold text-[#111318]">
              Liceo Intercultural Técnico Profesional Guacolda
            </strong>
            . La información ingresada corresponde únicamente a estructura
            horaria: cursos, especialidades técnico-profesionales, bloques de
            jornada, asignaturas y nombres o disponibilidad horaria de docentes.
          </p>
          <p className="text-sm text-[#4B5563] leading-relaxed">
            La plataforma no recopila nóminas de estudiantes, RUT,
            calificaciones, registros de asistencia ni datos personales
            sensibles de menores de edad.
          </p>
        </section>

        <section className="p-6 sm:p-7 space-y-2.5">
          <h3 className="font-display text-base font-bold text-[#111318]">
            2. Almacenamiento en caché local del dispositivo
          </h3>
          <p className="text-sm text-[#4B5563] leading-relaxed">
            Cada modificación que realices en los horarios, profesores,
            asignaturas o jornada escolar se persiste automáticamente en la
            memoria local de tu navegador mediante{" "}
            <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">
              localStorage
            </code>{" "}
            e{" "}
            <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">
              IndexedDB
            </code>
            . Esta información permanece únicamente en el dispositivo que estás
            utilizando y no se envía ni almacena en servidores externos de base
            de datos.
          </p>
          <p className="text-sm text-[#4B5563] leading-relaxed">
            Si deseas trasladar tus horarios a otro computador o tablet, puedes
            descargar un archivo de respaldo en formato JSON desde la sección{" "}
            <Link
              to="/reportes"
              className="font-semibold text-[#111318] underline underline-offset-4 hover:text-[#A5000E]"
            >
              Reportes y Descargas
            </Link>{" "}
            e importarlo en el nuevo equipo.
          </p>
        </section>

        <section className="p-6 sm:p-7 space-y-2.5">
          <h3 className="font-display text-base font-bold text-[#111318]">
            3. Descarga de horarios en PDF y Excel
          </h3>
          <p className="text-sm text-[#4B5563] leading-relaxed">
            La generación de horarios por curso, por profesor y el libro
            consolidado institucional (PDF y{" "}
            <code className="font-mono text-xs bg-[#F3F4F6] px-1.5 py-0.5 rounded">
              .xlsx
            </code>
            ) se realiza completamente dentro de tu navegador sin subir archivos
            a ningún servicio externo.
          </p>
        </section>

        <section className="p-6 sm:p-7 space-y-2.5">
          <h3 className="font-display text-base font-bold text-[#111318]">
            4. Cookies, rastreadores y servicios opcionales
          </h3>
          <p className="text-sm text-[#4B5563] leading-relaxed">
            La aplicación no utiliza cookies de seguimiento publicitario,
            analítica de terceros ni perfiles de autenticación. Si decides
            ejecutar manualmente la herramienta opcional de{" "}
            <em>Evaluación Pedagógica del Horario</em> en Reportes, únicamente
            se envía la estructura resumida de bloques horarios de esa consulta
            para calcular recomendaciones de equilibrio semanal, sin almacenarse
            en cuentas personales.
          </p>
        </section>

        <section className="p-6 sm:p-7 space-y-2.5">
          <h3 className="font-display text-base font-bold text-[#111318]">
            5. Eliminación o restauración de la información
          </h3>
          <p className="text-sm text-[#4B5563] leading-relaxed">
            Puedes borrar o reiniciar los horarios guardados en cualquier
            momento utilizando el botón{" "}
            <strong className="font-semibold text-[#111318]">
              Restaurar datos base
            </strong>{" "}
            en Reportes y Descargas, o limpiando los datos del sitio desde la
            configuración de tu navegador.
          </p>
        </section>
      </div>

      {/* Footer Action */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <Link
          to="/"
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#111318] text-white text-xs sm:text-sm font-semibold hover:bg-[#262932] transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver al resumen</span>
        </Link>
        <Link
          to="/reportes"
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#F3F4F6] text-[#111318] text-xs sm:text-sm font-semibold hover:bg-[#E5E7EB] transition-colors whitespace-nowrap"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Ir a Descargas y Respaldo Local</span>
        </Link>
      </div>
    </article>
  );
}
