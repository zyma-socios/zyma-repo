import Link from "next/link";

export default function Home() {
  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: "4rem 1.5rem", lineHeight: 1.6 }}>
      <h1 style={{ fontSize: "2rem", marginBottom: "0.5rem" }}>Medicine</h1>
      <p style={{ color: "#555", marginBottom: "2rem" }}>
        Prontuário assistido por IA, multi-tenant e isolado por clínica (RLS).
      </p>
      <nav style={{ display: "flex", gap: "1rem" }}>
        <Link href="/login">Entrar</Link>
        <Link href="/signup">Criar conta</Link>
        <Link href="/dashboard">Painel</Link>
      </nav>
    </main>
  );
}
