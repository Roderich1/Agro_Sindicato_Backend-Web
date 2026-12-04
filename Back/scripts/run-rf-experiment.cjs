const { syntheticComparison } = require("../dist/modules/estimation/experimental/comparison");
process.stdout.write(JSON.stringify(syntheticComparison(), null, 2) + "\n");
