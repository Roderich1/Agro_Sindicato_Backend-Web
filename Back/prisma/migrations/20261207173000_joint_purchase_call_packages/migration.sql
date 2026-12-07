ALTER TABLE "JointPurchaseCallProduct"
  ADD COLUMN "packageLabel" TEXT,
  ADD COLUMN "packageContentBase" BIGINT,
  ADD CONSTRAINT "JointPurchaseCallProduct_package_pair" CHECK (
    ("packageLabel" IS NULL AND "packageContentBase" IS NULL) OR
    ("packageLabel" IS NOT NULL AND "packageContentBase" IS NOT NULL
      AND "packageLabel" ~ '[^[:space:]]'
      AND char_length("packageLabel") <= 80
      AND "packageContentBase" > 0)
  );

-- El cierre puede liberar openCampaignId. La presentación sigue inmutable.
CREATE OR REPLACE FUNCTION "joint_purchase_call_product_guard"() RETURNS trigger AS $$
DECLARE
  call_status "JointPurchaseCallStatus";
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."callId" <> OLD."callId" THEN
    RAISE EXCEPTION 'JointPurchaseCallProduct: no se puede trasladar un producto a otra convocatoria';
  END IF;
  SELECT "status" INTO call_status FROM "JointPurchaseCall"
    WHERE "id" = (CASE WHEN TG_OP = 'DELETE' THEN OLD."callId" ELSE NEW."callId" END);
  IF call_status = 'DRAFT' THEN
    RETURN (CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END);
  END IF;
  IF TG_OP = 'UPDATE'
    AND NEW."callId" = OLD."callId"
    AND NEW."position" = OLD."position"
    AND NEW."tenantId" = OLD."tenantId"
    AND NEW."productId" = OLD."productId"
    AND NEW."baseUnit" = OLD."baseUnit"
    AND NEW."sourceProposalId" IS NOT DISTINCT FROM OLD."sourceProposalId"
    AND NEW."sourcePosition" IS NOT DISTINCT FROM OLD."sourcePosition"
    AND NEW."packageLabel" IS NOT DISTINCT FROM OLD."packageLabel"
    AND NEW."packageContentBase" IS NOT DISTINCT FROM OLD."packageContentBase"
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'JointPurchaseCallProduct: productos inmutables después de abrir (% en %)', TG_OP, call_status;
END;
$$ LANGUAGE plpgsql;
