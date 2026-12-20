import { useState } from "react";
import { setDispatch } from "@/api/generated/movera";
import { Link } from "@tanstack/react-router";
import { Can, useAuth } from "@/app/auth";
import { fmtTime, useI18n } from "@/app/i18n";
import { useLive } from "@/app/live";
import { ConfirmDialog } from "@/components/Dialog";
import Icon from "@/components/Icon";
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
      <StaleBand />
      <PausedBand />
      <AccountBand />
    </div>
  );
}
