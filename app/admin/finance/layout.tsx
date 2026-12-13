import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Finance & Payouts",
  description: "Monitor escrow settlements, payouts, top-ups, and withdrawals.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
