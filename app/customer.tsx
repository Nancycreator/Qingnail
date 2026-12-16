"use client";
import React, { useState } from "react";
import { UserRound } from "lucide-react";
import { type T } from "./model";
import { api, errorText, Modal } from "./ui";

export function Customer({
  email,
  t,
  close,
  changed,
  orders,
}: {
  email: string;
  t: T;
  close: () => void;
  changed: (email: string) => void;
  orders: () => void;
}) {
  const [register, toggle] = useState(false),
    [busy, wait] = useState(false),
    [error, err] = useState("");
  const signIn = t("Accedi", "登录", "Sign in"),
    signup = t("Crea account", "注册账号", "Create account");
  async function submit(data?: FormData) {
    if (busy) return;
    wait(true);
    err("");
    try {
      if (!data) {
        await api("customerLogout");
        changed("");
        return;
      }
      const r = await api(register ? "customerRegister" : "customerLogin", {
        email: data.get("email"),
        password: data.get("password"),
      });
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
        email
          ? t("Il mio account", "我的账号", "My account")
          : register
            ? signup
            : signIn
      }
      close={() => {
        if (!busy) close();
      }}
    >
      {email ? (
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
          key={String(register)}
          onSubmit={(e) => {
            e.preventDefault();
            submit(new FormData(e.currentTarget));
          }}
        >
          <p>
            {t(
              "Accedi per ritrovare le tue prenotazioni anche su un altro dispositivo.",
              "登录后提交的预约，在其他设备登录后也能查看。",
              "Sign in before booking to see your appointments on any device.",
            )}
          </p>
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
          <label>
            {t("Password", "密码", "Password")}
            <input
              type="password"
              name="password"
              required
              minLength={register ? 12 : 1}
              maxLength={128}
              autoComplete={register ? "new-password" : "current-password"}
            />
          </label>
          {register && (
            <small>
              {t(
                "Usa almeno 12 caratteri. Salviamo la tua email per l’accesso e per collegare le prenotazioni. Non è ancora disponibile il recupero via email.",
                "密码至少 12 个字符。邮箱用于登录和关联新预约，暂不支持邮件找回密码。",
                "Use at least 12 characters. We store your email for sign-in and new bookings. Email recovery is not available yet.",
              )}
            </small>
          )}
          <button className="primary" disabled={busy}>
            {busy ? "…" : register ? signup : signIn}
          </button>
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => {
              toggle(!register);
              err("");
            }}
          >
            {register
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
