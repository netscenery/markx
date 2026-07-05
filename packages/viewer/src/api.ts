import type { MirrorJSON } from './types';

export interface ParseResult {
  mirror: MirrorJSON;
  markdown: string;
}

export interface ServerInfo {
  file?: string;
  mode: 'server' | 'static' | 'desktop';
}

declare global {
  interface Window {
    go?: {
      main: {
        App: {
          ParseFile: (path: string) => Promise<ParseResult>;
          ParseContent: (content: string, filename: string) => Promise<ParseResult>;
          OpenFileDialog: () => Promise<string>;
        };
      };
    };
  }
}

function isWails(): boolean {
  return !!window.go?.main?.App;
}

const BASE = '';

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
    return window.go!.main.App.ParseFile(filePath);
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
  return await res.json();
}

export async function parseContent(content: string, filename: string): Promise<ParseResult> {
  if (isWails()) {
    return window.go!.main.App.ParseContent(content, filename);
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
  return await res.json();
}

export async function openNativeFileDialog(): Promise<string> {
  if (!isWails()) throw new Error('Native dialog only available in desktop mode');
  return window.go!.main.App.OpenFileDialog();
}

export async function listFiles(dir: string): Promise<string[]> {
  const res = await fetch(`${BASE}/api/files?dir=${encodeURIComponent(dir)}`);
  if (!res.ok) throw new Error('Failed to list files');
  return await res.json();
}
