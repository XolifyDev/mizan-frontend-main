"use server";

import { getMasjidById } from "@/lib/actions/masjids";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const masjid = await getMasjidById(id);

    const now = new Date();
    const tz = masjid?.timezone || "UTC";
    const day = formatInTimeZone(now, tz, "yyyy-MM-dd");
    const calendarDay = new Date(`${day}T00:00:00Z`);
    const nextDay = new Date(calendarDay.getTime() + 86400000).toISOString().slice(0, 10);
    const localStart = fromZonedTime(`${day}T00:00:00`, tz);
    const localEnd = fromZonedTime(`${nextDay}T00:00:00`, tz);
    const [prayerTimes, todayIqamah] = await Promise.all([
      prisma.prayerTime.findFirst({
        where: { masjidId: id, date: { in: [calendarDay, localStart] } },
        orderBy: { date: "desc" },
      }),
      prisma.iqamahTiming.findFirst({
        where: { masjidId: id, changeDate: { lt: localEnd } },
        orderBy: { changeDate: "desc" },
      }),
    ]);

    if (!masjid) {
      return NextResponse.json({
        masjid: { id, name: "Sample Masjid", address: "123 Main Street", logo: null },
        prayerTimes: {
          fajr: "2024-01-01T05:30:00Z", iqamahFajr: "2024-01-01T05:45:00Z",
          sunrise: "2024-01-01T07:00:00Z",
          dhuhr: "2024-01-01T12:30:00Z", iqamahDhuhr: "2024-01-01T12:45:00Z",
          asr: "2024-01-01T15:30:00Z", iqamahAsr: "2024-01-01T15:45:00Z",
          maghrib: "2024-01-01T18:00:00Z", iqamahMaghrib: "2024-01-01T18:15:00Z",
          isha: "2024-01-01T19:30:00Z", iqamahIsha: "2024-01-01T19:45:00Z",
        },
      });
    }

    // Convert a "05:50am" / "5:50 AM" / "17:50" string to a UTC ISO datetime,
    // interpreting the time in the masjid's local timezone.
    function iqamahStringToUTC(timeStr: string, tz: string, date = day): string | null {
      if (!timeStr || typeof timeStr !== 'string') return null;
      const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([aApP][mM])?$/);
      if (!match) return null;
      let hour = parseInt(match[1], 10);
      const minute = parseInt(match[2], 10);
      const period = match[3]?.toLowerCase();
      if (period === 'pm' && hour < 12) hour += 12;
      if (period === 'am' && hour === 12) hour = 0;

      if (hour > 23 || minute > 59) return null;
      return fromZonedTime(
        `${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`,
        tz
      ).toISOString();
    }

    let finalPrayerTimes: any = prayerTimes;

    if (prayerTimes && todayIqamah) {
      const conv = (s: string) => iqamahStringToUTC(s, tz);
      finalPrayerTimes = {
        ...prayerTimes,
        iqamahFajr:    conv(todayIqamah.fajr)    || (prayerTimes as any).fajr,
        iqamahDhuhr:   conv(todayIqamah.dhuhr)   || (prayerTimes as any).dhuhr,
        iqamahAsr:     conv(todayIqamah.asr)      || (prayerTimes as any).asr,
        iqamahMaghrib: conv(todayIqamah.maghrib)  || (prayerTimes as any).maghrib,
        iqamahIsha:    conv(todayIqamah.isha)     || (prayerTimes as any).isha,
        iqamahJumuahI:   todayIqamah.jumuahI   ? conv(todayIqamah.jumuahI)   : null,
        iqamahJumuahII:  todayIqamah.jumuahII  ? conv(todayIqamah.jumuahII)  : null,
        iqamahJumuahIII: todayIqamah.jumuahIII ? conv(todayIqamah.jumuahIII) : null,
      };
    }

    const nextPrayers = await prisma.prayerTime.findFirst({
      where: { masjidId: id, date: { in: [new Date(`${nextDay}T00:00:00Z`), localEnd] } },
      orderBy: { date: "desc" },
    });
    const nextSchedule = await prisma.iqamahTiming.findFirst({
      where: { masjidId: id, changeDate: { lte: localEnd } },
      orderBy: { changeDate: "desc" },
    });
    const nextFajrIqamah = nextPrayers
      ? (nextSchedule && iqamahStringToUTC(nextSchedule.fajr, tz, nextDay))
        || nextPrayers.iqamahFajr || nextPrayers.fajr
      : null;
    return NextResponse.json({ masjid, prayerTimes: finalPrayerTimes && { ...finalPrayerTimes, nextFajrIqamah, nextFajrAdhan: nextPrayers?.fajr ?? null } });
  } catch (error) {
    console.error('Error fetching prayer times:', error);
    return NextResponse.json({ error: 'Failed to fetch prayer times' }, { status: 500 });
  }
}
