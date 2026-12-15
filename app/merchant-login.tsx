"use client";
import React, { useState } from "react";
import { Eye, EyeOff, KeyRound, Store, LockKeyhole } from "lucide-react";
import { type T } from "./model";
import { api, errorText } from "./ui";

function SecretField({
  title,
  value,
  edit,
  fresh,
  t,
}: {
  title: string;
  value: string;
  edit: (val: string) => void;
  fresh?: boolean;
  t: T;
}) {
  const [visible, reveal] = useState(false);
  const label = visible
    ? t("Nascondi password", "隐藏密码", "Hide password")
    : t("Mostra password", "显示密码", "Show password");
  return (
    <label>
      {title}
      <div className="secretField">
        <input
          required
          type={visible ? "text" : "password"}
          autoComplete={fresh ? "new-password" : "current-password"}
          value={value}
          minLength={fresh ? 12 : 1}
          maxLength={128}
          onChange={(e) => edit(e.target.value)}
        />
        <button
          type="button"
          aria-label={label}
          aria-pressed={visible}
          onClick={() => reveal(!visible)}
        >
          {visible ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </div>
    </label>
  );
}
type Props = {
  t: T;
  complete: (registered: boolean) => Promise<void>;
  current?: string;
};
export function MerchantLogin({ t, complete, current }: Props) {
  const [stage, mode] = useState<
    "login" | "register" | "firstPassword" | "changePassword"
  >(current ? "changePassword" : "login");
  const [email, identify] = useState(current || ""),
    [password, key] = useState(""),
    [nextPassword, setNew] = useState(""),
    [repeat, verify] = useState(""),
    [error, err] = useState(""),
    [busy, wait] = useState(false);
  const [name, title] = useState(""),
    [person, employee] = useState("");
  const first = stage === "firstPassword",
    register = stage === "register",
    changing = first || stage === "changePassword";
  const loginText = t("Accedi", "登录", "Sign in"),
    registerText = t("Registra salone", "注册新店", "Register salon"),
    setText = t("Imposta nuova password", "设置新密码", "Set a new password");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    err("");
    if (
      (register || changing) &&
      repeat !== (register ? password : nextPassword)
    ) {
      err(
        t(
          "Le password non coincidono.",
          "两次输入的密码不一致。",
          "Passwords do not match.",
        ),
      );
      return;
    }
    wait(true);
    try {
      const result = await api(stage, {
        email: email.trim(),
        password,
        ...(register ? { person, name } : {}),
        ...(changing ? { nextPassword } : {}),
      });
      if (result.mustChange) {
        mode("firstPassword");
        return;
      }
      key("");
      verify("");
      setNew("");
      await complete(register);
    } catch (e) {
      err(errorText(e, t));
    } finally {
      wait(false);
    }
  };
  function reset(step: "register" | "login") {
    mode(step);
    err("");
    key("");
    setNew("");
    verify("");
  }
  const control = (
    <form onSubmit={submit} className="stack">
      {first && (
        <div className="notice">
          {t(
            "Primo accesso. Scegli una nuova password per gestire Qing Nail. Quella iniziale non sarà più valida.",
            "首次登录，请设置自己的新密码后进入 Qing Nail 后台。原初始密码将随即失效。",
            "Set a new password to manage Qing Nail. Your initial password will stop working.",
          )}
        </div>
      )}
      {register && (
        <>
          <label>
            {t("Nome del salone", "店名", "Salon name")}
            <input
              autoComplete="organization"
              value={name}
              onChange={(e) => title(e.target.value)}
              minLength={2}
              maxLength={60}
              required
            />
          </label>
          <label>
            {t("Primo membro del team", "首位员工姓名", "First professional")}
            <input
              value={person}
              onChange={(e) => employee(e.target.value)}
              maxLength={50}
              required
            />
          </label>
        </>
      )}
      <label>
        {t("Email di accesso", "登录邮箱", "Sign-in email")}
        <input
          type="email"
          autoComplete="username"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          readOnly={changing}
          value={email}
          onChange={(e) => identify(e.target.value)}
          maxLength={254}
        />
      </label>
      {!first && (
        <SecretField
          t={t}
          title={
            current
              ? t("Password attuale", "当前密码", "Current password")
              : t("Password", "密码", "Password")
          }
          value={password}
          edit={key}
          fresh={register}
        />
      )}
      {changing && (
        <SecretField
          t={t}
          title={t("Nuova password", "新密码", "New password")}
          value={nextPassword}
          edit={setNew}
          fresh
        />
      )}
      {(register || changing) && (
        <>
          <SecretField
            t={t}
            title={t("Conferma password", "确认密码", "Confirm password")}
            value={repeat}
            edit={verify}
            fresh
          />
          <p className="small">
            {t(
              "Usa almeno 12 caratteri.",
              "请使用至少 12 个字符。",
              "Use at least 12 characters.",
            )}{" "}
            {current &&
              t(
                "Gli altri dispositivi verranno disconnessi.",
                "其他设备会自动退出登录。",
                "Other devices will be signed out.",
              )}
          </p>
        </>
      )}
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      <button type="submit" className="primary full" disabled={busy}>
        {busy
          ? "…"
          : first
            ? t("Salva e accedi", "保存并登录", "Save and sign in")
            : current
              ? t("Salva password", "保存密码", "Save password")
              : register
                ? registerText
                : loginText}
      </button>
      {!current && (
        <button
          type="button"
          disabled={busy}
          className="link"
          onClick={() => reset(register || first ? "login" : "register")}
        >
          {register || first
            ? t("Torna all’accesso", "返回登录", "Back to sign in")
            : t(
                "Nuovo salone? Registrati",
                "新商家注册",
                "Register a new salon",
              )}
        </button>
      )}
    </form>
  );
  if (current) return control;
  return (
    <div className="box login stack">
      <div className="between">
        <span className="avatar">
          {first ? (
            <KeyRound size={23} />
          ) : register ? (
            <Store size={23} />
          ) : (
            <LockKeyhole size={21} />
          )}
        </span>
        <a className="link" href="/">
          {t("Torna al sito", "返回网站", "Back to site")}
        </a>
      </div>
      <h2>
        {first
          ? setText
          : register
            ? registerText
            : t("Accesso commercianti", "商家登录", "Merchant sign in")}
      </h2>
      {control}
    </div>
  );
}
