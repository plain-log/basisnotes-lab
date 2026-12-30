import { formatNumber, formatPct } from "./data-loader.js";

const crosshair = {
  id: "basisCrosshair",
  afterDatasetsDraw(chart) {
    const active = chart.tooltip?.getActiveElements() || [];
    if (!active.length) return;
    const { ctx, chartArea } = chart;
    const x = active[0].element.x;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(100, 116, 139, .38)";
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.restore();
  }
};

export class StrategyChart {
  constructor(canvas, rows) {
    this.canvas = canvas;
    this.rows = rows;
    this.mode = "nav";
    this.range = "ALL";
    this.chart = null;
    this.render();
  }

  setMode(mode) {
    this.mode = mode;
    this.render();
  }

  setRange(range) {
    this.range = range;
    this.render();
  }

  filteredRows() {
    if (this.range === "ALL") return this.rows;
    const years = Number.parseInt(this.range, 10);
    const latest = new Date(`${this.rows.at(-1).trade_date}T00:00:00Z`);
    latest.setUTCFullYear(latest.getUTCFullYear() - years);
    const cutoff = latest.toISOString().slice(0, 10);
    return this.rows.filter((row) => row.trade_date >= cutoff);
  }

  render() {
    if (!window.Chart) {
      this.canvas.hidden = true;
      const notice = document.createElement("p");
      notice.className = "inline-notice inline-error";
      notice.textContent = "The chart library could not be loaded. Tables and audit notes remain available.";
      this.canvas.parentElement.append(notice);
      return;
    }
    this.chart?.destroy();
    const rows = this.filteredRows();
    const styles = getComputedStyle(document.documentElement);
    const accent = styles.getPropertyValue("--color-accent").trim();
    const drawdown = this.mode === "drawdown";
    const strategyKey = drawdown ? "drawdown" : "nav";
    const benchmarkKey = drawdown ? "benchmark_drawdown" : "benchmark_nav";
    const hasBenchmark = rows.some((row) => row[benchmarkKey] != null);
    const formatter = (value) => drawdown ? formatPct(value, { digits: 1 }) : formatNumber(value, 3);
    const datasets = [{
      label: "Strategy",
      data: rows.map((row) => row[strategyKey]),
      borderColor: accent,
      borderWidth: 1.8,
      pointRadius: 0,
      pointHitRadius: 8,
      tension: 0
    }];
    if (hasBenchmark) {
      datasets.push({
        label: "Benchmark",
        data: rows.map((row) => row[benchmarkKey]),
        borderColor: "#94a3b8",
        borderWidth: 1.2,
        borderDash: [5, 4],
        pointRadius: 0,
        pointHitRadius: 8,
        tension: 0
      });
    }
    this.canvas.hidden = false;
    this.chart = new window.Chart(this.canvas, {
      type: "line",
      plugins: [crosshair],
      data: {
        labels: rows.map((row) => row.trade_date),
        datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: "index", intersect: false, axis: "x" },
        plugins: {
          legend: { position: "bottom", align: "start", labels: { boxWidth: 18, boxHeight: 2, color: "#475569", font: { size: 11 }, padding: 20 } },
          tooltip: {
            backgroundColor: "#0f172a",
            titleFont: { family: "SFMono-Regular, Consolas, monospace", size: 10 },
            bodyFont: { family: "SFMono-Regular, Consolas, monospace", size: 11 },
            padding: 11,
            displayColors: true,
            callbacks: { label: (context) => ` ${context.dataset.label}: ${formatter(context.parsed.y)}` }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            border: { color: "#e2e8f0" },
            ticks: { color: "#64748b", maxTicksLimit: 7, maxRotation: 0, font: { family: "SFMono-Regular, Consolas, monospace", size: 9 } }
          },
          y: {
            grid: { color: "#eef2f7" },
            border: { display: false },
            ticks: { color: "#64748b", maxTicksLimit: 6, font: { family: "SFMono-Regular, Consolas, monospace", size: 9 }, callback: (value) => drawdown ? `${formatNumber(value * 100, 0)}%` : formatNumber(value, 1) }
          }
        }
      }
    });
  }
}
