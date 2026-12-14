CREATE TABLE "TVUpdateEnrollment" (
  "displayId" TEXT PRIMARY KEY REFERENCES "TVDisplay"("id") ON DELETE CASCADE,
  "tokenHash" TEXT NOT NULL,
  "approvedBuild" INTEGER,
  "lastNightlyCheckDate" TEXT,
  "lastSeen" TIMESTAMP(3),
  "installedBuild" INTEGER
);
