import { NextResponse, type NextRequest } from "next/server";
import { localDevStorage } from "@/lib/scribe-services";

/**
 * Storage local de DESENVOLVIMENTO (sem credenciais AWS): emula as URLs
 * presigned do S3 para upload/download. Desativado em produção.
 */
function guard(): NextResponse | null {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "not_available" }, { status: 404 });
  }
  return null;
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ key: string }> },
) {
  const blocked = guard();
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
  const blocked = guard();
  if (blocked) return blocked;
  const { key } = await params;
  const data = await localDevStorage.readObject(decodeURIComponent(key));
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return new NextResponse(Buffer.from(data), {
    headers: { "Content-Type": "application/octet-stream" },
  });
}
