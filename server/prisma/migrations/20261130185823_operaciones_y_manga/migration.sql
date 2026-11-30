-- Operaciones y la Manga (docs/superpowers/specs/2026-11-30-operaciones-design.md §5).

-- AlterTable
ALTER TABLE "evento_movimiento" ADD COLUMN     "campo_destino_id" INTEGER,
ADD COLUMN     "cerrada_en" TIMESTAMPTZ(3),
ADD COLUMN     "cerrada_por_id" INTEGER,
ADD COLUMN     "estado" "EstadoOperacion" NOT NULL DEFAULT 'CERRADA',
ADD COLUMN     "por_manga" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "titulo" VARCHAR(80);

-- AlterTable
ALTER TABLE "evento_registro" ADD COLUMN     "evento_id" INTEGER,
ADD COLUMN     "paso" INTEGER;

-- AlterTable
ALTER TABLE "lote" ADD COLUMN     "operacion_id" INTEGER;

-- AlterTable
ALTER TABLE "movimiento" ADD COLUMN     "paso" INTEGER;

-- CreateIndex
CREATE INDEX "evento_movimiento_estado_campo_id_idx" ON "evento_movimiento"("estado", "campo_id");

-- CreateIndex
CREATE INDEX "evento_registro_evento_id_idx" ON "evento_registro"("evento_id");

-- CreateIndex
CREATE INDEX "lote_operacion_id_idx" ON "lote"("operacion_id");

-- AddForeignKey
ALTER TABLE "lote" ADD CONSTRAINT "lote_operacion_id_fkey" FOREIGN KEY ("operacion_id") REFERENCES "evento_movimiento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evento_movimiento" ADD CONSTRAINT "evento_movimiento_campo_destino_id_fkey" FOREIGN KEY ("campo_destino_id") REFERENCES "campo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evento_movimiento" ADD CONSTRAINT "evento_movimiento_cerrada_por_id_fkey" FOREIGN KEY ("cerrada_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evento_registro" ADD CONSTRAINT "evento_registro_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "evento_movimiento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Una sola Manga por campo (diseño §5.1). Las Mangas de los campos que ya
-- existen las crea el seed (asegurarMangas), no esta migración.
CREATE UNIQUE INDEX "potrero_una_manga_por_campo" ON "potrero" ("campo_id") WHERE "tipo" = 'MANGA';
