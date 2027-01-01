export namespace core {
	
	export class UTF16Range {
	    start_offset: number;
	    end_offset: number;
	    start_column: number;
	    end_column: number;
	
	    static createFrom(source: any = {}) {
	        return new UTF16Range(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.start_offset = source["start_offset"];
	        this.end_offset = source["end_offset"];
	        this.start_column = source["start_column"];
	        this.end_column = source["end_column"];
	    }
	}
	export class SourceRange {
	    start_byte: number;
	    end_byte: number;
	    start_line: number;
	    end_line: number;
	    start_column: number;
	    end_column: number;
	    utf16?: UTF16Range;
	
	    static createFrom(source: any = {}) {
	        return new SourceRange(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.start_byte = source["start_byte"];
	        this.end_byte = source["end_byte"];
	        this.start_line = source["start_line"];
	        this.end_line = source["end_line"];
	        this.start_column = source["start_column"];
	        this.end_column = source["end_column"];
	        this.utf16 = this.convertValues(source["utf16"], UTF16Range);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Block {
	    id: string;
	    section_id: string;
	    type: string;
	    range: SourceRange;
	    text_hash: string;
	    status: string;
	    ordered?: boolean;
	    children?: Block[];
	
	    static createFrom(source: any = {}) {
	        return new Block(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.section_id = source["section_id"];
	        this.type = source["type"];
	        this.range = this.convertValues(source["range"], SourceRange);
	        this.text_hash = source["text_hash"];
	        this.status = source["status"];
	        this.ordered = source["ordered"];
	        this.children = this.convertValues(source["children"], Block);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class BlockChange {
	    id: string;
	    section_id: string;
	    status: string;
	    type: string;
	
	    static createFrom(source: any = {}) {
	        return new BlockChange(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.section_id = source["section_id"];
	        this.status = source["status"];
	        this.type = source["type"];
	    }
	}
	export class DiagChange {
	    id: string;
	    status: string;
	    severity: string;
	    code: string;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new DiagChange(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.status = source["status"];
	        this.severity = source["severity"];
	        this.code = source["code"];
	        this.message = source["message"];
	    }
	}
	export class DiagnosticFix {
	    label: string;
	    range: SourceRange;
	    replacement: string;
	
	    static createFrom(source: any = {}) {
	        return new DiagnosticFix(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.label = source["label"];
	        this.range = this.convertValues(source["range"], SourceRange);
	        this.replacement = source["replacement"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Diagnostic {
	    id: string;
	    severity: string;
	    code: string;
	    message: string;
	    range: SourceRange;
	    related_section_ids?: string[];
	    status: string;
	    fix?: DiagnosticFix;
	
	    static createFrom(source: any = {}) {
	        return new Diagnostic(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.severity = source["severity"];
	        this.code = source["code"];
	        this.message = source["message"];
	        this.range = this.convertValues(source["range"], SourceRange);
	        this.related_section_ids = source["related_section_ids"];
	        this.status = source["status"];
	        this.fix = this.convertValues(source["fix"], DiagnosticFix);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class DiffDocRef {
	    id: string;
	    path: string;
	    content_hash: string;
	
	    static createFrom(source: any = {}) {
	        return new DiffDocRef(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.path = source["path"];
	        this.content_hash = source["content_hash"];
	    }
	}
	export class DiffSummary {
	    sections_added: number;
	    sections_removed: number;
	    sections_changed: number;
	    blocks_added: number;
	    blocks_removed: number;
	    blocks_modified: number;
	    links_broken: number;
	    diagnostics_new: number;
	    diagnostics_resolved: number;
	
	    static createFrom(source: any = {}) {
	        return new DiffSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.sections_added = source["sections_added"];
	        this.sections_removed = source["sections_removed"];
	        this.sections_changed = source["sections_changed"];
	        this.blocks_added = source["blocks_added"];
	        this.blocks_removed = source["blocks_removed"];
	        this.blocks_modified = source["blocks_modified"];
	        this.links_broken = source["links_broken"];
	        this.diagnostics_new = source["diagnostics_new"];
	        this.diagnostics_resolved = source["diagnostics_resolved"];
	    }
	}
	export class LinkChange {
	    id: string;
	    status: string;
	    text?: string;
	    href?: string;
	    reason?: string;
	    removed_section_id?: string;
	
	    static createFrom(source: any = {}) {
	        return new LinkChange(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.status = source["status"];
	        this.text = source["text"];
	        this.href = source["href"];
	        this.reason = source["reason"];
	        this.removed_section_id = source["removed_section_id"];
	    }
	}
	export class SectionSnap {
	    title: string;
	    number: string;
	    parent_id: string;
	    content_hash: string;
	    level: number;
	
	    static createFrom(source: any = {}) {
	        return new SectionSnap(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.number = source["number"];
	        this.parent_id = source["parent_id"];
	        this.content_hash = source["content_hash"];
	        this.level = source["level"];
	    }
	}
	export class SectionChange {
	    id: string;
	    status: string;
	    changes?: string[];
	    old?: SectionSnap;
	    new?: SectionSnap;
	
	    static createFrom(source: any = {}) {
	        return new SectionChange(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.status = source["status"];
	        this.changes = source["changes"];
	        this.old = this.convertValues(source["old"], SectionSnap);
	        this.new = this.convertValues(source["new"], SectionSnap);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class DiffResult {
	    schema_version: number;
	    old_document: DiffDocRef;
	    new_document: DiffDocRef;
	    sections: SectionChange[];
	    blocks: BlockChange[];
	    links: LinkChange[];
	    diagnostics: DiagChange[];
	    summary: DiffSummary;
	
	    static createFrom(source: any = {}) {
	        return new DiffResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.schema_version = source["schema_version"];
	        this.old_document = this.convertValues(source["old_document"], DiffDocRef);
	        this.new_document = this.convertValues(source["new_document"], DiffDocRef);
	        this.sections = this.convertValues(source["sections"], SectionChange);
	        this.blocks = this.convertValues(source["blocks"], BlockChange);
	        this.links = this.convertValues(source["links"], LinkChange);
	        this.diagnostics = this.convertValues(source["diagnostics"], DiagChange);
	        this.summary = this.convertValues(source["summary"], DiffSummary);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class Document {
	    id: string;
	    path: string;
	    title: string;
	    content_hash: string;
	    size: number;
	    mtime: number;
	    indexed_at: string;
	
	    static createFrom(source: any = {}) {
	        return new Document(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.path = source["path"];
	        this.title = source["title"];
	        this.content_hash = source["content_hash"];
	        this.size = source["size"];
	        this.mtime = source["mtime"];
	        this.indexed_at = source["indexed_at"];
	    }
	}
	export class EditOperation {
	    type: string;
	    section_id?: string;
	    parent_id?: string;
	    after_section_id?: string;
	    block_id?: string;
	    after_block_id?: string;
	    title?: string;
	    content?: string;
	    level?: number;
	
	    static createFrom(source: any = {}) {
	        return new EditOperation(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.section_id = source["section_id"];
	        this.parent_id = source["parent_id"];
	        this.after_section_id = source["after_section_id"];
	        this.block_id = source["block_id"];
	        this.after_block_id = source["after_block_id"];
	        this.title = source["title"];
	        this.content = source["content"];
	        this.level = source["level"];
	    }
	}
	export class LinkTarget {
	    kind: string;
	    section_id?: string;
	    path?: string;
	
	    static createFrom(source: any = {}) {
	        return new LinkTarget(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.section_id = source["section_id"];
	        this.path = source["path"];
	    }
	}
	export class Link {
	    id: string;
	    source_block_id: string;
	    source_section_id: string;
	    range: SourceRange;
	    text: string;
	    href: string;
	    target?: LinkTarget;
	    kind: string;
	    status: string;
	
	    static createFrom(source: any = {}) {
	        return new Link(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.source_block_id = source["source_block_id"];
	        this.source_section_id = source["source_section_id"];
	        this.range = this.convertValues(source["range"], SourceRange);
	        this.text = source["text"];
	        this.href = source["href"];
	        this.target = this.convertValues(source["target"], LinkTarget);
	        this.kind = source["kind"];
	        this.status = source["status"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class Section {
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
	    parent_id?: string;
	    child_ids: string[];
	    prev_id?: string;
	    next_id?: string;
	    status: string;
	
	    static createFrom(source: any = {}) {
	        return new Section(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.fingerprint = source["fingerprint"];
	        this.file = source["file"];
	        this.level = source["level"];
	        this.number = source["number"];
	        this.title = source["title"];
	        this.title_norm = source["title_norm"];
	        this.heading_range = this.convertValues(source["heading_range"], SourceRange);
	        this.content_range = this.convertValues(source["content_range"], SourceRange);
	        this.content_hash = source["content_hash"];
	        this.parent_id = source["parent_id"];
	        this.child_ids = source["child_ids"];
	        this.prev_id = source["prev_id"];
	        this.next_id = source["next_id"];
	        this.status = source["status"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class MirrorJSON {
	    schema_version: number;
	    engine: string;
	    engine_version: string;
	    document: Document;
	    sections: Section[];
	    blocks: Block[];
	    links: Link[];
	    diagnostics: Diagnostic[];
	
	    static createFrom(source: any = {}) {
	        return new MirrorJSON(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.schema_version = source["schema_version"];
	        this.engine = source["engine"];
	        this.engine_version = source["engine_version"];
	        this.document = this.convertValues(source["document"], Document);
	        this.sections = this.convertValues(source["sections"], Section);
	        this.blocks = this.convertValues(source["blocks"], Block);
	        this.links = this.convertValues(source["links"], Link);
	        this.diagnostics = this.convertValues(source["diagnostics"], Diagnostic);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	

}

export namespace main {
	
	export class EditResult {
	    mirror?: core.MirrorJSON;
	    markdown: string;
	    diff?: core.DiffResult;
	
	    static createFrom(source: any = {}) {
	        return new EditResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mirror = this.convertValues(source["mirror"], core.MirrorJSON);
	        this.markdown = source["markdown"];
	        this.diff = this.convertValues(source["diff"], core.DiffResult);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ParseResult {
	    mirror?: core.MirrorJSON;
	    markdown: string;
	
	    static createFrom(source: any = {}) {
	        return new ParseResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mirror = this.convertValues(source["mirror"], core.MirrorJSON);
	        this.markdown = source["markdown"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SaveResult {
	    path: string;
	
	    static createFrom(source: any = {}) {
	        return new SaveResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	    }
	}
	export class ExportDiagnostic {
	    severity: string;
	    code: string;
	    message: string;
	    path?: string;

	    static createFrom(source: any = {}) {
	        return new ExportDiagnostic(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.severity = source["severity"];
	        this.code = source["code"];
	        this.message = source["message"];
	        this.path = source["path"];
	    }
	}
	export class ExportRequest {
	    path: string;
	    content: string;
	    filename: string;
	    format: string;
	    backend: string;
	    numbered: boolean;
	    out_path: string;

	    static createFrom(source: any = {}) {
	        return new ExportRequest(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.content = source["content"];
	        this.filename = source["filename"];
	        this.format = source["format"];
	        this.backend = source["backend"];
	        this.numbered = source["numbered"];
	        this.out_path = source["out_path"];
	    }
	}
	export class ExportResult {
	    path: string;
	    format: string;
	    backend: string;
	    diagnostics: ExportDiagnostic[];

	    static createFrom(source: any = {}) {
	        return new ExportResult(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.format = source["format"];
	        this.backend = source["backend"];
	        this.diagnostics = this.convertValues(source["diagnostics"], ExportDiagnostic);
	    }

		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ExportBackends {
	    builtin: boolean;
	    pandoc: boolean;
	    pandoc_path?: string;

	    static createFrom(source: any = {}) {
	        return new ExportBackends(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.builtin = source["builtin"];
	        this.pandoc = source["pandoc"];
	        this.pandoc_path = source["pandoc_path"];
	    }
	}
	export class ImportRequest {
	    path: string;
	    format: string;
	    backend: string;
	    out_path: string;

	    static createFrom(source: any = {}) {
	        return new ImportRequest(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.format = source["format"];
	        this.backend = source["backend"];
	        this.out_path = source["out_path"];
	    }
	}
	export class ImportSummary {
	    headings: number;
	    tables: number;
	    images: number;

	    static createFrom(source: any = {}) {
	        return new ImportSummary(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.headings = source["headings"];
	        this.tables = source["tables"];
	        this.images = source["images"];
	    }
	}
	export class ImportResult {
	    path: string;
	    format: string;
	    backend: string;
	    markdown: string;
	    assets_dir?: string;
	    summary: ImportSummary;
	    diagnostics: ExportDiagnostic[];

	    static createFrom(source: any = {}) {
	        return new ImportResult(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.format = source["format"];
	        this.backend = source["backend"];
	        this.markdown = source["markdown"];
	        this.assets_dir = source["assets_dir"];
	        this.summary = this.convertValues(source["summary"], ImportSummary);
	        this.diagnostics = this.convertValues(source["diagnostics"], ExportDiagnostic);
	    }

		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

