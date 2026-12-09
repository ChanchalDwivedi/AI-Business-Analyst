"use client";

import Image from "next/image";
import type { DashboardTheme } from "@ai-business-analyst/shared";
import { Check } from "lucide-react";
import { dashboardThemes } from "@/lib/dashboards";

export function DashboardThemePicker({ value, onChange, hideLegend = false }: {
  value: DashboardTheme;
  onChange: (theme: DashboardTheme) => void;
  hideLegend?: boolean;
}) {
  return (
    <fieldset className="dashboard-theme-picker">
      <legend className={hideLegend ? "sr-only" : undefined}>Dashboard themes</legend>
      <div className="dashboard-theme-grid">
        {(Object.keys(dashboardThemes) as DashboardTheme[]).map((id) => {
          const theme = dashboardThemes[id];
          return (
            <label className="dashboard-theme-choice" key={id}>
              <input className="sr-only" name="dashboard-theme" type="radio" checked={value === id}
                onChange={() => onChange(id)} />
              <span className="dashboard-theme-card">
                <span className="dashboard-theme-image">
                  <Image src={`/dashboard-themes/${id}.png`} fill loading={id === "minimal" ? "eager" : "lazy"}
                    sizes="(max-width: 700px) 45vw, 24vw" alt="" />
                  {value === id && <span className="dashboard-theme-check"><Check aria-hidden="true" size={16} /></span>}
                </span>
                <span className="dashboard-theme-name">{theme.name}</span>
                <span className="dashboard-theme-description">{theme.description}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
