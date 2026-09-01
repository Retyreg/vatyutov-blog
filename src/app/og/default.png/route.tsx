import { ImageResponse } from "next/og";

import { AUTHOR, SITE_URL } from "@/lib/site";

/**
 * Дефолтная og-картинка. Настоящий PNG, а не SVG: соцсети SVG в превью не
 * рендерят. Генерируется на билде и кэшируется, поэтому статичный файл в
 * public/ здесь ничего бы не выиграл, а его пришлось бы держать руками.
 */
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          background: "#0d1116",
          color: "#e8e9ec",
          padding: 80,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ fontSize: 76, fontWeight: 800, letterSpacing: -2 }}>{AUTHOR.name}</div>
        <div style={{ fontSize: 34, color: "#939aa6", marginTop: 16 }}>
          AI Product Leader
        </div>
        <div style={{ fontSize: 26, color: "#5aa9ff", marginTop: 40 }}>
          {SITE_URL.replace(/^https?:\/\//, "")}
        </div>
      </div>
    ),
    size,
  );
}
