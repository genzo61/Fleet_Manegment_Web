import type { StateRobot } from "@/api/live";
import { useT } from "@/app/i18n";
import { useLive } from "@/app/live";
import { CHARGE_STEPS, chargeView, energyInsufficient, needsRestart } from "@/app/safety";
import { cn } from "@/lib/utils";
import Icon from "./Icon";
import { Badge } from "./ui/badge";

const wrap = "whitespace-normal";

/** Operator uyarilari: hareket izni bekliyor, kritik pil kilidi, enerji yetersiz. */
export function SafetyBadges({ r, grant }: { r: StateRobot; grant?: "pending" | "unconfirmed" | null }) {
  const t = useT();
  const items = [
    needsRestart(r) && (grant === "pending"
      ? <Badge key="restart" tone="info" className={wrap}><Icon name="clock" size={14} />{t("restart.pending")}</Badge>
      : grant === "unconfirmed"
        ? <Badge key="restart" tone="err" className={wrap}><Icon name="err" size={14} />{t("restart.unconfirmed")}</Badge>
        : <Badge key="restart" tone="warn" className={wrap}><Icon name="pause" size={14} />{t("safety.restart_required")}</Badge>),
    energyInsufficient(r) && <Badge key="energy" tone="err" className={wrap}><Icon name="err" size={14} />{t("safety.energy")}</Badge>,
    r.charge_lock && !energyInsufficient(r) && (
      <Badge key="lock" tone="warn" className={wrap}><Icon name="bolt" size={14} />{t("safety.charge_lock")}</Badge>
    ),
  ].filter(Boolean);
  if (!items.length) return null;
  return <div className="flex flex-wrap gap-1.5" role="status" aria-label={t("safety.title")}>{items}</div>;
}

/** Sarj adimlari: istasyona ulasti -> hizalandi -> temas -> sarj oluyor; hata ayri gosterilir. */
export function ChargeSteps({ r }: { r: StateRobot }) {
  const t = useT();
  const { state } = useLive();
  const v = chargeView(r, state);
  if (!v) return null;
  const any = CHARGE_STEPS.some((s) => v.steps[s]);   // istasyondan uzakta yalniz hata gosterilir
  return (
    <div className="flex flex-col gap-1.5 text-[0.82rem]">
      {any && <ol className="m-0 flex list-none flex-wrap items-center gap-x-2.5 gap-y-1 p-0" aria-label={t("charge.title")}>
        {CHARGE_STEPS.map((s) => (
          <li key={s} data-step={s} data-done={v.steps[s] || undefined}
              className={cn("inline-flex items-center gap-1", v.steps[s] ? "text-foreground" : "text-faint")}>
            <Icon name={v.steps[s] ? "check" : "dot"} size={14} />{t(`charge.${s}`)}
          </li>
        ))}
        {v.estimated && <li><Badge tone="muted" title={t("charge.estimated_hint")}>{t("charge.estimated")}</Badge></li>}
      </ol>}
      {v.fault && (
        <Badge tone="err" className={cn(wrap, "self-start")}><Icon name="err" size={14} />{t("charge.fault", { msg: faultText(t, v.fault) })}</Badge>
      )}
    </div>
  );
}

export function faultText(t: (k: string) => string, code: string) {
  const key = `fail.${code}`;
  const s = t(key);
  return s === key ? code : s;
}
