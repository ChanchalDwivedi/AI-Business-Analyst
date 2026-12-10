"use client";

import { useEffect, useRef, useState } from "react";
import { init, registerMap, use as registerCharts, type EChartsCoreOption } from "echarts/core";
import { BarChart, CustomChart, FunnelChart, LineChart, PieChart, ScatterChart, type CustomSeriesOption } from "echarts/charts";
import { GeoComponent, GridComponent, LegendComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

registerCharts([BarChart, CustomChart, FunnelChart, LineChart, PieChart, ScatterChart, GeoComponent, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);

type ChartType = "line" | "bar" | "pie" | "donut" | "area" | "scatter" | "funnel" | "waterfall" | "map" | "histogram";
type ChartProps = {
  type: ChartType;
  labels: string[];
  values: number[];
  xValues?: number[];
  colors: string[];
  ink: string;
  rule: string;
  xLabel?: string | null;
  yLabel?: string | null;
  legend?: boolean | null;
  chartTitle?: string;
  accessibleDescription?: string;
  onPoint?: (index: number) => void;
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

function geographicPoints(type: ChartType, labels: string[], values: number[], xValues?: number[]) {
  return values.flatMap((value, index) => {
    const x = xValues?.[index];
    if (x === undefined || !Number.isFinite(x) || !Number.isFinite(value)) return [];
    if (type === "map" && (Math.abs(x) > 180 || Math.abs(value) > 90)) return [];
    return [{ name: labels[index], value: [x, value], sourceIndex: index }];
  });
}

function chartOptions({ type, labels, values, xValues, colors, ink, rule, xLabel, yLabel, legend }: ChartProps): EChartsCoreOption {
  const seriesName = yLabel || (type === "map" ? "Locations" : "Values");
  const base = { animation: false, color: colors, tooltip: { trigger: "item", renderMode: "richText", confine: true },
    legend: { show: Boolean(legend), type: "scroll", textStyle: { color: ink }, selectedMode: false } };
  const named = values.map((value, index) => ({ name: labels[index], value }));
  if (type === "pie" || type === "donut") return {
    ...base,
    series: [{ type: "pie", center: ["50%", legend ? "57%" : "50%"], radius: type === "donut" ? ["40%", "68%"] : "68%", data: named,
      label: { color: ink, overflow: "truncate", width: 78 } }],
  };
  if (type === "funnel") return {
    ...base,
    series: [{ type: "funnel", sort: "none", name: seriesName, top: legend ? 36 : 14, bottom: 18, left: "12%", width: "76%", data: named,
      label: { show: false } }],
  };

  const points = type === "scatter" || type === "map" ? geographicPoints(type, labels, values, xValues) : [];
  if (type === "map") return {
    ...base,
    geo: { map: landMap, roam: true, scaleLimit: { min: 1, max: 10 }, top: legend ? 30 : 9, bottom: 9, left: "center", right: "auto",
      itemStyle: { areaColor: rule, borderColor: ink, borderWidth: 0.35 } },
    series: [{ name: seriesName, type: "scatter", coordinateSystem: "geo", symbolSize: 9, data: points }],
  };

  const axis = { axisLabel: { color: ink }, splitLine: { lineStyle: { color: rule } } };
  const cartesian = {
    ...base, grid: { left: yLabel ? 76 : 58, right: 16, top: legend ? 36 : 14, bottom: xLabel ? 56 : 35 },
    xAxis: { type: "category", name: xLabel, nameLocation: "middle", nameGap: 32, nameTextStyle: { color: ink }, data: labels, axisLabel: { color: ink, width: 76, overflow: "truncate" },
      axisLine: { lineStyle: { color: rule } } },
    yAxis: { type: "value", name: yLabel, nameLocation: "middle", nameGap: 52, nameTextStyle: { color: ink }, ...axis },
  };
  if (type === "scatter") return {
    ...cartesian, xAxis: { ...cartesian.xAxis, type: "value", data: undefined, ...axis },
    series: [{ name: seriesName, type: "scatter", data: points, symbolSize: 9 }],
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
      type: "custom", name: seriesName, data, dimensions: ["Category", "From", "To", "Change"],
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
    series: [{ name: seriesName, type: bars ? "bar" : "line", data: values, colorBy: type === "bar" ? "data" : "series",
      barMaxWidth: type === "histogram" ? undefined : 44, barCategoryGap: type === "histogram" ? "5%" : undefined,
      showSymbol: true, areaStyle: type === "area" ? { opacity: 0.24 } : undefined }] };
}

export function DashboardChart({
  type, labels, values, xValues, colors, ink, rule, onPoint, xLabel, yLabel, legend, chartTitle, accessibleDescription,
}: ChartProps) {
  const element = useRef<HTMLDivElement>(null);
  const pointHandler = useRef(onPoint);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<{ type: ChartType; attempt: number; ready: boolean }>();
  useEffect(() => {
    pointHandler.current = onPoint;
  }, [onPoint]);

  useEffect(() => {
    const node = element.current;
    if (!node) return;
    let stopped = false;
    let chart: ReturnType<typeof init> | undefined;
    const observer = new ResizeObserver(() => chart?.resize());
    function draw() {
      if (stopped || !node) return;
      chart = init(node);
      chart.setOption(chartOptions({ type, labels, values, xValues, colors, ink, rule, xLabel, yLabel, legend }));
      chart.on("click", (event) => {
        if (event.componentType !== "series" || !Number.isInteger(event.dataIndex)) return;
        const point = event.data;
        const index = point && typeof point === "object" && "sourceIndex" in point
          && typeof point.sourceIndex === "number" ? point.sourceIndex : event.dataIndex;
        if (index >= 0 && index < values.length) pointHandler.current?.(index);
      });
      observer.observe(node);
      setStatus({ type, attempt, ready: true });
    }
    const prepare = type === "map" ? loadMap() : Promise.resolve();
    void prepare.then(draw).catch(() => {
      if (stopped) return;
      observer.disconnect();
      chart?.dispose();
      chart = undefined;
      setStatus({ type, attempt, ready: false });
    });
    return () => {
      stopped = true;
      observer.disconnect();
      chart?.dispose();
      node.textContent = "";
    };
  }, [type, labels, values, xValues, colors, ink, rule, attempt, xLabel, yLabel, legend]);

  const current = status?.type === type && status.attempt === attempt ? status : undefined;
  return <>
    <div ref={element} className="dashboard-chart" role="img"
      aria-label={accessibleDescription ?? (chartTitle ? `${chartTitle}, ${type} chart` : type === "map" ? "Geographic coordinate map" : `${type} chart`)} />
    {!current && <p role="status">{type === "map" ? "Loading geographic map…" : "Loading chart…"}</p>}
    {current?.ready === false && <>
      <p role="alert">{type === "map" ? "The geographic map could not be displayed." : "The chart could not be displayed."}</p>
      <button type="button" className="dashboard-secondary" aria-label={`Retry ${chartTitle?.trim() || type} chart`}
        onClick={() => setAttempt((previous) => previous + 1)}>Retry chart</button>
    </>}
  </>;
}
