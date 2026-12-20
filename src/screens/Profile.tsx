import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { changePassword } from "@/api/generated/movera";
import { useAuth, type Perm, ROLE_PERMS } from "@/app/auth";
import { useI18n } from "@/app/i18n";
import { useTheme } from "@/app/theme";
import Icon from "@/components/Icon";
import { Kv, PageHead } from "@/components/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, Input } from "@/components/ui/form";
import { Segmented, SegmentedItem } from "@/components/ui/toggle";
import { useAction } from "@/components/useAction";
import { LicenseSummary } from "./License";

function PasswordForm({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const { run, busy } = useAction();
  const [old, setOld] = useState("");
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [tried, setTried] = useState(false);
  const short = pw.length < 10;
  const mismatch = pw !== again;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (short || mismatch || !old) return;
    run(() => changePassword({ old_password: old, new_password: pw }), t("profile.password_changed"))
      .then(() => { setOld(""); setPw(""); setAgain(""); setTried(false); onDone(); })
      .catch(() => {});
  };
  return (
    <form className="grid max-w-[420px] gap-3" onSubmit={submit} noValidate>
      <Field>{t("profile.old_password")}
        <Input type="password" autoComplete="current-password" value={old} onChange={(e) => setOld(e.target.value)} />
      </Field>
      <Field>{t("profile.new_password")}
        <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        {tried && short && <FieldError>{t("profile.password_short")}</FieldError>}
      </Field>
      <Field>{t("profile.repeat_password")}
        <Input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        {tried && !short && mismatch && <FieldError>{t("profile.password_mismatch")}</FieldError>}
      </Field>
      <div><Button type="submit" variant="primary" disabled={busy}><Icon name="lock" size={16} />{t("profile.password")}</Button></div>
    </form>
  );
}

export default function Profile() {
  const { t, lang, setLang } = useI18n();
  const { user, can, refresh } = useAuth();
  const [theme, setTheme] = useTheme();
  if (!user) return null;
  const perms = (user.permissions ?? ROLE_PERMS[user.role] ?? []) as Perm[];
  const adminLinks = [
    { to: "/users", icon: "users", key: "nav.users", perm: "users.manage" },
    { to: "/license", icon: "key", key: "nav.license", perm: "license.manage" },
    { to: "/audit", icon: "audit", key: "nav.audit", perm: "audit.view" },
  ].filter((l) => can(l.perm as Perm));
  return (
    <>
      <PageHead><h1>{t("profile.title")}</h1></PageHead>
      {user.must_change_password && (
        <div className="flex items-center gap-3 rounded-md border border-warn bg-[color-mix(in_srgb,var(--warn)_14%,var(--surface))] px-4 py-3"
             role="alert">
          <Icon name="warn" />{t("profile.must_change")}
        </div>
      )}
      <div className="grid grid-cols-2 items-start gap-4 max-lg:grid-cols-1">
        <Card>
          <CardHeader><CardTitle>{t("profile.account")}</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex items-center gap-3.5">
              <span className="grid size-14 place-items-center rounded-md bg-surface-3 font-mono text-xl font-bold uppercase text-primary"
                    aria-hidden="true">{(user.display_name || user.user).slice(0, 2)}</span>
              <div>
                <div className="text-lg font-semibold">{user.display_name || user.user}</div>
                <div className="font-mono text-[0.85rem] text-muted-foreground">@{user.user}</div>
              </div>
              <span className="flex-1" />
              <Badge tone="info"><Icon name="shield" size={14} />{t(`role.${user.role}`)}</Badge>
            </div>
            <div>
              <div className="mb-2 text-[0.8rem] font-semibold uppercase tracking-wider text-faint">{t("profile.permissions")}</div>
              <ul className="m-0 grid list-none gap-1.5 p-0">
                {perms.map((p) => (
                  <li key={p} className="flex items-center gap-2 text-[0.9rem]">
                    <Icon name="check" size={15} className="text-ok" />{t(`perm.${p}`)}
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("profile.password")}</CardTitle></CardHeader>
          <CardContent>
            {user.via === "key" ? <p className="m-0 text-muted-foreground">{t("profile.via_key")}</p>
              : <PasswordForm onDone={refresh} />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("profile.appearance")}</CardTitle></CardHeader>
          <CardContent>
            <Kv className="items-center">
              <dt>{t("user.theme")}</dt>
              <dd>
                <Segmented>
                  <SegmentedItem aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}><Icon name="moon" size={16} /> {t("user.dark")}</SegmentedItem>
                  <SegmentedItem aria-pressed={theme === "light"} onClick={() => setTheme("light")}><Icon name="sun" size={16} /> {t("user.light")}</SegmentedItem>
                </Segmented>
              </dd>
              <dt>{t("user.language")}</dt>
              <dd>
                <Segmented>
                  <SegmentedItem aria-pressed={lang === "tr"} onClick={() => setLang("tr")}>Türkçe</SegmentedItem>
                  <SegmentedItem aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</SegmentedItem>
                </Segmented>
              </dd>
            </Kv>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("license.title")}</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            <LicenseSummary />
            {adminLinks.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t pt-3">
                {adminLinks.map((l) => (
                  <Button key={l.to} asChild size="sm"><Link to={l.to}><Icon name={l.icon} size={16} />{t(l.key)}</Link></Button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
