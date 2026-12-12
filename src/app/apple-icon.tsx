import { ImageResponse } from "next/og";

/*
 * Apple touch icon for iOS home-screen install. Rendered at 180×180.
 */
export const runtime = "edge";
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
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
        fontSize: 120,
        fontWeight: 300,
        color: "#f5efde",
        letterSpacing: "-0.04em",
        paddingBottom: 14,
      }}
    >
      d
    </div>,
    { ...size },
  );
}
