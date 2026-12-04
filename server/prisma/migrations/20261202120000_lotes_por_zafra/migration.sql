-- Lotes por zafra (plan 2026-12-02-lotes-por-zafra, decisión de Diego del 02/12/2026):
-- el nombre de un lote es la zafra en que se creó y un número que vuelve a 1
-- en cada zafra ("26-01", "26-02"…). La zafra va del 1/7 al 30/6.
--
-- Lo ya cargado es todo de la zafra 26: primero los lotes originales (sin
-- raíz), en el orden en que se crearon, y después las partes (las que tenían
-- letra, "Lote 7-a"), cada una con su número. Los nombres automáticos
-- ("Lote N", "Lote N-a", "Lote N-a · vacías", "Lote 5 (2)"…) pasan a "26-NN",
-- sin letras ni agregados; los apodos puestos a mano no se tocan.
--
-- Todo en un bloque DO: si algo falla, no cambia nada (Prisma corre cada
-- sentencia de un archivo por separado).

DO $$
DECLARE
  z INTEGER;
BEGIN
  -- CreateTable
  CREATE TABLE "zafra" (
      "id" SERIAL NOT NULL,
      "nombre" VARCHAR(10) NOT NULL,
      "inicio" DATE NOT NULL,
      "fin" DATE NOT NULL,
      "ultimo_numero" INTEGER NOT NULL DEFAULT 0,
      "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CONSTRAINT "zafra_pkey" PRIMARY KEY ("id")
  );
  CREATE UNIQUE INDEX "zafra_nombre_key" ON "zafra"("nombre");

  INSERT INTO "zafra" ("nombre", "inicio", "fin") VALUES ('26', '2026-07-01', '2027-06-30') RETURNING "id" INTO z;

  -- AlterTable: el número deja de ser global (serial).
  ALTER TABLE "lote" ADD COLUMN "zafra_id" INTEGER;
  ALTER TABLE "lote" ALTER COLUMN "numero" DROP DEFAULT;
  DROP SEQUENCE IF EXISTS "lote_numero_seq";

  -- Los números: los originales por orden de creación, después las partes.
  UPDATE "lote" AS l SET "zafra_id" = z, "numero" = x.n
  FROM (SELECT "id", ROW_NUMBER() OVER (ORDER BY ("raiz_id" IS NOT NULL), "id") AS n FROM "lote") AS x
  WHERE l."id" = x."id";

  -- Los nombres, en dos pasadas (el nombre es único por estancia y se
  -- controla fila por fila): primero un nombre provisorio, después el final.
  UPDATE "lote" SET "nombre" = '¤' || "id"
  WHERE "nombre" ~ '^Lote [0-9]+(-[a-z]+)?( \([0-9]+\))?( · .*)?$';
  UPDATE "lote" SET "nombre" = '26-' || (CASE WHEN "numero" < 10 THEN '0' || "numero" ELSE "numero"::text END)
  WHERE "nombre" = '¤' || "id";

  -- Los lotes nuevos de la zafra 26 siguen después del más alto.
  UPDATE "zafra" SET "ultimo_numero" = (SELECT COALESCE(MAX("numero"), 0) FROM "lote") WHERE "id" = z;

  ALTER TABLE "lote" ALTER COLUMN "zafra_id" SET NOT NULL;

  -- CreateIndex
  CREATE UNIQUE INDEX "lote_zafra_id_numero_key" ON "lote"("zafra_id", "numero");

  -- AddForeignKey
  ALTER TABLE "lote" ADD CONSTRAINT "lote_zafra_id_fkey" FOREIGN KEY ("zafra_id") REFERENCES "zafra"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
END $$;
