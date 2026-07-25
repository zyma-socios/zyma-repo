/**
 * Home do apps/admin — placeholder honesto da fundação (Sprint 1).
 *
 * Ainda não há auth nem dado real. A home DEFINITIVA vira um redirect para
 * `/clientes` atrás do gate `requireAdminContext` (Sprint 4); por ora, só
 * confirma que o app builda, sobe e serve os tokens do design system.
 */
export default function AdminHomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-3 px-6">
      <h1 className="text-2xl font-semibold text-text">Zyma Admin</h1>
      <p className="text-sm text-muted">
        Fundação executável. Login, lista de clientes e catálogo de planos chegam
        nos próximos sprints.
      </p>
    </main>
  );
}
