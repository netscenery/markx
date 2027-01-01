import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from 'react';
import type { DiffResult, EditOperation, MirrorJSON, Section } from './types';
import { getServerInfo, parseFile, parseContent, applyEdits as applyEditsAPI, saveMarkdown, watchFile, stopWatch, importDocument, formatImportNotice, type ServerInfo } from './api';
import { detectSectionChanges, type SectionChange } from './editor/changes';
import {
  appliedReloadState,
  decideReload,
  idleReloadState,
  missingReloadState,
  pendingReloadState,
  shouldWatchPath,
  type ExternalReloadState,
} from './editor/reload';
import {
  readHeadingNumbering,
  replaceDocumentBody,
  writeHeadingNumbering,
} from './editor/document';
import { slugify, rewriteSectionLinks } from './editor/markdown';
import { materializeHeadingNumbers } from './editor/numbering';
import {
  forgetRecentFile,
  publishRecentFiles,
  readRecentFiles,
  rememberRecentFile,
  samePaths,
} from './editor/recent';
import {
  clearRecovery,
  readAllRecovery,
  readRecovery,
  recoveryKey,
  writeRecovery,
  type RecoverySnapshot,
} from './editor/recovery';
import {
  commentDocumentKey,
  commentLocator,
  readComments,
  rebindComments,
  sameComments,
  writeComments,
  type SectionComment,
} from './editor/comments';
import { sectionContentHashes } from './editor/review';
import {
  readWorkspaceSettings,
  writeWorkspaceSettings,
  type WorkspaceSettings,
} from './editor/settings';

interface MirrorContextValue {
  mirror: MirrorJSON | null;
  markdown: string;
  documentSession: number;
  showHeadingNumbers: boolean;
  setShowHeadingNumbers: (value: boolean) => void;
  setDraft: (value: string, sectionIds?: (string | null)[]) => void;
  setEditorBody: (body: string, sectionIds?: (string | null)[]) => void;
  exportNumberedDocument: (path: string | null) => Promise<string>;
  filePath: string | null;
  recentFiles: string[];
  recoveryOffer: { key: string; savedAt: number } | null;
  recoverySnapshots: RecoverySnapshot[];
  restoreRecovery: (key: string) => Promise<void>;
  discardRecovery: (key: string) => void;
  serverMode: 'server' | 'static' | 'desktop';
  loading: boolean;
  error: string | null;
  dirty: boolean;
  isNewDocument: boolean;
  defaultEditMode: boolean;
  lastDiff: DiffResult | null;
  sectionChanges: SectionChange[];
  dismissSectionChanges: () => void;
  externalReload: ExternalReloadState;
  reloadGeneration: number;
  reloadFromDisk: () => Promise<void>;
  acceptExternalReload: () => Promise<void>;
  keepLocalEdits: () => void;
  handleExternalFileEvent: (path: string, missing?: boolean) => Promise<void>;
  activeSectionId: string | null;
  setActiveSectionId: (id: string | null) => void;
  comments: SectionComment[];
  addComment: (
    sectionId: string,
    body: string,
    anchor?: { quote: string; prefix: string; suffix: string },
  ) => void;
  deleteComment: (id: string) => void;
  sectionHashes: Record<string, string>;
  workspaceSettings: WorkspaceSettings;
  setWorkspaceSettings: (patch: Partial<WorkspaceSettings>) => void;
  loadMirror: (mirror: MirrorJSON, markdown: string, path?: string) => void;
  newDocument: () => Promise<void>;
  openFile: (path: string) => Promise<void>;
  openFileContent: (content: string, filename: string) => Promise<void>;
  importDocx: (path: string, backend?: string, format?: 'md' | 'mx') => Promise<void>;
  importNotice: string | null;
  clearImportNotice: () => void;
  updateMarkdownContent: (content: string) => Promise<void>;
  applyEditOperations: (operations: EditOperation[], write?: boolean) => Promise<DiffResult>;
  saveCurrentDocument: (path?: string | null, content?: string) => Promise<string>;
}

const MirrorContext = createContext<MirrorContextValue | null>(null);

