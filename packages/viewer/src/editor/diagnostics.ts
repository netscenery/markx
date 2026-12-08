import type { DiagnosticFix } from '../types';

export function applyDiagnosticFix(markdown: string, fix: DiagnosticFix) {
  const bytes = new TextEncoder().encode(markdown);
  const start = fix.range.start_byte;
  const end = fix.range.end_byte;
  if (start < 0 || end > bytes.length || start > end) return markdown;
  const replacement = new TextEncoder().encode(fix.replacement);
  const next = new Uint8Array(start + replacement.length + (bytes.length - end));
  next.set(bytes.subarray(0, start), 0);
  next.set(replacement, start);
  next.set(bytes.subarray(end), start + replacement.length);
  return new TextDecoder().decode(next);
}
