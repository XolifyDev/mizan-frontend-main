import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getUserMasjid } from "@/lib/actions/masjid";
import { publishRealtimeUpdate } from "@/lib/realtime/publish";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const displayId = searchParams.get("displayId");

  try {
    const masjid = await getUserMasjid(id);
    if (!masjid || (typeof masjid === "object" && "error" in masjid)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let signageConfig;
    if (displayId) {
      signageConfig = await prisma.signageConfig.findFirst({
        where: { masjidId: id, displayId },
      });
    } else {
      signageConfig = await prisma.signageConfig.findFirst({
        where: { masjidId: id, displayId: null },
      });
    }
    if (!signageConfig && searchParams.get("requireSaved") === "1") {
      return NextResponse.json({ error: "This display has no saved signage settings to copy." }, { status: 404 });
    }
    return NextResponse.json(signageConfig?.config || { slides: [] });
  } catch {
    return NextResponse.json(
      { error: "Failed to fetch signage config" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const displayId = searchParams.get("displayId");

  try {
    const masjid = await getUserMasjid(id);
    if (!masjid || (typeof masjid === "object" && "error" in masjid)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const lead = body?.iqamahLeadSeconds;
    if (lead !== undefined && (!Number.isInteger(lead) || lead < 1 || lead > 1800)) {
      return NextResponse.json({ error: "Iqamah countdown must be 1 to 1800 seconds." }, { status: 400 });
    }
    const hold = body?.iqamahHoldSeconds;
    if (hold !== undefined && (!Number.isInteger(hold) || hold < 0 || hold > 1800)) {
      return NextResponse.json({ error: "Salah screen duration must be 0 to 1800 seconds." }, { status: 400 });
    }
    const config = body;
    const signageConfig = await prisma.signageConfig.upsert({
      where: { 
        masjidId_displayId: {
          masjidId: id,
          displayId: displayId || null,
        }
      },
      update: { config },
      create: { masjidId: id, displayId: displayId || null, config },
    });
    await publishRealtimeUpdate({
      masjidId: id,
      deviceId: displayId,
      type: "content_update",
      reason: "signage_config_saved",
    });
    return NextResponse.json(signageConfig.config);
  } catch {
    return NextResponse.json(
      { error: "Failed to save signage config" },
      { status: 500 }
    );
  }
}
