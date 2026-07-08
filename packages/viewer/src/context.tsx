import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from 'react';
import type { DiffResult, EditOperation, MirrorJSON, Section } from './types';
import { getServerInfo, parseFile, parseContent, applyEdits as applyEditsAPI, saveMarkdown, type ServerInfo } from './api';

interface MirrorContextValue {
  mirror: MirrorJSON | null;
  markdown: string;
  filePath: string | null;
  serverMode: 'server' | 'static' | 'desktop';
  loading: boolean;
  error: string | null;
  dirty: boolean;
  isNewDocument: boolean;
  defaultEditMode: boolean;
  lastDiff: DiffResult | null;
  activeSectionId: string | null;
  setActiveSectionId: (id: string | null) => void;
  loadMirror: (mirror: MirrorJSON, markdown: string, path?: string) => void;
  newDocument: () => Promise<void>;
  openFile: (path: string) => Promise<void>;
  openFileContent: (content: string, filename: string) => Promise<void>;
  updateMarkdownContent: (content: string) => Promise<void>;
  applyEditOperations: (operations: EditOperation[], write?: boolean) => Promise<DiffResult>;
  saveCurrentDocument: (path?: string | null, content?: string) => Promise<string>;
}

const MirrorContext = createContext<MirrorContextValue | null>(null);

export function MirrorProvider({ children }: { children: ReactNode }) {
  const [mirror, setMirror] = useState<MirrorJSON | null>(null);
  const [markdown, setMarkdown] = useState('');
  const [filePath, setFilePath] = useState<string | null>(null);
  const [serverMode, setServerMode] = useState<'server' | 'static' | 'desktop'>('static');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [isNewDocument, setIsNewDocument] = useState(false);
  const [defaultEditMode, setDefaultEditMode] = useState(false);
  const [lastDiff, setLastDiff] = useState<DiffResult | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const parseRequestRef = useRef(0);

  const loadMirror = useCallback((m: MirrorJSON, md: string, path?: string) => {
    setMirror(m);
    setMarkdown(md);
    setFilePath(path ?? null);
    setActiveSectionId(null);
    setLastDiff(null);
    setDirty(false);
    setIsNewDocument(!path);
    setDefaultEditMode(false);
    setError(null);
  }, []);

  const newDocument = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const content = '# Untitled\n\n';
      const result = await parseContent(content, 'Untitled.md');
      setMirror(result.mirror);
      setMarkdown(result.markdown);
      setFilePath(null);
      setActiveSectionId(result.mirror.sections[0]?.id ?? null);
      setLastDiff(null);
      setDirty(true);
      setIsNewDocument(true);
      setDefaultEditMode(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create document');
    } finally {
      setLoading(false);
    }
  }, []);

  const openFile = useCallback(async (path: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await parseFile(path);
      loadMirror(result.mirror, result.markdown, path);
      setIsNewDocument(false);
      setDefaultEditMode(false);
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

  const updateMarkdownContent = useCallback(async (content: string) => {
    if (!mirror) throw new Error('No document loaded');
    const requestId = ++parseRequestRef.current;
    setLoading(true);
    setError(null);
    try {
      const filename = filePath ?? mirror.document.path ?? 'untitled.md';
      const result = await parseContent(content, filename);
      reconcileMirrorSections(mirror, result.mirror);
      const repairedMarkdown = repairInternalSectionLinks(result.markdown, mirror, result.mirror);
      if (repairedMarkdown !== result.markdown) {
        const repairedResult = await parseContent(repairedMarkdown, filename);
        reconcileMirrorSections(mirror, repairedResult.mirror);
        result.mirror = repairedResult.mirror;
        result.markdown = repairedResult.markdown;
      }
      if (requestId !== parseRequestRef.current) return;
      setMirror(result.mirror);
      setMarkdown(result.markdown);
      setLastDiff(null);
      setDirty(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to parse Markdown');
      throw e;
    } finally {
      if (requestId === parseRequestRef.current) setLoading(false);
    }
  }, [filePath, mirror]);

  const applyEditOperations = useCallback(async (operations: EditOperation[], write = false) => {
    if (!mirror) throw new Error('No document loaded');
    setLoading(true);
    setError(null);
    try {
      const result = await applyEditsAPI(filePath, markdown, filePath ?? mirror.document.path ?? 'untitled.md', operations, write);
      setMirror(result.mirror);
      setMarkdown(result.markdown);
      setLastDiff(result.diff);
      setDirty(!write);
      return result.diff;
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Failed to apply edits';
      setError(message);
      throw e;
    } finally {
      setLoading(false);
    }
  }, [filePath, markdown, mirror]);

  const saveCurrentDocument = useCallback(async (path?: string | null, content?: string) => {
    if (!mirror) throw new Error('No document loaded');
    parseRequestRef.current += 1;
    setLoading(true);
    setError(null);
    try {
      const targetPath = path === undefined ? filePath : path;
      const contentToSave = content ?? markdown;
      const filename = targetPath ?? filePath ?? mirror.document.path ?? 'untitled.md';
      const parsed = content === undefined
        ? { mirror, markdown: contentToSave }
        : await parseContent(contentToSave, filename);
      if (content !== undefined) {
        reconcileMirrorSections(mirror, parsed.mirror);
        const repairedMarkdown = repairInternalSectionLinks(parsed.markdown, mirror, parsed.mirror);
        if (repairedMarkdown !== parsed.markdown) {
          const repairedParsed = await parseContent(repairedMarkdown, filename);
          reconcileMirrorSections(mirror, repairedParsed.mirror);
          parsed.mirror = repairedParsed.mirror;
          parsed.markdown = repairedParsed.markdown;
        }
      }
      const result = await saveMarkdown(targetPath, parsed.markdown);
      setMirror(parsed.mirror);
      setFilePath(result.path);
      setMarkdown(parsed.markdown);
      setDirty(false);
      setIsNewDocument(false);
      return result.path;
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Failed to save document';
      setError(message);
      throw e;
    } finally {
      setLoading(false);
    }
  }, [filePath, markdown, mirror]);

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
      mirror, markdown, filePath, serverMode, loading, error, dirty, isNewDocument, defaultEditMode, lastDiff,
      activeSectionId, setActiveSectionId, loadMirror, newDocument, openFile, openFileContent, updateMarkdownContent, applyEditOperations, saveCurrentDocument,
    }}>
      {children}
    </MirrorContext.Provider>
  );
}

