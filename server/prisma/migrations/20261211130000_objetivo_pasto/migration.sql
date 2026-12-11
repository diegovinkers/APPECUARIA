-- Objetivo de pasto que se mide solo (11/12,
-- docs/superpowers/prompts/2026-12-11-cambios-sabado.md §5): "Pasto en N
-- potreros por semana". Un objetivo sin medida se marca a mano, como siempre.

-- CreateEnum
CREATE TYPE "MedidaTarea" AS ENUM ('PASTO_SEMANAL');

-- AlterTable
ALTER TABLE "tarea" ADD COLUMN     "medida" "MedidaTarea",
ADD COLUMN     "meta" INTEGER;
