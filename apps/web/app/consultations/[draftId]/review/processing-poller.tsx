"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../../consultations.module.css";

/**
 * Recarrega o Server Component até o worker promover o draft. Teto de
 * tentativas: sem ele, um job perdido (DLQ) deixaria a aba recarregando — e
 * auditando — para sempre.
 */
export function ProcessingPoller({ maxAttempts = 40 }: { maxAttempts?: number }) {
  const router = useRouter();
  const attempts = useRef(0);
  const [stalled, setStalled] = useState(false);

  useEffect(() => {
    if (stalled) return;
    const id = setInterval(() => {
      attempts.current += 1;
      if (attempts.current >= maxAttempts) {
        setStalled(true);
        return;
      }
      router.refresh();
    }, 2500);
    return () => clearInterval(id);
  }, [router, maxAttempts, stalled]);

  if (!stalled) return null;
  return (
    <p role="status" className={`${styles.small} ${styles.muted}`}>
      Isso está demorando mais que o normal.{" "}
      <button
        type="button"
        className={`${styles.button} ${styles.buttonOutline} ${styles.buttonSm}`}
        onClick={() => router.refresh()}
      >
        Atualizar
      </button>
    </p>
  );
}
