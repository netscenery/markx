import type { DiffResult, EditOperation, MirrorJSON } from './types';

export interface ParseResult {
  mirror: MirrorJSON;
  markdown: string;
}

export interface EditResult extends ParseResult {
  diff: DiffResult;
}

export interface SaveResult {
  path: string;
}

export interface ExportDiagnostic {
  severity: string;
  code: string;
  message: string;
  path?: string;
}

export interface ExportResult {
  path: string;
  format: string;
  backend: string;
  diagnostics: ExportDiagnostic[];
}

export interface ExportBackends {
  builtin: boolean;
  pandoc: boolean;
  pandoc_path?: string;
}

export interface ImportSummary {
  headings: number;
  tables: number;
  images: number;
}

export interface ImportResult {
  path: string;
  format: string;
  backend: string;
  markdown: string;
  assets_dir?: string;
  summary: ImportSummary;
  diagnostics: ExportDiagnostic[];
}

export interface ImportRequest {
  path: string;
  format: 'md' | 'mx';
  backend: string;
  out_path: string;
}

export interface ExportRequest {
  path: string;
  content: string;
  filename: string;
  format: 'pdf' | 'docx';
  backend: string;
  numbered: boolean;
  out_path: string;
}

export interface ServerInfo {
  file?: string;
  mode: 'server' | 'static' | 'desktop';
}

declare global {
  interface Window {
    runtime?: {
      EventsOn: (eventName: string, callback: (...data: unknown[]) => void) => () => void;
    };
    go?: {
      main: {
        App: {
          ParseFile: (path: string) => Promise<ParseResult>;
          ParseContent: (content: string, filename: string) => Promise<ParseResult>;
          ApplyEdits: (path: string, content: string, filename: string, operations: EditOperation[], write: boolean) => Promise<EditResult>;
          OpenFileDialog: () => Promise<string>;
          SaveFileDialog: (defaultFilename: string) => Promise<string>;
          SaveMarkdown: (path: string, content: string) => Promise<SaveResult>;
          SaveExport: (path: string, content: string, defaultFilename: string) => Promise<SaveResult>;
          SetRecentFiles: (paths: string[]) => Promise<void>;
          WatchFile: (path: string) => Promise<void>;
          StopWatch: () => Promise<void>;
          ExportDocument: (req: ExportRequest) => Promise<ExportResult>;
          DetectExportBackends: () => Promise<ExportBackends>;
          ImportDocxDialog: () => Promise<string>;
          ImportDocument: (req: ImportRequest) => Promise<ImportResult>;
          DetectImportBackends: () => Promise<ExportBackends>;
        };
      };
    };
  }
}

function isWails(): boolean {
  return !!window.go?.main?.App;
}

const BASE = '';

function normalizeParseResult(result: ParseResult): ParseResult {
  result.mirror.sections ??= [];
  result.mirror.blocks ??= [];
  result.mirror.links ??= [];
  result.mirror.diagnostics ??= [];
  return result;
}

export async function getServerInfo(): Promise<ServerInfo> {
  if (isWails()) {
    return { mode: 'desktop' };
  }
  try {
    const res = await fetch(`${BASE}/api/info`);
    if (!res.ok) throw new Error();
    return await res.json();
  } catch {
    return { mode: 'static' };
  }
}

export async function parseFile(filePath: string): Promise<ParseResult> {
  if (isWails()) {
    return normalizeParseResult(await window.go!.main.App.ParseFile(filePath));
  }
  const res = await fetch(`${BASE}/api/parse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: filePath }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || `Failed to parse: ${res.status}`);
  }
  return normalizeParseResult(await res.json());
}

export async function parseContent(content: string, filename: string): Promise<ParseResult> {
  if (isWails()) {
    return normalizeParseResult(await window.go!.main.App.ParseContent(content, filename));
  }
  const res = await fetch(`${BASE}/api/parse-content`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, filename }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || `Failed to parse: ${res.status}`);
  }
  return normalizeParseResult(await res.json());
}

export async function applyEdits(
  path: string | null,
  content: string,
  filename: string,
  operations: EditOperation[],
  write: boolean
): Promise<EditResult> {
  if (isWails()) {
    return window.go!.main.App.ApplyEdits(path ?? '', content, filename, operations, write);
  }
  const res = await fetch(`${BASE}/api/apply-edits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, content, filename, operations, write }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || `Failed to apply edits: ${res.status}`);
  }
  return await res.json();
}

export async function saveMarkdown(path: string | null, content: string): Promise<SaveResult> {
  if (isWails()) {
    return window.go!.main.App.SaveMarkdown(path ?? '', content);
  }
  if (!path) return downloadText(content, 'Untitled.md', 'text/markdown;charset=utf-8');
  return postSave(path, content);
}

