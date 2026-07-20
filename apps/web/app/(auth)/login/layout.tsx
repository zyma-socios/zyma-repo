// A página é client component; o título fica neste layout.
export const metadata = { title: "Entrar" };

export default function LoginLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
