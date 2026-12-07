-- Del campo al feedlot y del feedlot al campo
-- (docs/superpowers/specs/2026-12-07-feedlot-y-campo-design.md).
-- Cada feedlot es de una estancia, y el movimiento de salida a campo guarda el
-- resultado del encierre.

-- AlterTable
ALTER TABLE "campo" ADD COLUMN "estancia_id" INTEGER;

-- AlterTable
ALTER TABLE "movimiento" ADD COLUMN "encierre" JSONB;

-- AddForeignKey
ALTER TABLE "campo" ADD CONSTRAINT "campo_estancia_id_fkey" FOREIGN KEY ("estancia_id") REFERENCES "campo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Lo ya cargado: el feedlot "Feedlot <nombre>" es de la estancia (o granja)
-- que se llama <nombre> (Feedlot La Gateada → La Gateada). Si no hay una sola
-- que coincida, queda sin estancia y se elige en Configuración.
UPDATE "campo" f
SET "estancia_id" = e."id"
FROM "campo" e
WHERE f."tipo" = 'CONFINAMIENTO'
  AND e."tipo" IN ('ESTANCIA', 'GRANJA')
  AND lower(trim(f."nombre")) = lower('feedlot ' || trim(e."nombre"))
  AND (
    SELECT count(*) FROM "campo" x
    WHERE x."tipo" IN ('ESTANCIA', 'GRANJA') AND lower(trim(f."nombre")) = lower('feedlot ' || trim(x."nombre"))
  ) = 1;
