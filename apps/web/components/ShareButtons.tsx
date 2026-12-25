"use client";

import { useEffect, useRef, useState } from "react";

interface ShareButtonsProps {
  productId: number;
  title: string;
  price: number;
}

export default function ShareButtons({
  productId,
  title,
  price,
}: ShareButtonsProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const siteOrigin = (
    process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"
  ).replace(/\/+$/, "");
  const productUrl = `${siteOrigin}/products/${productId}`;
  const shareText = `${title} - $${price.toFixed(2)} USD at Clothes™ Shop`;

  const facebookHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
    productUrl
  )}`;
  const telegramHref = `https://t.me/share/url?url=${encodeURIComponent(
    productUrl
  )}&text=${encodeURIComponent(shareText)}`;

  const handleCopy = async () => {
    const targetUrl =
      typeof window !== "undefined" ? window.location.href : productUrl;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mt-6 border-t border-border pt-5">
      <p className="type-label text-[11px] uppercase tracking-widest text-ink-soft mb-2.5">
        Share Product
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={facebookHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 border border-border-strong bg-paper px-3 py-2 text-[11px] font-mono uppercase tracking-wider text-ink transition-colors hover:border-ink hover:bg-canvas"
        >
          <span>Facebook</span>
        </a>
        <a
          href={telegramHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 border border-border-strong bg-paper px-3 py-2 text-[11px] font-mono uppercase tracking-wider text-ink transition-colors hover:border-ink hover:bg-canvas"
        >
          <span>Telegram</span>
        </a>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 border border-ink bg-canvas px-3 py-2 text-[11px] font-mono uppercase tracking-wider text-ink transition-colors hover:bg-ink hover:text-paper cursor-pointer"
        >
          <span>{copied ? "Copied!" : "Copy Link"}</span>
        </button>
      </div>
    </div>
  );
}
