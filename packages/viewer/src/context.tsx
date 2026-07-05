import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react';
import type { MirrorJSON } from './types';
import { getServerInfo, parseFile, parseContent, type ServerInfo } from './api';

interface MirrorContextValue {
  mirror: MirrorJSON | null;
  markdown: string;
  filePath: string | null;
  serverMode: 'server' | 'static' | 'desktop';
  loading: boolean;
  error: string | null;
  activeSectionId: string | null;
  setActiveSectionId: (id: string | null) => void;
  loadMirror: (mirror: MirrorJSON, markdown: string, path?: string) => void;
  openFile: (path: string) => Promise<void>;
  openFileContent: (content: string, filename: string) => Promise<void>;
}

const MirrorContext = createContext<MirrorContextValue | null>(null);

export function MirrorProvider({ children }: { children: ReactNode }) {
  const [mirror, setMirror] = useState<MirrorJSON | null>(null);
  const [markdown, setMarkdown] = useState('');
  const [filePath, setFilePath] = useState<string | null>(null);
  const [serverMode, setServerMode] = useState<'server' | 'static' | 'desktop'>('static');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);

  const loadMirror = useCallback((m: MirrorJSON, md: string, path?: string) => {
    setMirror(m);
    setMarkdown(md);
    setFilePath(path ?? null);
    setActiveSectionId(null);
    setError(null);
  }, []);

  const openFile = useCallback(async (path: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await parseFile(path);
      loadMirror(result.mirror, result.markdown, path);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to open file');
    } finally {
      setLoading(false);
    }
  }, [loadMirror]);

  const openFileContent = useCallback(async (content: string, filename: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await parseContent(content, filename);
      loadMirror(result.mirror, result.markdown, filename);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to parse file');
    } finally {
      setLoading(false);
    }
  }, [loadMirror]);

  useEffect(() => {
    getServerInfo().then((info: ServerInfo) => {
      setServerMode(info.mode);
      if (info.file) {
        openFile(info.file);
      }
    });
  }, [openFile]);

  return (
    <MirrorContext.Provider value={{
      mirror, markdown, filePath, serverMode, loading, error,
      activeSectionId, setActiveSectionId, loadMirror, openFile, openFileContent,
    }}>
      {children}
    </MirrorContext.Provider>
  );
}

export function useMirror() {
  const ctx = useContext(MirrorContext);
  if (!ctx) throw new Error('useMirror must be used within MirrorProvider');
  return ctx;
}
