
/**
 * ============================================================
 * CALIFORNIA LEGISLATIVE INFORMATION
 * LEGINFO UNIFIED ACQUISITION ENGINE
 * VERSION: 7.1.0
 * ============================================================
 *
 * MODULES
 *
 * 01. Configuration
 * 02. Utilities
 * 03. Cryptographic Integrity
 * 04. Serialization
 * 05. DOM Inventory
 * 06. XML Inventory
 * 07. Metadata
 * 08. Forms
 * 09. Form Fields
 * 10. JSF Commands
 * 11. JavaScript Functions
 * 12. Event Handlers
 * 13. Resource Dependencies
 * 14. Navigation
 * 15. Search Tabs
 * 16. California Code Registry
 * 17. Statutory Context
 * 18. Section Navigation Arguments
 * 19. Legal Hierarchy
 * 20. Statutory Sections
 * 21. Paragraphs
 * 22. Recursive Subdivision Candidates
 * 23. Cross-References
 * 24. Legislative Annotations
 * 25. Enacted Statutes
 * 26. Amendment Relationships
 * 27. Bill Discovery
 * 28. Bill Versions
 * 29. Bill History
 * 30. Bill Votes
 * 31. Bill Analysis
 * 32. Legislative Tables
 * 33. HTTP Acquisition
 * 34. Expert Search
 * 35. Keyword Search
 * 36. Bill Search
 * 37. JSF Section Acquisition
 * 38. Acquisition Queue
 * 39. Relationship Graph
 * 40. Validation
 * 41. IndexedDB
 * 42. JSON Export
 * 43. JSONL Export
 * 44. CSV Export
 * 45. HTML Export
 * 46. XML Export
 * 47. SQL Export
 * 48. Complete Bundle
 * 49. Public API
 * 50. Initialization
 *
 * Dependencies: NONE
 * Environment: Chrome / Firefox DevTools
 *
 * All extracted relationships retain source evidence.
 * Unverified relationships remain candidates.
 * No automatic network crawling on installation.
 * ============================================================
 */

