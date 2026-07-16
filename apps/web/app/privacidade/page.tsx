import Link from "next/link";
import { POLICY_PLACEHOLDER } from "@/lib/legal";

// Rota pública (sem auth) — linkada no fluxo de consentimento (mode-selector) e
// destino de POLICY_URL. O TEXTO é placeholder até o Dudu entregar (LGPD, D5):
// nenhuma cláusula jurídica é inventada aqui — a fonte é lib/legal.ts.
export const metadata = {
  title: "Política de privacidade — Zyma",
};

export default function PrivacidadePage() {
  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: "4rem 1.5rem", lineHeight: 1.6 }}>
      <h1 style={{ fontSize: "1.5rem", marginBottom: "0.25rem" }}>
        Política de privacidade
      </h1>
      <p style={{ color: "#777", marginBottom: "1.5rem" }}>
        Tratamento de dados no Zyma (LGPD).
      </p>

      <p
        style={{
          display: "inline-block",
          marginBottom: "1rem",
          padding: "0.125rem 0.5rem",
          borderRadius: "0.25rem",
          background: "rgba(220, 38, 38, 0.1)",
          color: "#dc2626",
          fontSize: "0.75rem",
          fontWeight: 600,
        }}
      >
        PENDENTE — Dudu
      </p>

      <div
        style={{
          border: "1px dashed #999",
          borderRadius: "0.5rem",
          padding: "1.25rem",
          color: "#777",
          fontSize: "0.875rem",
        }}
      >
        {POLICY_PLACEHOLDER}
      </div>

      <p style={{ marginTop: "1.5rem" }}>
        <Link href="/" style={{ color: "#2563eb", textDecoration: "underline" }}>
          Voltar
        </Link>
      </p>
    </main>
  );
}
