"use client";

import { useEffect, useRef } from "react";
import { init, registerMap, use as registerCharts, type EChartsCoreOption } from "echarts/core";
import { BarChart, CustomChart, FunnelChart, LineChart, PieChart, ScatterChart, type CustomSeriesOption } from "echarts/charts";
import { GeoComponent, GridComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

registerCharts([BarChart, CustomChart, FunnelChart, LineChart, PieChart, ScatterChart, GeoComponent, GridComponent, TooltipComponent, CanvasRenderer]);

type ChartType = "line" | "bar" | "pie" | "donut" | "area" | "scatter" | "funnel" | "waterfall" | "map" | "histogram";
type ChartProps = {
  type: ChartType;
  labels: string[];
  values: number[];
  xValues?: number[];
  colors: string[];
  ink: string;
  rule: string;
};

const landMap = "natural-earth-land";
let mapReady: Promise<void> | undefined;

function loadMap() {
  // Natural Earth 1:110m land, public domain. Hosted locally for offline use.
  mapReady ??= fetch("/natural-earth-land.geojson").then(async (response) => {
    if (!response.ok) throw new Error("The geographic basemap could not be loaded.");
    const raw: Parameters<typeof registerMap>[1] = await response.json();
    if (typeof raw !== "string" && "features" in raw) {
      for (const [index, feature] of raw.features.entries()) {
        feature.properties = { ...feature.properties, name: `Land ${index + 1}` };
      }
    }
    registerMap(landMap, raw);
  }).catch((error) => {
    mapReady = undefined;
    throw error;
  });
  return mapReady;
}

function chartOptions({ type, labels, values, xValues, colors, ink, rule }: ChartProps): EChartsCoreOption {
  const base = { animation: false, color: colors, tooltip: { trigger: "item", renderMode: "richText", confine: true } };
  const named = values.map((value, index) => ({ name: labels[index], value }));
  if (type === "pie" || type === "donut") return {
    ...base,
    series: [{ type: "pie", radius: type === "donut" ? ["40%", "68%"] : "68%", data: named,
      label: { color: ink, overflow: "truncate", width: 78 } }],
  };
  if (type === "funnel") return {
    ...base,
    series: [{ type: "funnel", sort: "none", top: 14, bottom: 18, left: "12%", width: "76%", data: named,
      label: { show: false } }],
  };

  const points = values.flatMap((value, index) => {
    const x = xValues?.[index];
    if (x === undefined || !Number.isFinite(x) || !Number.isFinite(value)) return [];
    if (type === "map" && (Math.abs(x) > 180 || Math.abs(value) > 90)) return [];
    return [{ name: labels[index], value: [x, value] }];
  });
  if (type === "map") return {
    ...base,
    geo: { map: landMap, silent: true, top: 9, bottom: 9, left: "center", right: "auto",
      itemStyle: { areaColor: rule, borderColor: ink, borderWidth: 0.35 } },
    series: [{ type: "scatter", coordinateSystem: "geo", symbolSize: 9, data: points }],
  };

  const axis = { axisLabel: { color: ink }, splitLine: { lineStyle: { color: rule } } };
  const cartesian = {
    ...base, grid: { left: 58, right: 16, top: 14, bottom: 35 },
    xAxis: { type: "category", data: labels, axisLabel: { color: ink, width: 76, overflow: "truncate" },
      axisLine: { lineStyle: { color: rule } } },
    yAxis: { type: "value", ...axis },
  };
  if (type === "scatter") return {
    ...cartesian, xAxis: { type: "value", ...axis }, series: [{ type: "scatter", data: points, symbolSize: 9 }],
  };
  if (type === "waterfall") {
    let cumulative = 0;
    const data = values.map((delta, index) => {
      const start = cumulative;
      cumulative += delta;
      return { name: labels[index], value: [index, start, cumulative, delta] };
    });
    const positive = colors[0];
    const negative = colors[1] ?? ink;
    const series: CustomSeriesOption = {
      type: "custom", data, dimensions: ["Category", "From", "To", "Change"],
      encode: { x: 0, y: [1, 2], tooltip: [3] },
      renderItem: (_parameters, api) => {
        const start = api.coord([api.value(0), api.value(1)]);
        const end = api.coord([api.value(0), api.value(2)]);
        const size = api.size?.([1, 0]);
        const width = Math.min(36, (Array.isArray(size) ? size[0] : 24) * 0.58);
        return { type: "rect", shape: { x: start[0] - width / 2, y: Math.min(start[1], end[1]),
          width, height: Math.max(1, Math.abs(start[1] - end[1])) },
        style: { fill: Number(api.value(3)) >= 0 ? positive : negative } };
      },
    };
    return { ...cartesian, series: [series] };
  }

  const bars = type === "bar" || type === "histogram";
  return { ...cartesian, tooltip: { ...base.tooltip, trigger: "axis" },
    series: [{ type: bars ? "bar" : "line", data: values, colorBy: type === "bar" ? "data" : "series",
      barMaxWidth: type === "histogram" ? undefined : 44, barCategoryGap: type === "histogram" ? "5%" : undefined,
      showSymbol: true, areaStyle: type === "area" ? { opacity: 0.24 } : undefined }] };
}

export function DashboardChart({ type, labels, values, xValues, colors, ink, rule }: ChartProps) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = element.current;
    if (!node) return;
    let stopped = false;
    let chart: ReturnType<typeof init> | undefined;
    const observer = new ResizeObserver(() => chart?.resize());
    function draw() {
      if (stopped || !node) return;
      chart = init(node);
      chart.setOption(chartOptions({ type, labels, values, xValues, colors, ink, rule }));
      observer.observe(node);
    }
    if (type === "map") {
      void loadMap().then(draw).catch(() => {
        if (!stopped) node.textContent = "Geographic basemap unavailable.";
      });
    } else draw();
    return () => {
      stopped = true;
      observer.disconnect();
      chart?.dispose();
      node.textContent = "";
    };
  }, [type, labels, values, xValues, colors, ink, rule]);

  return <div ref={element} className="dashboard-chart" role="img" aria-label={type === "map" ? "Geographic coordinate map" : `${type} chart`} />;
}
