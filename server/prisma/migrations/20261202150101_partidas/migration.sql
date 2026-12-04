-- CreateEnum
CREATE TYPE "OrigenPartida" AS ENUM ('NACIDO', 'COMPRADO', 'EXISTENCIA_INICIAL');

-- CreateEnum
CREATE TYPE "Certeza" AS ENUM ('REAL', 'ESTIMADA');

-- CreateEnum
CREATE TYPE "FuenteNacimiento" AS ENUM ('PARICION', 'SNIG', 'ESTIMACION_COMPRA', 'SIN_DATO');

-- AlterTable
ALTER TABLE "evento_registro" ADD COLUMN     "corrige_a_id" INTEGER;

-- AlterTable
ALTER TABLE "movimiento" ADD COLUMN     "corrige_a_id" INTEGER;

-- CreateTable
CREATE TABLE "partida" (
    "id" SERIAL NOT NULL,
    "origen" "OrigenPartida" NOT NULL,
    "zafra_id" INTEGER,
    "nacimiento_desde" DATE,
    "nacimiento_hasta" DATE,
    "certeza" "Certeza",
    "fuente" "FuenteNacimiento" NOT NULL DEFAULT 'SIN_DATO',
    "fecha_compra" DATE,
    "movimiento_id" INTEGER,
    "lote_inicial_id" INTEGER,
    "usuario_id" INTEGER,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partida_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "version_stock_composicion" (
    "id" SERIAL NOT NULL,
    "linea_id" INTEGER NOT NULL,
    "partida_id" INTEGER NOT NULL,
    "cabezas" INTEGER NOT NULL,
    "estimado" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "version_stock_composicion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cambio_stock" (
    "id" SERIAL NOT NULL,
    "version_id" INTEGER NOT NULL,
    "lote_id" INTEGER NOT NULL,
    "partida_id" INTEGER NOT NULL,
    "categoria_id" INTEGER NOT NULL,
    "cabezas" INTEGER NOT NULL,
    "estimado" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "cambio_stock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "envio" (
    "uid" VARCHAR(36) NOT NULL,
    "usuario_id" INTEGER,
    "ruta" VARCHAR(120) NOT NULL,
    "respuesta" JSONB NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "envio_pkey" PRIMARY KEY ("uid")
);

-- CreateIndex
CREATE UNIQUE INDEX "partida_movimiento_id_key" ON "partida"("movimiento_id");

-- CreateIndex
CREATE UNIQUE INDEX "partida_lote_inicial_id_key" ON "partida"("lote_inicial_id");

-- CreateIndex
CREATE INDEX "version_stock_composicion_partida_id_idx" ON "version_stock_composicion"("partida_id");

-- CreateIndex
CREATE UNIQUE INDEX "version_stock_composicion_linea_id_partida_id_key" ON "version_stock_composicion"("linea_id", "partida_id");

-- CreateIndex
CREATE INDEX "cambio_stock_version_id_idx" ON "cambio_stock"("version_id");

-- CreateIndex
CREATE INDEX "cambio_stock_lote_id_idx" ON "cambio_stock"("lote_id");

-- CreateIndex
CREATE INDEX "cambio_stock_partida_id_idx" ON "cambio_stock"("partida_id");

-- AddForeignKey
ALTER TABLE "partida" ADD CONSTRAINT "partida_zafra_id_fkey" FOREIGN KEY ("zafra_id") REFERENCES "zafra"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partida" ADD CONSTRAINT "partida_movimiento_id_fkey" FOREIGN KEY ("movimiento_id") REFERENCES "movimiento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partida" ADD CONSTRAINT "partida_lote_inicial_id_fkey" FOREIGN KEY ("lote_inicial_id") REFERENCES "lote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partida" ADD CONSTRAINT "partida_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "version_stock_composicion" ADD CONSTRAINT "version_stock_composicion_linea_id_fkey" FOREIGN KEY ("linea_id") REFERENCES "version_stock_linea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "version_stock_composicion" ADD CONSTRAINT "version_stock_composicion_partida_id_fkey" FOREIGN KEY ("partida_id") REFERENCES "partida"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambio_stock" ADD CONSTRAINT "cambio_stock_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "version_stock"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambio_stock" ADD CONSTRAINT "cambio_stock_lote_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "lote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambio_stock" ADD CONSTRAINT "cambio_stock_partida_id_fkey" FOREIGN KEY ("partida_id") REFERENCES "partida"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambio_stock" ADD CONSTRAINT "cambio_stock_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "categoria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envio" ADD CONSTRAINT "envio_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_corrige_a_id_fkey" FOREIGN KEY ("corrige_a_id") REFERENCES "movimiento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evento_registro" ADD CONSTRAINT "evento_registro_corrige_a_id_fkey" FOREIGN KEY ("corrige_a_id") REFERENCES "evento_registro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Invariantes en la base (plan 2026-12-02-partidas-fase1).
-- El stock nunca es negativo: ni en las líneas de la foto (NOT VALID: no revisa
-- lo ya cargado, controla lo nuevo) ni en la composición.
ALTER TABLE "version_stock_linea" ADD CONSTRAINT "version_stock_linea_cabezas_positivas" CHECK ("cabezas" > 0) NOT VALID;
ALTER TABLE "version_stock_composicion" ADD CONSTRAINT "version_stock_composicion_cabezas_positivas" CHECK ("cabezas" > 0);
-- Un renglón del detalle siempre cambia algo.
ALTER TABLE "cambio_stock" ADD CONSTRAINT "cambio_stock_cabezas_no_cero" CHECK ("cabezas" <> 0);
-- El rango de nacimiento tiene sentido.
ALTER TABLE "partida" ADD CONSTRAINT "partida_nacimiento_rango" CHECK ("nacimiento_desde" IS NULL OR "nacimiento_hasta" IS NULL OR "nacimiento_desde" <= "nacimiento_hasta");