export async function saveTextFile(
  path: string | null,
  content: string,
  filename: string,
): Promise<SaveResult> {
  if (isWails()) {
    const result = await window.go!.main.App.SaveExport(path ?? '', content, filename);
    if (!result?.path) throw new Error('Export cancelled.');
    return result;
  }
  if (!path) return downloadText(content, filename, 'text/html;charset=utf-8');
  return postSave(path, content);
}

function downloadText(content: string, filename: string, type: string): SaveResult {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return { path: filename };
}

async function postSave(path: string, content: string): Promise<SaveResult> {
  const res = await fetch(`${BASE}/api/save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, content }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || `Failed to save: ${res.status}`);
  }
  return await res.json();
}

export async function watchFile(path: string): Promise<void> {
  if (!isWails() || !path) return;
  await window.go!.main.App.WatchFile(path);
}

export async function stopWatch(): Promise<void> {
  if (!isWails()) return;
  await window.go!.main.App.StopWatch();
}

export async function openNativeFileDialog(): Promise<string> {
  if (!isWails()) throw new Error('Native dialog only available in desktop mode');
  return window.go!.main.App.OpenFileDialog();
}

export async function openNativeSaveFileDialog(defaultFilename: string): Promise<string> {
  if (!isWails()) throw new Error('Native save dialog only available in desktop mode');
  return window.go!.main.App.SaveFileDialog(defaultFilename);
}

export async function detectExportBackends(): Promise<ExportBackends> {
  if (isWails()) {
    return window.go!.main.App.DetectExportBackends();
  }
  try {
    const res = await fetch(`${BASE}/api/export-backends`);
    if (!res.ok) throw new Error();
    return await res.json();
  } catch {
    return { builtin: true, pandoc: false };
  }
}

export async function exportDocument(req: {
  path: string | null;
  content: string;
  filename: string;
  format: 'pdf' | 'docx';
  backend: string;
  numbered: boolean;
  outPath?: string | null;
}): Promise<ExportResult> {
  if (isWails()) {
    const result = await window.go!.main.App.ExportDocument({
      path: req.path ?? '',
      content: req.content,
      filename: req.filename,
      format: req.format,
      backend: req.backend,
      numbered: req.numbered,
      out_path: req.outPath ?? '',
    });
    if (!result?.path) throw new Error('Export cancelled.');
    return result;
  }
  const res = await fetch(`${BASE}/api/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: req.path,
      content: req.content,
      filename: req.filename,
      format: req.format,
      backend: req.backend,
      numbered: req.numbered,
      out_path: req.outPath ?? '',
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || `Failed to export: ${res.status}`);
  }
  return await res.json();
}

export async function openNativeDocxDialog(): Promise<string> {
  if (!isWails()) throw new Error('Native dialog only available in desktop mode');
  return window.go!.main.App.ImportDocxDialog();
}

export async function detectImportBackends(): Promise<ExportBackends> {
  if (isWails()) {
    return window.go!.main.App.DetectImportBackends();
  }
  return detectExportBackends();
}

export async function importDocument(req: {
  path: string;
  format?: 'md' | 'mx';
  backend?: string;
  outPath?: string | null;
}): Promise<ImportResult> {
  if (isWails()) {
    const result = await window.go!.main.App.ImportDocument({
      path: req.path,
      format: req.format ?? 'md',
      backend: req.backend ?? 'builtin',
      out_path: req.outPath ?? '',
    });
    if (!result?.path) throw new Error('Import cancelled.');
    return result;
  }
  const res = await fetch(`${BASE}/api/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: req.path,
      format: req.format ?? 'md',
      backend: req.backend ?? 'builtin',
      out_path: req.outPath ?? '',
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || `Failed to import: ${res.status}`);
  }
  return await res.json();
}

export function formatImportNotice(result: ImportResult): string {
  const summary = result.summary ?? { headings: 0, tables: 0, images: 0 };
  const warnings = (result.diagnostics ?? []).filter((diag) => diag.severity !== 'info');
  const base = `Imported ${result.path} (${summary.headings} headings, ${summary.tables} tables, ${summary.images} images, ${result.backend} backend)`;
  if (warnings.length === 0) return base;
  return `${base}. ${warnings[0].message}`;
}

export async function listFiles(dir: string): Promise<string[]> {
  const res = await fetch(`${BASE}/api/files?dir=${encodeURIComponent(dir)}`);
  if (!res.ok) throw new Error('Failed to list files');
  return await res.json();
}
