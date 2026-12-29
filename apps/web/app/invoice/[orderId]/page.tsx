import type { Metadata } from "next";
import { cookies } from "next/headers";
import { serverGetOrderByCode } from "@/lib/api";
import InvoiceClient from "@/components/InvoiceClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Order Invoice",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { orderId } = await params;
  const resolvedSearch = await searchParams;
  const rawToken = resolvedSearch.token;
  const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;

  const cookieStore = await cookies();
  const cookieHeader = cookieStore.toString() || undefined;
  const result = await serverGetOrderByCode(orderId, token, cookieHeader);

  return (
    <InvoiceClient
      orderId={orderId}
      initialOrder={result.status === "ok" ? result.data.order : null}
      initialKhqr={result.status === "ok" ? (result.data.khqr ?? null) : null}
      receiptToken={token}
      accessDenied={result.status === "forbidden"}
    />
  );
}
