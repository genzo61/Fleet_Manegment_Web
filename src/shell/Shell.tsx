import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useAuth } from "@/app/auth";
import { useI18n } from "@/app/i18n";
import { useLive } from "@/app/live";
import { allowed, NAV, NAV_GROUPS } from "@/app/nav";
import { getPref, setPref } from "@/app/prefs";
import { useTheme } from "@/app/theme";
import Icon from "@/components/Icon";
import { Button } from "@/components/ui/button";
import { Segmented, SegmentedItem } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";
import Bands from "./Bands";
import { EstopButton } from "./Estop";
import FleetStrip from "./FleetStrip";

function ConnChip() {
  const { t } = useI18n();
  const { status, state, ageMs, stale } = useLive();
  let dot = "bg-ok";
  let text = t("conn.live");
  if (status !== "bagli") {
    dot = "bg-err";
    text = status === "baglaniyor" ? t("conn.connecting") : t("conn.down");
  } else if (!state) {
    dot = "bg-warn";
    text = t("conn.waiting");
  } else if (stale) {
    dot = "bg-err";
    text = t("conn.down");
  } else if ((ageMs ?? 0) > 1500) {
    dot = "bg-warn";
    text = t("conn.delayed", { s: ((ageMs ?? 0) / 1000).toFixed(1) });
  }
  return (
    <span className="inline-flex items-center gap-2 rounded-sm border bg-surface-2 px-2.5 py-1.5 text-[0.85rem]" role="status">
      <span className={cn("size-[9px] rounded-full", dot)} aria-hidden="true" />{text}
    </span>
  );
}

