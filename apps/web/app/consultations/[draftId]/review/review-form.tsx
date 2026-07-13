"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PRONTUARIO_FIELDS } from "@repo/core/adapters";
import { approveDraft, saveDraftEdits } from "@/app/consultations/actions";
import {
  ARRAY_FIELDS,
  FIELD_KEYS,
  type ProntuarioFieldKey,
  type ReviewFormValues,
} from "@/lib/prontuario-form";
import { isNextRedirect } from "../../is-next-redirect";
import styles from "../../consultations.module.css";

/** Altura de cada textarea (o contrato dita as keys; a UI dita o tamanho). */
const ROWS: Record<ProntuarioFieldKey, number> = {
  queixaPrincipal: 2,
  historiaDoencaAtual: 4,
  evolucao: 3,
  antecedentes: 3,
  medicacoesEmUso: 3,
  alergias: 2,
  sinaisVitais: 2,
  exameFisico: 3,
  resultados: 2,
  hipotesesDiagnosticas: 2,
  conduta: 3,
  prescricoes: 3,
  observacoes: 2,
};

/** Labels curtos para o form (o desc do contrato é longo demais para label). */
const LABELS: Record<ProntuarioFieldKey, string> = {
  queixaPrincipal: "Queixa principal",
  historiaDoencaAtual: "História da doença atual",
  evolucao: "Evolução (retorno)",
  antecedentes: "Antecedentes",
  medicacoesEmUso: "Medicações em uso",
  alergias: "Alergias",
  sinaisVitais: "Sinais vitais",
  exameFisico: "Exame físico",
  resultados: "Exames e resultados",
  hipotesesDiagnosticas: "Hipóteses diagnósticas",
  conduta: "Conduta",
  prescricoes: "Prescrições",
  observacoes: "Observações",
};

// Sincronia em compile-time: se o contrato ganhar/perder campo, LABELS/ROWS quebram.
const FIELDS: { key: ProntuarioFieldKey; label: string; rows: number }[] =
  PRONTUARIO_FIELDS.map(({ key }) => ({
    key,
    label: LABELS[key],
    rows: ROWS[key],
  }));

export function ReviewForm({
  draftId,
  initial,
  approved,
}: {
  draftId: string;
  initial: ReviewFormValues;
  approved: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = useState<ReviewFormValues>(initial);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const [approving, startApprove] = useTransition();

  function buildFormData() {
    const fd = new FormData();
    for (const key of FIELD_KEYS) fd.set(key, values[key]);
    return fd;
  }

  function onSave() {
    setError(null);
    setSavedAt(null);
    startSave(async () => {
      try {
        await saveDraftEdits(draftId, buildFormData());
        setSavedAt("Rascunho salvo.");
      } catch (err) {
        if (isNextRedirect(err)) throw err;
        setError("Falha ao salvar o rascunho.");
      }
    });
  }

  function onApprove() {
    setError(null);
    startApprove(async () => {
      try {
        await approveDraft(draftId, buildFormData());
      } catch (err) {
        if (isNextRedirect(err)) throw err;
        setError("Falha ao aprovar o prontuário.");
      }
    });
  }

  // Rascunho: mostrar só os campos com conteúdo (ou revelados pelo médico) — evita
  // várias caixas vazias a cada estruturação. Registro final (aprovado): todos os
  // campos, inclusive vazios. Manual (nada preenchido/revelado): mostra tudo para digitar.
  const hasAnyContent = FIELDS.some((f) => values[f.key].trim() !== "");
  const showAll = approved || (!hasAnyContent && revealed.size === 0);
  const visible = FIELDS.filter(
    (f) => showAll || values[f.key].trim() !== "" || revealed.has(f.key),
  );
  const hidden = FIELDS.filter((f) => !visible.includes(f));

  return (
    <div className={styles.stack}>
      {visible.map(({ key, label, rows }) => (
        <div key={key} className={styles.fieldGroup}>
          <label htmlFor={key} className={styles.label}>
            {label}
          </label>
          {ARRAY_FIELDS.has(key) && !approved && (
            <p className={styles.hint}>Um item por linha.</p>
          )}
          <textarea
            id={key}
            name={key}
            className={styles.textarea}
            value={values[key]}
            disabled={approved}
            rows={rows}
            onChange={(e) =>
              setValues((v) => ({ ...v, [key]: e.target.value }))
            }
          />
        </div>
      ))}

      {!approved && hidden.length > 0 && (
        <div className={styles.addFieldBox}>
          <p className={`${styles.hint}`}>Adicionar campo</p>
          <div className={styles.chipRow}>
            {hidden.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                className={`${styles.button} ${styles.buttonOutline} ${styles.buttonSm}`}
                onClick={() => setRevealed((r) => new Set(r).add(key))}
              >
                + {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <p className={styles.errorText} aria-live="polite">
          {error}
        </p>
      )}
      {savedAt && (
        <p className={styles.successText} aria-live="polite">
          {savedAt}
        </p>
      )}

      {approved ? (
        <div className={styles.actions}>
          <span className={styles.pill}>Aprovado</span>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonOutline}`}
            onClick={() => router.push("/patients")}
          >
            Voltar aos pacientes
          </button>
        </div>
      ) : (
        <div className={styles.actions}>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonOutline}`}
            onClick={onSave}
            disabled={saving || approving}
          >
            {saving ? "Salvando…" : "Salvar rascunho"}
          </button>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonPrimary}`}
            onClick={onApprove}
            disabled={approving || saving}
          >
            {approving ? "Aprovando…" : "Aprovar e registrar"}
          </button>
        </div>
      )}
    </div>
  );
}
