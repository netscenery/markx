import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import type { MirrorJSON } from './types';

interface MirrorContextValue {
  mirror: MirrorJSON | null;
  markdown: string;
  activeSectionId: string | null;
  setActiveSectionId: (id: string | null) => void;
  loadMirror: (mirror: MirrorJSON, markdown: string) => void;
}

const MirrorContext = createContext<MirrorContextValue | null>(null);

export function MirrorProvider({ children }: { children: ReactNode }) {
  const [mirror, setMirror] = useState<MirrorJSON | null>(null);
  const [markdown, setMarkdown] = useState('');
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);

  const loadMirror = useCallback((m: MirrorJSON, md: string) => {
    setMirror(m);
    setMarkdown(md);
    setActiveSectionId(null);
  }, []);

  return (
    <MirrorContext.Provider value={{ mirror, markdown, activeSectionId, setActiveSectionId, loadMirror }}>
      {children}
    </MirrorContext.Provider>
  );
}

export function useMirror() {
  const ctx = useContext(MirrorContext);
  if (!ctx) throw new Error('useMirror must be used within MirrorProvider');
  return ctx;
}
