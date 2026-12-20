-- CreateTable
CREATE TABLE "seen_pack" (
    "user_id" TEXT NOT NULL,
    "pack_id" TEXT NOT NULL,
    "item_count" INTEGER NOT NULL,
    "seen_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("user_id", "pack_id"),
    CONSTRAINT "seen_pack_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);


-- Accounts that exist before this release have seen the packs of v1.0.0, so the release that
-- brings this notice already shows them what came after it. Accounts created later start from the
-- content of their first check (src/worker/whats-new/routes.ts).
INSERT INTO "seen_pack" ("user_id", "pack_id", "item_count")
SELECT "u"."id", "p"."key", "p"."value"
FROM "user" AS "u", json_each('{"arms-germany":16,"arms-switzerland":26,"cantons-switzerland":26,"capitals-africa":54,"capitals-asia":49,"capitals-europe":46,"capitals-germany":13,"capitals-north-america":23,"capitals-oceania":14,"capitals-south-america":12,"capitals-switzerland":26,"capitals-world":197,"cities-germany":79,"cities-germany-top-20":20,"countries-africa":54,"countries-asia":49,"countries-europe":46,"countries-north-america":23,"countries-oceania":14,"countries-south-america":12,"countries-world":197,"elements-all":118,"elements-common-metals":20,"elements-first-20":20,"elements-to-krypton":36,"flags-africa":54,"flags-asia":49,"flags-europe":46,"flags-north-america":23,"flags-oceania":14,"flags-south-america":12,"flags-world":197,"greek-major-gods":13,"major-moons":17,"planets-order":8,"planets-profiles":8,"quiz-all":2791,"quiz-art-music":140,"quiz-biology":238,"quiz-economy":114,"quiz-everyday":122,"quiz-film":181,"quiz-food":118,"quiz-games":125,"quiz-geography":366,"quiz-history":143,"quiz-internet":51,"quiz-language":69,"quiz-literature":104,"quiz-maths":149,"quiz-medicine":140,"quiz-politics":67,"quiz-religion-myths":101,"quiz-riddles":59,"quiz-science":213,"quiz-sport":154,"quiz-technology":137,"roman-numerals-large":35,"roman-numerals-symbols":7,"roman-numerals-to-100":100,"roman-numerals-to-20":20,"states-germany":16,"times-tables-large":155,"times-tables-small":55}') AS "p";
