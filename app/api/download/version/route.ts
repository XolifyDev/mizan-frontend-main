import { getLatestUpdateRelease } from "@/lib/mizantv/update-release";

export async function GET() {
  try {
    return Response.json(await getLatestUpdateRelease());
  } catch {
    return Response.json({ error: "Release information unavailable" }, { status: 503 });
  }
}
