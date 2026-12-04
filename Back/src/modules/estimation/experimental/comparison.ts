import { SES_NAIVE_METHOD_VERSION, SES_NAIVE_PARAMETERS, estimateSesNaive } from "../domain/ses-naive";
import { assessSpan, type SourcePoint } from "../domain/series";
import { generateSet, SET_DEFINITIONS, sourcePointsOf, SYNTHETIC_SETS_VERSION } from "../test-support/evaluation/synthetic-sets";
import { FOREST, forecastForest } from "./random-forest";

export const METHODS = ["forest", "ses", "naive"] as const;
export const PROTOCOL = "RF-ROLLING/1";
export type Predictions = Record<typeof METHODS[number], number | null>;

export const configuration = {
  protocol: PROTOCOL,
  forest: FOREST,
  baselineVersion: SES_NAIVE_METHOD_VERSION,
  baselineParameters: SES_NAIVE_PARAMETERS,
};

export function compareAt(points: readonly SourcePoint[], target: { campaignId: string; startDate: Date }, forecast = true) {
  const prior = points.filter((point) => point.startDate < target.startDate);
  const assessment = assessSpan(prior, target);
  const span = assessment.span;
  const sources = prior.map((point) => ({
    ref: point.campaignId,
    date: point.startDate.toISOString(),
    classificationRef: point.classificationId,
    sealRef: point.sealId,
    releaseRef: point.releaseId,
    status: point.kind,
    quantity: point.quantityBase?.toString() ?? null,
    withdrawn: point.visibilityWithdrawn,
    coverage: point.coverage,
  }));
  const trainingExamples = Math.max(0, (span?.length ?? 0) - FOREST.features.length);
  const windowSources = span ? prior.filter((point) => point.position >= span.firstPosition) : [];
  if (!forecast) {
    return {
      sources, trainingExamples, trainingRefs: [],
      span: span ? { firstPosition: span.firstPosition, lastPosition: span.lastPosition, length: span.length } : null,
      exclusions: assessment.exclusions,
      status: "HISTORICAL_INVENTORY", reason: "NO_AS_OF_SNAPSHOT",
      predictions: { forest: null, ses: null, naive: null } satisfies Predictions,
      alpha: null, lags: null,
    } as const;
  }
  if (assessment.status !== "READY") {
    return {
      sources, span: assessment.span, trainingExamples, trainingRefs: [],
      exclusions: assessment.exclusions,
      status: assessment.status, reason: assessment.reason,
      predictions: { forest: null, ses: null, naive: null } satisfies Predictions,
      alpha: null, lags: null,
    } as const;
  }
  const baseline = estimateSesNaive(assessment);
  const forest = forecastForest(assessment.span.values);
  return {
    sources,
    span: baseline.span,
    trainingExamples,
    trainingRefs: windowSources.map((point) => point.campaignId),
    exclusions: assessment.exclusions,
    status: forest.status,
    reason: forest.reason,
    predictions: { forest: forest.value, ses: Number(baseline.estimateBase), naive: Number(baseline.naiveBase) },
    alpha: baseline.alpha,
    lags: { lag_1: assessment.span.values.at(-1)!.toString(), lag_2: assessment.span.values.at(-2)!.toString() },
  };
}

type Cut = ReturnType<typeof compareAt> & {
  targetRef: string;
  cutoff: string;
  previousCampaignRef: string;
  observed: number | null;
  observedStatus: SourcePoint["kind"];
  errors: Predictions;
  evaluation: "EVALUATED" | "METHOD_UNAVAILABLE" | "NO_OBSERVATION";
};

export function metrics(cuts: readonly Pick<Cut, "errors" | "observed" | "evaluation">[]) {
  const common = cuts.filter((cut) => cut.evaluation === "EVALUATED");
  const denominator = common.reduce((sum, cut) => sum + cut.observed!, 0);
  return METHODS.map((method) => {
    const total = common.reduce((sum, cut) => sum + cut.errors[method]!, 0);
    return { method, n: common.length, mae: common.length ? total / common.length : null, wape: denominator ? 100 * total / denominator : null };
  });
}

function scoreCut(points: readonly SourcePoint[], index: number): Cut {
  const target = points[index]!;
  const forecast = compareAt(points.slice(0, index), target);
  const observed = target.quantityBase === null ? null : Number(target.quantityBase);
  const { forest, ses, naive } = forecast.predictions;
  const error = (value: number | null) => value === null || observed === null ? null : Math.abs(observed - value);
  let evaluation: Cut["evaluation"] = "EVALUATED";
  if (observed === null) evaluation = "NO_OBSERVATION";
  else if (forest === null) evaluation = "METHOD_UNAVAILABLE";
  return {
    ...forecast,
    targetRef: target.campaignId,
    cutoff: target.startDate.toISOString(),
    previousCampaignRef: points[index - 1]!.campaignId,
    observed,
    observedStatus: target.kind,
    errors: { forest: error(forest), ses: error(ses), naive: error(naive) },
    evaluation,
  };
}

export function syntheticComparison() {
  const scenarios = SET_DEFINITIONS.map((original) => {
    const set = generateSet({
      ...original,
      seed: original.seed + 10000n,
      campaigns: original.campaigns + (original.id === "S6" ? 0 : 6),
    });
    const points = sourcePointsOf(set);
    const cuts = points.slice(1).map((_, offset) => scoreCut(points, offset + 1));
    return {
      product: set.id,
      name: set.name,
      season: "Temporada sintética",
      baseUnit: set.baseUnit,
      rule: set.rule,
      seed: set.seed,
      cuts,
      availability: METHODS.map((method) => ({
        method,
        available: cuts.filter((cut) => cut.predictions[method] !== null).length,
        opportunities: cuts.length,
        withObservation: cuts.filter((cut) => cut.observed !== null && cut.predictions[method] !== null).length,
      })),
      metrics: metrics(cuts),
    };
  });
  return { dataset: "SYNTHETIC_HOLDOUT", fixtureVersion: SYNTHETIC_SETS_VERSION, configuration, scenarios } as const;
}
