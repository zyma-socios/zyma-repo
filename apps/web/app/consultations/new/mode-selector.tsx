"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { registerConsent, startConsultation } from "@/app/consultations/actions";
import { CaptureMode } from "@/lib/capture-mode";
import { CONSENT_TERM_TEXT, POLICY_URL } from "@/lib/legal";
import { isNextRedirect } from "../is-next-redirect";
import styles from "../consultations.module.css";

interface ModeOption {
  mode: CaptureMode;
  title: string;
  desc: string;
  requiresConsent: boolean;
}

const MODES: ModeOption[] = [
  {
    mode: "AMBIENTE",
    title: "Ambiente",
    desc: "Grava a consulta inteira (paciente + médico). Exige consentimento do paciente.",
    requiresConsent: true,
  },
  {
    mode: "DITADO",
    title: "Ditado",
    desc: "Você narra o resumo depois — só a sua voz. Não precisa de consentimento de gravação.",
    requiresConsent: false,
  },
  {
    mode: "MANUAL",
    title: "Manual",
    desc: "Sem gravação. Você digita o prontuário direto na tela de revisão.",
    requiresConsent: false,
  },
];

export function ModeSelector({
  patientId,
  hasConsent,
  appointmentId,
}: {
  patientId: string;
  hasConsent: boolean;
  appointmentId?: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<CaptureMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [pending, startTransition] = useTransition();
  const [consentPending, startConsentTransition] = useTransition();

  function choose(mode: CaptureMode, blocked: boolean) {
    if (blocked) return;
    setSelected(mode);
    setError(null);
  }

  function onStart() {
    if (!selected) return;
    setError(null);
    const formData = new FormData();
    formData.set("patientId", patientId);
    if (appointmentId) formData.set("appointmentId", appointmentId);
    formData.set("mode", selected);
    startTransition(async () => {
      try {
        await startConsultation(formData);
      } catch (err) {
        // redirect() lança NEXT_REDIRECT — deixar propagar.
        if (isNextRedirect(err)) throw err;
        setError("Não foi possível iniciar a consulta.");
      }
    });
  }

  function onRegisterConsent() {
    if (!acknowledged) return;
    setError(null);
    startConsentTransition(async () => {
      try {
        await registerConsent(patientId);
        router.refresh();
      } catch (err) {
        if (isNextRedirect(err)) throw err;
        setError("Não foi possível registrar o consentimento.");
      }
    });
  }

  return (
    <div className={styles.stack}>
      <div className={styles.modeGrid}>
        {MODES.map((m) => {
          const blocked = m.requiresConsent && !hasConsent;
          const isSelected = selected === m.mode;
          const classes = [
            styles.modeCard,
            isSelected ? styles.modeCardSelected : "",
            blocked ? styles.modeCardBlocked : "",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <button
              key={m.mode}
              type="button"
              onClick={() => choose(m.mode, blocked)}
              disabled={blocked}
              aria-pressed={isSelected}
              className={classes}
            >
              <div className={styles.modeTitle}>{m.title}</div>
              <p className={styles.modeDesc}>{m.desc}</p>
              {blocked && (
                <p className={styles.blockedNote}>Bloqueado — sem consentimento</p>
              )}
            </button>
          );
        })}
      </div>

      {!hasConsent && (
        <div className={`${styles.card} ${styles.cardDashed}`}>
          <div className={styles.cardBody}>
            <p className={`${styles.small} ${styles.muted}`}>
              O paciente ainda não consentiu com a gravação de ambiente. Registre
              o consentimento para liberar esse modo, ou use Ditado / Manual.
            </p>
            <p className={styles.termBox}>{CONSENT_TERM_TEXT}</p>
            <p className={styles.hint}>
              Consulte a{" "}
              <Link href={POLICY_URL} target="_blank" className={styles.link}>
                política de privacidade
              </Link>
              .
            </p>
            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
              />
              <span>Li o termo e confirmo que o paciente autorizou a gravação.</span>
            </label>
            <div>
              <button
                type="button"
                className={`${styles.button} ${styles.buttonOutline} ${styles.buttonSm}`}
                onClick={onRegisterConsent}
                disabled={consentPending || !acknowledged}
              >
                {consentPending ? "Registrando…" : "Registrar consentimento"}
              </button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <p className={styles.errorText} aria-live="polite">
          {error}
        </p>
      )}

      <div>
        <button
          type="button"
          className={`${styles.button} ${styles.buttonPrimary} ${styles.buttonLg}`}
          onClick={onStart}
          disabled={!selected || pending}
        >
          {pending ? "Iniciando…" : "Iniciar consulta"}
        </button>
      </div>
    </div>
  );
}
