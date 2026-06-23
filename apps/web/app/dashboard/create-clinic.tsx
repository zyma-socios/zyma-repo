"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { organization } from "@/lib/auth-client";

const DIACRITICS = /[̀-ͯ]/g;

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(DIACRITICS, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function CreateClinic() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    const { data, error } = await organization.create({
      name,
      slug: `${slugify(name)}-${Math.random().toString(36).slice(2, 7)}`,
    });
    if (error || !data) {
      setLoading(false);
      setError(error?.message ?? "Falha ao criar clínica.");
      return;
    }
    await organization.setActive({ organizationId: data.id });
    setLoading(false);
    router.refresh();
  }

  return (
    <section style={{ marginTop: "1.5rem" }}>
      <h2>Criar clínica</h2>
      <p style={{ color: "#555" }}>Você ainda não tem uma clínica ativa.</p>
      <form onSubmit={onSubmit} style={{ display: "flex", gap: "0.5rem" }}>
        <input
          placeholder="Nome da clínica"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <button type="submit" disabled={loading}>
          {loading ? "Criando…" : "Criar"}
        </button>
      </form>
      {error && <p style={{ color: "crimson" }}>{error}</p>}
    </section>
  );
}
