// Menu ve rota yetkileri tek tabloda: Shell menuyu, router rotayi buna gore suzer.
import type { Module, Perm } from "@/app/auth";

export type NavGroup = "ops" | "stock" | "intel" | "admin";

export interface NavItem {
  path: string;
  icon: string;
  key: string;
  group: NavGroup;
  /** Bu izinlerden biri gerekir (yoksa herkes) */
  perm?: Perm[];
  /** Lisansta acik olmasi gereken modul */
  module?: Module;
}

export const NAV_GROUPS: NavGroup[] = ["ops", "stock", "intel", "admin"];

export const NAV: NavItem[] = [
  { path: "/overview", icon: "overview", key: "nav.overview", group: "ops" },
  { path: "/orders", icon: "orders", key: "nav.orders", group: "ops" },
  { path: "/alarms", icon: "alarm", key: "nav.alarms", group: "ops" },
  { path: "/robots", icon: "robot", key: "nav.robots", group: "ops" },
  { path: "/inventory", icon: "inventory", key: "nav.inventory", group: "stock" },
  { path: "/analytics", icon: "analytics", key: "nav.analytics", group: "intel", module: "analytics" },
  { path: "/insights", icon: "insights", key: "nav.insights", group: "intel", module: "insights" },
  { path: "/maintenance", icon: "wrench", key: "nav.maintenance", group: "intel", module: "maintenance" },
  { path: "/integration", icon: "integration", key: "nav.integration", group: "admin", perm: ["integration.manage"] },
  { path: "/users", icon: "users", key: "nav.users", group: "admin", perm: ["users.manage"] },
  { path: "/license", icon: "key", key: "nav.license", group: "admin", perm: ["license.manage"] },
  { path: "/audit", icon: "audit", key: "nav.audit", group: "admin", perm: ["audit.view"] },
];

export const allowed = (item: Pick<NavItem, "perm" | "module"> | undefined,
                        can: (...p: Perm[]) => boolean, hasModule: (m: Module) => boolean) =>
  !item || ((!item.perm || can(...item.perm)) && (!item.module || hasModule(item.module)));
