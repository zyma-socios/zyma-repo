/**
 * Conteúdo legal compartilhado — fonte única em @repo/contracts/legal
 * (Épico 10: o site renderiza as canônicas /privacidade e /termos do mesmo
 * documento). Re-export para zero churn nos imports do web.
 */
export {
  LEGAL_PREAMBLE,
  LEGAL_SECTIONS,
  PRIVACY_CONTACT_EMAIL,
  TERMS_UPDATED_AT,
  TERMS_VERSION,
  type LegalSection,
} from "@repo/contracts";
