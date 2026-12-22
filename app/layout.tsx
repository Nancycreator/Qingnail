import type { Metadata } from "next";
import "./globals.css";
import "./simple.css";
import "./day-calendar.css";
import "./clients.css";
export const metadata: Metadata = {
  title: "Qing Nail · Prenotazioni",
  description:
    "Manicure, pedicure e trattamenti di bellezza. Prenota online. 在线预约美甲、美睫及美容护理。",
  icons: { icon: "/favicon.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  );
}
