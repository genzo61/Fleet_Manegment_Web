import { useState } from "react";
import { authorizeRestart, setDispatch } from "@/api/generated/movera";
import { Link } from "@tanstack/react-router";
import { Can, useAuth } from "@/app/auth";
import { fmtTime, useI18n } from "@/app/i18n";
import { useLive } from "@/app/live";
import { canRestart, energyInsufficient, needsRestart } from "@/app/safety";
import { useGrants } from "@/app/useGrants";
import { ConfirmDialog } from "@/components/Dialog";
import Icon from "@/components/Icon";
import { robotLabel } from "@/components/Status";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/useAction";
import { EstopBand } from "./Estop";

const band = "flex flex-wrap items-center gap-3 px-[18px] py-2.5 font-semibold";

export function PausedBand() {
  const { t } = useI18n();
  const { state, stale } = useLive();
  const { run, busy } = useAction();
  const [ask, setAsk] = useState(false);
  if (!state || state.dispatch_enabled !== false) return null;
  const reason = state.dispatch_paused_reason === "restore" ? "paused.restore" : "paused.operator";
  return (
    <div className={`${band} border-b border-warn bg-[color-mix(in_srgb,var(--warn)_22%,var(--surface))]`} role="status">
      <Icon name="pause" size={22} />
      <span className="flex-1">{t(reason)}</span>
      <Can perm="fleet.control">
        <Button variant="warn" size="sm" disabled={stale} onClick={() => setAsk(true)}>
          <Icon name="play" size={16} />{t("paused.start")}
        </Button>
      </Can>
      {ask && (
        <ConfirmDialog title={t("paused.confirm_title")} body={t("paused.confirm_body")} busy={busy}
                       confirmLabel={t("paused.start")} onCancel={() => setAsk(false)}
                       onConfirm={() => run(() => setDispatch({ on: true }), t("common.done")).catch(() => {})
                         .finally(() => setAsk(false))} />
      )}
    </div>
  );
}

/** Acil durdurma kalkti, robotlar hareket izni bekliyor (kaldirmak hareketi baslatmaz). */
export function RestartBand() {
  const { t } = useI18n();
  const { state, stale } = useLive();
  const { run, busy } = useAction();
  const [ask, setAsk] = useState(false);
  const grants = useGrants();
  const waiting = (state?.robots || []).filter(needsRestart);
  if (!waiting.length) return null;
  const pending = waiting.filter((r) => grants.of(r) === "pending");
  const unconfirmed = waiting.filter((r) => grants.of(r) === "unconfirmed");
  const ready = waiting.filter((r) => canRestart(r, stale) && grants.of(r) !== "pending");
  const offline = waiting.filter((r) => r.state === "offline");
  const names = (rs: typeof waiting) => rs.map((r) => robotLabel(r.name)).join(", ");
  return (
    <div className={`${band} border-b border-warn bg-[color-mix(in_srgb,var(--warn)_22%,var(--surface))]`} role="alert">
      <Icon name="pause" size={22} />
      <span className="flex-1">
        {t("restart.band", { robots: names(waiting) })}
        {offline.length > 0 && <small className="block font-medium">{t("restart.offline_some", { robots: names(offline) })}</small>}
        {pending.length > 0 && <small className="block font-medium">{t("restart.pending_some", { robots: names(pending) })}</small>}
        {unconfirmed.length > 0 && <small className="block font-medium">{t("restart.unconfirmed_some", { robots: names(unconfirmed) })}</small>}
      </span>
      <Can perm="fleet.control">
        <Button variant="warn" size="sm" disabled={!ready.length} onClick={() => setAsk(true)}
                title={!ready.length ? t("restart.none") : undefined}>
          <Icon name="play" size={16} />{t("restart.button")}
        </Button>
      </Can>
      {ask && (
        <ConfirmDialog title={t("restart.title_all", { robots: names(ready) })} body={t("restart.body")} busy={busy}
                       confirmLabel={t("restart.ok")} onCancel={() => setAsk(false)}
                       onConfirm={() => run(() => authorizeRestart({ robot: "all" }),
                                            (res) => res.authorized.length ? t("restart.done", { robots: res.authorized.map(robotLabel).join(", ") })
                                              : t("restart.none"))
                         .then((res) => grants.mark(res.authorized)).catch(() => {}).finally(() => setAsk(false))} />
      )}
    </div>
  );
}

/** Pil hedefe yetmiyor: robot (yukluyse yukuyle) guvenli durusta, operator gerekli. */
export function EnergyBand() {
  const { t } = useI18n();
  const { state } = useLive();
  const robots = (state?.robots || []).filter(energyInsufficient);
  if (!robots.length) return null;
  return (
    <div className={`${band} border-b border-err bg-[color-mix(in_srgb,var(--err)_18%,var(--surface))]`} role="alert">
      <Icon name="err" size={22} />
      <span className="flex-1">{t("energy.band", { robots: robots.map((r) => robotLabel(r.name)).join(", ") })}</span>
      <Button asChild size="sm"><Link to="/alarms">{t("energy.alarms")}</Link></Button>
    </div>
  );
}

export function StaleBand() {
  const { t, lang } = useI18n();
  const { stale, lastUpdate } = useLive();
  if (!stale) return null;
  return (
    <div className={`${band} border-b border-border-strong bg-[color-mix(in_srgb,var(--text-faint)_25%,var(--surface))]`} role="alert">
      <Icon name="clock" size={22} />
      <span>{t("stale.band", { time: lastUpdate ? fmtTime(lastUpdate, lang) : t("stale.never") })}</span>
    </div>
  );
}

/** Lisans demo / tolerans / bitti / gecersiz uyarisi ve "parolani degistir" hatirlatmasi. */
export function AccountBand() {
  const { t } = useI18n();
  const { license, user, can } = useAuth();
  if (user?.must_change_password) {
    return (
      <div className={`${band} border-b border-warn bg-[color-mix(in_srgb,var(--warn)_18%,var(--surface))]`} role="status">
        <Icon name="key" size={20} /><span className="flex-1">{t("profile.must_change")}</span>
        <Button asChild variant="warn" size="sm"><Link to="/profile">{t("profile.password")}</Link></Button>
      </div>
    );
  }
  if (!license || license.status === "valid") return null;
  const severe = license.status === "expired" || license.status === "invalid";
  const text = license.status === "demo" ? t("license.band.demo", { users: license.max_users })
    : license.status === "grace" ? t("license.band.grace", { days: 14 + (license.days_left ?? 0) })
    : license.status === "expired" ? t("license.band.expired")
    : t("license.band.invalid", { msg: license.message });
  const tone = severe ? "border-err bg-[color-mix(in_srgb,var(--err)_18%,var(--surface))]"
    : license.status === "demo" ? "border-border bg-surface-2 font-medium text-muted-foreground"
    : "border-warn bg-[color-mix(in_srgb,var(--warn)_18%,var(--surface))]";
  return (
    <div className={`${band} border-b ${tone}`} role="status">
      <Icon name={severe ? "lock" : "key"} size={18} /><span className="flex-1">{text}</span>
      {can("license.manage") && (
        <Button asChild size="sm"><Link to="/license">{t("license.manage")}</Link></Button>
      )}
    </div>
  );
}

export default function Bands() {
  return (
    <div className="flex flex-col">
      <EstopBand />
      <RestartBand />
      <EnergyBand />
      <StaleBand />
      <PausedBand />
      <AccountBand />
    </div>
  );
}
