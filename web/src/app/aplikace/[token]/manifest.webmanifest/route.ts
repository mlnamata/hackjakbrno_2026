import { patientManifest } from "@/lib/patient-app";

// Ikona na ploše otevře rovnou aplikaci tohoto pacienta (iOS má pro ikonu na ploše vlastní úložiště).
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return Response.json(patientManifest(`/aplikace/${encodeURIComponent(token)}`), { headers: { "content-type": "application/manifest+json" } });
}
