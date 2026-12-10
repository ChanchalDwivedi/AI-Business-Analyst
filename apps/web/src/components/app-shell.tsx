"use client";

import { ChartNoAxesColumnIncreasing, FileText, Layers, LayoutGrid, Menu, Settings, Upload, UsersRound, Wrench, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { ServiceStatus } from "./service-status";
import { ThemeSwitcher } from "./theme-switcher";
import { LanguageSwitcher } from "./language-switcher";
import { useLocale } from "@/lib/locale";

const destinations = [
  { href: "/workspace", label: "workspace", Icon: Layers },
  { href: "/data-upload", label: "upload", Icon: Upload },
  { href: "/dashboard-library", label: "library", Icon: LayoutGrid },
  { href: "/reports", label: "reports", Icon: FileText },
  { href: "/analyst-tools", label: "analystTools", Icon: Wrench },
  { href: "/workspaces", label: "workspaces", Icon: UsersRound },
  { href: "/settings", label: "settings", Icon: Settings },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { t, locale } = useLocale();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuOpen = menuPath === pathname;

  function dismissMenu() {
    setMenuPath(null);
    menuButton.current?.focus();
  }

  return (
    <div className="app-shell" onKeyDown={(event) => {
      if (menuOpen && menuButton.current?.offsetWidth && event.key === "Escape" && !event.defaultPrevented) dismissMenu();
    }}>
      <a className="skip-link" href="#main-content">{t("skip")}</a>
      <Link className="brand" href="/workspace" aria-label="AI Business Analyst workspace" onNavigate={() => setMenuPath(null)}>
        <span className="brand-mark"><ChartNoAxesColumnIncreasing size={23} strokeWidth={2.6} aria-hidden="true" /></span>
        <span className="brand-label">AI Business<br className="brand-break" /> Analyst</span>
      </Link>
      <header className="topbar">
        <div className="topbar-tools">
          <ServiceStatus />
          <LanguageSwitcher />
          <ThemeSwitcher />
        </div>
        <button ref={menuButton} className="icon-button mobile-nav-toggle" type="button"
          aria-controls="main-navigation" aria-expanded={menuOpen}
          onClick={() => setMenuPath(menuOpen ? null : pathname)}>
          {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          <span>{locale === "hi" ? "मेनू" : "Menu"}</span>
        </button>
      </header>
      <nav id="main-navigation" className="navigation" data-open={menuOpen} aria-label={t("mainNavigation")}>
        {destinations.map(({ href, label, Icon }) => (
          <Link className="nav-link" key={href} href={href} title={t(label)} aria-current={pathname === href ? "page" : undefined}
            onNavigate={() => {
              if (menuOpen && pathname === href) dismissMenu();
              else setMenuPath(null);
            }}>
            <Icon size={21} strokeWidth={1.7} aria-hidden="true" />
            <span>{t(label)}</span>
          </Link>
        ))}
      </nav>
      <main id="main-content" className="main-content" tabIndex={-1}>{children}</main>
      <footer className="site-footer">
        <div className="site-footer-inner">
          <span className="site-footer-brand">AI Business Analyst</span>
          <nav className="site-footer-links" aria-label="Legal and security">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/account-security">Account security</Link>
            <Link href="/security">Security contact</Link>
          </nav>
          <span className="site-footer-note">Data analysis with evidence you can inspect.</span>
        </div>
      </footer>
    </div>
  );
}
