export function isArabicPrompt(value: string): boolean {
  return /[\u0600-\u06FF]/.test(value);
}
