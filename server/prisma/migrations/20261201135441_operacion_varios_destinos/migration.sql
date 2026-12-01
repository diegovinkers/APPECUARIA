-- AlterTable
ALTER TABLE "evento_movimiento" ADD COLUMN     "campos_destino" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- Lo ya cargado: la estancia de destino que tenía cada operación pasa a la lista.
UPDATE "evento_movimiento" SET "campos_destino" = ARRAY["campo_destino_id"] WHERE "campo_destino_id" IS NOT NULL;
