import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { listAudit } from "@/api/generated/movera";
import { fmtDateTime, useI18n } from "@/app/i18n";
import Icon from "@/components/Icon";
import { Grow, PageHead } from "@/components/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, Empty } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/form";
import { Sub, Table, Td, Th } from "@/components/ui/table";

const ACTIONS = [
  "auth.login", "auth.login_failed", "auth.password_change", "user.create", "user.update", "user.password_reset",
  "license.install", "estop", "fleet.dispatch", "fleet.mode", "fleet.auto", "order.create", "order.cancel",
  "pallet.relocate", "alarm.resolve", "robot.goto", "outbox.retry", "insights.retrain", "maintenance.work_order",
  "maintenance.complete",
];
const ALERT = new Set(["auth.login_failed", "estop", "fleet.mode", "user.password_reset", "license.install"]);
const PAGE = 100;

function detailText(d: Record<string, unknown>) {
  const parts = Object.entries(d).filter(([k]) => k !== "status")
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.map(String).join(" → ") : typeof v === "object" ? JSON.stringify(v) : String(v)}`);
  return parts.join(" · ") || "—";
}

export default function Audit() {
  const { t, lang } = useI18n();
  const [action, setAction] = useState("");
  const q = useInfiniteQuery({
    queryKey: ["audit", action],
    queryFn: ({ pageParam, signal }) =>
      listAudit({ limit: PAGE, ...(pageParam ? { before: pageParam } : {}), ...(action ? { action } : {}) }, { signal }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next ?? undefined,
  });
  const items = q.data?.pages.flatMap((p) => p.items) || [];
  const label = (a: string) => {
    const key = `audit.a.${a}`;
    const tr = t(key);
    return tr === key ? a : tr;
  };
  return (
    <>
      <PageHead>
        <h1>{t("audit.title")}</h1><Grow />
        <NativeSelect value={action} onChange={(e) => setAction(e.target.value)} aria-label={t("audit.action")}>
          <option value="">{t("audit.all")}</option>
          {ACTIONS.map((a) => <option key={a} value={a}>{label(a)}</option>)}
        </NativeSelect>
        <Button size="sm" onClick={() => void q.refetch()}><Icon name="refresh" size={16} />{t("common.refresh")}</Button>
      </PageHead>
      <Card>
        <Table>
          <thead><tr><Th>{t("audit.time")}</Th><Th>{t("audit.actor")}</Th><Th>{t("audit.action")}</Th>
            <Th>{t("audit.target")}</Th><Th>{t("audit.detail")}</Th><Th>{t("audit.ip")}</Th></tr></thead>
          <tbody>{items.map((e) => (
            <tr key={e.id}>
              <Td className="num whitespace-nowrap">{fmtDateTime(e.at * 1000, lang)}</Td>
              <Td>{e.actor}{e.role && <Sub>{t(`role.${e.role}`)}</Sub>}</Td>
              <Td><Badge tone={ALERT.has(e.action) ? "warn" : "muted"}>{label(e.action)}</Badge></Td>
              <Td className="font-mono text-[0.85rem]">{e.target || "—"}</Td>
              <Td className="max-w-[420px] text-[0.85rem] text-muted-foreground [overflow-wrap:anywhere]">{detailText(e.detail)}</Td>
              <Td className="font-mono text-[0.82rem] text-faint">{e.ip || "—"}</Td>
            </tr>
          ))}</tbody>
        </Table>
        {q.isSuccess && !items.length && <Empty>{t("common.empty")}</Empty>}
        {q.hasNextPage && (
          <div className="border-t p-2.5 text-center">
            <Button size="sm" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>{t("common.more")}</Button>
          </div>
        )}
      </Card>
    </>
  );
}
