// A página é client component; o título fica neste layout.
export const metadata = { title: "Criar conta" };

export default function SignupLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
