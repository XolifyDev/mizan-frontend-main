import crypto from "node:crypto";
import { prisma } from "@/lib/db";
import { downgradeSlidesForPlan } from "@/lib/plan-slides";
import { getMasjidPlan } from "@/lib/plan-guard";

type SlideContentRecord = {
  updatedAt?: string | Date | null;
  createdAt?: string | Date | null;
  startDate?: string | Date | null;
  endDate?: string | Date | null;
  active?: boolean | null;
  [key: string]: unknown;
};

type SignageSlide = {
  id?: string;
  type?: string;
  contentId?: string | null;
  content?: SlideContentRecord | null;
  layout?: string | null;
  theme?: unknown;
  order?: number | null;
  [key: string]: unknown;
};

type SignageConfigShape = {
  slides?: SignageSlide[];
  showIqamahOverlay?: boolean;
  iqamahHoldSeconds?: number;
  iqamahLeadSeconds?: number;
};

type SlideResponse = {
  masjid: {
    id: string;
    name: string;
    logo: string;
  };
  slides: SignageSlide[];
  version: string;
  showIqamahOverlay?: boolean;
  iqamahHoldSeconds?: number;
  iqamahLeadSeconds?: number;
  generatedAt: string;
};

function createVersionHash(payload: unknown) {
  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export async function buildMasjidSlidesResponse(
  masjidId: string,
  displayId?: string | null
): Promise<SlideResponse | null> {
  const masjid = await prisma.masjid.findUnique({
    where: { id: masjidId },
    select: {
      id: true,
      name: true,
      logo: true,
    },
  });

  if (!masjid) {
    return null;
  }

  // Read the plan separately and defensively: getMasjidPlan short-circuits to
  // PRO when gating is off, so this query never runs before billing is live.
  const plan = await getMasjidPlan(masjidId);

  let signageConfig;

  if (displayId) {
    // Try exact match first, fall back to any config for this masjid
    signageConfig = await prisma.signageConfig.findFirst({
      where: { masjidId, displayId },
    });
  }

  if (!signageConfig) {
    signageConfig = await prisma.signageConfig.findFirst({
      where: { masjidId },
    });
  }

  const signageConfigData = signageConfig?.config as SignageConfigShape | null | undefined;

  const iqamahLeadSeconds = signageConfigData?.iqamahLeadSeconds ?? 60;
  const iqamahHoldSeconds = signageConfigData?.iqamahHoldSeconds ?? 3;
  const showIqamahOverlay = signageConfigData?.showIqamahOverlay !== false;

  if (!signageConfig || !signageConfigData?.slides) {
    return {
      masjid,
      slides: [],
      showIqamahOverlay,
      iqamahHoldSeconds,
      iqamahLeadSeconds,
      version: createVersionHash({ masjidId, displayId, showIqamahOverlay, iqamahHoldSeconds, iqamahLeadSeconds, slides: [] }),
      generatedAt: new Date().toISOString(),
    };
  }

  const slides = signageConfigData.slides;
  const slidesWithLatestContent = await Promise.all(
    slides.map(async (slide: SignageSlide) => {
      if (!slide.contentId) return slide;

      if (slide.type === "announcements") {
        const announcement = await prisma.announcement.findUnique({
          where: { id: slide.contentId },
        });

        return announcement
          ? {
              ...slide,
              content: announcement,
            }
          : slide;
      }

      const content = await prisma.content.findUnique({
        where: { id: slide.contentId },
      });

      return content
        ? {
            ...slide,
            content,
          }
        : slide;
    })
  );

  const now = new Date();
  const activeSlides = slidesWithLatestContent.filter((slide: SignageSlide) => {
    if (slide.type === "custom") return true;

    if (slide.type === "announcements" && slide.content) {
      const startDate = slide.content.startDate ? new Date(slide.content.startDate) : null;
      const endDate = slide.content.endDate ? new Date(slide.content.endDate) : null;
      const afterStart = !startDate || now >= startDate;
      const beforeEnd = !endDate || now <= endDate;
      return slide.content.active === true && afterStart && beforeEnd;
    }

    if (slide.content) {
      if (slide.content.active !== true) return false;
      const startDate = slide.content.startDate ? new Date(slide.content.startDate as string) : null;
      const endDate = slide.content.endDate ? new Date(slide.content.endDate as string) : null;
      // Only enforce date bounds if both are set — a missing endDate means "show indefinitely"
      const afterStart = !startDate || now >= startDate;
      const beforeEnd = !endDate || now <= endDate;
      return afterStart && beforeEnd;
    }

    // Slides with no content record (inline slides) always show
    return true;
  });

  const version = createVersionHash({
    masjidId,
    displayId,
    showIqamahOverlay,
    iqamahHoldSeconds,
    iqamahLeadSeconds,
    updatedAt: signageConfig.updatedAt.toISOString(),
    slides: activeSlides.map((slide: SignageSlide) => ({
      id: slide.id,
      type: slide.type,
      contentId: slide.contentId ?? null,
      contentUpdatedAt: slide.content?.updatedAt ?? slide.content?.createdAt ?? null,
      startDate: slide.content?.startDate ?? null,
      endDate: slide.content?.endDate ?? null,
      layout: slide.layout ?? null,
      theme: slide.theme ?? null,
      order: slide.order ?? null,
    })),
  });

  // Enforce the plan before the payload leaves the server — the TV app is a
  // public build, so client-side gating there is not a boundary.
  return downgradeSlidesForPlan(
    {
      masjid,
      slides: activeSlides,
      showIqamahOverlay,
      iqamahHoldSeconds,
      iqamahLeadSeconds,
      version,
      generatedAt: new Date().toISOString(),
    },
    plan
  );
}
