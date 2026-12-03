-- Safe additive migration for class divisions and faculty subject allocations.
-- All 750+ existing students automatically receive 'Div A'.

ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "division" TEXT NOT NULL DEFAULT 'Div A';

CREATE TABLE IF NOT EXISTS "FacultyAllocation" (
    "id" TEXT NOT NULL,
    "facultyId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "division" TEXT NOT NULL DEFAULT 'Div A',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FacultyAllocation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "FacultyAllocation_subjectId_division_key" ON "FacultyAllocation"("subjectId", "division");
CREATE INDEX IF NOT EXISTS "FacultyAllocation_facultyId_idx" ON "FacultyAllocation"("facultyId");
CREATE INDEX IF NOT EXISTS "FacultyAllocation_subjectId_idx" ON "FacultyAllocation"("subjectId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FacultyAllocation_facultyId_fkey') THEN
    ALTER TABLE "FacultyAllocation" ADD CONSTRAINT "FacultyAllocation_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FacultyAllocation_subjectId_fkey') THEN
    ALTER TABLE "FacultyAllocation" ADD CONSTRAINT "FacultyAllocation_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
