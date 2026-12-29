/* eslint-disable @next/next/no-img-element */
import { ImageResponse } from "next/og";
import { loadBrandLogoPngDataUri } from "@/lib/ogImage";
import { SITE_DEFAULT_DESCRIPTION, SITE_NAME } from "@/lib/seo";

export const runtime = "nodejs";
export const alt = "ClothesDev | Minimalism in Everyday Wear";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const CACHE_HEADERS = {
  "Cache-Control":
    "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
};

export default async function OpenGraphImage() {
  const logoUri = await loadBrandLogoPngDataUri();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#F7F5F0",
          color: "#161614",
          padding: "56px 68px",
          border: "1px solid #DDD8CE",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: "16px",
            }}
          >
            {logoUri ? (
              <img
                src={logoUri}
                alt={SITE_NAME}
                width={52}
                height={52}
                style={{ objectFit: "contain" }}
              />
            ) : null}
            <span
              style={{
                fontSize: "26px",
                fontWeight: 700,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
              }}
            >
              {SITE_NAME}
            </span>
          </div>
          <span
            style={{
              fontSize: "16px",
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              color: "#A63A2B",
              fontWeight: 600,
            }}
          >
            Phnom Penh · Cambodia
          </span>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "24px",
            maxWidth: "940px",
          }}
        >
          <div
            style={{
              fontSize: "74px",
              fontWeight: 800,
              lineHeight: 1.02,
              letterSpacing: "-0.03em",
              color: "#161614",
            }}
          >
            Minimalism in Everyday Wear
          </div>
          <div
            style={{
              fontSize: "26px",
              lineHeight: 1.4,
              color: "#4A4741",
            }}
          >
            {SITE_DEFAULT_DESCRIPTION}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid #D6D0C4",
            paddingTop: "24px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              backgroundColor: "#161614",
              color: "#F7F5F0",
              padding: "12px 24px",
              fontSize: "16px",
              fontWeight: 600,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
            }}
          >
            Shop Collection · KHQR &amp; COD
          </div>
          <span
            style={{
              fontSize: "18px",
              color: "#6B675F",
              letterSpacing: "0.06em",
            }}
          >
            Free Phnom Penh Delivery Over $30
          </span>
        </div>
      </div>
    ),
    {
      ...size,
      headers: CACHE_HEADERS,
    }
  );
}
