-- DropIndex
DROP INDEX "lote_campo_id_nombre_key";

-- DropIndex
DROP INDEX "lote_zafra_id_numero_key";

-- AlterTable
ALTER TABLE "lote" ADD COLUMN     "potrero_nacimiento_id" INTEGER;

-- CreateTable
CREATE TABLE "lote_madres" (
    "id" SERIAL NOT NULL,
    "lote_id" INTEGER NOT NULL,
    "lote_madres_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lote_madres_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lote_madres_lote_madres_id_idx" ON "lote_madres"("lote_madres_id");

-- CreateIndex
CREATE UNIQUE INDEX "lote_madres_lote_id_lote_madres_id_key" ON "lote_madres"("lote_id", "lote_madres_id");

-- CreateIndex
CREATE INDEX "lote_campo_id_nombre_idx" ON "lote"("campo_id", "nombre");

-- CreateIndex
CREATE INDEX "lote_zafra_id_numero_idx" ON "lote"("zafra_id", "numero");

-- CreateIndex
CREATE INDEX "lote_potrero_nacimiento_id_idx" ON "lote"("potrero_nacimiento_id");

-- AddForeignKey
ALTER TABLE "lote" ADD CONSTRAINT "lote_potrero_nacimiento_id_fkey" FOREIGN KEY ("potrero_nacimiento_id") REFERENCES "potrero"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lote_madres" ADD CONSTRAINT "lote_madres_lote_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "lote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lote_madres" ADD CONSTRAINT "lote_madres_lote_madres_id_fkey" FOREIGN KEY ("lote_madres_id") REFERENCES "lote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Lotes en grupos (plan 2026-12-02-lotes-grupos): un grupo (raiz_id no null)
-- copia el nombre, la zafra y el número de su lote. Los únicos valen solo
-- entre los lotes.
CREATE UNIQUE INDEX "lote_unico_nombre_por_campo" ON "lote" ("campo_id", "nombre") WHERE "raiz_id" IS NULL;
CREATE UNIQUE INDEX "lote_unico_zafra_numero" ON "lote" ("zafra_id", "numero") WHERE "raiz_id" IS NULL;