window.LegInfo = (() => {

    "use strict";

    // ========================================================
    // 01. CONFIGURATION
    // ========================================================

    const VERSION = "7.1.0";

    const ORIGIN =
        "https://leginfo.legislature.ca.gov";

    const CONFIG = {

        timeout: 30000,

        delay: 1500,

        limit: 100,

        database: "LegInfoArchive",

        databaseVersion: 1,

        store: "captures"
    };

    const state = {

        captures: [],

        errors: [],

        queue: [],

        running: false,

        stopped: false,

        controller: null,

        installedAt: new Date().toISOString()
    };

    // ========================================================
    // 02. UTILITIES
    // ========================================================

    const norm = value =>
        String(value ?? "")
            .replace(/\s+/g, " ")
            .trim();

    const id = (doc, key) =>
        doc.getElementById(key);

    const all = (doc, selector) =>
        [...doc.querySelectorAll(selector)];

    const stamp = () =>
        new Date().toISOString();

    const sleep = ms =>
        new Promise(resolve =>
            setTimeout(resolve, ms)
        );

    const attrs = element =>
        Object.fromEntries(
            [...element.attributes].map(attribute => [
                attribute.name,
                attribute.value
            ])
        );

    const unique = values =>
        [...new Set(values)];

    const sectionNumber = value =>
        norm(value).replace(/\.$/, "");

    function resolveURL(value, base = location.href) {

        if (!value) return null;

        try {
            return new URL(value, base).href;
        } catch {
            return null;
        }
    }

    function safeURL(value, base = location.href) {

        const target = new URL(value, base);

        if (
            target.origin !== ORIGIN ||
            target.protocol !== "https:" ||
            target.username ||
            target.password
        ) {
            throw new Error("Unexpected request origin");
        }

        return target.href;
    }

    function errorRecord(error, context = {}) {

        const record = {

            at: stamp(),

            message: String(error),

            ...context
        };

        state.errors.push(record);

        return record;
    }

    // ========================================================
    // 03. CRYPTOGRAPHIC INTEGRITY
    // ========================================================

    async function hash(value) {

        const bytes = typeof value === "string"

            ? new TextEncoder().encode(value)

            : value;

        const digest = await crypto.subtle.digest(
            "SHA-256",
            bytes
        );

        return [...new Uint8Array(digest)]
            .map(byte =>
                byte.toString(16).padStart(2, "0")
            )
            .join("");
    }

    async function verifyCapture(capture) {

        if (!capture.bytes) {

            return {

                valid: false,

                reason: "missing_bytes"
            };
        }

        const calculated = await hash(capture.bytes);

        return {

            captureId: capture.captureId,

            expected: capture.sha256,

            calculated,

            valid: calculated === capture.sha256
        };
    }

    // ========================================================
    // 04. LOSSLESS SERIALIZATION
    // ========================================================

    function base64(buffer) {

        const bytes = new Uint8Array(buffer);

        let binary = "";

        for (let i = 0; i < bytes.length; i += 16384) {

            binary += String.fromCharCode(
                ...bytes.subarray(i, i + 16384)
            );
        }

        return btoa(binary);
    }

    function fromBase64(value) {

        return Uint8Array.from(
            atob(value),
            character => character.charCodeAt(0)
        ).buffer;
    }

    function serializeCapture(capture) {

        const {
            document,
            bytes,
            ...metadata
        } = capture;

        return {

            ...metadata,

            bytesEncoding: "base64",

            bytesBase64: bytes
                ? base64(bytes)
                : null
        };
    }

    // ========================================================
    // 05. DOM INVENTORY
    // ========================================================

    function elementPath(element) {

        const path = [];

        let current = element;

        while (current?.nodeType === 1) {

            const siblings = current.parentElement

                ? [...current.parentElement.children]

                : [current];

            path.unshift({

                tag: current.localName,

                id: current.id || null,

                ordinal: siblings.indexOf(current)
            });

            current = current.parentElement;
        }

        return path;
    }

    function domInventory(doc = document) {

        return all(doc, "*").map((element, ordinal) => ({

            ordinal,

            tag: element.localName,

            namespace: element.namespaceURI,

            id: element.id || null,

            className: element.getAttribute("class"),

            attributes: Object.fromEntries(
                Object.entries(attrs(element))
                    .filter(([key]) =>
                        !(
                            key === "value" &&
                            ["hidden", "password"]
                                .includes(element.type)
                        )
                    )
            ),

            path: elementPath(element),

            childCount: element.children.length,

            textLength: element.textContent.length
        }));
    }

    // ========================================================
    // 06. XML ELEMENT INVENTORY
    // ========================================================

    function xmlInventory(doc = document) {

        const registry = new Map();

        for (const element of all(doc, "*")) {

            const key = JSON.stringify([
                element.namespaceURI,
                element.localName
            ]);

            if (!registry.has(key)) {

                registry.set(key, {

                    namespace: element.namespaceURI,

                    element: element.localName,

                    count: 0,

                    attributes: Object.create(null)
                });
            }

            const record = registry.get(key);

            record.count++;

            for (const attribute of element.attributes) {

                record.attributes[attribute.name] =

                    (record.attributes[attribute.name] || 0) + 1;
            }
        }

        return [...registry.values()];
    }

    function parseXML(source) {

        const doc = new DOMParser().parseFromString(
            source,
            "application/xml"
        );

        return {

            valid: !doc.querySelector("parsererror"),

            document: doc,

            elements: xmlInventory(doc)
        };
    }

    // ========================================================
    // 07. DOCUMENT METADATA
    // ========================================================

    function metadata(doc = document, base = location.href) {

        return {

            title: doc.title,

            sourceURL: base,

            observedAt: stamp(),

            characterSet: doc.characterSet,

            contentType: doc.contentType,

            language:
                doc.documentElement?.getAttribute("lang"),

            namespace:
                doc.documentElement?.namespaceURI,

            meta: all(doc, "meta").map(attrs)
        };
    }

    // ========================================================
    // 08. FORM INVENTORY
    // ========================================================

    function forms(doc = document, base = location.href) {

        return all(doc, "form").map((form, ordinal) => ({

            ordinal,

            id: form.id,

            name: form.name,

            method: form.method.toUpperCase(),

            action: resolveURL(
                form.getAttribute("action") || base,
                base
            ),

            encoding: form.enctype,

            attributes: attrs(form),

            fields: [...form.elements].map(formField),

            viewStatePresent:
                Boolean(
                    form.querySelector(
                        '[name="javax.faces.ViewState"]'
                    )
                )
        }));
    }

    // ========================================================
    // 09. FORM FIELD INVENTORY
    // ========================================================

    function formField(element, ordinal) {

        const sensitive = [
            "hidden",
            "password",
            "file"
        ].includes(element.type);

        return {

            ordinal,

            id: element.id,

            name: element.name,

            type: element.type,

            tag: element.localName,

            disabled: element.disabled,

            required: element.required,

            checked: element.checked,

            value: sensitive
                ? null
                : element.value,

            valueLength: element.value?.length ?? 0,

            attributes: Object.fromEntries(
                Object.entries(attrs(element))
                    .filter(([key]) =>
                        !(sensitive && key === "value")
                    )
            ),

            options: element.options

                ? [...element.options].map((option, index) => ({

                    ordinal: index,

                    value: option.value,

                    label: norm(option.textContent),

                    selected: option.selected,

                    disabled: option.disabled
                }))

                : []
        };
    }

    // ========================================================
    // 10. JSF COMMAND PARSER
    // ========================================================

    /**
     * Extract literal Mojarra command parameters.
     * Never execute source code through eval().
     */

    function parseCommand(source) {

        source = String(source ?? "");

        return {

            raw: source,

            formId: source.match(
                /getElementById\(['"]([^'"]+)/
            )?.[1] ?? null,

            parameters: Object.fromEntries(
                [...source.matchAll(
                    /'([^']+)'\s*:\s*'([^']*)'/g
                )].map(match => [
                    match[1],
                    match[2]
                ])
            ),

            status: "literal_parameters_only"
        };
    }

    function jsfCommands(doc = document) {

        return all(doc, "[onclick],[href]")
            .flatMap(element => {

                const source = [
                    element.getAttribute("onclick"),
                    element.getAttribute("href")
                ].filter(Boolean).join("\n");

                if (!source.includes("mojarra.jsfcljs")) {

                    return [];
                }

                return [{

                    elementId: element.id,

                    label: norm(element.textContent),

                    ...parseCommand(source)
                }];
            });
    }

    // ========================================================
    // 11. JAVASCRIPT FUNCTION INVENTORY
    // ========================================================

    function extractFunctions(source) {

        return [

            ...String(source ?? "").matchAll(
                /\b(?:async\s+)?function\s+([\w$]+)\s*\(([^)]*)\)/g
            )

        ].map(match => ({

            name: match[1],

            parameters: match[2]
                .split(",")
                .map(norm)
                .filter(Boolean),

            offset: match.index,

            signature: match[0],

            status: "lexical_candidate"
        }));
    }

    function javascript(doc = document, base = location.href) {

        return {

            scripts: all(doc, "script")
                .map((element, ordinal) => ({

                    ordinal,

                    id: element.id,

                    type: element.type,

                    src: resolveURL(
                        element.getAttribute("src"),
                        base
                    ),

                    source: element.textContent,

                    functions:
                        extractFunctions(element.textContent)
                })),

            handlers: eventHandlers(doc)
        };
    }

    // ========================================================
    // 12. EVENT HANDLERS
    // ========================================================

    function eventHandlers(doc = document) {

        return all(doc, "*").flatMap(element =>

            [...element.attributes]

                .filter(attribute =>
                    attribute.name.startsWith("on")
                )

                .map(attribute => ({

                    elementId: element.id,

                    tag: element.localName,

                    event: attribute.name,

                    source: attribute.value,

                    path: elementPath(element),

                    command:
                        attribute.value.includes("mojarra.jsfcljs")

                            ? parseCommand(attribute.value)

                            : null
                }))
        );
    }

    // ========================================================
    // 13. RESOURCE DEPENDENCIES
    // ========================================================

    function resources(doc = document, base = location.href) {

        return all(
            doc,
            "script[src],link[href],img[src],iframe[src],source[src]"
        ).map((element, ordinal) => ({

            ordinal,

            tag: element.localName,

            attributes: attrs(element),

            url: resolveURL(

                element.getAttribute("src") ||

                element.getAttribute("href"),

                base
            )
        }));
    }

    function resourceRegistry(doc = document, base = location.href) {

        const registry = new Map();

        for (const resource of resources(doc, base)) {

            if (!resource.url) continue;

            if (!registry.has(resource.url)) {

                registry.set(resource.url, {

                    url: resource.url,

                    occurrences: []
                });
            }

            registry.get(resource.url)
                .occurrences.push(resource);
        }

        return [...registry.values()];
    }

    // ========================================================
    // 14. NAVIGATION
    // ========================================================

    function links(doc = document, base = location.href) {

        return all(doc, "a[href]").map((element, ordinal) => ({

            ordinal,

            id: element.id,

            label: norm(element.textContent),

            raw: element.getAttribute("href"),

            url: resolveURL(
                element.getAttribute("href"),
                base
            ),

            handler: element.getAttribute("onclick"),

            attributes: attrs(element)
        }));
    }

    function navigation(doc = document, base = location.href) {

        return links(doc, base).flatMap(link => {

            if (!link.url) return [];

            const target = new URL(link.url);

            return [{

                ...link,

                origin: target.origin,

                pathname: target.pathname,

                parameters: [...target.searchParams.entries()],

                sameOrigin: target.origin === ORIGIN,

                relation:
                    target.searchParams.get("goUp") === "Y"

                        ? "NAVIGATES_UP"

                        : "LINKS_TO"
            }];
        });
    }

    // ========================================================
    // 15. SEARCH TABS
    // ========================================================

    function tabs(doc = document) {

        return all(doc, "a.tab_link")
            .map(element => ({

                id: element.id,

                label: norm(element.textContent),

                selected: Boolean(
                    element.closest(".tab_selected")
                ),

                handler: element.getAttribute("onclick"),

                command: parseCommand(
                    element.getAttribute("onclick")
                )
            }));
    }

    // ========================================================
    // 16. CALIFORNIA CODE REGISTRY
    // ========================================================

    const CODE_REGISTRY = {

        CONS: "California Constitution",

        BPC: "Business and Professions Code",

        CIV: "Civil Code",

        CCP: "Code of Civil Procedure",

        COM: "Commercial Code",

        CORP: "Corporations Code",

        EDC: "Education Code",

        ELEC: "Elections Code",

        EVID: "Evidence Code",

        FAM: "Family Code",

        FIN: "Financial Code",

        FGC: "Fish and Game Code",

        FAC: "Food and Agricultural Code",

        GOV: "Government Code",

        HNC: "Harbors and Navigation Code",

        HSC: "Health and Safety Code",

        INS: "Insurance Code",

        LAB: "Labor Code",

        MVC: "Military and Veterans Code",

        PEN: "Penal Code",

        PROB: "Probate Code",

        PCC: "Public Contract Code",

        PRC: "Public Resources Code",

        PUC: "Public Utilities Code",

        RTC: "Revenue and Taxation Code",

        SHC: "Streets and Highways Code",

        UIC: "Unemployment Insurance Code",

        VEH: "Vehicle Code",

        WAT: "Water Code",

        WIC: "Welfare and Institutions Code"
    };

    function codes(doc = document) {

        const expert = [

            ...(id(
                doc,
                "expertsearchformid:toctextcodeid"
            )?.options ?? [])

        ].map(option => option.value);

        const keyword = [

            ...(id(
                doc,
                "codeSearchForm:home_search_code_select"
            )?.options ?? [])

        ].map(option => option.value);

        return Object.entries(CODE_REGISTRY)
            .map(([code, title]) => ({

                identity: `CA:${code}`,

                code,

                title,

                expertObserved: expert.includes(code),

                keywordObserved: keyword.includes(code)
            }));
    }

    // ========================================================
    // 17. STATUTORY CONTEXT
    // ========================================================

    function context(doc = document, base = location.href) {

        const parameters = new URL(base).searchParams;

        const read = suffix => norm(

            id(
                doc,
                "codesdistxtnavfrm:" + suffix
            )?.textContent
        );

        return {

            jurisdiction: "CA",

            code:
                read("codeParam") ||
                parameters.get("lawCode"),

            title: read("titleParam"),

            article:
                read("articleParam") ||
                parameters.get("article"),

            parameters: Object.fromEntries(parameters)
        };
    }

    function sectionURL(code, section, article = "") {

        const target = new URL(
            "/faces/codes_displaySection.xhtml",
            ORIGIN
        );

        target.searchParams.set("lawCode", code);

        target.searchParams.set("sectionNum", section);

        if (code === "CONS" && article) {

            target.searchParams.set("article", article);
        }

        return target.href;
    }

    // ========================================================
    // 18. SECTION NAVIGATION ARGUMENTS
    // ========================================================

    /**
     * Observed function signature:
     *
     * submitCodesValues(
     *     section,
     *     hierarchyKey,
     *     statuteYear,
     *     chapter,
     *     amendmentSection,
     *     uid
     * )
     */

    function sectionArgs(source) {

        const match = String(source ?? "").match(
            /submitCodesValues\s*\(([^)]*)\)/
        );

        if (!match) return null;

        const args = [...match[1].matchAll(
            /'([^']*)'|"([^"]*)"/g
        )].map(value => value[1] ?? value[2]);

        if (args.length !== 6) return null;

        return {

            sectionRaw: args[0],

            section: sectionNumber(args[0]),

            hierarchyKey: args[1],

            year: args[2],

            chapter: args[3],

            amendment: args[4],

            uid: args[5],

            raw: source
        };
    }

    // ========================================================
    // 19. LEGAL HIERARCHY
    // ========================================================

    /**
     * Preserve observed source ordering.
     *
     * Do not assume that HTML h4 headings are siblings.
     * Part, Title and Chapter may all use h4.
     *
     * Repeated legal types close the previous branch.
     * Parent relationships remain candidates.
     */

    function legalRoot(doc) {

        return id(doc, "manylawsections") ||

            id(doc, "display_code_many_law_sections") ||

            null;
    }

    function classifyHeading(text) {

        const match = norm(text).match(
            /^(Division|Title|Part|Chapter|Article|Subdivision|Subtitle)\s+([^\s:]+)\s*[:.]?\s*(.*)$/i
        );

        if (!match) {

            return {

                type: "code_or_heading",

                number: null,

                title: norm(text)
            };
        }

        return {

            type: match[1].toLowerCase(),

            number: sectionNumber(match[2]),

            title: match[3]
        };
    }

    function hierarchy(doc = document, base = location.href) {

        const root = legalRoot(doc);

        if (!root) return [];

        const ctx = context(doc, base);

        const output = [];

        const stack = [];

        for (const element of all(root, "h2,h3,h4,h5")) {

            const label = norm(element.textContent);

            if (!label) continue;

            const classified = classifyHeading(label);

            const repeated = stack.findIndex(
                node => node.type === classified.type
            );

            if (repeated >= 0) {

                stack.splice(repeated);
            }

            const parent = stack.at(-1) ?? null;

            const record = {

                nodeId: `${ctx.code || "UNKNOWN"}:H:${output.length}`,

                ordinal: output.length,

                ...classified,

                label,

                htmlHeadingLevel:
                    Number(element.localName[1]),

                legalDepth: stack.length,

                parentNodeId: parent?.nodeId ?? null,

                relationshipStatus: "candidate",

                html: element.outerHTML
            };

            output.push(record);

            stack.push(record);
        }

        return output;
    }

    // ========================================================
    // 20. STATUTORY SECTION EXTRACTION
    // ========================================================

    function sectionContainer(anchor, root) {

        let box = anchor.closest("div");

        while (

            box?.parentElement &&

            box.parentElement !== root &&

            all(
                box.parentElement,
                'a[href*="submitCodesValues"]'
            ).length === 1

        ) {

            box = box.parentElement;
        }

        return box;
    }

    async function statutes(doc = document, base = location.href) {

        const root = legalRoot(doc);

        if (!root) return [];

        const ctx = context(doc, base);

        const output = [];

        const headings = hierarchy(doc, base);

        const headingElements = all(root, "h2,h3,h4,h5")
            .filter(element => norm(element.textContent));

        for (const anchor of all(
            root,
            'a[href*="submitCodesValues"]'
        )) {

            const args = sectionArgs(
                anchor.getAttribute("href")
            );

            if (!args) continue;

            const box = sectionContainer(anchor, root);

            const records = paragraphs(box);

            const body = records

                .filter(record => !record.annotation)

                .map(record => record.text)

                .join("\n");

            const sectionId = [

                "CA",

                ctx.code || "UNKNOWN",

                ...(ctx.code === "CONS"

                    ? [ctx.article || "UNKNOWN"]

                    : []),

                args.section

            ].join(":");

            const contentHash = await hash(body);

            const annotations = legislativeAnnotations(records);

            const versionCandidateId = sectionId + ":" +

                await hash(JSON.stringify({

                    body,

                    annotations,

                    year: args.year,

                    chapter: args.chapter,

                    amendment: args.amendment
                }));

            let parentNodeId = null;

            headingElements.forEach((element, index) => {

                if (
                    element.compareDocumentPosition(anchor) &
                    Node.DOCUMENT_POSITION_FOLLOWING
                ) {

                    parentNodeId = headings[index]?.nodeId;
                }
            });

            output.push({

                sectionId,

                versionCandidateId,

                contentHash,

                ...args,

                code: ctx.code,

                article: ctx.article,

                parentNodeId,

                observedAt: stamp(),

                sourceURL: base,

                url: ctx.code

                    ? sectionURL(
                        ctx.code,
                        args.sectionRaw,
                        ctx.article
                    )

                    : null,

                text: body,

                paragraphs: records,

                subdivisions: subdivisions(records),

                crossReferences: crossReferences(body),

                annotations,

                legislation: enactedStatute(args),

                html: box?.outerHTML ?? null
            });
        }

        return output;
    }

    // ========================================================
    // 21. PARAGRAPHS
    // ========================================================

    function paragraphs(container) {

        if (!container) return [];

        return all(container, "p")

            .filter(element =>

                norm(element.textContent) &&

                !element.querySelector("h6,p")
            )

            .map((element, ordinal) => {

                const text = norm(element.textContent);

                const prefix = text.match(
                    /^(?:\s*\([A-Za-z0-9]+\))+/ 
                )?.[0] ?? "";

                return {

                    ordinal,

                    text,

                    labels: [...prefix.matchAll(
                        /\(([A-Za-z0-9]+)\)/g
                    )].map(match => match[1]),

                    annotation:
                        /^\(?\s*(Added|Amended|Repealed|Enacted|Renumbered)\b/i
                            .test(text),

                    html: element.outerHTML
                };
            });
    }

    // ========================================================
    // 22. RECURSIVE SUBDIVISION CANDIDATES
    // ========================================================

    function subdivisionType(label) {

        if (/^\d+$/.test(label)) {

            return "number";
        }

        if (/^[A-Z]+$/.test(label)) {

            return "uppercase";
        }

        if (/^[ivxlcdm]+$/.test(label)) {

            return "lowercase_or_roman";
        }

        return "lowercase";
    }

    function subdivisions(records) {

        const output = [];

        const stack = [];

        const levels = {

            lowercase: 1,

            number: 2,

            uppercase: 3,

            lowercase_or_roman: 4
        };

        for (const record of records) {

            if (record.annotation) continue;

            for (const label of record.labels) {

                let type = subdivisionType(label);

                // Roman letters may also be ordinary
                // alphabetic subdivision labels.

                if (
                    type === "lowercase_or_roman" &&
                    !stack.some(node =>
                        node.type === "uppercase"
                    )
                ) {

                    type = "lowercase";
                }

                const depth = levels[type];

                while (

                    stack.length &&

                    stack.at(-1).depth >= depth

                ) {

                    stack.pop();
                }

                const parent = stack.at(-1) ?? null;

                const path = [

                    ...stack.map(node => node.label),

                    label
                ];

                const node = {

                    ordinal: output.length,

                    label,

                    type,

                    depth,

                    path,

                    citation: path.map(value =>
                        `(${value})`
                    ).join(""),

                    parentOrdinal:
                        parent?.ordinal ?? null,

                    paragraphOrdinal: record.ordinal,

                    text: record.text,

                    status: "candidate"
                };

                output.push(node);

                stack.push(node);
            }
        }

        return output;
    }

    // ========================================================
    // 23. CROSS-REFERENCES
    // ========================================================

    function crossReferences(text) {

        const output = [];

        const pattern =
            /(?:\bSections?\s+|\bSecs?\.\s*|§{1,2}\s*)(\d+(?:\.\d+)*)(\s*(?:\([A-Za-z0-9]+\)\s*)*)/gi;

        for (const match of String(text).matchAll(pattern)) {

            output.push({

                ordinal: output.length,

                raw: match[0],

                targetSection: match[1],

                subdivision: norm(match[2]),

                offset: match.index,

                targetCode: null,

                targetVersion: null,

                resolutionStatus: "unresolved"
            });
        }

        return output;
    }

    // ========================================================
    // 24. LEGISLATIVE ANNOTATIONS
    // ========================================================

    function legislativeAnnotations(records) {

        return records

            .filter(record => record.annotation)

            .map(record => {

                const text = record.text;

                const statute = text.match(
                    /Stats\.\s*(\d{4})\s*,?\s*Ch\.\s*(\d+)(?:\s*,?\s*Sec\.\s*([\d.]+))?/i
                );

                const effective = text.match(
                    /Effective\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})/i
                );

                const operative = text.match(
                    /Operative\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})/i
                );

                return {

                    paragraphOrdinal: record.ordinal,

                    raw: text,

                    action: text.match(
                        /^\(?\s*(Added|Amended|Repealed|Enacted|Renumbered)/i
                    )?.[1] ?? null,

                    year: statute?.[1] ?? null,

                    chapter: statute?.[2] ?? null,

                    amendment: statute?.[3] ?? null,

                    effectiveDateRaw:
                        effective?.[1] ?? null,

                    operativeDateRaw:
                        operative?.[1] ?? null
                };
            });
    }

    // ========================================================
    // 25. ENACTED STATUTE
    // ========================================================

    function enactedStatute(args) {

        return {

            year: args.year,

            chapter: args.chapter,

            amendment: args.amendment,

            chapterCandidateId:
                `CA:STATS:${args.year}:${args.chapter}`,

            amendmentCandidateId:
                `CA:STATS:${args.year}:${args.chapter}:${args.amendment}`,

            legislativeSession: null,

            billId: null,

            resolutionStatus: "unresolved_session"
        };
    }

    // ========================================================
    // 26. AMENDMENT RELATIONSHIPS
    // ========================================================

    function amendments(sections) {

        return sections.map(section => ({

            sourceSection: section.sectionId,

            sourceVersion: section.versionCandidateId,

            targetAmendment:
                section.legislation.amendmentCandidateId,

            year: section.year,

            chapter: section.chapter,

            amendment: section.amendment,

            evidence: section.raw,

            status: "candidate"
        }));
    }

    // ========================================================
    // 27. BILL DISCOVERY
    // ========================================================

    function bills(doc = document, base = location.href) {

        const output = [];

        for (const link of links(doc, base)) {

            if (!link.url) continue;

            const target = new URL(link.url);

            const billId =
                target.searchParams.get("bill_id");

            if (target.origin !== ORIGIN || !billId) {

                continue;
            }

            output.push({

                billId,

                label: link.label,

                endpoint: target.pathname,

                url: target.href
            });
        }

        return output;
    }

    function billURLs(billId) {

        const endpoints = {

            navigation: "billNavClient",

            text: "billTextClient",

            history: "billHistoryClient",

            votes: "billVotesClient",

            analysis: "billAnalysisClient"
        };

        return Object.fromEntries(

            Object.entries(endpoints).map(([key, endpoint]) => {

                const target = new URL(
                    `/faces/${endpoint}.xhtml`,
                    ORIGIN
                );

                target.searchParams.set("bill_id", billId);

                return [key, target.href];
            })
        );
    }

    // ========================================================
    // 28. BILL VERSIONS
    // ========================================================

    function billVersions(doc = document, base = location.href) {

        const billId = new URL(base)
            .searchParams.get("bill_id");

        return all(doc, "option")

            .filter(option =>
                /^\d{5,}[A-Z]+\d+[A-Z]+$/
                    .test(option.value)
            )

            .map((option, ordinal) => ({

                ordinal,

                billId,

                versionId: option.value,

                label: norm(option.textContent),

                selected: option.selected,

                dateRaw: option.textContent.match(
                    /\d{1,2}\/\d{1,2}\/\d{4}/
                )?.[0] ?? null,

                stageCandidate: option.value.match(
                    /(INT|AMD|ENR|CHP)$/
                )?.[1] ?? null,

                sourceURL: base
            }));
    }

    // ========================================================
    // 29. BILL HISTORY
    // ========================================================

    function billHistory(doc = document, base = location.href) {

        if (!/billHistoryClient/i.test(new URL(base).pathname)) {

            return [];
        }

        const billId = new URL(base)
            .searchParams.get("bill_id");

        const output = [];

        for (const table of tables(doc)) {

            for (const row of table.rows) {

                const cells = row.map(cell => cell.text);

                const dateIndex = cells.findIndex(
                    text => /^\d{1,2}\/\d{1,2}\/\d{4}$/
                        .test(text)
                );

                if (dateIndex < 0) continue;

                output.push({

                    ordinal: output.length,

                    billId,

                    dateRaw: cells[dateIndex],

                    action: cells.slice(dateIndex + 1)
                        .join(" "),

                    cells,

                    sourceURL: base,

                    status: "table_row_candidate"
                });
            }
        }

        return output;
    }

    // ========================================================
    // 30. BILL VOTES
    // ========================================================

    function billVotes(doc = document, base = location.href) {

        if (!/billVotesClient/i.test(new URL(base).pathname)) {

            return [];
        }

        const billId = new URL(base)
            .searchParams.get("bill_id");

        return tables(doc).map(table => ({

            billId,

            tableOrdinal: table.ordinal,

            headers: table.rows
                .filter(row =>
                    row.some(cell => cell.tag === "th")
                )
                .map(row => row.map(cell => cell.text)),

            rows: table.rows,

            sourceURL: base,

            status: "vote_table_candidate"
        }));
    }

    // ========================================================
    // 31. BILL ANALYSIS
    // ========================================================

    function billAnalysis(doc = document, base = location.href) {

        if (!/billAnalysisClient/i.test(new URL(base).pathname)) {

            return [];
        }

        const billId = new URL(base)
            .searchParams.get("bill_id");

        return links(doc, base)

            .filter(link =>
                link.url &&
                /analysis|\.pdf(?:$|\?)/i.test(link.url)
            )

            .map(link => ({

                billId,

                label: link.label,

                url: link.url,

                sourceURL: base,

                status: "analysis_link_candidate"
            }));
    }

    // ========================================================
    // 32. LEGISLATIVE TABLES
    // ========================================================

    function tables(doc = document) {

        return all(doc, "table")
            .map((table, ordinal) => ({

                ordinal,

                id: table.id,

                caption: norm(table.caption?.textContent),

                rows: [...table.rows].map(row =>

                    [...row.cells].map(cell => ({

                        tag: cell.localName,

                        text: norm(cell.textContent),

                        colspan: cell.colSpan,

                        rowspan: cell.rowSpan,

                        html: cell.outerHTML
                    }))
                )
            }));
    }

    function legislative(doc = document, base = location.href) {

        return {

            billId: new URL(base)
                .searchParams.get("bill_id"),

            versions: billVersions(doc, base),

            history: billHistory(doc, base),

            votes: billVotes(doc, base),

            analysis: billAnalysis(doc, base),

            tables: tables(doc)
        };
    }

    // ========================================================
    // 33. COMPLETE DOCUMENT INSPECTION
    // ========================================================

    async function inspect(
        doc = document,
        base = location.href,
        options = {}
    ) {

        const sections = await statutes(doc, base);

        const inventory = {

            schemaVersion: VERSION,

            sourceURL: base,

            observedAt: stamp(),

            metadata: metadata(doc, base),

            forms: forms(doc, base),

            jsfCommands: jsfCommands(doc),

            javascript: javascript(doc, base),

            resources: resources(doc, base),

            resourceRegistry: resourceRegistry(doc, base),

            links: links(doc, base),

            navigation: navigation(doc, base),

            tabs: tabs(doc),

            codes: codes(doc),

            context: context(doc, base),

            hierarchy: hierarchy(doc, base),

            statutes: sections,

            amendments: amendments(sections),

            bills: bills(doc, base),

            legislative: legislative(doc, base),

            elements: xmlInventory(doc),

            tables: tables(doc)
        };

        if (options.fullDOM) {

            inventory.dom = domInventory(doc);
        }

        inventory.validation = validate(inventory);

        inventory.graph = graph(inventory);

        return inventory;
    }

    // ========================================================
    // 34. HTTP ACQUISITION
    // ========================================================

    async function acquire(target, options = {}) {

        const requestedURL = safeURL(target);

        const startedAt = stamp();

        const controller = new AbortController();

        const timeout = setTimeout(
            () => controller.abort(),
            CONFIG.timeout
        );

        state.controller = controller;

        try {

            const response = await fetch(requestedURL, {

                ...options,

                credentials: "same-origin",

                redirect: "error",

                signal: controller.signal
            });

            const bytes = await response.arrayBuffer();

            const contentType =
                response.headers.get("content-type") || "";

            const charset = contentType.match(
                /charset\s*=\s*["']?([^;"'\s]+)/i
            )?.[1] || "utf-8";

            let source;

            try {

                source = new TextDecoder(charset)
                    .decode(bytes);

            } catch {

                source = new TextDecoder("utf-8")
                    .decode(bytes);
            }

            const isHTML =
                /html|xhtml/i.test(contentType);

            const isXML =
                /xml/i.test(contentType) && !isHTML;

            const doc = isHTML || isXML

                ? new DOMParser().parseFromString(
                    source,
                    isHTML
                        ? "text/html"
                        : "application/xml"
                )

                : null;

            const capture = {

                captureId: crypto.randomUUID(),

                requestedURL,

                responseURL: response.url,

                method: options.method || "GET",

                status: response.status,

                ok: response.ok,

                headers: Object.fromEntries(
                    response.headers.entries()
                ),

                startedAt,

                capturedAt: stamp(),

                contentType,

                charset,

                byteLength: bytes.byteLength,

                sha256: await hash(bytes),

                bytes,

                html: isHTML ? source : null,

                sourceText: source,

                document: doc,

                inventory: doc && isHTML

                    ? await inspect(doc, response.url)

                    : doc

                        ? {
                            elements: xmlInventory(doc)
                        }

                        : null,

                verification: "response_received"
            };

            state.captures.push(capture);

            return capture;

        } catch (error) {

            errorRecord(error, {
                requestedURL
            });

            throw error;

        } finally {

            clearTimeout(timeout);

            state.controller = null;
        }
    }

    // ========================================================
    // 35. SEARCH CONFIGURATION
    // ========================================================

    const SEARCH = {

        expert: {

            form: "expertsearchformid",

            mode: "toctextcodeid",

            input: "toctextsectionid",

            extra: "articleid",

            submit: "expertsearchbtnid"
        },

        keyword: {

            form: "codeSearchForm",

            mode: "home_search_code_select",

            input: "home_search_code_num",

            extra: "and_one",

            submit: "execute_search"
        },

        bill: {

            form: "billheaderinit_form",

            mode: "quick_search_select_id",

            input: "searchall",

            extra: null,

            submit: "quick_search_submit"
        }
    };

    function prepareSearch(
        type,
        values,
        doc = document,
        base = location.href
    ) {

        const config = SEARCH[type];

        if (!config) {

            throw new Error("Unknown search type");
        }

        const form = id(doc, config.form);

        const field = suffix =>
            id(doc, `${config.form}:${suffix}`);

        if (!form || !field(config.submit)) {

            throw new Error("Search form unavailable");
        }

        const data = new FormData(
            form,
            field(config.submit)
        );

        if (!data.get("javax.faces.ViewState")) {

            throw new Error("Missing JSF ViewState");
        }

        const mode = field(config.mode);

        if (![...mode.options].some(option =>

            option.value === values.mode &&

            !option.disabled &&

            option.value !== "Select"

        )) {

            throw new Error("Invalid search mode");
        }

        data.set(mode.name, values.mode);

        data.set(
            field(config.input).name,
            values.input ?? ""
        );

        if (config.extra) {

            data.set(
                field(config.extra).name,
                values.extra ?? ""
            );
        }

        for (const [key, value] of data) {

            if (typeof value !== "string") {

                throw new Error("Unexpected file input");
            }

            const element = [...form.elements]
                .find(item => item.name === key);

            if (
                element?.maxLength >= 0 &&
                value.length > element.maxLength
            ) {

                throw new Error(`Input too long: ${key}`);
            }
        }

        return {

            url: safeURL(
                form.getAttribute("action") || base,
                base
            ),

            method: "POST",

            body: new URLSearchParams(data)
        };
    }

    async function search(
        type,
        values,
        doc = document,
        base = location.href
    ) {

        const request = prepareSearch(
            type,
            values,
            doc,
            base
        );

        return acquire(request.url, {

            method: request.method,

            body: request.body
        });
    }

    // ========================================================
    // 36. EXPERT, KEYWORD AND BILL SEARCH
    // ========================================================

    function section(code, number, article = "") {

        if (!norm(number)) {

            throw new Error("Section number required");
        }

        if (code === "CONS" && !norm(article)) {

            throw new Error("Constitutional article required");
        }

        return search("expert", {

            mode: code,

            input: number,

            extra: code === "CONS" ? article : ""
        });
    }

    function keyword(code, phrase, number = "") {

        if (!norm(phrase) && !norm(number)) {

            throw new Error("Search value required");
        }

        return search("keyword", {

            mode: code,

            input: number,

            extra: phrase
        });
    }

    function billNumber(query) {

        if (!norm(query)) {

            throw new Error("Bill number required");
        }

        return search("bill", {

            mode: "billNumber",

            input: query
        });
    }

    function billKeyword(query) {

        if (!norm(query)) {

            throw new Error("Bill keyword required");
        }

        return search("bill", {

            mode: "billKeyword",

            input: query
        });
    }

    // ========================================================
    // 37. OBSERVED JSF SECTION ACQUISITION
    // ========================================================

    async function acquireSection(
        section,
        doc = document,
        base = location.href
    ) {

        const prefix = "codesdistxtnavfrm";

        const field = suffix =>
            id(doc, `${prefix}:${suffix}`);

        const form = id(doc, prefix);

        const submitter = field("sendTreeNodeBtnId");

        if (!form || !submitter) {

            throw new Error("Section navigation form missing");
        }

        const ctx = context(doc, base);

        const code = section.code || ctx.code;

        const number = section.sectionRaw || section.section;

        if (!code || !number) {

            throw new Error("Section identity missing");
        }

        const data = new FormData(form, submitter);

        if (!data.get("javax.faces.ViewState")) {

            throw new Error("Missing JSF ViewState");
        }

        const destination = new URL(

            sectionURL(
                code,
                number,
                section.article || ctx.article
            )
        );

        // Preserve the actual source spelling:
        // op_statues, not op_statutes.

        const parameters = {

            op_statues: section.year,

            op_chapter: section.chapter,

            op_section: section.amendment,

            urlSendId:

                destination.pathname.split("/").pop() +

                destination.search
        };

        for (const [key, value] of Object.entries(parameters)) {

            const element = field(key);

            if (!element?.name) {

                throw new Error(`Missing JSF field: ${key}`);
            }

            data.set(element.name, value ?? "");
        }

        return acquire(

            safeURL(
                form.getAttribute("action") || base,
                base
            ),

            {

                method: "POST",

                body: new URLSearchParams(data)
            }
        );
    }

    // ========================================================
    // 38. SEQUENTIAL ACQUISITION QUEUE
    // ========================================================

    async function crawl(
        targets,
        {
            limit = CONFIG.limit,
            delay = CONFIG.delay
        } = {}
    ) {

        if (state.running) {

            throw new Error("Acquisition queue already running");
        }

        state.running = true;

        state.stopped = false;

        state.queue = unique(targets.filter(Boolean))
            .slice(0, Math.max(0, limit));

        const output = [];

        try {

            for (const target of state.queue) {

                if (state.stopped) break;

                try {

                    const capture = await acquire(target);

                    output.push(capture);

                    console.log(

                        `[LegInfo] ${capture.status}`,

                        target
                    );

                    if (!capture.ok) {

                        break;
                    }

                } catch (error) {

                    console.error(error);

                    break;
                }

                await sleep(Math.max(1000, delay));
            }

        } finally {

            state.running = false;
        }

        return output;
    }

    function stop() {

        state.stopped = true;

        state.controller?.abort();
    }

    async function crawlSections(options = {}) {

        const sections = await statutes();

        return crawl(
            sections.map(section => section.url),
            options
        );
    }

    async function crawlBill(billId, options = {}) {

        return crawl(
            Object.values(billURLs(billId)),
            options
        );
    }

    // ========================================================
    // 39. RELATIONSHIP GRAPH
    // ========================================================

    function graph(inventory) {

        const nodes = new Map();

        const edges = [];

        const addNode = (nodeId, type, data = {}) => {

            if (!nodes.has(nodeId)) {

                nodes.set(nodeId, {

                    id: nodeId,

                    type,

                    ...data
                });
            }
        };

        const addEdge = (
            source,
            target,
            type,
            data = {}
        ) => {

            edges.push({

                source,

                target,

                type,

                ...data
            });
        };

        for (const node of inventory.hierarchy ?? []) {

            addNode(node.nodeId, "hierarchy", node);

            if (node.parentNodeId) {

                addEdge(
                    node.parentNodeId,
                    node.nodeId,
                    "CONTAINS_CANDIDATE"
                );
            }
        }

        for (const section of inventory.statutes ?? []) {

            addNode(section.sectionId, "section");

            addNode(
                section.versionCandidateId,
                "version_candidate"
            );

            addEdge(
                section.sectionId,
                section.versionCandidateId,
                "HAS_VERSION_CANDIDATE"
            );

            if (section.parentNodeId) {

                addEdge(
                    section.parentNodeId,
                    section.sectionId,
                    "CONTAINS_CANDIDATE"
                );
            }

            const amendment =
                section.legislation.amendmentCandidateId;

            addNode(amendment, "amendment_candidate");

            addEdge(
                amendment,
                section.versionCandidateId,
                "AMENDS_CANDIDATE"
            );

            for (const reference of section.crossReferences) {

                const target =
                    `UNRESOLVED:${reference.targetSection}`;

                addNode(target, "unresolved_reference");

                addEdge(
                    section.versionCandidateId,
                    target,
                    "REFERENCES_CANDIDATE",
                    {
                        evidence: reference.raw
                    }
                );
            }
        }

        for (const bill of inventory.bills ?? []) {

            addNode(bill.billId, "bill");

            addNode(bill.url, "bill_document");

            addEdge(
                bill.billId,
                bill.url,
                "HAS_DOCUMENT_LINK"
            );
        }

        for (const version of
            inventory.legislative?.versions ?? []
        ) {

            addNode(version.versionId, "bill_version");

            if (version.billId) {

                addNode(version.billId, "bill");

                addEdge(
                    version.billId,
                    version.versionId,
                    "HAS_BILL_VERSION"
                );
            }
        }

        return {

            nodes: [...nodes.values()],

            edges
        };
    }

    // ========================================================
    // 40. VALIDATION
    // ========================================================

    function validate(inventory) {

        const warnings = [];

        const sectionIds = new Set();

        for (const section of inventory.statutes ?? []) {

            if (!section.code) {

                warnings.push({

                    section: section.sectionId,

                    issue: "missing_code"
                });
            }

            if (!section.text) {

                warnings.push({

                    section: section.sectionId,

                    issue: "empty_statutory_text"
                });
            }

            if (sectionIds.has(section.sectionId)) {

                warnings.push({

                    section: section.sectionId,

                    issue: "repeated_section_observation"
                });
            }

            sectionIds.add(section.sectionId);

            if (!section.year || !section.chapter) {

                warnings.push({

                    section: section.sectionId,

                    issue: "missing_legislative_metadata"
                });
            }
        }

        return warnings;
    }

    // ========================================================
    // 41. INDEXEDDB STORAGE
    // ========================================================

    function openDatabase() {

        return new Promise((resolve, reject) => {

            const request = indexedDB.open(

                CONFIG.database,

                CONFIG.databaseVersion
            );

            request.onupgradeneeded = () => {

                const db = request.result;

                if (!db.objectStoreNames.contains(CONFIG.store)) {

                    db.createObjectStore(

                        CONFIG.store,

                        {
                            keyPath: "captureId"
                        }
                    );
                }
            };

            request.onsuccess = () =>
                resolve(request.result);

            request.onerror = () =>
                reject(request.error);
        });
    }

    async function persist() {

        const db = await openDatabase();

        try {

            await new Promise((resolve, reject) => {

                const transaction = db.transaction(
                    CONFIG.store,
                    "readwrite"
                );

                const store = transaction.objectStore(
                    CONFIG.store
                );

                transaction.oncomplete = resolve;

                transaction.onerror = () =>
                    reject(transaction.error);

                transaction.onabort = () =>
                    reject(transaction.error);

                for (const capture of state.captures) {

                    const {
                        document,
                        ...record
                    } = capture;

                    store.put(record);
                }
            });

            return {

                saved: state.captures.length,

                database: CONFIG.database
            };

        } finally {

            db.close();
        }
    }

    async function storedCaptures() {

        const db = await openDatabase();

        try {

            return await new Promise((resolve, reject) => {

                const request = db.transaction(
                    CONFIG.store,
                    "readonly"
                ).objectStore(CONFIG.store).getAll();

                request.onsuccess = () =>
                    resolve(request.result);

                request.onerror = () =>
                    reject(request.error);
            });

        } finally {

            db.close();
        }
    }

    // ========================================================
    // 42. DOWNLOAD AND JSON EXPORT
    // ========================================================

    function download(
        data,
        filename,
        type = "application/json"
    ) {

        const content = type === "application/json"

            ? JSON.stringify(data, null, 2)

            : data;

        const blob = new Blob(
            [content],
            { type }
        );

        const objectURL = URL.createObjectURL(blob);

        const anchor = document.createElement("a");

        anchor.href = objectURL;

        anchor.download = filename;

        anchor.click();

        setTimeout(
            () => URL.revokeObjectURL(objectURL),
            3000
        );
    }

    function manifest() {

        return state.captures.map(capture => {

            const {

                document,

                bytes,

                html,

                sourceText,

                inventory,

                ...metadata

            } = capture;

            return metadata;
        });
    }

    // ========================================================
    // 43. JSONL EXPORT
    // ========================================================

    function jsonl(records) {

        return records
            .map(record => JSON.stringify(record))
            .join("\n");
    }

    function exportJSONL(records, filename) {

        download(
            jsonl(records),
            filename,
            "application/x-ndjson"
        );
    }

    // ========================================================
    // 44. CSV EXPORT
    // ========================================================

    function csv(records) {

        if (!records.length) return "";

        const keys = unique(
            records.flatMap(Object.keys)
        );

        const quote = value => {

            let text = typeof value === "object" &&
                value !== null

                    ? JSON.stringify(value)

                    : String(value ?? "");

            // Prevent spreadsheet formula interpretation.

            if (/^[=+\-@\t\r]/.test(text)) {

                text = "'" + text;
            }

            return '"' +
                text.replace(/"/g, '""') +
                '"';
        };

        return [

            keys.map(quote).join(","),

            ...records.map(record =>

                keys.map(key => quote(record[key]))
                    .join(",")
            )

        ].join("\r\n");
    }

    // ========================================================
    // 45. HTML SOURCE EXPORT
    // ========================================================

    function saveDOM() {

        download(

            document.documentElement.outerHTML,

            "LEGINFO_DOM.html",

            "text/html"
        );
    }

    function saveSource(capture) {

        if (!capture.bytes) {

            throw new Error("Capture bytes unavailable");
        }

        download(

            capture.bytes,

            capture.sha256 + ".bin",

            "application/octet-stream"
        );
    }

    // ========================================================
    // 46. XML EXPORT
    // ========================================================

    function saveXML() {

        download(

            new XMLSerializer()
                .serializeToString(document),

            "LEGINFO_DOM.xml",

            "application/xml"
        );
    }

    // ========================================================
    // 47. SQLITE-COMPATIBLE SQL EXPORT
    // ========================================================

    /**
     * Export a normalized staging database.
     *
     * SQLite execution occurs outside the browser.
     * Source JSON remains available for reprocessing.
     */

    function sqlLiteral(value) {

        if (value === null || value === undefined) {

            return "NULL";
        }

        if (typeof value === "number") {

            return Number.isFinite(value)

                ? String(value)

                : "NULL";
        }

        if (typeof value === "boolean") {

            return value ? "1" : "0";
        }

        const text = typeof value === "object"

            ? JSON.stringify(value)

            : String(value);

        // SQLite text literals cannot safely contain NUL.

        if (text.includes("\0")) {

            const hex = [...new TextEncoder().encode(text)]
                .map(byte =>
                    byte.toString(16).padStart(2, "0")
                )
                .join("");

            return `CAST(X'${hex}' AS TEXT)`;
        }

        return "'" + text.replace(/'/g, "''") + "'";
    }

    function sql(inventory) {

        const output = [

            "PRAGMA foreign_keys = ON;",

            "BEGIN TRANSACTION;",

            `CREATE TABLE IF NOT EXISTS source_inventory (
                source_url TEXT NOT NULL,
                observed_at TEXT NOT NULL,
                payload TEXT NOT NULL,
                PRIMARY KEY(source_url, observed_at)
            );`,

            `CREATE TABLE IF NOT EXISTS statute (
                section_id TEXT PRIMARY KEY,
                code TEXT,
                section_number TEXT
            );`,

            `CREATE TABLE IF NOT EXISTS section_version (
                version_id TEXT PRIMARY KEY,
                section_id TEXT NOT NULL,
                content_hash TEXT,
                body TEXT,
                payload TEXT,
                FOREIGN KEY(section_id)
                    REFERENCES statute(section_id)
            );`,

            `CREATE TABLE IF NOT EXISTS paragraph (
                version_id TEXT NOT NULL,
                ordinal INTEGER NOT NULL,
                body TEXT,
                annotation INTEGER,
                payload TEXT,
                PRIMARY KEY(version_id, ordinal),
                FOREIGN KEY(version_id)
                    REFERENCES section_version(version_id)
            );`,

            `CREATE TABLE IF NOT EXISTS cross_reference (
                version_id TEXT NOT NULL,
                ordinal INTEGER NOT NULL,
                target_section TEXT,
                raw_reference TEXT,
                payload TEXT,
                PRIMARY KEY(version_id, ordinal),
                FOREIGN KEY(version_id)
                    REFERENCES section_version(version_id)
            );`,

            `CREATE TABLE IF NOT EXISTS legislative_amendment (
                amendment_id TEXT PRIMARY KEY,
                year TEXT,
                chapter TEXT,
                amendment TEXT,
                payload TEXT
            );`,

            `CREATE TABLE IF NOT EXISTS section_amendment (
                version_id TEXT NOT NULL,
                amendment_id TEXT NOT NULL,
                status TEXT,
                PRIMARY KEY(version_id, amendment_id),
                FOREIGN KEY(version_id)
                    REFERENCES section_version(version_id),
                FOREIGN KEY(amendment_id)
                    REFERENCES legislative_amendment(amendment_id)
            );`,

            `CREATE TABLE IF NOT EXISTS bill_version (
                version_id TEXT PRIMARY KEY,
                bill_id TEXT,
                label TEXT,
                payload TEXT
            );`,

            `CREATE TABLE IF NOT EXISTS bill_history (
                bill_id TEXT,
                date_raw TEXT,
                action TEXT,
                payload TEXT,
                UNIQUE(bill_id, date_raw, action)
            );`,

            `CREATE TABLE IF NOT EXISTS inventory_record (
                source_url TEXT,
                observed_at TEXT,
                kind TEXT,
                ordinal INTEGER,
                payload TEXT,
                PRIMARY KEY(
                    source_url,
                    observed_at,
                    kind,
                    ordinal
                )
            );`,

            `CREATE VIRTUAL TABLE IF NOT EXISTS legal_fts
             USING fts5(
                identity UNINDEXED,
                body
             );`
        ];

        const insert = (table, values) => {

            output.push(

                `INSERT OR IGNORE INTO ${table} VALUES (` +

                values.map(sqlLiteral).join(", ") +

                ");"
            );
        };

        insert("source_inventory", [

            inventory.sourceURL,

            inventory.observedAt,

            inventory
        ]);

        for (const section of inventory.statutes ?? []) {

            insert("statute", [

                section.sectionId,

                section.code,

                section.section
            ]);

            insert("section_version", [

                section.versionCandidateId,

                section.sectionId,

                section.contentHash,

                section.text,

                section
            ]);

            for (const paragraph of section.paragraphs) {

                insert("paragraph", [

                    section.versionCandidateId,

                    paragraph.ordinal,

                    paragraph.text,

                    paragraph.annotation,

                    paragraph
                ]);
            }

            for (const reference of section.crossReferences) {

                insert("cross_reference", [

                    section.versionCandidateId,

                    reference.ordinal,

                    reference.targetSection,

                    reference.raw,

                    reference
                ]);
            }

            const amendment = section.legislation;

            insert("legislative_amendment", [

                amendment.amendmentCandidateId,

                amendment.year,

                amendment.chapter,

                amendment.amendment,

                amendment
            ]);

            insert("section_amendment", [

                section.versionCandidateId,

                amendment.amendmentCandidateId,

                amendment.resolutionStatus
            ]);

            output.push(

                "DELETE FROM legal_fts WHERE identity = " +

                sqlLiteral(section.versionCandidateId) +

                ";"
            );

            insert("legal_fts", [

                section.versionCandidateId,

                section.text
            ]);
        }

        for (const version of
            inventory.legislative?.versions ?? []
        ) {

            insert("bill_version", [

                version.versionId,

                version.billId,

                version.label,

                version
            ]);
        }

        for (const event of
            inventory.legislative?.history ?? []
        ) {

            insert("bill_history", [

                event.billId,

                event.dateRaw,

                event.action,

                event
            ]);
        }

        // Preserve remaining structured application records.

        for (const [kind, records] of Object.entries(inventory)) {

            if (!Array.isArray(records)) continue;

            records.forEach((record, ordinal) => {

                insert("inventory_record", [

                    inventory.sourceURL,

                    inventory.observedAt,

                    kind,

                    ordinal,

                    record
                ]);
            });
        }

        insert("inventory_record", [

            inventory.sourceURL,

            inventory.observedAt,

            "javascript",

            0,

            inventory.javascript
        ]);

        insert("inventory_record", [

            inventory.sourceURL,

            inventory.observedAt,

            "legislative",

            0,

            inventory.legislative
        ]);

        output.push("COMMIT;");

        return output.join("\n");
    }

    // ========================================================
    // 48. COMPLETE BUNDLE
    // ========================================================

    async function exportBundle(inventory = null) {

        inventory = inventory || await inspect(
            document,
            location.href,
            { fullDOM: true }
        );

        const bundle = {

            schemaVersion: VERSION,

            exportedAt: stamp(),

            inventory,

            captures: state.captures.map(serializeCapture),

            manifest: manifest(),

            errors: state.errors
        };

        download(
            bundle,
            "LEGINFO_COMPLETE_BUNDLE.json"
        );

        return bundle;
    }

    async function exportAll() {

        const inventory = await inspect(

            document,

            location.href,

            { fullDOM: true }
        );

        await exportBundle(inventory);

        exportJSONL(

            inventory.statutes,

            "LEGINFO_STATUTES.jsonl"
        );

        download(

            csv(inventory.statutes),

            "LEGINFO_STATUTES.csv",

            "text/csv"
        );

        download(

            sql(inventory),

            "LEGINFO_DATABASE.sql",

            "text/plain"
        );

        download(

            inventory.graph,

            "LEGINFO_GRAPH.json"
        );

        return inventory;
    }

    async function report() {

        const inventory = await inspect();

        const summary = {

            version: VERSION,

            sourceURL: inventory.sourceURL,

            forms: inventory.forms.length,

            fields: inventory.forms.reduce(
                (sum, form) => sum + form.fields.length,
                0
            ),

            scripts: inventory.javascript.scripts.length,

            functions: inventory.javascript.scripts.reduce(
                (sum, script) => sum + script.functions.length,
                0
            ),

            handlers: inventory.javascript.handlers.length,

            resources: inventory.resources.length,

            codes: inventory.codes.length,

            hierarchy: inventory.hierarchy.length,

            sections: inventory.statutes.length,

            paragraphs: inventory.statutes.reduce(
                (sum, section) =>
                    sum + section.paragraphs.length,
                0
            ),

            crossReferences: inventory.statutes.reduce(
                (sum, section) =>
                    sum + section.crossReferences.length,
                0
            ),

            billVersions:
                inventory.legislative.versions.length,

            billHistory:
                inventory.legislative.history.length,

            captures: state.captures.length,

            warnings: inventory.validation.length,

            errors: state.errors.length
        };

        console.table(summary);

        return summary;
    }

    // ========================================================
    // 49. PUBLIC API
    // ========================================================

    return {

        VERSION,

        CONFIG,

        state,

        // Utilities and integrity

        hash,

        base64,

        fromBase64,

        verifyCapture,

        // DOM / XML

        inspect,

        metadata,

        domInventory,

        xmlInventory,

        parseXML,

        // Forms / JSF

        forms,

        formField,

        parseCommand,

        jsfCommands,

        prepareSearch,

        // JavaScript

        javascript,

        extractFunctions,

        eventHandlers,

        // Resources / Navigation

        resources,

        resourceRegistry,

        links,

        navigation,

        tabs,

        // Statutory extraction

        codes,

        context,

        sectionURL,

        sectionArgs,

        hierarchy,

        statutes,

        paragraphs,

        subdivisions,

        crossReferences,

        legislativeAnnotations,

        enactedStatute,

        amendments,

        // Legislative extraction

        bills,

        billURLs,

        billVersions,

        billHistory,

        billVotes,

        billAnalysis,

        legislative,

        tables,

        // Acquisition

        acquire,

        acquireSection,

        search,

        section,

        keyword,

        billNumber,

        billKeyword,

        crawl,

        crawlSections,

        crawlBill,

        stop,

        // Database

        persist,

        storedCaptures,

        // Relationships and validation

        graph,

        validate,

        report,

        // Export

        download,

        manifest,

        serializeCapture,

        jsonl,

        exportJSONL,

        csv,

        sql,

        saveDOM,

        saveXML,

        saveSource,

        exportBundle,

        exportAll
    };

})();

// ============================================================
// 50. INITIALIZATION
// ============================================================

(async () => {

    console.log(
        "============================================"
    );

    console.log(
        "LEGINFO UNIFIED",
        LegInfo.VERSION
    );

    console.log(
        "============================================"
    );

    try {

        window.leginfoInventory = await LegInfo.inspect();

        console.log(

            "FULL INVENTORY",

            window.leginfoInventory
        );

        await LegInfo.report();

        console.table(
            window.leginfoInventory.hierarchy
        );

        console.table(

            window.leginfoInventory.statutes.map(section => ({

                section: section.sectionId,

                year: section.year,

                chapter: section.chapter,

                amendment: section.amendment,

                paragraphs: section.paragraphs.length,

                references: section.crossReferences.length
            }))
        );

        console.log(
            "Ready: await LegInfo.exportAll()"
        );

    } catch (error) {

        console.error(
            "LegInfo initialization failed:",
            error
        );
    }

})();
