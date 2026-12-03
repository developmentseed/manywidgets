import { hook, widget } from "@manywidgets/core";
import Chart from "chart.js/auto";
import { readChartTheme, type ChartTheme } from "./theme";

interface Series {
  type?: string;
  name?: string;
  color?: string;
  data?: Array<[number, number]> | Array<{ x: number; y: number }> | number[];
  fill?: boolean;
  tension?: number;
  pointRadius?: number;
  borderWidth?: number;
}

function formatSeriesData(seriesData: Series[], defaultType: string, palette: string[]) {
  return (seriesData || []).map((series, index) => {
    const color = series.color || palette[index % palette.length];
    const type = series.type || defaultType || "line";

    let data: unknown;
    if (series.data && series.data.length > 0) {
      if (Array.isArray(series.data[0])) {
        data = (series.data as Array<[number, number]>).map((p) => ({ x: p[0], y: p[1] }));
      } else {
        data = series.data;
      }
    } else {
      data = [];
    }

    const dataset: Record<string, unknown> = {
      label: series.name || `Series ${index + 1}`,
      data,
      borderColor: color,
      backgroundColor: color + "33",
      type,
      fill: series.fill !== undefined ? series.fill : false,
      tension: series.tension ?? 0.1,
      pointRadius: series.pointRadius !== undefined ? series.pointRadius : 3,
      pointHoverRadius: 5,
      borderWidth: series.borderWidth || 2,
    };

    if (type === "scatter") {
      dataset.showLine = false;
      dataset.pointRadius = series.pointRadius || 5;
    }
    if (type === "bar") {
      dataset.backgroundColor = color + "80";
    }
    return dataset;
  });
}

/**
 * Hook `configure(config, { model })`: receives the complete Chart.js config
 * (`{ type, data, options }`) just before the chart is created or updated.
 * Change it in place (or return a new one). This is where real JS callbacks
 * go (tick formatters, tooltip callbacks, plugins), which `chart_options`
 * cannot carry because it is JSON.
 */
type ConfigureHook = (config: ChartConfig, ctx: { model: unknown }) => ChartConfig | void;
interface ChartConfig {
  type: string;
  data: { datasets: Array<Record<string, unknown>> };
  options: Record<string, unknown>;
}

export default widget((ctx) => {
  const { model, el, theme, cleanup } = ctx;
  // Published hook for subclasses (`extend(Chart, { configure(config) { … } })`).
  const configure = hook<ConfigureHook>(ctx, "configure");

  const container = document.createElement("div");
  container.className = "manywidgets-chart";
  container.style.width = `${model.get("width")}px`;
  container.style.height = `${model.get("height")}px`;
  container.style.position = "relative";

  const canvas = document.createElement("canvas");
  container.appendChild(canvas);
  el.appendChild(container);

  let chart: Chart | null = null;

  const emitPoint = (trait: "clicked_point" | "hover_point") =>
    (_event: unknown, elements: Array<{ datasetIndex: number; index: number }>) => {
      if (!chart || elements.length === 0) return;
      const { datasetIndex, index } = elements[0];
      const dataset = chart.data.datasets[datasetIndex];
      const point = dataset.data[index] as { x: unknown; y: unknown };
      model.set(trait, {
        series: datasetIndex,
        index,
        x: point.x,
        y: point.y,
        label: String(dataset.label ?? ""),
      });
    };

  function buildOptions(theme: ChartTheme): Record<string, unknown> {
    const options: Record<string, unknown> = {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: model.get("animation_enabled") ? 750 : 0 },
      interaction: { mode: "nearest", intersect: false, axis: "x" },
      color: theme.textColor,
      font: { family: theme.fontFamily, size: theme.fontSize },
      plugins: {
        title: {
          display: !!model.get("title"),
          text: model.get("title"),
          color: theme.textColor,
          font: { family: theme.fontFamily, size: theme.fontSize + 2, weight: theme.fontWeightStrong },
        },
        legend: {
          display: model.get("legend_enabled") !== false,
          position: "top",
          labels: { color: theme.textColor, font: { family: theme.fontFamily, size: theme.fontSizeSmall } },
        },
        tooltip: {
          enabled: model.get("tooltips_enabled") !== false,
          mode: "index",
          intersect: false,
        },
      },
      scales: {
        x: {
          type: "linear",
          position: "bottom",
          title: {
            display: !!model.get("x_label"),
            text: model.get("x_label"),
            color: theme.mutedColor,
            font: { family: theme.fontFamily },
          },
          ticks: { color: theme.mutedColor, font: { family: theme.fontFamily, size: theme.fontSizeSmall } },
          grid: { color: theme.gridColor },
        },
        y: {
          title: {
            display: !!model.get("y_label"),
            text: model.get("y_label"),
            color: theme.mutedColor,
            font: { family: theme.fontFamily },
          },
          ticks: { color: theme.mutedColor, font: { family: theme.fontFamily, size: theme.fontSizeSmall } },
          grid: { color: theme.gridColor },
        },
      },
      onClick: emitPoint("clicked_point"),
      onHover: emitPoint("hover_point"),
    };

    const custom = model.get("chart_options") as Record<string, unknown> | undefined;
    if (custom) {
      Object.assign(options, custom);
      if (custom.scales) Object.assign(options.scales as object, custom.scales as object);
      if (custom.plugins) Object.assign(options.plugins as object, custom.plugins as object);
    }
    return options;
  }

  function config(): ChartConfig {
    const chartTheme = readChartTheme(el);
    const type = model.get("chart_type") || "line";
    const base: ChartConfig = {
      type,
      data: { datasets: formatSeriesData(model.get("series_data"), type, chartTheme.palette) },
      options: buildOptions(chartTheme),
    };
    return configure?.(base, { model }) ?? base;
  }

  function build(): void {
    chart?.destroy();
    chart = new Chart(canvas, config() as never);
  }

  function createOrUpdate(): void {
    if (!chart) {
      build();
      return;
    }
    const next = config();
    chart.data = next.data as never;
    chart.options = next.options as never;
    chart.update();
  }

  if ((model.get("series_data") || []).length > 0) build();

  model.on(
    "series_data chart_options animation_enabled tooltips_enabled legend_enabled title x_label y_label",
    createOrUpdate,
  );

  // Switching the default series type requires a fresh chart — Chart.js won't
  // re-type existing datasets via update().
  model.on("chart_type", build);

  model.on("width height", () => {
    container.style.width = `${model.get("width")}px`;
    container.style.height = `${model.get("height")}px`;
    chart?.resize();
  });

  theme.on(createOrUpdate); // theme=/style= changes and the page's light/dark mode
  cleanup(() => chart?.destroy());
});
