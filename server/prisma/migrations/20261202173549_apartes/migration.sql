-- CreateEnum
CREATE TYPE "TamanoAparte" AS ENUM ('PUNTA', 'MEDIO', 'COLA');

-- CreateTable
CREATE TABLE "aparte" (
    "id" SERIAL NOT NULL,
    "lote_id" INTEGER NOT NULL,
    "tamano" "TamanoAparte" NOT NULL,
    "fecha" DATE NOT NULL,
    "movimiento_id" INTEGER,
    "heredado_de_id" INTEGER,
    "usuario_id" INTEGER,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "anulado_en" TIMESTAMPTZ(3),
    "anulado_por_id" INTEGER,

    CONSTRAINT "aparte_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "aparte_lote_id_fecha_idx" ON "aparte"("lote_id", "fecha");

-- CreateIndex
CREATE INDEX "aparte_movimiento_id_idx" ON "aparte"("movimiento_id");

-- AddForeignKey
ALTER TABLE "aparte" ADD CONSTRAINT "aparte_lote_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "lote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aparte" ADD CONSTRAINT "aparte_movimiento_id_fkey" FOREIGN KEY ("movimiento_id") REFERENCES "movimiento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aparte" ADD CONSTRAINT "aparte_heredado_de_id_fkey" FOREIGN KEY ("heredado_de_id") REFERENCES "aparte"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aparte" ADD CONSTRAINT "aparte_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aparte" ADD CONSTRAINT "aparte_anulado_por_id_fkey" FOREIGN KEY ("anulado_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
