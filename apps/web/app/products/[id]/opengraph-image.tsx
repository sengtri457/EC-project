/* eslint-disable @next/next/no-img-element */
import { ImageResponse } from "next/og";
import { serverGetProductById } from "@/lib/api";
import { loadBrandLogoPngDataUri, loadImageAsPngDataUri } from "@/lib/ogImage";
import { SITE_DEFAULT_DESCRIPTION, SITE_NAME } from "@/lib/seo";
import type { Product } from "@/types";

export const runtime = "nodejs";
export const alt = "ClothesDev Product Preview";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const CACHE_HEADERS = {
  "Cache-Control":
    "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
};

function clampText(value: string, maxLength: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) {
    return clean;
  }
  return `${clean.slice(0, maxLength - 3).trimEnd()}...`;
}

export default async function ProductOpenGraphImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const productId = Number(id);

  let product: Product | null = null;
  if (Number.isInteger(productId) && productId > 0) {
    try {
      product = await serverGetProductById(productId);
    } catch {
      product = null;
    }
  }

  const logoUri = await loadBrandLogoPngDataUri();

  if (!product) {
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
            fontFamily: "sans-serif",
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
                width={48}
                height={48}
                style={{ objectFit: "contain" }}
              />
            ) : null}
            <span
              style={{
                fontSize: "24px",
                fontWeight: 700,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
              }}
            >
              {SITE_NAME}
            </span>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "20px",
              maxWidth: "900px",
            }}
          >
            <div style={{ fontSize: "66px", fontWeight: 800, lineHeight: 1.04 }}>
              Minimalism in Everyday Wear
            </div>
            <div style={{ fontSize: "24px", color: "#4A4741", lineHeight: 1.4 }}>
              {SITE_DEFAULT_DESCRIPTION}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "18px",
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: "#A63A2B",
              fontWeight: 600,
            }}
          >
            Shop Collection · KHQR &amp; Cash on Delivery
          </div>
        </div>
      ),
      {
        ...size,
        headers: CACHE_HEADERS,
      }
    );
  }

  const productImageUri = await loadImageAsPngDataUri(product.thumbnail, 450, 520);
  const title = clampText(product.title, 56);
  const description = clampText(product.description, 135);
  const tagParts = [product.audience, product.category]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map((v) => v.trim().toUpperCase());
  const categoryTag = tagParts.join(" · ") || "ESSENTIALS";
  const inStock = product.stock > 0;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "row",
          backgroundColor: "#F7F5F0",
          color: "#161614",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            width: "500px",
            height: "630px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#EFECE5",
            borderRight: "1px solid #DDD8CE",
            padding: "24px",
          }}
        >
          {productImageUri ? (
            <img
              src={productImageUri}
              alt={product.title}
              width={450}
              height={520}
              style={{ objectFit: "contain" }}
            />
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "12px",
                color: "#6B675F",
              }}
            >
              <span
                style={{
                  fontSize: "64px",
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                }}
              >
                CD
              </span>
              <span
                style={{
                  fontSize: "16px",
                  letterSpacing: "0.18em",
                  textTransform: "uppercase",
                }}
              >
                {SITE_NAME}
              </span>
            </div>
          )}
        </div>

        <div
          style={{
            width: "700px",
            height: "630px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "48px 52px",
            backgroundColor: "#F7F5F0",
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
                gap: "12px",
              }}
            >
              {logoUri ? (
                <img
                  src={logoUri}
                  alt={SITE_NAME}
                  width={36}
                  height={36}
                  style={{ objectFit: "contain" }}
                />
              ) : null}
              <span
                style={{
                  fontSize: "18px",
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
                fontSize: "14px",
                letterSpacing: "0.14em",
                color: "#A63A2B",
                fontWeight: 600,
              }}
            >
              {categoryTag}
            </span>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "20px",
            }}
          >
            <div
              style={{
                fontSize: title.length > 34 ? "44px" : "54px",
                fontWeight: 800,
                lineHeight: 1.06,
                letterSpacing: "-0.025em",
                color: "#161614",
              }}
            >
              {title}
            </div>
            <div
              style={{
                fontSize: "22px",
                lineHeight: 1.42,
                color: "#4A4741",
              }}
            >
              {description}
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                gap: "18px",
                marginTop: "6px",
              }}
            >
              <span
                style={{
                  fontSize: "34px",
                  fontWeight: 800,
                  color: "#161614",
                }}
              >
                ${Number(product.price).toFixed(2)} USD
              </span>
              <span
                style={{
                  fontSize: "13px",
                  fontWeight: 700,
                  letterSpacing: "0.1em",
                  padding: "6px 12px",
                  border: inStock
                    ? "1px solid #2F6F4E"
                    : "1px solid #A63A2B",
                  color: inStock ? "#2F6F4E" : "#A63A2B",
                }}
              >
                {inStock ? "IN STOCK" : "OUT OF STOCK"}
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              borderTop: "1px solid #D6D0C4",
              paddingTop: "20px",
            }}
          >
            <div
              style={{
                display: "flex",
                backgroundColor: "#161614",
                color: "#F7F5F0",
                padding: "10px 20px",
                fontSize: "14px",
                fontWeight: 600,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
              }}
            >
              Shop Now · KHQR &amp; COD
            </div>
            <span
              style={{
                fontSize: "15px",
                color: "#6B675F",
              }}
            >
              Phnom Penh Express Delivery
            </span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      headers: CACHE_HEADERS,
    }
  );
}
