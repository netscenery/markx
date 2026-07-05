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
	export class Diagnostic {
	    id: string;
	    severity: string;
	    code: string;
	    message: string;
	    range: SourceRange;
	    related_section_ids?: string[];
	    status: string;
	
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

}

