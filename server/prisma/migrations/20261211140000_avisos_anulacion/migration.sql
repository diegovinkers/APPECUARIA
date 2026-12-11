-- Anular con motivo y aviso (11/12/2026, docs/superpowers/prompts/2026-12-11-cambios-sabado.md §8).
-- El motivo de la anulación en pasto, lluvia y apartes (el de los eventos ya estaba),
-- y la tabla de avisos al superadmin.

-- AlterTable
ALTER TABLE "lectura_pasto" ADD COLUMN     "motivo_anulacion" VARCHAR(255);

-- AlterTable
ALTER TABLE "lectura_lluvia" ADD COLUMN     "motivo_anulacion" VARCHAR(255);

-- AlterTable
ALTER TABLE "aparte" ADD COLUMN     "motivo_anulacion" VARCHAR(255);

-- CreateTable
CREATE TABLE "aviso" (
    "id" SERIAL NOT NULL,
    "accion" VARCHAR(50) NOT NULL,
    "que" VARCHAR(500) NOT NULL,
    "motivo" VARCHAR(255),
    "usuario_id" INTEGER,
    "auditoria_id" INTEGER,
    "entidad" VARCHAR(50),
    "entidad_id" VARCHAR(50),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "visto_en" TIMESTAMPTZ(3),
    "visto_por_id" INTEGER,

    CONSTRAINT "aviso_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "aviso_creado_en_idx" ON "aviso"("creado_en");

-- CreateIndex
CREATE INDEX "aviso_visto_en_idx" ON "aviso"("visto_en");

-- AddForeignKey
ALTER TABLE "aviso" ADD CONSTRAINT "aviso_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aviso" ADD CONSTRAINT "aviso_visto_por_id_fkey" FOREIGN KEY ("visto_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aviso" ADD CONSTRAINT "aviso_auditoria_id_fkey" FOREIGN KEY ("auditoria_id") REFERENCES "auditoria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

