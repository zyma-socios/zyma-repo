import { Fragment } from "react";
import Link from "next/link";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@repo/ui/breadcrumb";
import { cn } from "@repo/ui/cn";

export interface PageBreadcrumb {
  label: string;
  /** Sem href o item vira texto (o último, sem href, é a página atual). */
  href?: string;
}

/**
 * Cabeçalho padrão das páginas do app (Épico 8): breadcrumb + h1 + ações.
 * Server-safe (sem hooks). Nível 1 passa só `title`; subpáginas passam a
 * trilha completa em `breadcrumbs`, incluindo a página atual como último item
 * sem href (recebe aria-current="page").
 *
 * `titleHidden`: para páginas com hero próprio (ex.: perfil do paciente), o
 * h1 fica sr-only aqui — a página demove o título visual dela para p, e o
 * documento segue com UM único h1.
 */
export function PageHeader({
  breadcrumbs,
  title,
  description,
  actions,
  titleHidden = false,
  className,
}: {
  breadcrumbs?: readonly PageBreadcrumb[];
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  titleHidden?: boolean;
  className?: string;
}) {
  const trail = breadcrumbs ?? [];
  return (
    <header className={cn("flex flex-col gap-2", className)}>
      {trail.length > 0 && (
        <Breadcrumb>
          <BreadcrumbList>
            {trail.map((crumb, i) => {
              const last = i === trail.length - 1;
              return (
                <Fragment key={`${crumb.label}-${i}`}>
                  {i > 0 && <BreadcrumbSeparator />}
                  <BreadcrumbItem>
                    {crumb.href ? (
                      <BreadcrumbLink asChild>
                        <Link href={crumb.href}>{crumb.label}</Link>
                      </BreadcrumbLink>
                    ) : last ? (
                      <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                    ) : (
                      <span className="max-w-56 truncate">{crumb.label}</span>
                    )}
                  </BreadcrumbItem>
                </Fragment>
              );
            })}
          </BreadcrumbList>
        </Breadcrumb>
      )}
      {titleHidden ? (
        <h1 className="sr-only">{title}</h1>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-3xl font-bold text-text">{title}</h1>
            {description != null && (
              <p className="mt-1 text-sm text-text-2">{description}</p>
            )}
          </div>
          {actions}
        </div>
      )}
    </header>
  );
}
