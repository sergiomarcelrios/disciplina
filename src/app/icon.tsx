import { ImageResponse } from "next/og";

/*
 * Dynamically-rendered app icon. Next rasterizes to 512×512 PNG at build/request.
 * Design: Fraunces-italic "d" on the near-black background with accent cream.
 * Keep this minimal — anything fancier should live in a real design iteration.
 */
export const runtime = "edge";
export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0d0c0a",
        fontFamily: "serif",
        fontStyle: "italic",
        fontSize: 340,
        fontWeight: 300,
        color: "#f5efde",
        letterSpacing: "-0.04em",
        paddingBottom: 40,
      }}
    >
      d
    </div>,
    { ...size },
  );
}
