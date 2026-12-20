import { useI18n } from "@/app/i18n";
import { useLive } from "@/app/live";
import Icon from "@/components/Icon";
import { ROBOT_STATE_ICON } from "@/components/Status";

// Ust cubuktaki filo durum seridi: robot durumlarinin oransal cubugu + sayilar. Kontrol odasinda uzaktan
// okunur; normal durumlar gri tonlarda kalir, dikkat isteyen (hata, acil durdurma, baglanti yok) renklenir.
const ORDER = ["busy", "idle", "charging", "reserve", "error", "offline", "estop"] as const;
const COLOR: Record<string, string> = {
  busy: "var(--st-busy)", idle: "var(--st-idle)", charging: "var(--st-charging)", reserve: "var(--st-reserve)",
  error: "var(--err)", offline: "var(--st-offline)", estop: "var(--st-estop)",
};
const ALERT = new Set(["error", "offline", "estop"]);

export default function FleetStrip() {
  const { t } = useI18n();
  const { state } = useLive();
  const robots = state?.robots || [];
  if (!robots.length) return null;
  const counts: Record<string, number> = {};
  for (const r of robots) {
    const s = r.estop ? "estop" : ORDER.includes(r.state as (typeof ORDER)[number]) ? r.state : "offline";
    counts[s] = (counts[s] || 0) + 1;
  }
  const present = ORDER.filter((s) => counts[s]);
  const summary = present.map((s) => `${t(`state.${s}`)}: ${counts[s]}`).join(", ");
  return (
    <div className="flex min-w-[220px] max-w-[440px] flex-1 flex-col gap-1.5 max-md:hidden" role="img"
         aria-label={`${robots.length} robot. ${summary}`}>
      <div className="flex h-2.5 overflow-hidden rounded-[2px] bg-surface-3">
        {present.map((s) => (
          <span key={s} style={{ width: `${(counts[s] / robots.length) * 100}%`, background: COLOR[s] }}
                className="border-r border-surface last:border-r-0" />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3.5 gap-y-0.5 text-[0.82rem] leading-none">
        {present.map((s) => (
          <span key={s} className={ALERT.has(s) ? "inline-flex items-center gap-1 font-semibold" : "inline-flex items-center gap-1 text-muted-foreground"}
                style={ALERT.has(s) ? { color: COLOR[s] } : undefined}>
            <Icon name={ROBOT_STATE_ICON[s] || "dot"} size={13} />
            <b className="font-cond text-[0.95rem] font-semibold text-foreground">{counts[s]}</b>{t(`state.${s}`)}
          </span>
        ))}
      </div>
    </div>
  );
}
