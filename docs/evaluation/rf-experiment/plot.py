"""Render the fixed, synthetic rolling-origin report. Python 3.11+ and matplotlib."""
import csv
import json
import pathlib
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

source, output = map(pathlib.Path, sys.argv[1:])
output.mkdir(parents=True, exist_ok=True)
report = json.loads(source.read_text(encoding="utf-8-sig"))
models = {"forest": "Random Forest", "ses": "SES", "naive": "Naïve"}
colors = {"forest": "#38598c", "ses": "#147d65", "naive": "#a8491e"}

with (output / "predicciones.csv").open("w", newline="", encoding="utf-8") as handle:
    writer = csv.writer(handle, lineterminator="\n")
    writer.writerow([
        "procedencia", "producto", "temporada", "unidad", "semilla_serie", "corte", "objetivo",
        "estado_observado", "observado", "tramo_entrenamiento", "fuentes_previas", "lag_1", "lag_2",
        "ejemplos", "rf", "ses", "naive", "error_rf", "error_ses", "error_naive", "estado", "abstencion",
    ])
    for series in report["scenarios"]:
        for cut in series["cuts"]:
            lags = cut["lags"] or {}
            writer.writerow([
                report["dataset"], series["product"], series["season"], series["baseUnit"], series["seed"],
                cut["cutoff"], cut["targetRef"], cut["observedStatus"], cut["observed"],
                " ".join(cut["trainingRefs"]),
                " ".join(f"{row['ref']}:{row['status']}:{row['quantity']}" for row in cut["sources"]),
                lags.get("lag_1"), lags.get("lag_2"), cut["trainingExamples"],
                *(cut["predictions"][model] for model in models),
                *(cut["errors"][model] for model in models),
                cut["evaluation"], cut["reason"],
            ])

with (output / "metricas.csv").open("w", newline="", encoding="utf-8") as handle:
    writer = csv.writer(handle, lineterminator="\n")
    writer.writerow(["producto", "unidad", "modelo", "comunes", "mae_base", "wape_pct", "disponibles", "cortes", "con_observado"])
    for series in report["scenarios"]:
        for metric, availability in zip(series["metrics"], series["availability"], strict=True):
            writer.writerow([
                series["product"], series["baseUnit"], metric["method"], metric["n"], metric["mae"], metric["wape"],
                availability["available"], availability["opportunities"], availability["withObservation"],
            ])

fig, axs = plt.subplots(2, 3, figsize=(13, 7), layout="constrained")
for axis, series in zip(axs.flat, report["scenarios"], strict=True):
    cut = series["cuts"]
    x = range(2, 2 + len(cut))
    def scaled(items):
        return [float("nan") if item is None else item / 1000 for item in items]

    axis.plot(x, scaled([row["observed"] for row in cut]), color="#191919", label="Observado", linewidth=1.6)
    for method, label in models.items():
        axis.plot(x, scaled([row["predictions"][method] for row in cut]), color=colors[method], label=label, marker=".", linewidth=1.3)
    axis.set_title(f"{series['product']} · {series['name']}", loc="left", fontsize=10)
    axis.set_xlabel("Posición de la campaña objetivo")
    axis.set_ylabel("kg" if series["baseUnit"] == "G" else "L")
    axis.grid(axis="y", alpha=0.25)
    axis.spines[["top", "right"]].set_visible(False)
    axis.legend(fontsize=7, loc="best")
fig.suptitle("Random Forest, SES y naïve · reserva sintética · origen rodante")
fig.savefig(output / "pronosticos-sinteticos.png", dpi=150)
