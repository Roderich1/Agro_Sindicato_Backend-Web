import { estimateSesNaive } from "../domain/ses-naive";
import { assessSpan } from "../domain/series";
import { generateSets, sourcePointsOf } from "../test-support/evaluation/synthetic-sets";
import { compareAt, metrics, syntheticComparison } from "./comparison";
import { forecastForest } from "./random-forest";

describe("the experimental comparison", () => {
  const points = sourcePointsOf(generateSets()[0]!);
  const target = points[8]!;

  it("uses only the prefix, fits the existing baseline and reproduces its prediction", () => {
    const comparable = compareAt(points, target);
    const changed = points.map((point) => point.startDate >= target.startDate ? { ...point, quantityBase: 987654321n } : point);
    expect(compareAt(changed, target)).toEqual(comparable);
    const assessment = assessSpan(points, target);
    if (assessment.status !== "READY") throw new Error("Fixture must be eligible");
    const baseline = estimateSesNaive(assessment);
    expect(comparable.predictions).toMatchObject({ ses: Number(baseline.estimateBase), naive: Number(baseline.naiveBase) });
    expect(comparable.status).toBe("ESTIMATED");
    expect(comparable.trainingExamples).toBe(6);
    expect(comparable.trainingRefs).toHaveLength(8);
  });

  it("keeps a verified zero and refuses an adjacent missing or withdrawn release", () => {
    const revised = points.map((point, i) => i === 7 ? { ...point, quantityBase: 0n } : point);
    expect(compareAt(revised, target).predictions.naive).toBe(0);
    for (const kind of ["NO_RECORD", "HIDDEN"] as const) {
      const gap = revised.map((point, i) => i === 7 ? { ...point, quantityBase: null, kind, visibilityWithdrawn: kind === "HIDDEN" } : point);
      expect(compareAt(gap, target)).toMatchObject({
        reason: "LAST_RELEVANT_CAMPAIGN_NOT_VERIFIED", predictions: { forest: null, ses: null, naive: null },
      });
    }
  });

  it("exposes the baseline separately when two lags leave too few examples", () => {
    expect(compareAt(points, points[4]!)).toMatchObject({
      reason: "TOO_FEW_LAG_WINDOWS", trainingExamples: 2, predictions: { forest: null, ses: expect.any(Number), naive: expect.any(Number) },
    });
    expect(compareAt(points, target, false)).toMatchObject({
      status: "HISTORICAL_INVENTORY", predictions: { forest: null, ses: null, naive: null },
    });
  });

  it("uses shared evaluable cuts and returns null WAPE at zero denominator", () => {
    const errors = { forest: 6, ses: 12, naive: 18 };
    const zero = { observed: 0, errors, evaluation: "EVALUATED" as const };
    expect(metrics([zero])[0]).toEqual({ method: "forest", n: 1, mae: 6, wape: null });
    const nonZero = { observed: 30, errors: { forest: 3, ses: 6, naive: 9 }, evaluation: "EVALUATED" as const };
    expect(metrics([zero, nonZero, { ...nonZero, evaluation: "METHOD_UNAVAILABLE" }])[0])
      .toEqual({ method: "forest", n: 2, mae: 4.5, wape: 30 });
  });

  it("fits a reproducible forest, including a constant target and a numeric refusal", () => {
    expect(forecastForest(Array<bigint>(8).fill(210n))).toEqual({
      status: "ESTIMATED", reason: null, value: 210, trainingExamples: 6,
    });
    expect(forecastForest(Array<bigint>(8).fill(10n ** 18n))).toMatchObject({ reason: "UNSAFE_INTEGER", value: null });
    const holdout = syntheticComparison();
    expect(syntheticComparison()).toEqual(holdout);
    expect(holdout.scenarios.find((set) => set.product === "S6")!.metrics.every(({ n }) => n === 0)).toBe(true);
    expect(holdout.scenarios.filter((set) => set.metrics[0]!.n > 0)).toHaveLength(5);
  });
});
