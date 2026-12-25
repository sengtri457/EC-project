import { serverGetOrderByCode } from "@/lib/api";
import InvoiceClient from "@/components/InvoiceClient";

export const dynamic = "force-dynamic";

export default async function InvoicePage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  const data = await serverGetOrderByCode(orderId);

  return (
    <InvoiceClient
      orderId={orderId}
      initialOrder={data?.order ?? null}
      initialKhqr={data?.khqr ?? null}
    />
  );
}
