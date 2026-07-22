import type { MetadataRoute } from "next";

/**
 * robots.txt do APP AUTENTICADO (Épico 26, Bloco 4).
 *
 * ⚠️ Este arquivo não existia. O dashboard estava sem robots e sem `noindex`,
 * então qualquer rota que vazasse — um link colado num grupo, uma URL num
 * e-mail encaminhado, um referer — poderia ser rastreada e indexada. Aqui
 * atrás há prontuário.
 *
 * `disallow: "/"` sem exceção: **nada** do dashboard entra em índice. Não há
 * página pública neste app que justifique abrir uma fresta — o marketing todo
 * vive em `apps/site`, que tem o próprio robots permissivo.
 *
 * E robots.txt sozinho NÃO basta: ele é uma convenção que crawlers educados
 * respeitam, e não impede indexação de uma URL descoberta por link externo.
 * Por isso ele anda junto do `robots: { index: false, follow: false }` no
 * metadata do layout raiz — cinto e suspensório, porque o custo de errar aqui
 * é rota de paciente no Google.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", disallow: "/" },
  };
}
