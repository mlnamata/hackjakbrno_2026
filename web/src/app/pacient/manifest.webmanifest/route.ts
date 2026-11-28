import { patientManifest } from "@/lib/patient-app";

export function GET() {
  return Response.json(patientManifest("/pacient"), { headers: { "content-type": "application/manifest+json" } });
}
