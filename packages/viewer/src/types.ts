export interface SourceRange {
  start_byte: number;
  end_byte: number;
  start_line: number;
  end_line: number;
  start_column: number;
  end_column: number;
}

export interface Section {
  id: string;
  fingerprint: string;
  file: string;
  level: number;
  number: string;
  title: string;
  title_norm: string;
  heading_range: SourceRange;
  content_range: SourceRange;
  content_hash: string;
  parent_id: string;
  child_ids: string[];
  prev_id: string;
  next_id: string;
  status: string;
}

export interface Block {
  id: string;
  section_id: string;
  type: string;
  range: SourceRange;
  text_hash: string;
  status: string;
  ordered?: boolean;
  children?: Block[];
}

export interface LinkTarget {
  kind: string;
  file?: string;
  section_id?: string;
  anchor?: string;
}

export interface Link {
  id: string;
  source_block_id: string;
  source_section_id: string;
  range: SourceRange;
  text: string;
  href: string;
  target: LinkTarget | null;
  kind: string;
  status: string;
}

export interface DiagnosticFix {
  label: string;
  range: SourceRange;
  replacement: string;
}

export interface Diagnostic {
  id: string;
  severity: string;
  code: string;
  message: string;
  range: SourceRange;
  related_section_ids?: string[];
  status: string;
  fix?: DiagnosticFix;
}

export interface Document {
  id: string;
  path: string;
  title: string;
  content_hash: string;
  size: number;
  mtime: string;
  indexed_at: string;
}

export interface MirrorJSON {
  schema_version: number;
  engine: string;
  engine_version: string;
  document: Document;
  sections: Section[];
  blocks: Block[];
  links: Link[];
  diagnostics: Diagnostic[];
}

export interface EditOperation {
  type: 'section.rename' | 'section.move' | 'section.insert' | 'section.delete' | 'section.replace_content' | 'block.insert' | 'block.replace' | 'block.delete';
  section_id?: string;
  parent_id?: string;
  after_section_id?: string;
  block_id?: string;
  after_block_id?: string;
  title?: string;
  content?: string;
  level?: number;
}

export interface DiffSummary {
  sections_added: number;
  sections_removed: number;
  sections_changed: number;
  blocks_added: number;
  blocks_removed: number;
  blocks_modified: number;
  links_broken: number;
  diagnostics_new: number;
  diagnostics_resolved: number;
}

export interface DiffResult {
  schema_version: number;
  sections: unknown[];
  blocks: unknown[];
  links: unknown[];
  diagnostics: unknown[];
  summary: DiffSummary;
}
