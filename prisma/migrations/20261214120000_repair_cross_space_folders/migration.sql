-- Data only. A page or folder filed under a folder of another space was hidden from every tree
-- and went with that folder when it was deleted. Move each back to its own space's root.
UPDATE "Folder" SET "parentId" = NULL
WHERE "parentId" IS NOT NULL
  AND "parentId" NOT IN (
    SELECT "parent"."id" FROM "Folder" AS "parent" WHERE "parent"."spaceId" = "Folder"."spaceId"
  );

UPDATE "Page" SET "folderId" = NULL
WHERE "folderId" IS NOT NULL
  AND "folderId" NOT IN (
    SELECT "Folder"."id" FROM "Folder" WHERE "Folder"."spaceId" = "Page"."spaceId"
  );
