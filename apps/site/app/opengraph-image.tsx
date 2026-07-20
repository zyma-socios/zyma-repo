import { ImageResponse } from "next/og";

export const alt = "Zyma — Menos tela, mais paciente";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** OG image: enzima + wordmark sobre o verde primário (Clinical Emerald). */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 28,
          background: "#006948",
          color: "#ffffff",
          fontFamily: "Arial, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <svg width="120" height="120" viewBox="0 0 100 100">
            <path
              d="M72.3,29.9 A30 30 0 1 0 72.3,70.1"
              fill="none"
              stroke="#ffffff"
              strokeWidth="13"
              strokeLinecap="round"
            />
            <circle cx="83" cy="50" r="8.5" fill="#34b27b" />
          </svg>
          <p style={{ fontSize: 110, fontWeight: 700, margin: 0 }}>Zyma</p>
        </div>
        <p style={{ fontSize: 40, margin: 0, opacity: 0.92 }}>
          Menos tela, mais paciente.
        </p>
        <p style={{ fontSize: 26, margin: 0, opacity: 0.75 }}>
          Prontuário com IA · documentos prontos · LGPD by design
        </p>
      </div>
    ),
    size,
  );
}
