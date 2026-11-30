-- CreateTable
CREATE TABLE "lectura_lluvia" (
    "id" SERIAL NOT NULL,
    "potrero_id" INTEGER NOT NULL,
    "campo_id" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "mm" DECIMAL(5,1) NOT NULL,
    "grupo_id" VARCHAR(36) NOT NULL,
    "nota" VARCHAR(255),
    "usuario_id" INTEGER,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "anulada" BOOLEAN NOT NULL DEFAULT false,
    "anulada_en" TIMESTAMPTZ(3),
    "anulada_por_id" INTEGER,

    CONSTRAINT "lectura_lluvia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lectura_lluvia_potrero_id_fecha_idx" ON "lectura_lluvia"("potrero_id", "fecha");

-- CreateIndex
CREATE INDEX "lectura_lluvia_campo_id_fecha_idx" ON "lectura_lluvia"("campo_id", "fecha");

-- CreateIndex
CREATE INDEX "lectura_lluvia_grupo_id_idx" ON "lectura_lluvia"("grupo_id");

-- AddForeignKey
ALTER TABLE "lectura_lluvia" ADD CONSTRAINT "lectura_lluvia_potrero_id_fkey" FOREIGN KEY ("potrero_id") REFERENCES "potrero"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lectura_lluvia" ADD CONSTRAINT "lectura_lluvia_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lectura_lluvia" ADD CONSTRAINT "lectura_lluvia_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lectura_lluvia" ADD CONSTRAINT "lectura_lluvia_anulada_por_id_fkey" FOREIGN KEY ("anulada_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
