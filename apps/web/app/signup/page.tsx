"use client";

import { useState } from "react";
import Link from "next/link";
import { signUp } from "@/lib/auth-client";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await signUp.email({ name, email, password });
    setLoading(false);
    if (error) {
      setError(error.message ?? "Falha ao criar conta.");
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <main style={{ maxWidth: 360, margin: "0 auto", padding: "4rem 1.5rem" }}>
        <h1>Quase lá</h1>
        <p>Enviamos um e-mail de verificação. Confirme para ativar a conta.</p>
        <p>
          <Link href="/login">Ir para o login</Link>
        </p>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 360, margin: "0 auto", padding: "4rem 1.5rem" }}>
      <h1 style={{ marginBottom: "1.5rem" }}>Criar conta</h1>
      <form onSubmit={onSubmit} style={{ display: "grid", gap: "0.75rem" }}>
        <input placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)} required />
        <input
          type="email"
          placeholder="E-mail"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          type="password"
          placeholder="Senha (mín. 8 caracteres)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          required
        />
        {error && <p style={{ color: "crimson", margin: 0 }}>{error}</p>}
        <button type="submit" disabled={loading}>
          {loading ? "Criando…" : "Criar conta"}
        </button>
      </form>
      <p style={{ marginTop: "1rem" }}>
        Já tem conta? <Link href="/login">Entrar</Link>
      </p>
    </main>
  );
}
