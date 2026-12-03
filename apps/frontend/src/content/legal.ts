export const legal = {
  checkbox: "Я даю согласие на обработку и хранение моих персональных данных",
  undertaking: "Оператор обязуется в соответствии с законодательством РФ не распространять и не передавать третьим лицам ваши персональные данные без вашего согласия",
  privacyTitle: "Политика обработки персональных данных",
  consentTitle: "Согласие на обработку персональных данных",
  mockVersion: (version: string) => `Тестовая версия согласия: ${version}`,
  version: (version: string) => `Версия согласия: ${version}`,
  placeholder: "[УТОЧНИТЬ] Текст будет добавлен после согласования.",
  approvedVersion: process.env.NEXT_PUBLIC_CONSENT_VERSION?.trim() ?? "",
};
