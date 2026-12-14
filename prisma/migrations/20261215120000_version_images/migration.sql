-- Versions keep image data URLs in ImageBlob, shared across versions, instead of a full copy each.
ALTER TABLE "PageVersion" ADD COLUMN "size" INTEGER NOT NULL DEFAULT 0;
UPDATE "PageVersion" SET "size" = length("content");

-- CreateTable
CREATE TABLE "ImageBlob" (
    "hash" TEXT NOT NULL PRIMARY KEY,
    "data" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "VersionImage" (
    "versionId" TEXT NOT NULL,
    "hash" TEXT NOT NULL,

    PRIMARY KEY ("versionId", "hash"),
    CONSTRAINT "VersionImage_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "PageVersion" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VersionImage_hash_fkey" FOREIGN KEY ("hash") REFERENCES "ImageBlob" ("hash") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "VersionImage_hash_idx" ON "VersionImage"("hash");
