"use client";

import { ChartNoAxesColumnIncreasing, FileText, Layers, LayoutGrid, Settings, Upload, UsersRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ServiceStatus } from "./service-status";
import { ThemeSwitcher } from "./theme-switcher";

const destinations = [
  { href: "/workspace", label: "Workspace", Icon: Layers },
  { href: "/data-upload", label: "Data upload", Icon: Upload },
  { href: "/dashboard-library", label: "Dashboard library", Icon: LayoutGrid },
  { href: "/reports", label: "Reports", Icon: FileText },
  { href: "/workspaces", label: "Workspaces", Icon: UsersRound },
  { href: "/settings", label: "Settings", Icon: Settings },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const active = destinations.find(({ href }) => href === pathname);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <Link className="brand" href="/workspace" aria-label="AI Business Analyst workspace">
        <span className="brand-mark"><ChartNoAxesColumnIncreasing size={23} strokeWidth={2.6} aria-hidden="true" /></span>
        <span className="brand-label">AI Business<br className="brand-break" /> Analyst</span>
      </Link>
      <nav className="navigation" aria-label="Main navigation">
        {destinations.map(({ href, label, Icon }) => (
          <Link className="nav-link" key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
            <Icon size={21} strokeWidth={1.7} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
      <header className="topbar">
        <span className="topbar-title">{active?.label}</span>
        <div className="topbar-tools">
          <ServiceStatus />
          <ThemeSwitcher />
        </div>
      </header>
      <main id="main-content" className="main-content" tabIndex={-1}>{children}</main>
    </div>
  );
}
