import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDate(iso: string, locale = 'it-IT'): string {
  return new Date(iso).toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function truncate(text: string, maxLen = 100): string {
  return text.length > maxLen ? `${text.slice(0, maxLen).trimEnd()}…` : text
}
