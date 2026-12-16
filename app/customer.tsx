"use client";
import React, { useState } from "react";
import { UserRound } from "lucide-react";
import { type T } from "./model";
import { api, errorText, Modal } from "./ui";

export function Customer({
  mail,
  proof,
  clear,
  email,
  t,
  close,
  changed,
  orders,
}: {
  mail: boolean;
  proof: string;
  clear: () => void;
  email: string;
  t: T;
  close: () => void;
  changed: (email: string) => void;
  orders: () => void;
}) {
  const [recover, forgot] = useState(false),
    [notice, info] = useState("");
  const [register, toggle] = useState(false),
    [busy, wait] = useState(false),
    [error, err] = useState("");
  const signIn = t("Accedi", "登录", "Sign in"),
    signup = t("Crea account", "注册账号", "Create account");
  const reset = t("Recupera password", "找回密码", "Reset password"),
    save = t("Imposta password", "设置密码", "Set password"),
    minimum = t(
      "Usa almeno 12 caratteri.",
      "密码至少 12 个字符。",
      "Use at least 12 characters.",
    );
  async function submit(data?: FormData) {
    if (busy) return;
    wait(true);
    err("");
    info("");
    try {
      if (!data) {
        await api("customerLogout");
        changed("");
        return;
      }
      if (proof) {
        await api("customerFinish", {
          token: proof,
          password: data.get("password"),
        });
        clear();
        info(
          t(
            "Password salvata. Accedi con la nuova password.",
            "密码已保存，请使用新密码登录。",
            "Password saved. Sign in with your new password.",
          ),
        );
        return;
      }
      const r = await api(
        recover
          ? "customerRecover"
          : register
            ? "customerRegister"
            : "customerLogin",
        {
          email: data.get("email"),
          lang: t("it", "zh", "en"),
          password: data.get("password"),
        },
      );
      if (r.sent) {
        info(
          recover
            ? t(
                "Se esiste un account, controlla la posta e lo spam. Il link dura 30 minuti.",
                "若账号存在，请检查收件箱和垃圾邮件。重设链接有效期为 30 分钟。",
                "If an account exists, check your inbox and spam. The link lasts 30 minutes.",
              )
            : t(
                "Per completare la registrazione, apri il link entro 60 minuti. Se hai già verificato la tua email, accedi.",
                "请在 60 分钟内打开邮件链接并设置密码。若已验证，请直接登录。",
                "Open the email link within 60 minutes to set your password. Already verified? Sign in.",
              ),
        );
        toggle(false);
        forgot(false);
        return;
      }
      if (!r.customer || !(await api("customerSession")).customer)
        throw new Error("cookie");
      changed(r.customer.email);
    } catch (e) {
      err(errorText(e, t));
    } finally {
      wait(false);
    }
  }
  return (
    <Modal
      title={
        proof
          ? save
          : recover
            ? reset
            : email
              ? t("Il mio account", "我的账号", "My account")
              : register
                ? signup
                : signIn
      }
      close={() => {
        if (!busy) close();
      }}
    >
      {notice && <p role="status">{notice}</p>}
      {recover && !mail ? (
        <>
          <p role="status">
            {t(
              "Il recupero via email non è ancora attivo per il sito di prova.",
              "试约站尚未开通邮件找回密码。",
              "Email recovery is not enabled on this trial site yet.",
            )}
          </p>
          <button className="outline" onClick={() => forgot(false)}>
            {signIn}
          </button>
        </>
      ) : email && !proof ? (
        <>
          <b className="flex" style={{ overflowWrap: "anywhere" }}>
            <UserRound size={20} />
            {email}
          </b>
          <button className="primary" onClick={orders} disabled={busy}>
            {t("Le mie prenotazioni", "我的预约", "My bookings")}
          </button>
          <button className="outline" onClick={() => submit()} disabled={busy}>
            {t("Esci", "退出登录", "Sign out")}
          </button>
        </>
      ) : (
        <form
          className="stack"
          key={
            proof
              ? "finish"
              : recover
                ? "reset"
                : register
                  ? "register"
                  : "login"
          }
          onSubmit={(e) => {
            e.preventDefault();
            submit(new FormData(e.currentTarget));
          }}
        >
          <p>
            {proof
              ? minimum
              : recover
                ? t(
                    "Inserisci la tua email per ricevere un link monouso.",
                    "输入注册邮箱，获取一次性重设链接。",
                    "Enter your email for a one-time reset link.",
                  )
                : register && mail
                  ? t(
                      "Verifica la tua email prima di impostare la password.",
                      "先验证邮箱，再设置密码。",
                      "Verify your email before choosing a password.",
                    )
                  : t(
                      "Accedi per ritrovare le tue prenotazioni anche su un altro dispositivo.",
                      "登录后提交的预约，在其他设备登录后也能查看。",
                      "Sign in before booking to see your appointments on any device.",
                    )}
          </p>
          {!proof && (
            <label>
              {t("Email", "邮箱", "Email")}
              <input
                type="email"
                name="email"
                required
                autoComplete="email"
                maxLength={120}
              />
            </label>
          )}
          {!recover && (!register || !mail) && (
            <label>
              {t("Password", "密码", "Password")}
              <input
                type="password"
                name="password"
                required
                minLength={proof || register ? 12 : 1}
                maxLength={128}
                autoComplete={
                  proof || register ? "new-password" : "current-password"
                }
              />
            </label>
          )}
          {register && !mail && (
            <small>
              {minimum}{" "}
              {t(
                "Accesso di prova senza verifica email. Recupero non ancora attivo.",
                "试约账号暂不验证邮箱，尚未开通邮件找回。",
                "Trial accounts use unverified email. Recovery is not enabled yet.",
              )}
            </small>
          )}
          <button className="primary" disabled={busy}>
            {busy
              ? "…"
              : proof
                ? save
                : recover
                  ? t("Invia link", "发送链接", "Send link")
                  : register
                    ? signup
                    : signIn}
          </button>
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => {
              toggle(!proof && !recover && !register);
              forgot(false);
              clear();
              info("");
              err("");
            }}
          >
            {proof || recover
              ? signIn
              : register
                ? t(
                    "Hai un account? Accedi",
                    "已有账号？登录",
                    "Already registered? Sign in",
                  )
                : t(
                    "Nuovo cliente? Registrati",
                    "新顾客？注册账号",
                    "New customer? Sign up",
                  )}
          </button>
          {!register && !proof && !recover && (
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() => {
                err("");
                info("");
                forgot(true);
              }}
            >
              {t("Password dimenticata?", "忘记密码？", "Forgot password?")}
            </button>
          )}
        </form>
      )}
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
    </Modal>
  );
}
