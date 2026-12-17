"use client";
import React, { useState } from "react";
import { Eye, EyeOff, KeyRound, Store, LockKeyhole } from "lucide-react";
import { type T, type Lang } from "./model";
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
  l: Lang;
  mail?: boolean;
  token?: string;
};
export function MerchantLogin({ t, l, complete, current, mail, token }: Props) {
  const [stage, mode] = useState<
    | "login"
    | "register"
    | "firstPassword"
    | "changePassword"
    | "merchantRecover"
    | "merchantFinish"
  >(token ? "merchantFinish" : current ? "changePassword" : "login");
  const [backup, showBackup] = useState("");
  const [code, enter] = useState("");
  const [sent, notify] = useState(false);
  const [copied, mark] = useState(false);
  const request = stage === "merchantRecover",
    recovering = stage === "merchantFinish";
  const forgot = t("Password dimenticata?", "忘记密码？", "Forgot password?");
  const useCode = t(
    "Usa codice di recupero",
    "使用恢复码",
    "Use a recovery code",
  );
  const useMail = t(
    "Ricevi un link via email",
    "通过邮箱找回",
    "Email a reset link",
  );
  const back = t("Torna all’accesso", "返回登录", "Back to sign in");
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
    changing = recovering || first || stage === "changePassword";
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
      if (request) {
        await api(stage, { email: email.trim(), lang: l });
        notify(true);
        return;
      }
      const result = recovering
        ? await api(stage, {
            ...(token ? { token } : { email: email.trim(), code }),
            password: nextPassword,
          })
        : await api(stage, {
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
      enter("");
      if (result.recoveryCode) showBackup(result.recoveryCode);
      else await complete(register);
    } catch (e) {
      err(
        recovering && !token && e instanceof Error && e.message === "link"
          ? t(
              "Email o codice non valido. Usa il codice più recente.",
              "邮箱或恢复码无效，请用最新的恢复码。",
              "Invalid email or recovery code. Use your latest code.",
            )
          : errorText(e, t),
      );
    } finally {
      wait(false);
    }
  };
  function reset(
    step: "register" | "login" | "merchantRecover" | "merchantFinish",
  ) {
    enter("");
    notify(false);
    showBackup("");
    mark(false);
    mode(step);
    err("");
    key("");
    setNew("");
    verify("");
  }
  if (backup) {
    return (
      <section
        className={current ? "stack" : "box login stack"}
        aria-live="polite"
      >
        <h2>
          {t(
            "Salva il codice di recupero",
            "保存恢复码",
            "Save your recovery code",
          )}
        </h2>
        <p>
          {recovering
            ? t(
                "Password aggiornata. Accedi di nuovo.",
                "密码已重置，请重新登录。",
                "Password reset. Sign in again.",
              )
            : ""}{" "}
          {t(
            "Questo codice monouso sostituisce il precedente. Conservalo in un gestore di password. Non verrà più mostrato.",
            "新恢复码只能用一次，旧码已失效。请存入密码管理器，离开后无法再次查看。",
            "This single-use code replaces the previous one. Save it in a password manager. It won’t be shown again.",
          )}
        </p>
        <code className="notice recoveryCode" dir="ltr">
          {backup}
        </code>
        <button
          className="outline"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(backup);
              mark(true);
              err("");
            } catch {
              err(
                t(
                  "Seleziona e copia il codice.",
                  "请手动选中并复制恢复码。",
                  "Select and copy the code manually.",
                ),
              );
            }
          }}
        >
          {copied
            ? t("Copiato", "已复制", "Copied")
            : t("Copia codice", "复制恢复码", "Copy code")}
        </button>
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        <button
          type="button"
          className="primary full"
          disabled={busy}
          onClick={async () => {
            if (recovering) {
              location.replace("/?merchant=1");
              return;
            }
            wait(true);
            try {
              await complete(register);
            } catch (e) {
              err(errorText(e, t));
            } finally {
              wait(false);
            }
          }}
        >
          {t("Salvato, continua", "已保存，继续", "Saved, continue")}
        </button>
      </section>
    );
  }
  const control = (
    <form onSubmit={submit} className="stack">
      {(request || recovering) && (
        <div className="notice" role="status">
          {request
            ? sent
              ? t(
                  "Se l’account è attivo, controlla la posta. Il link è valido per 30 minuti.",
                  "如果商家账号已启用，请查收邮件。链接 30 分钟内有效。",
                  "If the merchant account is active, check your inbox. The link expires in 30 minutes.",
                )
              : t(
                  "Inserisci l’email di accesso del salone.",
                  "填写商家登录邮箱。",
                  "Enter the merchant sign-in email.",
                )
            : token
              ? t(
                  "Scegli una nuova password per il salone. Tutte le sessioni verranno chiuse.",
                  "请为商家账号设置新密码，重置后所有设备会退出登录。",
                  "Choose a new merchant password. All sessions will be signed out.",
                )
              : t(
                  "Inserisci l’email del salone e il codice salvato quando hai impostato la password. Tutte le sessioni verranno chiuse.",
                  "填写商家登录邮箱和设置密码时保存的恢复码。重置后所有设备会退出登录。",
                  "Enter your merchant email and the recovery code saved when setting your password. All sessions will be signed out.",
                )}
          {!token && !mail && (
            <p>
              {t(
                "Il recupero via email non è ancora attivo. Senza codice, contatta il gestore del sito.",
                "本站暂未开通邮件找回。没有恢复码时，请联系网站管理员。",
                "Email recovery is not available yet. Contact the site administrator if you have no code.",
              )}
            </p>
          )}
        </div>
      )}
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
      {!token && (
        <label>
          {t("Email di accesso", "登录邮箱", "Sign-in email")}
          <input
            type="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            readOnly={changing && !recovering}
            value={email}
            onChange={(e) => {
              identify(e.target.value);
              notify(false);
            }}
            maxLength={254}
          />
        </label>
      )}
      {recovering && !token && (
        <label>
          {t("Codice di recupero", "恢复码", "Recovery code")}
          <input
            required
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={code}
            maxLength={80}
            onChange={(e) => enter(e.target.value)}
            type="password"
            placeholder="XXXX-XXXX-…-XXXX"
          />
        </label>
      )}
      {!first && !recovering && !request && (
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
      <button type="submit" className="primary full" disabled={busy || sent}>
        {busy
          ? "…"
          : request
            ? sent
              ? t("Controlla la posta", "请查收邮件", "Check your inbox")
              : useMail
            : recovering
              ? t("Reimposta password", "重置密码", "Reset password")
              : first
                ? t("Salva e accedi", "保存并登录", "Save and sign in")
                : current
                  ? t("Salva password", "保存密码", "Save password")
                  : register
                    ? registerText
                    : loginText}
      </button>
      {stage === "login" && (
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => reset(mail ? "merchantRecover" : "merchantFinish")}
        >
          {forgot}
        </button>
      )}
      {mail && (request || recovering) && !token && (
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => reset(request ? "merchantFinish" : "merchantRecover")}
        >
          {request ? useCode : useMail}
        </button>
      )}
      {request || recovering ? (
        <button
          type="button"
          disabled={busy}
          className="link"
          onClick={() => {
            if (token) location.replace("/?merchant=1");
            else reset("login");
          }}
        >
          {back}
        </button>
      ) : (
        !current && (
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
        )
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
        {request
          ? forgot
          : recovering
            ? setText
            : first
              ? setText
              : register
                ? registerText
                : t("Accesso commercianti", "商家登录", "Merchant sign in")}
      </h2>
      {control}
    </div>
  );
}
