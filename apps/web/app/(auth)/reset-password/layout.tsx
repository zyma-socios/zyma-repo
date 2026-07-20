// A página é client component; o título fica neste layout.
export const metadata = { title: "Redefinir senha" };

export default function ResetPasswordLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
