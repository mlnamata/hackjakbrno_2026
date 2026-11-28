import { patientManifest } from "@/lib/patient-app";

export function GET() {
  return Response.json(patientManifest("/aplikace"), { headers: { "content-type": "application/manifest+json" } });
}
