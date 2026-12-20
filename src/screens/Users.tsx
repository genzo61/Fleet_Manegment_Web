import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { createUser, getListUsersQueryKey, listUsers, resetPassword, updateUser } from "@/api/generated/movera";
import type { User, UserCreate } from "@/api/generated/model";
import { type Role, ROLES, useAuth } from "@/app/auth";
import { ago, useI18n } from "@/app/i18n";
import { ConfirmDialog, DialogActions, Modal } from "@/components/Dialog";
import Icon from "@/components/Icon";
import { Grow, PageHead } from "@/components/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, Empty } from "@/components/ui/card";
import { Checkbox, Field, FieldError, Input, NativeSelect } from "@/components/ui/form";
import { Sub, Table, Td, Th } from "@/components/ui/table";
import { useAction } from "@/components/useAction";

/** Okunakli, karisik olmayan karakterlerle 14 haneli parola. */
export function generatePassword(len = 14) {
  const abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => abc[b % abc.length]).join("");
}

function PasswordInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const { t } = useI18n();
  return (
    <Field>{label}
      <span className="flex gap-2">
        <Input className="flex-1 font-mono" autoComplete="new-password" value={value} onChange={(e) => onChange(e.target.value)} />
        <Button type="button" onClick={() => onChange(generatePassword())}><Icon name="refresh" size={16} />{t("users.generate")}</Button>
      </span>
    </Field>
  );
}

function RoleSelect({ value, onChange, disabled, label }: { value: Role; onChange: (r: Role) => void; disabled?: boolean;
  label?: string }) {
  const { t } = useI18n();
  return (
    <NativeSelect value={value} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.value as Role)}>
      {ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}
    </NativeSelect>
  );
}

