/** A size as a person reads it: "850 KB", "1.2 MB", decimal, as a file manager shows it; in the language's number form */
export function bytesText(bytes: number, lang: string): string {
  const fmt = (n: number, digits: number): string => new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'de-DE', { maximumFractionDigits: digits }).format(n)
  if (bytes < 1000) return `${fmt(bytes, 0)} B`
  if (bytes < 1_000_000) return `${fmt(bytes / 1000, 0)} KB`
  return `${fmt(bytes / 1_000_000, 1)} MB`
}
