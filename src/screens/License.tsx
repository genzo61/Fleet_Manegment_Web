import { useState } from "react";
import { uploadLicense } from "@/api/generated/movera";
import type { License as LicenseInfo } from "@/api/generated/model";
import { Can, useAuth } from "@/app/auth";
import { useI18n } from "@/app/i18n";
import { useLive } from "@/app/live";
import Icon from "@/components/Icon";
import { Kv, PageHead } from "@/components/Page";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, Empty } from "@/components/ui/card";
import { Textarea } from "@/components/ui/form";
import { useAction } from "@/components/useAction";

const MODULES = ["insights", "maintenance", "analytics", "erp"] as const;

export const licenseTone = (s?: LicenseInfo["status"]): BadgeTone =>
  s === "valid" ? "ok" : s === "grace" || s === "demo" ? "warn" : s ? "err" : "muted";

export function LicenseStatus({ license }: { license?: LicenseInfo }) {
  const { t } = useI18n();
  if (!license) return <Badge>…</Badge>;
  return (
    <Badge tone={licenseTone(license.status)}>
      <Icon name={license.status === "valid" ? "shield" : "warn"} size={14} />{t(`license.status.${license.status}`)}
    </Badge>
  );
}

/** Profil ve lisans ekraninda ortak ozet. */
export function LicenseSummary() {
  const { t } = useI18n();
  const { license } = useAuth();
  const { state } = useLive();
  if (!license) return <Empty>{t("common.loading")}</Empty>;
  const robots = state?.robots?.length ?? 0;
  const days = license.days_left;
  return (
    <>
      <Kv>
        <dt>{t("license.status")}</dt><dd><LicenseStatus license={license} /></dd>
        {license.customer && <><dt>{t("license.customer")}</dt><dd>{license.customer}</dd></>}
        {license.site && <><dt>{t("license.site")}</dt><dd>{license.site}</dd></>}
        {license.expires && (
          <>
            <dt>{t("license.expires")}</dt>
            <dd className="num">
              {license.expires}
              {days != null && (
                <span className={days < 30 ? "ml-2 text-warn" : "ml-2 text-faint"}>
                  ({days >= 0 ? t("license.days_left", { n: days }) : t("license.days_over", { n: -days })})
                </span>
              )}
            </dd>
          </>
        )}
        <dt>{t("license.max_users")}</dt><dd className="num">{license.max_users}</dd>
        <dt>{t("license.max_robots")}</dt><dd className="num">{license.max_robots}</dd>
        <dt>{t("license.modules")}</dt>
        <dd className="flex flex-wrap gap-1.5">
          {MODULES.map((m) => {
            const on = (license.modules as string[]).includes(m);
            return (
              <Badge key={m} tone={on ? "ok" : "muted"}>
                <Icon name={on ? "check" : "x"} size={13} />{t(`license.module.${m}`)}
              </Badge>
            );
          })}
        </dd>
      </Kv>
      {license.message && <p className="m-0 text-[0.88rem] text-muted-foreground">{license.message}</p>}
      {robots > license.max_robots && (
        <p className="m-0 flex items-center gap-2 text-[0.88rem] text-warn" role="status">
          <Icon name="warn" size={16} />{t("license.robots_over", { n: robots, max: license.max_robots })}
        </p>
      )}
    </>
  );
}

function Upload() {
  const { t } = useI18n();
  const { refresh } = useAuth();
  const { run, busy } = useAction();
  const [text, setText] = useState("");
  const submit = () =>
    run(() => uploadLicense({ text: text.trim() }), t("license.installed"))
      .then(() => { setText(""); refresh(); })
      .catch(() => {});
  return (
    <Card>
      <CardHeader><CardTitle>{t("license.upload")}</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-[0.86rem] text-muted-foreground">
          {t("license.upload_hint")}
          <Textarea className="min-h-28 font-mono text-[0.8rem] [overflow-wrap:anywhere]" spellCheck={false}
                    value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div>
          <Button variant="primary" disabled={busy || text.trim().length < 10} onClick={submit}>
            <Icon name="key" size={16} />{t("license.upload")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function License() {
  const { t } = useI18n();
  const { license } = useAuth();
  return (
    <>
      <PageHead><h1>{t("license.title")}</h1>{license?.license_id && <span className="font-mono text-faint">{license.license_id}</span>}</PageHead>
      <div className="grid grid-cols-2 items-start gap-4 max-lg:grid-cols-1">
        <Card>
          <CardHeader><CardTitle>{t("license.status")}</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3"><LicenseSummary /></CardContent>
        </Card>
        <Can perm="license.manage"><Upload /></Can>
      </div>
    </>
  );
}
