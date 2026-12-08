import { CallHttpError } from "./call-error";
import { isPackageMultiple, parseCallPackage } from "./call-package";

describe("commercial presentation of a call product", () => {
  it("keeps free orders compatible and trims a packaged order", () => {
    expect(parseCallPackage({})).toEqual({ packageLabel: null, packageContentBase: null });
    expect(parseCallPackage({ package_label: null, package_content_base: null }))
      .toEqual({ packageLabel: null, packageContentBase: null });
    expect(parseCallPackage({ package_label: " Bolsa de 40 kg ", package_content_base: "40000" }))
      .toEqual({ packageLabel: "Bolsa de 40 kg", packageContentBase: 40_000n });
  });

  it.each([
    { package_label: "Bolsa" },
    { package_content_base: "40000" },
    { package_label: " ", package_content_base: "40000" },
    { package_label: "x".repeat(81), package_content_base: "40000" },
    ...["0", "-1", "040000", "1.5", "40000\n", "9223372036854775808"].map((package_content_base) =>
      ({ package_label: "Bolsa", package_content_base })),
  ])("rejects an incomplete or invalid pair %o", (input) => {
    expect(() => parseCallPackage(input)).toThrow(new CallHttpError(422, "PACKAGE_INVALID"));
  });

  it("uses exact integer multiples even above Number.MAX_SAFE_INTEGER", () => {
    expect(isPackageMultiple(120_000n, 40_000n)).toBe(true);
    expect(isPackageMultiple(0n, 40_000n)).toBe(false);
    expect(isPackageMultiple(50_000n, 40_000n)).toBe(false);
    expect(isPackageMultiple(9_007_199_254_740_994n, 3n)).toBe(false);
    expect(isPackageMultiple(9_007_199_254_740_993n, 3n)).toBe(true);
    expect(isPackageMultiple(50_000n, null)).toBe(true);
  });
});
