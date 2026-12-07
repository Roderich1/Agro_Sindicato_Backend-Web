import { QUANTITY_MAX } from "@/modules/sync-v1/domain/envelope";
import { CallHttpError } from "./call-error";

export const PACKAGE_LABEL_MAX = 80;
export const PACKAGE_CONTENT_PATTERN = "^[1-9][0-9]*$";
const contentPattern = new RegExp(PACKAGE_CONTENT_PATTERN);

export interface CallPackageInput {
  package_label?: string | null;
  package_content_base?: string | null;
}

export interface CallPackage {
  packageLabel: string | null;
  packageContentBase: bigint | null;
}

export interface CallPackageView {
  package_label: string | null;
  package_content_base: string | null;
}

export function parseCallPackage(input: CallPackageInput): CallPackage {
  const { package_label: label, package_content_base: content } = input;
  if (label == null && content == null) return { packageLabel: null, packageContentBase: null };
  const trimmed = typeof label === "string" ? label.trim() : "";
  if (!trimmed || trimmed.includes("\0") || trimmed.length > PACKAGE_LABEL_MAX || typeof content !== "string" ||
    content.length > 19 || !contentPattern.test(content)) {
    throw new CallHttpError(422, "PACKAGE_INVALID");
  }
  const base = BigInt(content);
  if (base > QUANTITY_MAX) throw new CallHttpError(422, "PACKAGE_INVALID");
  return { packageLabel: trimmed, packageContentBase: base };
}

export function isPackageMultiple(quantityBase: bigint, contentBase: bigint | null): boolean {
  return quantityBase > 0n && (contentBase === null || (contentBase > 0n && quantityBase % contentBase === 0n));
}

export function callPackageView(value?: CallPackage): CallPackageView {
  return {
    package_label: value?.packageLabel ?? null,
    package_content_base: value?.packageContentBase?.toString() ?? null,
  };
}