function UserMenu() {
  const { t, lang, setLang } = useI18n();
  const { user, logout } = useAuth();
  const [theme, setTheme] = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const name = user?.display_name || user?.user || "";
  return (
    <div className="relative" ref={ref}>
      <Button variant="ghost" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} className="gap-2.5 px-2">
        <span className="grid size-8 place-items-center rounded-sm bg-surface-3 font-cond text-[0.95rem] font-semibold uppercase"
              aria-hidden="true">{name.slice(0, 2)}</span>
        <span className="flex flex-col items-start leading-tight max-lg:hidden">
          <span className="text-[0.9rem] font-semibold">{name}</span>
          <span className="text-[0.75rem] text-muted-foreground">{t(`role.${user?.role}`)}</span>
        </span>
      </Button>
      {open && (
        <div className="absolute right-0 top-[calc(100%+6px)] z-30 flex min-w-[240px] flex-col rounded-md border bg-popover p-1.5 shadow-xl"
             role="menu">
          <Button asChild variant="ghost" className="justify-start" role="menuitem">
            <Link to="/profile" onClick={() => setOpen(false)}><Icon name="user" />{t("nav.profile")}</Link>
          </Button>
          <div className="my-1 border-t" />
          <div className="flex items-center gap-2 px-2 py-1.5">
            <span className="flex-1 text-muted-foreground">{t("user.theme")}</span>
            <Segmented>
              <SegmentedItem aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}><Icon name="moon" size={16} /> {t("user.dark")}</SegmentedItem>
              <SegmentedItem aria-pressed={theme === "light"} onClick={() => setTheme("light")}><Icon name="sun" size={16} /> {t("user.light")}</SegmentedItem>
            </Segmented>
          </div>
          <div className="flex items-center gap-2 px-2 py-1.5">
            <span className="flex-1 text-muted-foreground">{t("user.language")}</span>
            <Segmented>
              <SegmentedItem aria-pressed={lang === "tr"} onClick={() => setLang("tr")}>TR</SegmentedItem>
              <SegmentedItem aria-pressed={lang === "en"} onClick={() => setLang("en")}>EN</SegmentedItem>
            </Segmented>
          </div>
          <div className="my-1 border-t" />
          <Button variant="ghost" className="justify-start" role="menuitem" onClick={logout}><Icon name="logout" />{t("user.logout")}</Button>
        </div>
      )}
    </div>
  );
}

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  const { can, hasModule } = useAuth();
  const { state } = useLive();
  const openAlarms = (state?.alarms || []).filter((a) => a.resolved == null).length;
  const site = state?.scenario === "port" ? t("app.port") : t("app.factory");
  const items = NAV.filter((n) => allowed(n, can, hasModule));
  return (
    <nav className="row-span-3 flex min-h-0 flex-col border-r bg-surface max-lg:order-last max-lg:row-span-1 max-lg:border-r-0 max-lg:border-t"
         aria-label="Ana menü">
      <div className={cn("flex h-16 shrink-0 items-center gap-2.5 border-b px-3.5 max-lg:hidden", collapsed && "justify-center px-0")}>
        <span className="brand-mark size-7 shrink-0 rounded-[3px]" aria-hidden="true" />
        {!collapsed && (
          <span className="flex min-w-0 flex-col leading-none">
            <span className="font-cond text-[1.2rem] font-bold tracking-wide">MOVERA</span>
            <span className="truncate text-[0.75rem] text-muted-foreground">{site}</span>
          </span>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-3 max-lg:flex-row max-lg:gap-0 max-lg:overflow-x-auto max-lg:p-1">
        {NAV_GROUPS.map((g) => {
          const group = items.filter((n) => n.group === g);
          if (!group.length) return null;
          return (
            <div key={g} className="flex flex-col gap-0.5 max-lg:contents">
              {!collapsed && (
                <div className="px-2.5 pb-1 text-[0.75rem] font-medium text-faint max-lg:hidden">{t(`nav.group.${g}`)}</div>
              )}
              {group.map(({ path, icon, key }) => (
                <Link key={path} to={path} title={collapsed ? t(key) : undefined}
                      className={cn(
                        "relative flex min-h-[42px] items-center gap-3 rounded-sm px-2.5 text-[0.95rem] text-muted-foreground no-underline hover:bg-surface-2 hover:text-foreground",
                        "max-lg:min-w-[70px] max-lg:flex-1 max-lg:flex-col max-lg:justify-center max-lg:gap-0.5 max-lg:py-1.5 max-lg:text-[0.7rem]",
                        collapsed && "justify-center px-0",
                      )}
                      activeProps={{ className: "bg-surface-3 !text-foreground font-semibold before:absolute before:-left-2 before:inset-y-2 before:w-[3px] before:rounded-r before:bg-foreground max-lg:before:hidden", "aria-current": "page" }}
                      activeOptions={{ exact: false }}>
                  <Icon name={icon} size={20} />
                  <span className={cn("truncate", collapsed && "sr-only")}>{t(key)}</span>
                  {path === "/alarms" && openAlarms > 0 && (
                    <span className={cn("h-[20px] min-w-[20px] rounded-sm bg-err px-[5px] text-center text-[0.75rem] font-bold leading-[20px] text-white",
                                        collapsed ? "absolute right-1.5 top-1" : "ml-auto max-lg:absolute max-lg:right-2 max-lg:top-0.5 max-lg:ml-0")}
                          aria-label={`${openAlarms}`}>{openAlarms}</span>
                  )}
                </Link>
              ))}
            </div>
          );
        })}
      </div>
      <button type="button" onClick={onToggle} aria-label={collapsed ? "Menüyü genişlet" : "Menüyü daralt"}
              className="flex h-10 shrink-0 items-center justify-center gap-2 border-t text-[0.82rem] text-faint hover:bg-surface-2 hover:text-foreground max-lg:hidden">
        <Icon name={collapsed ? "expand" : "collapse"} size={18} />
      </button>
    </nav>
  );
}

export default function Shell({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  const { state, stale } = useLive();
  const [collapsed, setCollapsed] = useState(() => getPref("navCollapsed", false));
  const toggle = () => setCollapsed((c) => {
    setPref("navCollapsed", !c);
    return !c;
  });
  return (
    <div className={cn("grid h-full grid-rows-[auto_auto_1fr] max-lg:grid-cols-1 max-lg:grid-rows-[auto_auto_1fr_auto]",
                       collapsed ? "grid-cols-[var(--nav-w-collapsed)_1fr]" : "grid-cols-[var(--nav-w)_1fr]")}>
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <header className="flex min-h-16 flex-wrap items-center gap-x-5 gap-y-2 border-b bg-surface px-[18px] py-2">
        <div className="flex flex-col leading-tight">
          <span className="font-cond text-[1.15rem] font-semibold">{t("app.title")}</span>
          {state?.profile && <small className="text-[0.75rem] text-muted-foreground">{state.profile}</small>}
        </div>
        <ConnChip />
        <FleetStrip />
        {state?.mode && (
          <span className="rounded-sm border px-2.5 py-1 text-[0.82rem] text-muted-foreground max-lg:hidden">
            {t("mode.label")}: <b className="text-foreground">{t(`mode.${state.mode}`)}</b>
          </span>
        )}
        <span className="flex-1" />
        <UserMenu />
        <EstopButton />
      </header>
      <Bands />
      <main className="relative min-h-0 overflow-auto" id="main">
        {stale && <div className="stale-veil pointer-events-none absolute inset-0 z-[5] bg-[color-mix(in_srgb,var(--bg)_45%,transparent)] backdrop-grayscale-[0.8]" aria-hidden="true" />}
        <div className="mx-auto flex max-w-[1800px] flex-col gap-4 p-[18px] max-sm:p-3">{children}</div>
      </main>
    </div>
  );
}
