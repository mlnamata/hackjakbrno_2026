// Příloha zprávy nebo souboru ve složce (#92): fotka jako náhled, ostatní soubory jako karta s ikonou, názvem a velikostí.
import { FileImage, FileSpreadsheet, FileText, FileType2, Paperclip } from "@/components/icons";

export type Attachment = {
  id: string; name: string; content_type?: string; size?: number; kind?: string; kind_label?: string; url?: string; fhir?: string; missing?: boolean;
};

export const fileSize = (n?: number) =>
  n == null ? "" : n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} kB` : `${(n / 1048576).toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} MB`;

export function KindIcon({ kind, className = "size-5" }: { kind?: string; className?: string }) {
  const Icon = kind === "image" ? FileImage : kind === "csv" ? FileSpreadsheet : kind === "pdf" ? FileType2 : kind ? FileText : Paperclip;
  return <Icon aria-hidden="true" className={className} />;
}

/** `tone="onPrimary"` pro bublinu na modrém pozadí (zpráva pacienta v jeho aplikaci). */
export function AttachmentView({ att, caption, tone = "default", alt }: { att: Attachment; caption?: string | null; tone?: "default" | "onPrimary"; alt?: string }) {
  if (att.missing) return <p className="mt-1 text-sm italic opacity-80">Příloha není dostupná.</p>;
  const sub = [att.kind_label, fileSize(att.size)].filter(Boolean).join(" · ");
  const onPrimary = tone === "onPrimary";
  return (
    <div className="mt-1 flex flex-col gap-1.5">
      {att.kind === "image" && att.url ? (
        <a href={att.url} target="_blank" rel="noreferrer" className="block w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element -- soukromý soubor z API za přihlášením, bez optimalizace */}
          <img src={att.url} alt={alt ?? att.name} className="max-h-64 rounded-lg" loading="lazy" />
        </a>
      ) : (
        <a href={att.url} target="_blank" rel="noreferrer" data-testid="attachment-file"
          className={`flex w-fit max-w-full items-center gap-3 rounded-lg px-3 py-2 ${onPrimary ? "bg-white/15 text-white hover:bg-white/25" : "border border-line bg-white text-foreground hover:bg-surface"}`}>
          <KindIcon kind={att.kind} className="size-6 shrink-0" />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{att.name}</span>
            {sub && <span className={`block text-sm ${onPrimary ? "text-white/80" : "text-muted"}`}>{sub}</span>}
          </span>
        </a>
      )}
      {caption && !/^Příloha: /.test(caption) && <p className="whitespace-pre-wrap">{caption}</p>}
    </div>
  );
}
