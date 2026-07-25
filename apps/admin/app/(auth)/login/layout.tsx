// A página de login é client component; o título fica neste layout de servidor.
export const metadata = { title: "Entrar" };

export default function LoginLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
