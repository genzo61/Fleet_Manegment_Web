import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { setUnauthorizedHandler } from "@/api/fetcher";
import {
  getGetLicenseQueryKey, getLicense, getMe, getGetMeQueryKey, login as apiLogin, logout as apiLogout,
} from "@/api/generated/movera";
import type { License } from "@/api/generated/model";

export type Role = "admin" | "operator" | "technician" | "erp" | "viewer";
export const ROLES: Role[] = ["admin", "operator", "technician", "erp", "viewer"];

/** Sunucudaki izinler (fleet/src/movera_fleet/auth.py PERMISSIONS). */
export type Perm =
  | "fleet.view" | "alarms.view" | "alarms.resolve" | "fleet.control" | "fleet.mode" | "orders.manage"
  | "inventory.manage" | "insights.manage" | "maintenance.manage" | "integration.manage" | "users.manage"
  | "license.manage" | "audit.view";

/** Yalniz sunucu `permissions` gondermezse (eski backend, testler) kullanilan yedek; asil kaynak sunucudur. */
export const ROLE_PERMS: Record<Role, Perm[]> = {
  admin: ["fleet.view", "alarms.view", "alarms.resolve", "fleet.control", "fleet.mode", "orders.manage",
          "inventory.manage", "insights.manage", "maintenance.manage", "integration.manage", "users.manage",
          "license.manage", "audit.view"],
  operator: ["fleet.view", "alarms.view", "alarms.resolve", "fleet.control", "orders.manage", "insights.manage"],
  technician: ["fleet.view", "alarms.view", "alarms.resolve", "maintenance.manage"],
  erp: ["fleet.view", "orders.manage", "inventory.manage"],
  viewer: ["fleet.view", "alarms.view"],
};

export type Module = "insights" | "maintenance" | "analytics" | "erp";

export interface User {
  user: string;
  role: Role;
  via?: string;
  permissions?: string[];
  display_name?: string;
  must_change_password?: boolean;
}

export const userCan = (user: User | null | undefined, ...perms: Perm[]) => {
  if (!user) return false;
  const have = user.permissions ?? ROLE_PERMS[user.role] ?? [];
  return perms.some((p) => have.includes(p));
};

interface Auth {
  /** undefined: kontrol ediliyor, null: giris yok */
  user: User | null | undefined;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Izinlerden en az biri varsa true */
  can: (...perms: Perm[]) => boolean;
  /** Lisans durumu (yuklenmediyse undefined) */
  license: License | undefined;
  /** Modul lisansta acik mi (lisans bilinmiyorsa acik sayilir) */
  hasModule: (m: Module) => boolean;
  /** Kullanici bilgisini sunucudan tazele (profil/parola degisince) */
  refresh: () => void;
}

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children, initialUser, initialLicense }: {
  children: ReactNode; initialUser?: User | null; initialLicense?: License;
}) {
  const qc = useQueryClient();
  const [override, setOverride] = useState<User | null | undefined>(initialUser);
  const me = useQuery({
    queryKey: getGetMeQueryKey(),
    queryFn: ({ signal }) => getMe({ signal }),
    enabled: initialUser === undefined && override === undefined,
    retry: false,
    staleTime: Infinity,
  });
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setOverride(null);
      qc.clear();
    });
    return () => setUnauthorizedHandler(null);
  }, [qc]);
  const user: User | null | undefined =
    override !== undefined ? override : me.isPending ? undefined : me.data ? (me.data as User) : null;
  const lic = useQuery({
    queryKey: getGetLicenseQueryKey(),
    queryFn: ({ signal }) => getLicense({ signal }),
    enabled: !!user && initialLicense === undefined,
    retry: false,
    staleTime: 5 * 60_000,
    initialData: initialLicense,
  });
  const login = useCallback(async (username: string, password: string) => {
    await apiLogin({ username, password });
    // ad, izinler ve "parolani degistir" bilgisi /auth/me'de
    const fresh = await getMe();
    qc.setQueryData(getGetMeQueryKey(), fresh);
    setOverride(fresh as User);
  }, [qc]);
  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } catch {
      /* yine de cik */
    }
    qc.clear();
    setOverride(null);
  }, [qc]);
  const refresh = useCallback(() => {
    getMe().then((u) => setOverride(u as User)).catch(() => {});
    qc.invalidateQueries({ queryKey: getGetLicenseQueryKey() });
  }, [qc]);
  const license = lic.data;
  const value = useMemo<Auth>(() => ({
    user, login, logout, refresh, license,
    can: (...p) => userCan(user, ...p),
    hasModule: (m) => !Array.isArray(license?.modules) || (license.modules as string[]).includes(m),
  }), [user, login, logout, refresh, license]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  return useContext(AuthContext) || {
    user: null, login: async () => {}, logout: async () => {}, refresh: () => {}, can: () => false,
    license: undefined, hasModule: () => true,
  };
}

// Yetkisiz kullaniciya aksiyonu hic gosterme
export function Can({ perm, children, fallback = null }: {
  perm: Perm | Perm[]; children: ReactNode; fallback?: ReactNode;
}) {
  const { can } = useAuth();
  return <>{can(...(Array.isArray(perm) ? perm : [perm])) ? children : fallback}</>;
}
