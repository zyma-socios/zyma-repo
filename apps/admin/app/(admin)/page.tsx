import { redirect } from "next/navigation";

/**
 * Raiz do painel (`/`). O Admin não tem home própria — a primeira parada é a
 * lista de clientes (US2). Fecha o TODO deixado no login do Sprint 2, que
 * apontava para `/`.
 */
export default function AdminIndexPage() {
  redirect("/clientes");
}
