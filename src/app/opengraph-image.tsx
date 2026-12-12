import { ImageResponse } from "next/og";

/*
 * OG share card, 1200×630. Used for Slack / Discord / Twitter previews.
 */
export const runtime = "edge";
export const alt = "Disciplina — a contemplative practice journal";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraph() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "flex-start",
        background: "#0d0c0a",
        padding: "100px",
        fontFamily: "serif",
      }}
    >
      <div
        style={{
          fontSize: 18,
          fontWeight: 500,
          letterSpacing: "0.18em",
          textTransform: "uppercase",
          color: "#f5efde",
          fontFamily: "sans-serif",
          marginBottom: 40,
        }}
      >
        DISCIPLINA
      </div>
      <div
        style={{
          fontSize: 84,
          fontStyle: "italic",
          color: "#d8d1c2",
          lineHeight: 1.1,
          letterSpacing: "-0.015em",
          maxWidth: 900,
        }}
      >
        a practice journal with intelligence.
      </div>
    </div>,
    { ...size },
  );
}
