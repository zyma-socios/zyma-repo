/**
 * Formatação e janelas de data NO FUSO DA CLÍNICA (B9). Porta única do apps/web
 * para datas de SERVIDOR — a Vercel roda em UTC, então date-fns/toLocale cru sai
 * 3h deslocado. Sempre passe por aqui em código de servidor.
 */
export {
  CLINIC_TIMEZONE,
  toZonedParts,
  zonedDayRange,
  zonedDayRangeAt,
  zonedWeekRange,
  zonedMonthRange,
  zonedNextMonthStart,
  clinicDaysBetween,
  formatClinicDate,
  formatClinicTime,
  formatClinicDateTime,
  formatClinicLongDate,
  formatClinicLongDayMonthYear,
  formatClinicDayMonth,
  formatClinicDayMonthTime,
  formatClinicDayMonthYearTime,
  formatClinicShortDay,
  formatClinicShortDayTime,
  formatClinicShortDayDe,
  formatClinicRelative,
  clinicGreeting,
} from "@repo/core";
