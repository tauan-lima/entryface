-- Academia → condomínio: "members" vira "residents", sai o plano e entram unidade e placa.
-- Os cadastros existentes são preservados; a unidade fica "A definir" até a portaria editar.

-- RenameTable
ALTER TABLE "members" RENAME TO "residents";
ALTER TABLE "residents" RENAME CONSTRAINT "members_pkey" TO "residents_pkey";

-- RenameIndex
ALTER INDEX "members_cpf_key" RENAME TO "residents_cpf_key";
ALTER INDEX "members_name_idx" RENAME TO "residents_name_idx";

-- AlterTable
ALTER TABLE "residents" DROP COLUMN "plan",
DROP COLUMN "plan_expires_at",
ADD COLUMN "unit" TEXT NOT NULL DEFAULT 'A definir',
ADD COLUMN "vehicle_plate" TEXT;

ALTER TABLE "residents" ALTER COLUMN "unit" DROP DEFAULT;
