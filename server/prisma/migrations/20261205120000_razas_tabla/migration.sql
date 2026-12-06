-- Las razas salen de los datos (05/12/2026): la tabla raza reemplaza al enum
-- "Raza". Las claves no cambian (GENERAL, WAGYU), así que lo cargado queda igual.
CREATE TABLE "raza" (
    "clave" VARCHAR(30) NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raza_pkey" PRIMARY KEY ("clave")
);

CREATE UNIQUE INDEX "raza_nombre_key" ON "raza"("nombre");

INSERT INTO "raza" ("clave", "nombre", "orden") VALUES ('GENERAL', 'General', 0), ('WAGYU', 'Wagyu', 10);

ALTER TABLE "categoria" ALTER COLUMN "raza" DROP DEFAULT;
ALTER TABLE "categoria" ALTER COLUMN "raza" SET DATA TYPE VARCHAR(30) USING "raza"::text;
ALTER TABLE "categoria" ALTER COLUMN "raza" SET DEFAULT 'GENERAL';

ALTER TABLE "categoria" ADD CONSTRAINT "categoria_raza_fkey" FOREIGN KEY ("raza") REFERENCES "raza"("clave") ON DELETE RESTRICT ON UPDATE CASCADE;

DROP TYPE "Raza";
