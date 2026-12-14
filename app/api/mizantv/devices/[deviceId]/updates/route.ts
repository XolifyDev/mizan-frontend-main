import { canManageUpdatePilot, isPilotDisplay } from "@/lib/mizantv/update-pilot";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { formatInTimeZone } from "date-fns-tz";
import { getUser } from "@/lib/actions/user";
import { prisma } from "@/lib/db";
import { isMasjidAdmin } from "@/lib/masjid-roles";
import { canStartUpdate } from "@/lib/mizantv/update-policy";
import { getLatestUpdateRelease } from "@/lib/mizantv/update-release";

type Context = { params: Promise<{ deviceId: string }> };
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request, { params }: Context) {
  const { deviceId } = await params;
  const body = await request.json().catch(() => null);
  const device = await prisma.tVDisplay.findUnique({
    where: { id: deviceId },
    select: { platform: true, masjidId: true, masjid: { select: { ownerId: true, timezone: true } } },
  });
  if (!device || !isPilotDisplay(deviceId) || device.platform?.toLowerCase() !== "android") return reply({ error: "Device unavailable" }, 404);

  if (body?.action === "poll") {
    const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
    const enrollment = token && await prisma.tVUpdateEnrollment.findUnique({ where: { displayId: deviceId } });
    if (!token || !enrollment || !timingSafeEqual(Buffer.from(digest(token)), Buffer.from(enrollment.tokenHash))) {
      return reply({ error: "Unauthorized" }, 401);
    }
    const installedBuild = body.installedBuild;
    if (!Number.isInteger(installedBuild) || installedBuild < 1 || installedBuild > 2147483647) {
      return reply({ error: "Invalid build" }, 400);
    }
    const now = new Date();
    const release = await getLatestUpdateRelease().catch(() => null);
    const timezone = device.masjid.timezone;
    const manuallyApproved = !!release && enrollment.approvedBuild === release.buildNumber;
    const eligible = release && canStartUpdate({
      now, timezone, installedBuild, release,
      approvedBuild: enrollment.approvedBuild ?? undefined,
      lastNightlyCheckDate: enrollment.lastNightlyCheckDate ?? undefined,
    });
    const updated = await prisma.tVUpdateEnrollment.updateMany({
      where: {
        displayId: deviceId, tokenHash: enrollment.tokenHash,
        ...(eligible && !manuallyApproved ? { lastNightlyCheckDate: enrollment.lastNightlyCheckDate } : {}),
        ...(eligible && manuallyApproved ? { approvedBuild: release?.buildNumber } : {}),
      },
      data: {
        lastSeen: now, installedBuild,
        ...(eligible && !manuallyApproved ? { lastNightlyCheckDate: formatInTimeZone(now, timezone, "yyyy-MM-dd") } : {}),
      },
    });
    if (updated.count !== 1) return reply({ error: "Enrollment changed; retry later" }, 409);
    return reply({ update: eligible && updated.count === 1 ? release : null, timezone });
  }

  const origin = request.headers.get("origin");
  if (!origin || new URL(request.url).origin !== origin) return reply({ error: "Forbidden origin" }, 403);
  const user = await getUser();
  if (!user) return reply({ error: "Unauthorized" }, 401);
  if (!canManageUpdatePilot(user.id, deviceId)) return reply({ error: "Forbidden" }, 403);
  const membership = await prisma.masjidMember.findUnique({
    where: { masjidId_userId: { masjidId: device.masjidId, userId: user.id } },
    select: { role: true },
  });
  if (device.masjid.ownerId !== user.id && !isMasjidAdmin(membership?.role)) return reply({ error: "Forbidden" }, 403);

  if (body?.action === "status") {
    const status = await prisma.tVUpdateEnrollment.findUnique({
      where: { displayId: deviceId },
      select: { approvedBuild: true, installedBuild: true, lastSeen: true },
    });
    return reply({ status });
  }

  if (body?.action === "enroll") {
    const token = randomBytes(32).toString("hex");
    const tokenHash = digest(token);
    await prisma.tVUpdateEnrollment.upsert({
      where: { displayId: deviceId }, create: { displayId: deviceId, tokenHash },
      update: { tokenHash, approvedBuild: null, lastSeen: null, installedBuild: null },
    });
    return reply({ token });
  }
  if (body?.action !== "approve") return reply({ error: "Unknown action" }, 400);
  const release = await getLatestUpdateRelease().catch(() => null);
  if (!release || body.buildNumber !== release.buildNumber) return reply({ error: "Release changed or is unavailable" }, 409);
  const result = await prisma.tVUpdateEnrollment.updateMany({
    where: { displayId: deviceId, installedBuild: { lt: release.buildNumber } },
    data: { approvedBuild: release.buildNumber },
  });
  return result.count ? reply({ approvedBuild: release.buildNumber }) : reply({ error: "No enrolled manager reporting an older build" }, 409);
}
