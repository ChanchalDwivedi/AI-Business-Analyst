"use client";

import { useEffect, useRef } from "react";
import { init, use as registerCharts, type EChartsCoreOption } from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

registerCharts([BarChart, LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

export function DashboardChart({ type, labels, values, colors, ink, rule }: {
  type: "line" | "bar";
  labels: string[];
  values: number[];
  colors: string[];
  ink: string;
  rule: string;
}) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = element.current;
    if (!node) return;
    const chart = init(node);
    const options: EChartsCoreOption = {
      animation: false,
      color: colors,
      grid: { left: 58, right: 16, top: 14, bottom: 35 },
      tooltip: { trigger: "axis", renderMode: "richText", confine: true },
      xAxis: { type: "category", data: labels, axisLabel: { color: ink, width: 94, overflow: "truncate" }, axisLine: { lineStyle: { color: rule } } },
      yAxis: { type: "value", axisLabel: { color: ink }, splitLine: { lineStyle: { color: rule } } },
      series: [{ type, data: values, colorBy: type === "bar" ? "data" : "series", barMaxWidth: 44, showSymbol: true }],
    };
    chart.setOption(options);
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(node);
    return () => {
      observer.disconnect();
      chart.dispose();
    };
  }, [type, labels, values, colors, ink, rule]);

  return <div ref={element} className="dashboard-chart" aria-hidden="true" />;
}