function reconcileMirrorSections(previous: MirrorJSON, next: MirrorJSON) {
  const oldByFingerprint = new Map(previous.sections.map(section => [section.fingerprint, section]));
  const oldByTitleNorm = uniqueBy(previous.sections, section => section.title_norm);
  const oldByContentHash = uniqueBy(previous.sections.filter(section => section.content_hash), section => section.content_hash);
  const oldByTitleParent = new Map<string, Section>();
  const matched = new Set<string>();
  const idMap = new Map<string, string>();

  previous.sections.forEach(section => {
    oldByTitleParent.set(`${parentTitleNorm(section, previous.sections)}|${section.title_norm}`, section);
  });

  next.sections.forEach(section => {
    const candidates = [
      oldByFingerprint.get(section.fingerprint),
      oldByTitleParent.get(`${parentTitleNorm(section, next.sections)}|${section.title_norm}`),
      section.content_hash ? oldByContentHash.get(section.content_hash) : undefined,
      oldByTitleNorm.get(section.title_norm),
    ];
    const match = candidates.find(candidate => candidate && !matched.has(candidate.id));
    if (!match) return;
    idMap.set(section.id, match.id);
    matched.add(match.id);
    section.id = match.id;
  });

  next.sections.forEach(section => {
    if (section.parent_id && idMap.has(section.parent_id)) section.parent_id = idMap.get(section.parent_id)!;
    section.child_ids = section.child_ids.map(id => idMap.get(id) ?? id);
    if (section.prev_id && idMap.has(section.prev_id)) section.prev_id = idMap.get(section.prev_id)!;
    if (section.next_id && idMap.has(section.next_id)) section.next_id = idMap.get(section.next_id)!;
  });
  updateBlockSectionIDs(next.blocks, idMap);
  next.links.forEach(link => {
    if (idMap.has(link.source_section_id)) link.source_section_id = idMap.get(link.source_section_id)!;
    if (link.target?.section_id && idMap.has(link.target.section_id)) {
      link.target.section_id = idMap.get(link.target.section_id)!;
    }
  });
}

function updateBlockSectionIDs(blocks: MirrorJSON['blocks'], idMap: Map<string, string>) {
  blocks.forEach(block => {
    if (idMap.has(block.section_id)) block.section_id = idMap.get(block.section_id)!;
    if (block.children?.length) updateBlockSectionIDs(block.children, idMap);
  });
}

function repairInternalSectionLinks(markdown: string, previous: MirrorJSON, next: MirrorJSON) {
  const nextSectionById = new Map(next.sections.map(section => [section.id, section]));
  let repaired = markdown;

  previous.links.forEach(link => {
    if (!link.href.startsWith('#') || link.target?.kind !== 'section' || !link.target.section_id) return;
    const nextSection = nextSectionById.get(link.target.section_id);
    if (!nextSection) return;
    const oldHref = link.href;
    const newHref = `#${slugify(nextSection.title)}`;
    const oldPattern = escapeRegExp(`](${oldHref})`);
    repaired = repaired.replace(new RegExp(`\\[([^\\]]*)\\]\\(${escapeRegExp(oldHref)}\\)`, 'g'), (_match, label: string) => {
      const newLabel = shouldSyncLinkText(label, link, previous) ? nextSection.title : label;
      return `[${newLabel}](${newHref})`;
    });
    repaired = repaired.replace(new RegExp(oldPattern, 'g'), `](${newHref})`);
  });

  return repaired;
}

function shouldSyncLinkText(label: string, link: { text: string; target?: { section_id?: string } | null }, previous: MirrorJSON) {
  if (!link.target?.section_id) return false;
  const target = previous.sections.find(section => section.id === link.target?.section_id);
  if (!target) return false;
  const cleanLabel = label.trim();
  return cleanLabel === '' || cleanLabel === link.text || cleanLabel === target.title || /^\d+(\.\d+)*\s+/.test(cleanLabel);
}

function uniqueBy<T>(items: T[], key: (item: T) => string) {
  const counts = new Map<string, number>();
  const values = new Map<string, T>();
  items.forEach(item => {
    const itemKey = key(item);
    counts.set(itemKey, (counts.get(itemKey) ?? 0) + 1);
    values.set(itemKey, item);
  });
  Array.from(counts.entries()).forEach(([itemKey, count]) => {
    if (count > 1) values.delete(itemKey);
  });
  return values;
}

function parentTitleNorm(section: Section, sections: Section[]) {
  if (!section.parent_id) return '';
  return sections.find(candidate => candidate.id === section.parent_id)?.title_norm ?? '';
}

function slugify(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function useMirror() {
  const ctx = useContext(MirrorContext);
  if (!ctx) throw new Error('useMirror must be used within MirrorProvider');
  return ctx;
}