function AddUser({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { run, busy } = useAction();
  const [form, setForm] = useState<UserCreate>({
    username: "", role: "operator", password: generatePassword(), display_name: "", email: "", must_change_password: true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof UserCreate>(k: K, v: UserCreate[K]) => setForm((f) => ({ ...f, [k]: v }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { ...form, username: form.username.trim().toLowerCase() };
    // Uretilen Zod semasi (OpenAPI) ile istemci tarafi dogrulama
    const { CreateUserBody } = await import("@/api/generated/movera.zod");
    const check = CreateUserBody.safeParse(body);
    if (!check.success) {
      const errs: Record<string, string> = {};
      for (const i of check.error.issues) {
        const f = String(i.path[0]);
        errs[f] = f === "username" ? t("users.username_hint") : f === "password" ? t("profile.password_short") : i.message;
      }
      setErrors(errs);
      return;
    }
    setErrors({});
    run(() => createUser(body), t("users.created", { name: body.username })).then(onClose).catch(() => {});
  };
  return (
    <Modal title={t("users.add")} onClose={onClose} wide>
      <form className="grid grid-cols-2 gap-3 max-sm:grid-cols-1" onSubmit={submit} noValidate>
        <Field>{t("users.username")}
          <Input autoFocus autoComplete="off" value={form.username} onChange={(e) => set("username", e.target.value)} />
          {errors.username ? <FieldError>{errors.username}</FieldError> : <span className="text-[0.78rem] text-faint">{t("users.username_hint")}</span>}
        </Field>
        <Field>{t("users.display_name")}
          <Input value={form.display_name} onChange={(e) => set("display_name", e.target.value)} />
        </Field>
        <Field>{t("users.email")}
          <Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
          {errors.email && <FieldError>{errors.email}</FieldError>}
        </Field>
        <Field>{t("users.role")}
          <RoleSelect value={form.role as Role} onChange={(r) => set("role", r)} />
          <span className="text-[0.78rem] text-faint">{t(`users.role_desc.${form.role}`)}</span>
        </Field>
        <div className="col-span-full">
          <PasswordInput label={t("users.password")} value={form.password} onChange={(v) => set("password", v)} />
          {errors.password && <FieldError>{errors.password}</FieldError>}
        </div>
        <label className="col-span-full flex items-center gap-2.5 text-[0.9rem]">
          <Checkbox checked={!!form.must_change_password} onChange={(e) => set("must_change_password", e.target.checked)} />
          {t("users.must_change")}
        </label>
        <DialogActions className="col-span-full">
          <Button type="button" data-autofocus onClick={onClose}>{t("common.cancel")}</Button>
          <Button type="submit" variant="primary" disabled={busy}><Icon name="user_plus" size={16} />{t("users.add")}</Button>
        </DialogActions>
      </form>
    </Modal>
  );
}

function ResetPassword({ user, onClose }: { user: User; onClose: () => void }) {
  const { t } = useI18n();
  const { run, busy } = useAction();
  const [pw, setPw] = useState(generatePassword());
  const short = pw.length < 10;
  return (
    <Modal title={`${t("users.reset_password")}: ${user.username}`} onClose={onClose}>
      <PasswordInput label={t("profile.new_password")} value={pw} onChange={setPw} />
      {short && <FieldError>{t("profile.password_short")}</FieldError>}
      <DialogActions>
        <Button data-autofocus onClick={onClose}>{t("common.cancel")}</Button>
        <Button variant="primary" disabled={busy || short}
                onClick={() => run(() => resetPassword(user.id, { password: pw, must_change_password: true }),
                                   t("users.password_reset", { name: user.username })).then(onClose).catch(() => {})}>
          <Icon name="key" size={16} />{t("users.reset_password")}
        </Button>
      </DialogActions>
    </Modal>
  );
}

export default function Users() {
  const { t } = useI18n();
  const { user: me } = useAuth();
  const { run, busy } = useAction();
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState<User | null>(null);
  const [deactivating, setDeactivating] = useState<User | null>(null);
  const q = useQuery({ queryKey: getListUsersQueryKey(), queryFn: ({ signal }) => listUsers({ signal }) });
  const items = q.data?.items || [];
  const full = !!q.data && q.data.active_users >= q.data.max_users;
  const update = (u: User, body: Parameters<typeof updateUser>[1]) =>
    run(() => updateUser(u.id, body), t("users.updated", { name: u.username })).catch(() => {});
  return (
    <>
      <PageHead>
        <h1>{t("users.title")}</h1>
        {q.data && (
          <Badge tone={full ? "warn" : "muted"} title={full ? t("users.seats_full") : undefined}>
            <Icon name="users" size={14} />{t("users.seats", { used: q.data.active_users, max: q.data.max_users })}
          </Badge>
        )}
        <Grow />
        <Button variant="primary" disabled={full} title={full ? t("users.seats_full") : undefined} onClick={() => setAdding(true)}>
          <Icon name="user_plus" />{t("users.add")}
        </Button>
      </PageHead>
      <Card>
        <Table>
          <thead><tr><Th>{t("users.username")}</Th><Th>{t("users.role")}</Th><Th>{t("users.status")}</Th>
            <Th>{t("users.last_login")}</Th><Th /></tr></thead>
          <tbody>{items.map((u) => {
            const self = u.username === me?.user;
            return (
              <tr key={u.id} className={u.active ? undefined : "opacity-60"}>
                <Td>
                  <span className="font-semibold">{u.display_name || u.username}</span>
                  {self && <Badge tone="info" className="ml-2">{t("users.you")}</Badge>}
                  <Sub className="font-mono">@{u.username}{u.email ? ` · ${u.email}` : ""}</Sub>
                </Td>
                <Td>
                  <RoleSelect value={u.role as Role} disabled={self || busy} label={`${t("users.role")}: ${u.username}`}
                              onChange={(role) => update(u, { role })} />
                </Td>
                <Td>
                  <Badge tone={u.active ? "ok" : "muted"}>{u.active ? t("users.active") : t("users.inactive")}</Badge>
                  {u.must_change_password && <Icon name="key" size={15} className="ml-1.5 align-middle text-warn"
                                                    title={t("users.must_change")} />}
                </Td>
                <Td className="whitespace-nowrap text-muted-foreground">
                  {u.last_login_at ? ago(t, u.last_login_at * 1000) : t("users.never")}
                </Td>
                <Td className="whitespace-nowrap text-right">
                  <Button size="sm" variant="ghost" onClick={() => setResetting(u)}><Icon name="key" size={16} />{t("users.reset_password")}</Button>
                  {!self && (u.active
                    ? <Button size="sm" variant="ghost" onClick={() => setDeactivating(u)}><Icon name="lock" size={16} />{t("users.deactivate")}</Button>
                    : <Button size="sm" variant="ghost" disabled={busy || full} onClick={() => update(u, { active: true })}>
                        <Icon name="check" size={16} />{t("users.activate")}</Button>)}
                </Td>
              </tr>
            );
          })}</tbody>
        </Table>
        {q.isSuccess && !items.length && <Empty>{t("common.empty")}</Empty>}
        <p className="m-0 border-t px-3 py-2.5 text-[0.82rem] text-faint">{t("users.role_hint")}</p>
      </Card>
      {adding && <AddUser onClose={() => setAdding(false)} />}
      {resetting && <ResetPassword user={resetting} onClose={() => setResetting(null)} />}
      {deactivating && (
        <ConfirmDialog danger title={t("users.deactivate_title", { name: deactivating.username })} body={t("users.deactivate_body")}
                       confirmLabel={t("users.deactivate")} busy={busy} onCancel={() => setDeactivating(null)}
                       onConfirm={() => update(deactivating, { active: false }).finally(() => setDeactivating(null))} />
      )}
    </>
  );
}
