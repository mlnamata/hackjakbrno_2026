import type { Severity } from "@/lib/patients";
import { SEVERITY_LABEL } from "@/lib/patients";

export const SEV_CHIP: Record<Severity, string> = {
  high: "bg-[#FDECEA] text-[#9B1C12]",
  medium: "bg-[#FFF3DC] text-[#7A4700]",
  low: "bg-[#E8F0F9] text-[#244C75]",
};

export function SeverityChip({ severity }: { severity: Severity }) {
  return (
    <span className={`inline-block min-w-[74px] rounded-full px-2.5 py-1 text-center text-xs font-bold uppercase ${SEV_CHIP[severity]}`}>
      {SEVERITY_LABEL[severity]}
    </span>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-[#DCE7E8] bg-white p-5 ${className}`}>
      {title && <h2 className="mb-3 text-[17px] font-bold">{title}</h2>}
      {children}
    </section>
  );
}

export function Stat({ label, value, note, tone }: { label: string; value: React.ReactNode; note?: string; tone?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-[#DCE7E8] bg-white px-5 py-4">
      <span className="text-sm font-medium text-[#4B6468]">{label}</span>
      <span className="text-3xl font-bold leading-tight tracking-tight">{value}</span>
      <span className={`min-h-5 text-[13px] font-semibold ${tone ?? "text-[#4B6468]"}`}>{note ?? ""}</span>
    </div>
  );
}

export const MISSING = <span className="text-[#4B6468]">údaj chybí</span>;
