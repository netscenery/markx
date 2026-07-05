import type { MirrorJSON } from './types';

export interface ParseResult {
  mirror: MirrorJSON;
  markdown: string;
}

export interface ServerInfo {
  file?: string;
  mode: 'server' | 'static';
}

const BASE = '';

export async function getServerInfo(): Promise<ServerInfo> {
  try {
    const res = await fetch(`${BASE}/api/info`);
    if (!res.ok) throw new Error();
    return await res.json();
  } catch {
    return { mode: 'static' };
  }
}

export async function parseFile(filePath: string): Promise<ParseResult> {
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

export async function listFiles(dir: string): Promise<string[]> {
  const res = await fetch(`${BASE}/api/files?dir=${encodeURIComponent(dir)}`);
  if (!res.ok) throw new Error('Failed to list files');
  return await res.json();
}
