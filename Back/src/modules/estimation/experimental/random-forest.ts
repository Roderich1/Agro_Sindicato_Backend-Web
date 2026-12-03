import { SplitMix64 } from "../test-support/evaluation/synthetic-sets";

export const FOREST = {
  model: "Random Forest Regressor",
  implementation: "TypeScript CART bootstrap",
  version: "RF-CART/1",
  seed: 24599,
  trees: 64,
  maxDepth: 3,
  minLeaf: 2,
  featuresPerSplit: 1,
  minimumTrainingExamples: 6,
  features: ["lag_1", "lag_2"],
  horizon: 1,
} as const;

type Features = [number, number];
type TrainingExample = { x: Features; y: number };

// We grow each bootstrap CART tree down the path that will be queried.
// With the same random choices on that path this has the same prediction as
// constructing its unused branches, which has no value for a one-step query.
function predictTree(
  sample: TrainingExample[],
  query: Features,
  depth: number,
  random: SplitMix64,
): number {
  const average = sample.reduce((sum, row) => sum + row.y, 0) / sample.length;
  if (depth === 0 || sample.length < 2 * FOREST.minLeaf) return average;
  const feature = Number(random.uniform(0n, 1n));
  const ordered = [...sample].sort((a, b) => a.x[feature]! - b.x[feature]!);
  let best = { cut: 0, gain: 0 };
  let leftSum = 0;
  for (let i = 1; i <= ordered.length - FOREST.minLeaf; i += 1) {
    // Centering avoids comparing two nearly equal sums of squared magnitudes.
    leftSum += ordered[i - 1]!.y - average;
    if (i < FOREST.minLeaf || ordered[i - 1]!.x[feature] === ordered[i]!.x[feature]) continue;
    const gain = leftSum ** 2 * (1 / i + 1 / (ordered.length - i));
    if (gain > best.gain) best = { cut: i, gain };
  }
  if (best.cut === 0) return average;
  const low = ordered[best.cut - 1]!.x[feature]!;
  const high = ordered[best.cut]!.x[feature]!;
  const child = query[feature]! <= low + (high - low) / 2
    ? ordered.slice(0, best.cut)
    : ordered.slice(best.cut);
  return predictTree(child, query, depth - 1, random);
}

export function forecastForest(values: readonly bigint[]) {
  const trainingExamples = Math.max(0, values.length - FOREST.features.length);
  if (trainingExamples < FOREST.minimumTrainingExamples) {
    return { status: "INSUFFICIENT_DATA", reason: "TOO_FEW_LAG_WINDOWS", value: null, trainingExamples } as const;
  }
  if (values.some((value) => value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER))) {
    return { status: "INCOMPATIBLE_DATA", reason: "UNSAFE_INTEGER", value: null, trainingExamples } as const;
  }
  const numbers = values.map(Number);
  const rows = numbers.slice(2).map((y, i): TrainingExample => ({ x: [numbers[i + 1]!, numbers[i]!], y }));
  const query: Features = [numbers.at(-1)!, numbers.at(-2)!];
  const seed = new SplitMix64(BigInt(FOREST.seed));
  let total = 0;
  for (let i = 0; i < FOREST.trees; i += 1) {
    const rng = new SplitMix64(seed.next());
    const sample = rows.map(() => rows[Number(rng.uniform(0n, BigInt(rows.length - 1)))]!);
    total += predictTree(sample, query, FOREST.maxDepth, rng);
  }
  return { status: "ESTIMATED", reason: null, value: total / FOREST.trees, trainingExamples } as const;
}
