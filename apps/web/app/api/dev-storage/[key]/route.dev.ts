import { NextResponse, type NextRequest } from "next/server";
import { getApiContext } from "@/lib/app-context";
import { localDevStorage } from "@/lib/scribe-services";

/**
 * Storage local de DESENVOLVIMENTO (sem credenciais AWS): emula as URLs
 * presigned do S3 para upload/download. Desativado em produção.
 *
 * Épico 14 (Bloco 1.3): estas chaves servem ÁUDIO DE CONSULTA e artefatos do
 * scribe, e a rota não tinha autenticação nenhuma — só o check de produção.
 * Qualquer ambiente não-produção com dado real (staging/homolog) entregava PHI
 * a quem soubesse a chave, e o PUT permitia sobrescrever qualquer objeto.
 * Agora exige sessão com clínica ativa.
 */
async function guard(): Promise<NextResponse | Response | null> {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "not_available" }, { status: 404 });
  }
  const auth = await getApiContext();
  if (!auth.ok) return auth.response;
  return null;
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ key: string }> },
) {
  const blocked = await guard();
  if (blocked) return blocked;
  const { key } = await params;
  const body = new Uint8Array(await req.arrayBuffer());
  await localDevStorage.putObject(
    {
      key: decodeURIComponent(key),
      contentType: req.headers.get("content-type") ?? "application/octet-stream",
    },
    body,
  );
  return NextResponse.json({ ok: true });
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ key: string }> },
) {
  const blocked = await guard();
  if (blocked) return blocked;
  const { key } = await params;
  const data = await localDevStorage.readObject(decodeURIComponent(key));
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return new NextResponse(Buffer.from(data), {
    headers: { "Content-Type": "application/octet-stream" },
  });
}