export function MirrorProvider({ children }: { children: ReactNode }) {
  const [mirror, setMirror] = useState<MirrorJSON | null>(null);
  const [markdown, setMarkdown] = useState('');
  const [filePath, setFilePath] = useState<string | null>(null);
  const [recentFiles, setRecentFiles] = useState(readRecentFiles);
  const [recoveryOffer, setRecoveryOffer] = useState<{
    key: string;
    savedAt: number;
  } | null>(null);
  const [recoverySnapshots, setRecoverySnapshots] = useState(readAllRecovery);
  const [serverMode, setServerMode] = useState<'server' | 'static' | 'desktop'>('static');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [isNewDocument, setIsNewDocument] = useState(false);
  const [defaultEditMode, setDefaultEditMode] = useState(false);
  const [lastDiff, setLastDiff] = useState<DiffResult | null>(null);
  const [sectionChanges, setSectionChanges] = useState<SectionChange[]>([]);
  const [externalReload, setExternalReload] = useState<ExternalReloadState>(idleReloadState);
  const [reloadGeneration, setReloadGeneration] = useState(0);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const parseRequestRef = useRef(0);
  const [documentSession, setDocumentSession] = useState(0);
  const [showHeadingNumbers, setShowHeadingNumbers] = useState(false);
  const draftRef = useRef('');
  const savedRef = useRef<string | null>('');
  const mirrorRef = useRef<MirrorJSON | null>(null);
  const sessionRef = useRef(0);
  const sectionIdsRef = useRef<(string | null)[] | undefined>(undefined);
  const filePathRef = useRef<string | null>(null);
  const baselineRef = useRef<string | null>(null);
  const [comments, setComments] = useState<SectionComment[]>([]);
  const [sectionHashes, setSectionHashes] = useState<Record<string, string>>({});
  const [workspaceSettings, setWorkspaceSettingsState] = useState(readWorkspaceSettings);
  const settingsRef = useRef(workspaceSettings);
  settingsRef.current = workspaceSettings;
  const commentsRef = useRef<SectionComment[]>([]);
  const commentsKeyRef = useRef<string | null>(null);
  const recoveryOfferRef = useRef(recoveryOffer);
  recoveryOfferRef.current = recoveryOffer;

  function flushRecovery() {
    if (!mirrorRef.current) return;
    const key = recoveryKey(filePathRef.current);
    if (recoveryOfferRef.current?.key === key) return;
    const baseline = savedRef.current ?? baselineRef.current;
    if (baseline === null || draftRef.current === baseline) return;
    writeRecovery({
      key,
      path: filePathRef.current,
      markdown: draftRef.current,
      savedAt: Date.now(),
    });
  }

  const setDraft = useCallback((content: string, sectionIds?: (string | null)[]) => {
    if (draftRef.current === content) return;
    sectionIdsRef.current = sectionIds;
    ++parseRequestRef.current;
    draftRef.current = content;
    setMarkdown(content);
    setShowHeadingNumbers(readHeadingNumbering(content));
    setDirty(content !== savedRef.current);
  }, []);

  const setEditorBody = useCallback((body: string, sectionIds?: (string | null)[]) => {
    setDraft(replaceDocumentBody(draftRef.current, body), sectionIds);
  }, [setDraft]);

  const setHeadingNumbering = useCallback((enabled: boolean) => {
    const next = writeHeadingNumbering(draftRef.current, enabled);
    if (next === draftRef.current) {
      setShowHeadingNumbers(enabled);
      return;
    }
    setDraft(next);
  }, [setDraft]);

  const noteRecent = useCallback((path: string) => {
    const next = rememberRecentFile(path);
    if (!next) return;
    setRecentFiles((current) => (samePaths(current, next) ? current : next));
    publishRecentFiles(next);
  }, []);

  const dropRecent = useCallback((path: string) => {
    const next = forgetRecentFile(path);
    setRecentFiles((current) => (samePaths(current, next) ? current : next));
    publishRecentFiles(next);
  }, []);

  useEffect(() => {
    publishRecentFiles(readRecentFiles());
  }, []);

  const exportNumberedDocument = useCallback(async (path: string | null) => {
    const result = await saveMarkdown(path, materializeHeadingNumbers(draftRef.current));
    if (!result?.path) throw new Error('Export cancelled.');
    return result.path;
  }, []);

  const loadMirror = useCallback((m: MirrorJSON, md: string, path?: string) => {
    flushRecovery();
    const nextPath = path ?? null;
    ++parseRequestRef.current;
    setDocumentSession(++sessionRef.current);
    draftRef.current = md;
    savedRef.current = md;
    baselineRef.current = md;
    filePathRef.current = nextPath;
    sectionIdsRef.current = undefined;
    mirrorRef.current = m;
    setMirror(m);
    setSectionHashes(sectionContentHashes(m.sections));
    setMarkdown(md);
    setShowHeadingNumbers(readHeadingNumbering(md));
    setFilePath(nextPath);
    setActiveSectionId(null);
    setLastDiff(null);
    setSectionChanges([]);
    setExternalReload(idleReloadState());
    setDirty(false);
    setIsNewDocument(!path);
    setDefaultEditMode(settingsRef.current.openInEditMode);
    setError(null);
    const snap = readRecovery(recoveryKey(nextPath));
    if (snap && snap.markdown !== md) {
      setRecoveryOffer({ key: snap.key, savedAt: snap.savedAt });
    } else {
      if (snap) clearRecovery(recoveryKey(nextPath));
      setRecoveryOffer(null);
    }
  }, []);

  const newDocument = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (filePathRef.current) flushRecovery();
      clearRecovery('untitled');
      writeComments('untitled', []);
      commentsRef.current = [];
      commentsKeyRef.current = 'untitled';
      setComments([]);
      setRecoverySnapshots(readAllRecovery());
      setRecoveryOffer(null);
      const content = '# Untitled\n\n';
      const result = await parseContent(content, 'Untitled.md');
      const numbered = settingsRef.current.numberNewDocuments
        ? writeHeadingNumbering(result.markdown, true)
        : result.markdown;
      ++parseRequestRef.current;
      setDocumentSession(++sessionRef.current);
      draftRef.current = numbered;
      savedRef.current = null;
      baselineRef.current = numbered;
      filePathRef.current = null;
      sectionIdsRef.current = undefined;
      mirrorRef.current = result.mirror;
      setMirror(result.mirror);
      setSectionHashes(sectionContentHashes(result.mirror.sections));
      setMarkdown(numbered);
      setShowHeadingNumbers(readHeadingNumbering(numbered));
      setFilePath(null);
      setActiveSectionId(result.mirror.sections[0]?.id ?? null);
      setLastDiff(null);
      setSectionChanges([]);
      setExternalReload(idleReloadState());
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
      if (path.toLowerCase().endsWith('.docx')) {
        const imported = await importDocument({ path, backend: 'builtin', format: 'md' });
        const result = await parseFile(imported.path);
        loadMirror(result.mirror, result.markdown, imported.path);
        noteRecent(imported.path);
        setIsNewDocument(false);
        setImportNotice(formatImportNotice(imported));
        return;
      }
      const result = await parseFile(path);
      loadMirror(result.mirror, result.markdown, path);
      noteRecent(path);
      setIsNewDocument(false);
    } catch (e) {
      dropRecent(path);
      setError(e instanceof Error ? e.message : 'Failed to open file');
    } finally {
      setLoading(false);
    }
  }, [dropRecent, loadMirror, noteRecent]);

  const importDocx = useCallback(async (path: string, backend = 'builtin', format: 'md' | 'mx' = 'md') => {
    setLoading(true);
    setError(null);
    try {
      const result = await importDocument({ path, backend, format });
      const parsed = await parseFile(result.path);
      loadMirror(parsed.mirror, parsed.markdown, result.path);
      noteRecent(result.path);
      setIsNewDocument(false);
      setImportNotice(formatImportNotice(result));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to import document');
    } finally {
      setLoading(false);
    }
  }, [loadMirror, noteRecent]);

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
    const previous = mirrorRef.current;
    if (!previous) throw new Error('No document loaded');
    setDraft(content);
    const sectionIds = sectionIdsRef.current;
    const requestId = ++parseRequestRef.current;
    setError(null);
    try {
      const filename = filePath ?? previous.document.path ?? 'untitled.md';
      const result = await parseContent(content, filename);
      reconcileMirrorSections(previous, result.mirror, sectionIds);
      const repairedMarkdown = repairInternalSectionLinks(result.markdown, previous, result.mirror);
      if (repairedMarkdown !== result.markdown) {
        const repairedResult = await parseContent(repairedMarkdown, filename);
        reconcileMirrorSections(previous, repairedResult.mirror, sectionIds);
        result.mirror = repairedResult.mirror;
        result.markdown = repairedResult.markdown;
      }
      if (requestId !== parseRequestRef.current) return;
      mirrorRef.current = result.mirror;
      setMirror(result.mirror);
      draftRef.current = result.markdown;
      setMarkdown(result.markdown);
      setLastDiff(null);
      setDirty(result.markdown !== savedRef.current);
    } catch (e) {
      if (requestId !== parseRequestRef.current) return;
      setError(e instanceof Error ? e.message : 'Failed to parse Markdown');
      throw e;
    }
  }, [filePath, setDraft]);

  useEffect(() => {
    if (!mirrorRef.current) return;
    const timer = window.setTimeout(() => { void updateMarkdownContent(draftRef.current).catch(() => {}); }, 250);
    return () => window.clearTimeout(timer);
  }, [markdown, documentSession, updateMarkdownContent]);

  const applyEditOperations = useCallback(async (operations: EditOperation[], write = false) => {
    if (!mirror) throw new Error('No document loaded');
    setLoading(true);
    setError(null);
    try {
      const result = await applyEditsAPI(filePath, markdown, filePath ?? mirror.document.path ?? 'untitled.md', operations, write);
      ++parseRequestRef.current;
      draftRef.current = result.markdown;
      sectionIdsRef.current = result.mirror.sections.map((section) => section.id);
      mirrorRef.current = result.mirror;
      if (write) savedRef.current = result.markdown;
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
    const previous = mirrorRef.current;
    if (!previous) throw new Error('No document loaded');
    const session = sessionRef.current;
    const snapshot = content ?? draftRef.current;
    const sectionIds = sectionIdsRef.current;
    setLoading(true);
    setError(null);
    try {
      const targetPath = path === undefined ? filePath : path;
      const filename = targetPath ?? filePath ?? previous.document.path ?? 'untitled.md';
      const parsed = await parseContent(snapshot, filename);
      reconcileMirrorSections(previous, parsed.mirror, sectionIds);
      const repaired = repairInternalSectionLinks(parsed.markdown, previous, parsed.mirror);
      if (repaired !== parsed.markdown) {
        const result = await parseContent(repaired, filename);
        reconcileMirrorSections(previous, result.mirror, sectionIds);
        parsed.markdown = result.markdown;
        parsed.mirror = result.mirror;
      }
      const result = await saveMarkdown(targetPath, parsed.markdown);
      if (!result?.path) throw new Error('Save cancelled.');
      noteRecent(result.path);
      const nextCommentKey = commentDocumentKey(result.path);
      const currentCommentKey = commentDocumentKey(filePathRef.current);
      if (nextCommentKey !== currentCommentKey) {
        writeComments(nextCommentKey, commentsRef.current);
        if (currentCommentKey === 'untitled') writeComments('untitled', []);
      }
      clearRecovery(recoveryKey(filePath));
      if (result.path !== filePath) clearRecovery(result.path);
      setRecoverySnapshots(readAllRecovery());
      if (session !== sessionRef.current) return result.path;
      savedRef.current = parsed.markdown;
      baselineRef.current = parsed.markdown;
      if (draftRef.current === snapshot) {
        ++parseRequestRef.current;
        draftRef.current = parsed.markdown;
        mirrorRef.current = parsed.mirror;
        setMarkdown(parsed.markdown);
        setMirror(parsed.mirror);
      }
      setFilePath(result.path);
      filePathRef.current = result.path;
      setSectionHashes(sectionContentHashes(parsed.mirror.sections));
      setSectionChanges([]);
      setExternalReload(idleReloadState());
      setRecoveryOffer(null);
      setDirty(draftRef.current !== parsed.markdown);
      setIsNewDocument(false);
      return result.path;
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Failed to save document';
      setError(message);
      throw e;
    } finally {
      setLoading(false);
    }
  }, [filePath, noteRecent]);

  const setWorkspaceSettings = useCallback((patch: Partial<WorkspaceSettings>) => {
    const next = writeWorkspaceSettings({ ...settingsRef.current, ...patch });
    settingsRef.current = next;
    setWorkspaceSettingsState(next);
  }, []);

  const addComment = useCallback((
    sectionId: string,
    body: string,
    anchor?: { quote: string; prefix: string; suffix: string },
  ) => {
    const current = mirrorRef.current;
    const section = current?.sections.find((item) => item.id === sectionId);
    const trimmed = body.trim();
    if (!current || !section || !trimmed) return;
    const next = [
      ...commentsRef.current,
      {
        id: `comment-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        sectionId,
        body: trimmed,
        createdAt: Date.now(),
        quote: anchor?.quote ?? '',
        prefix: anchor?.prefix ?? '',
        suffix: anchor?.suffix ?? '',
        ...commentLocator(section, current.sections),
      },
    ];
    const key = commentDocumentKey(filePathRef.current);
    commentsKeyRef.current = key;
    commentsRef.current = next;
    setComments(next);
    writeComments(key, next);
  }, []);

  const deleteComment = useCallback((id: string) => {
    const next = commentsRef.current.filter((comment) => comment.id !== id);
    const key = commentDocumentKey(filePathRef.current);
    commentsKeyRef.current = key;
    commentsRef.current = next;
    setComments(next);
    writeComments(key, next);
  }, []);

  useEffect(() => {
    if (!mirror) return;
    const key = commentDocumentKey(filePath);
    const source = commentsKeyRef.current === key ? commentsRef.current : readComments(key);
    const rebound = rebindComments(source, mirror.sections);
    commentsKeyRef.current = key;
    if (sameComments(rebound, commentsRef.current) && source === commentsRef.current) return;
    commentsRef.current = rebound;
    setComments(rebound);
    writeComments(key, rebound);
  }, [mirror, filePath]);

  const applyExternalDocument = useCallback((result: { mirror: MirrorJSON; markdown: string }, path: string) => {
    const previous = mirrorRef.current;
    ++parseRequestRef.current;
    if (previous) reconcileMirrorSections(previous, result.mirror);
    const changes = previous
      ? detectSectionChanges(previous.sections, result.mirror.sections)
      : [];
    draftRef.current = result.markdown;
    savedRef.current = result.markdown;
    baselineRef.current = result.markdown;
    filePathRef.current = path;
    sectionIdsRef.current = undefined;
    mirrorRef.current = result.mirror;
    setMirror(result.mirror);
    setSectionHashes(sectionContentHashes(result.mirror.sections));
    setMarkdown(result.markdown);
    setShowHeadingNumbers(readHeadingNumbering(result.markdown));
    setFilePath(path);
    setLastDiff(null);
    setSectionChanges(changes);
    setExternalReload(appliedReloadState(path));
    setReloadGeneration((value) => value + 1);
    setDirty(false);
    setIsNewDocument(false);
    setError(null);
    setRecoveryOffer(null);
  }, []);

  const handleExternalFileEvent = useCallback(async (path: string, missing = false) => {
    if (!path || path !== filePathRef.current) return;
    if (missing) {
      setExternalReload(missingReloadState(path));
      return;
    }
    try {
      const result = await parseFile(path);
      const decision = decideReload({
        dirty: draftRef.current !== (savedRef.current ?? baselineRef.current),
        incoming: result.markdown,
        saved: savedRef.current,
        draft: draftRef.current,
      });
      if (decision === 'ignore') return;
      if (decision === 'prompt') {
        setExternalReload(pendingReloadState(path, result.markdown));
        return;
      }
      applyExternalDocument(result, path);
    } catch {
      setExternalReload(missingReloadState(path));
    }
  }, [applyExternalDocument]);

  const reloadFromDisk = useCallback(async () => {
    const path = filePathRef.current;
    if (!path) return;
    await handleExternalFileEvent(path, false);
  }, [handleExternalFileEvent]);

  const acceptExternalReload = useCallback(async () => {
    const path = filePathRef.current;
    const incoming = externalReload.incoming;
    if (!path) return;
    if (incoming !== null) {
      const result = await parseContent(incoming, path);
      applyExternalDocument(result, path);
      return;
    }
    await handleExternalFileEvent(path, false);
  }, [applyExternalDocument, externalReload.incoming, handleExternalFileEvent]);

  const keepLocalEdits = useCallback(() => {
    setExternalReload(idleReloadState());
  }, []);

  const dismissSectionChanges = useCallback(() => {
    setSectionChanges([]);
    setExternalReload((current) =>
      current.status === 'applied' ? idleReloadState() : current,
    );
  }, []);

  const restoreRecovery = useCallback(async (key: string) => {
    const snap = readRecovery(key);
    if (!snap) return;
    if (snap.path && filePathRef.current !== snap.path) await openFile(snap.path);
    const latest = readRecovery(key);
    if (!latest) return;
    setDraft(latest.markdown);
    setRecoveryOffer(null);
  }, [openFile, setDraft]);

  const discardRecovery = useCallback((key: string) => {
    clearRecovery(key);
    setRecoveryOffer((current) => (current?.key === key ? null : current));
    setRecoverySnapshots(readAllRecovery());
  }, []);

  useEffect(() => {
    if (!mirror) return;
    const key = recoveryKey(filePath);
    const baseline = savedRef.current ?? baselineRef.current;
    const pending = baseline !== null && draftRef.current !== baseline;
    if (!pending) {
      if (recoveryOffer?.key === key) return;
      clearRecovery(key);
      return;
    }
    if (recoveryOffer?.key === key) return;
    const timer = window.setTimeout(() => flushRecovery(), 400);
    return () => window.clearTimeout(timer);
  }, [mirror, markdown, filePath, recoveryOffer]);

  useEffect(() => {
    const flush = () => flushRecovery();
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, []);

  useEffect(() => {
    getServerInfo().then((info: ServerInfo) => {
      setServerMode(info.mode);
      if (info.file) {
        openFile(info.file);
      }
    });
  }, [openFile]);

  useEffect(() => {
    if (!shouldWatchPath(filePath, serverMode)) {
      void stopWatch();
      return;
    }
    void watchFile(filePath!);
    return () => {
      void stopWatch();
    };
  }, [filePath, serverMode]);

  useEffect(() => {
    const runtime = window.runtime;
    if (!runtime) return;
    const offChanged = runtime.EventsOn('markx:file-changed', (...data: unknown[]) => {
      const path = typeof data[0] === 'string' ? data[0] : filePathRef.current;
      if (path) void handleExternalFileEvent(path, false);
    });
    const offMissing = runtime.EventsOn('markx:file-missing', (...data: unknown[]) => {
      const path = typeof data[0] === 'string' ? data[0] : filePathRef.current;
      if (path) void handleExternalFileEvent(path, true);
    });
    return () => {
      offChanged();
      offMissing();
    };
  }, [handleExternalFileEvent]);

  return (
    <MirrorContext.Provider value={{
      mirror, markdown, documentSession, showHeadingNumbers, setShowHeadingNumbers: setHeadingNumbering, setDraft, setEditorBody, exportNumberedDocument, filePath, recentFiles, recoveryOffer, recoverySnapshots, restoreRecovery, discardRecovery, serverMode, loading, error, dirty, isNewDocument, defaultEditMode, lastDiff,
      sectionChanges, dismissSectionChanges, externalReload, reloadGeneration, reloadFromDisk, acceptExternalReload, keepLocalEdits, handleExternalFileEvent,
      activeSectionId, setActiveSectionId, comments, addComment, deleteComment, sectionHashes, workspaceSettings, setWorkspaceSettings, loadMirror, newDocument, openFile, openFileContent, importDocx, importNotice, clearImportNotice: () => setImportNotice(null), updateMarkdownContent, applyEditOperations, saveCurrentDocument,
    }}>
      {children}
    </MirrorContext.Provider>
  );
}

function reconcileMirrorSections(previous: MirrorJSON, next: MirrorJSON, sectionIds?: (string | null)[]) {
  const oldById = new Map(previous.sections.map(section => [section.id, section]));
  const oldByFingerprint = new Map(previous.sections.map(section => [section.fingerprint, section]));
  const oldByTitleNorm = uniqueBy(previous.sections, section => section.title_norm);
  const oldByContentHash = uniqueBy(previous.sections.filter(section => section.content_hash), section => section.content_hash);
  const oldByTitleParent = new Map<string, Section>();
  const matched = new Set<string>();
  const idMap = new Map<string, string>();

  previous.sections.forEach(section => {
    oldByTitleParent.set(`${parentTitleNorm(section, previous.sections)}|${section.title_norm}`, section);
  });

  next.sections.forEach((section, index) => {
    const candidates = [
      oldById.get(sectionIds?.[index] ?? ''),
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
  const targets = new Map<string, { href: string; title: string; previousTitle: string }>();

  previous.links.forEach(link => {
    if (!link.href.startsWith('#') || link.target?.kind !== 'section' || !link.target.section_id) return;
    const nextSection = nextSectionById.get(link.target.section_id);
    if (!nextSection) return;
    const oldSection = previous.sections.find(section => section.id === link.target?.section_id);
    if (!oldSection || oldSection.title === nextSection.title) return;
    targets.set(link.href, { href: `#${slugify(nextSection.title)}`, title: nextSection.title, previousTitle: oldSection.title });
  });

  return targets.size ? rewriteSectionLinks(markdown, targets) : markdown;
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

export function useMirror() {
  const ctx = useContext(MirrorContext);
  if (!ctx) throw new Error('useMirror must be used within MirrorProvider');
  return ctx;
}
