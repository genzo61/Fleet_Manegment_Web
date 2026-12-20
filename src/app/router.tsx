// TanStack Router (hash gecmisi: panel statik sunulur, eski #/orders/T12 baglantilari calismaya devam eder).
import {
  createHashHistory, createRootRoute, createRoute, createRouter, lazyRouteComponent, Navigate, Outlet, redirect,
  type RouterHistory,
} from "@tanstack/react-router";
import type { ComponentType } from "react";
import { useAuth } from "@/app/auth";
import { allowed, NAV, type NavItem } from "@/app/nav";
import Shell from "@/shell/Shell";
import Overview from "@/screens/Overview";

export const ROUTES = ["/overview", "/orders", "/alarms", "/robots", "/inventory", "/integration", "/analytics", "/insights",
  "/maintenance", "/users", "/license", "/audit", "/profile"] as const;

const rootRoute = createRootRoute({
  component: () => (
    <Shell>
      <Outlet />
    </Shell>
  ),
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/overview" });
  },
});
// Bilinmeyen yollar genel bakisa yonlenir
const fallbackRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "$",
  beforeLoad: () => {
    throw redirect({ to: "/overview" });
  },
});
const overviewRoute = createRoute({ getParentRoute: () => rootRoute, path: "/overview", component: Overview });
// Sik kullanilmayan ekranlar ayri parca olarak yuklenir (ilk acilis hizli)
const ordersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/orders",
  component: lazyRouteComponent(() => import("@/screens/Orders")),
});
const orderRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/orders/$id",
  component: lazyRouteComponent(() => import("@/screens/Orders"), "OrdersWithDetail"),
});
/** Yetkisi ya da lisans modulu olmayan kullanici adres cubuguyla da ekrana giremez: genel bakisa doner. */
export function guarded(rule: Pick<NavItem, "perm" | "module"> | undefined, Screen: ComponentType) {
  return function Guarded() {
    const { user, can, hasModule } = useAuth();
    if (user && !allowed(rule, can, hasModule)) return <Navigate to="/overview" replace />;
    return <Screen />;
  };
}

const lazyScreen = (path: (typeof ROUTES)[number], load: () => Promise<{ default: () => React.ReactNode }>) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path,
    component: guarded(NAV.find((n) => n.path === path), lazyRouteComponent(load)),
  });

export const routeTree = rootRoute.addChildren([
  indexRoute,
  overviewRoute,
  ordersRoute,
  orderRoute,
  lazyScreen("/alarms", () => import("@/screens/Alarms")),
  lazyScreen("/robots", () => import("@/screens/Robots")),
  lazyScreen("/inventory", () => import("@/screens/Inventory")),
  lazyScreen("/integration", () => import("@/screens/Integration")),
  lazyScreen("/analytics", () => import("@/screens/Analytics")),
  lazyScreen("/insights", () => import("@/screens/Insights")),
  lazyScreen("/maintenance", () => import("@/screens/Maintenance")),
  lazyScreen("/users", () => import("@/screens/Users")),
  lazyScreen("/license", () => import("@/screens/License")),
  lazyScreen("/audit", () => import("@/screens/Audit")),
  lazyScreen("/profile", () => import("@/screens/Profile")),
  fallbackRoute,
]);

export function makeRouter(history: RouterHistory = createHashHistory()) {
  return createRouter({ routeTree, history, defaultPreload: "intent" });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof makeRouter>;
  }
}
