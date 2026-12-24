/* LEGINFO — UNIFIED DYNAMIC STATUTORY EXTRACTOR
 * Current page only.
 * No hardcoded statute-to-bill registry.
 * Includes statutory hierarchy, recursive subdivisions,
 * statutory text, bill relationships, temporal metadata,
 * cross-references and URLs.
 */

(() => {

    "use strict";

    const normalize = value =>
        String(value ?? "").replace(/\s+/g, " ").trim();

    const origin =
        "https://leginfo.legislature.ca.gov";

    const archiveIndex =
        "https://clerk.assembly.ca.gov/archive-list?field_archive_type_value=Statutes";

    const statuteSearch =
        "https://leginfo.public.ca.gov/statute.html";

    // ==========================================
    // CODE IDENTIFIER VOCABULARY
    // ==========================================

    const codeMap = {

        "civil code": "CIV",
        "code of civil procedure": "CCP",
        "probate code": "PROB",
        "government code": "GOV",
        "evidence code": "EVID",
        "penal code": "PEN",
        "elections code": "ELEC",
        "family code": "FAM",
        "vehicle code": "VEH",
        "business and professions code": "BPC",
        "health and safety code": "HSC",
        "labor code": "LAB",
        "education code": "EDC",
        "welfare and institutions code": "WIC",
        "commercial code": "COM",
        "corporations code": "CORP",
        "financial code": "FIN",
        "insurance code": "INS",
        "revenue and taxation code": "RTC",
        "public utilities code": "PUC",
        "public resources code": "PRC",
        "water code": "WAT",
        "streets and highways code": "SHC",
        "food and agricultural code": "FAC",
        "fish and game code": "FGC",
        "military and veterans code": "MVC",
        "harbors and navigation code": "HNC",
        "public contract code": "PCC",
        "unemployment insurance code": "UIC",
        "civil procedure code": "CCP",
        "constitution": "CONS"
    };

    // ==========================================
    // DIRECT STATUTE URL GENERATOR
    // ==========================================

    function sectionURL(code, section, article = "") {

        if (!code || !section) return null;

        const url = new URL(
            "/faces/codes_displaySection.xhtml",
            origin
        );

        url.searchParams.set("lawCode", code);

        url.searchParams.set(
            "sectionNum",
            String(section).replace(/\.$/, "") + "."
        );

        if (code === "CONS" && article) {

            url.searchParams.set(
                "article",
                article
            );
        }

        return url.href;
    }

    // ==========================================
    // DYNAMIC BILL RESOLUTION
    // ==========================================

    function resolveBill(
        year,
        chapter,
        annotation = ""
    ) {

        const citations = [
            ...annotation.matchAll(
                /(?:Stats\.|Code Amendments)\s*(\d{4}),\s*Ch\.\s*(\d+)(?:,\s*Sec\.\s*(\d+(?:\.\d+)*))?/gi
            )
        ];

        for (let i = 0; i < citations.length; i++) {

            const citation = citations[i];

            if (
                String(citation[1]) !== String(year) ||
                String(citation[2]) !== String(chapter)
            ) {
                continue;
            }

            const start =
                citation.index + citation[0].length;

            const end =
                citations[i + 1]?.index ??
                annotation.length;

            const followingText =
                annotation.slice(start, end);

            const match = followingText.match(
                /^\s*\.?\s*\)?\s*\(\s*((?:AB|SB)\s*\d+)\s*\)/i
            );

            if (match) {

                return match[1]
                    .replace(/\s/g, "")
                    .toUpperCase();
            }
        }

        return null;
    }

    // ==========================================
    // DYNAMIC BILL AND ARCHIVAL URL GENERATOR
    // ==========================================

    function archiveURLs(
        year,
        chapter,
        annotation = ""
    ) {

        const bill = resolveBill(
            year,
            chapter,
            annotation
        );

        const y = Number(year);

        const start =
            y % 2 === 0 ? y - 1 : y;

        const candidates = {};

        let billId = null;

        if (bill && Number.isInteger(y)) {

            billId =
                `${start}${start + 1}0${bill}`;

            const url = new URL(
                "/faces/billNavClient.xhtml",
                origin
            );

            url.searchParams.set("bill_id", billId);

            candidates.bill = url.href;

            const [, type, number] =
                bill.match(/^([AS]B)(\d+)$/);

            const n = Number(number);

            const low =
                Math.floor((n - 1) / 50) * 50 + 1;

            const range =
                `${String(low).padStart(4, "0")}-` +
                `${String(low + 49).padStart(4, "0")}`;

            const session =
                `${String(start).slice(-2)}-` +
                `${String(start + 1).slice(-2)}`;

            const chamber =
                type === "AB" ? "asm" : "sen";

            candidates.archiveDirectory =
                `https://www.leginfo.ca.gov/pub/` +
                `${session}/bill/${chamber}/` +
                `${type.toLowerCase()}_${range}/`;
        }

        return {

            bill,

            billId,

            billResolution: bill
                ? "explicit_annotation"
                : "unresolved",

            chapteredDate: null,

            archivalURLs: {},

            candidateURLs: candidates,

            statuteSearch,

            statuteArchives: archiveIndex,

            lookup: {

                year: String(year),

                chapter: String(chapter),

                searchURL:
                    "https://leginfo.legislature.ca.gov/faces/billSearchClient.xhtml"
            }
        };
    }

    // ==========================================
    // LEGISLATIVE REFERENCES
    // ==========================================

    function legislativeReferences(annotation) {

        const matches = [
            ...annotation.matchAll(
                /\b(Stats\.|Code Amendments)\s*(\d{4}),\s*Ch\.\s*(\d+)(?:,\s*Sec\.\s*(\d+(?:\.\d+)*))?/gi
            )
        ];

        return matches.map(match => ({

            sourceKind: match[1],

            year: match[2],

            chapter: match[3],

            amendmentSection:
                match[4] ?? null,

            statuteId:
                `CA:STATS:${match[2]}:${match[3]}`,

            amendmentId: match[4]
                ? `CA:STATS:${match[2]}:${match[3]}:${match[4]}`
                : null,

            matchedText: match[0],

            sourceOffset: match.index,

            ...archiveURLs(
                match[2],
                match[3],
                annotation
            )
        }));
    }

    // ==========================================
    // TEMPORAL EVENTS
    // ==========================================

    function temporalEvents(annotation) {

        const pattern =
            /\b(Amending action operative|Amended section operative|Effective|Operative|Repealed as of)\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})/gi;

        return [
            ...annotation.matchAll(pattern)
        ].map(match => {

            const date = new Date(
                match[2] + " UTC"
            );

            return {

                type: match[1]
                    .toLowerCase()
                    .replaceAll(" ", "_"),

                date: Number.isNaN(date.getTime())
                    ? null
                    : date.toISOString().slice(0, 10),

                matchedText: match[0],

                sourceOffset: match.index
            };
        });
    }

    // ==========================================
    // STATUTORY HEADING PARSER
    // ==========================================

    function parseHeading(element, lawCode) {

        const label = normalize(
            element.textContent
        );

        const annotation = normalize(
            element.parentElement
                ?.querySelector("i")?.textContent
        );

        const match = label.match(
            /^(DIVISION|PART|TITLE|CHAPTER|ARTICLE)\s+([\w.-]+)\s*(.*)$/i
        );

        let node;

        if (!match) {

            node = {

                type:
                    element.tagName === "H3" &&
                    label.endsWith("- " + lawCode)
                        ? "CODE"
                        : "UNCLASSIFIED_HEADING",

                number: lawCode,

                title: label,

                label,

                range: null
            };

        } else {

            node = {

                type:
                    match[1].toUpperCase(),

                number:
                    match[2].replace(/\.$/, ""),

                title:
                    match[3]
                        .replace(/\[[^\]]+\]/g, "")
                        .trim(),

                label,

                range:
                    label.match(/\[([^\]]+)\]/)?.[1]
                    ?? null
            };
        }

        return {

            ...node,

            headingTag: element.tagName,

            sourceIndent:
                element.parentElement?.style?.textIndent
                || null,

            legislativeHistory:
                annotation || null,

            legislativeReferences:
                legislativeReferences(annotation)
        };
    }

    // ==========================================
    // HIERARCHY STACK
    // ==========================================

    function updateHierarchy(stack, node) {

        if (node.type === "CODE") {

            stack.length = 0;

        } else {

            const index = stack.findIndex(
                item => item.type === node.type
            );

            if (index >= 0) {

                stack.splice(index);
            }
        }

        stack.push(node);
    }

    // ==========================================
    // SUBDIVISION CLASSIFICATION
    // ==========================================

    function classify(label, stack) {

        if (/^\d+$/.test(label)) {

            return {
                depth: 1,
                type: "paragraph"
            };
        }

        if (
            /^[ivxlcdm]+$/.test(label) &&
            (
                label.length > 1 ||
                stack.some(node => node.depth === 2)
            )
        ) {

            return {
                depth: 3,
                type: "clause",
                ambiguous: label.length === 1
            };
        }

        if (
            /^[IVXLCDM]+$/.test(label) &&
            stack.some(node => node.depth === 3)
        ) {

            return {
                depth: 4,
                type: "subclause",
                ambiguous: label.length === 1
            };
        }

        if (/^[A-Z]$/.test(label)) {

            return {
                depth: 2,
                type: "subparagraph"
            };
        }

        if (/^[a-z]+$/.test(label)) {

            return {
                depth: 0,
                type: "subdivision"
            };
        }

        return {

            depth: 0,

            type: "unknown",

            ambiguous: true
        };
    }

    // ==========================================
    // CROSS-REFERENCE EXTRACTION
    // ==========================================

    function extractCrossReferences(
        text,
        lawCode,
        sectionId,
        sourceNodeId = null
    ) {

        const references = [];

        const number =
            "\\d+(?:\\.\\d+)*";

        const list =
            `${number}(?:\\s*(?:,\\s*` +
            `(?:(?:and|or)\\s+)?|` +
            `(?:and|or|to|through)\\s+|` +
            `[-–—]\\s*)${number})*`;

        const pattern = new RegExp(
            `\\bSections?\\s+(${list})`,
            "gi"
        );

        const codeSuffix = new RegExp(

            "^\\s*\\)?\\s*" +

            "(?:(?:of\\s+" +

            "(?:Division|Part|Title|Chapter|Article)" +

            "\\s+[\\d.]+)\\s*)*" +

            "of\\s+(?:the\\s+)?" +

            "([A-Za-z][A-Za-z ]{1,60}?\\bCode)\\b",

            "i"
        );

        for (const match of text.matchAll(pattern)) {

            const listText = match[1];

            const suffix = text.slice(
                match.index + match[0].length
            ).match(codeSuffix);

            const explicitCode =
                suffix?.[1]?.trim() ?? null;

            const targetCode = explicitCode
                ? codeMap[explicitCode.toLowerCase()] ?? null
                : lawCode;

            const codeResolution = explicitCode
                ? targetCode
                    ? "explicit_code"
                    : "unknown_explicit_code"
                : "inferred_current_code";

            const prefix = text
                .slice(0, match.index)
                .match(
                    /\b(?:subdivision|paragraph|subparagraph|clause|subclause)\s+((?:\([A-Za-z0-9]+\)\s*)+)of\s*$/i
                );

            const subdivision = prefix
                ? prefix[1].replace(/\s/g, "")
                : null;

            const common = {

                source: sectionId,

                sourceNodeId,

                explicitCode,

                targetCode,

                codeResolution,

                targetSubdivision: subdivision,

                matchedText:
                    (prefix?.[0] ?? "") +
                    match[0] +
                    (suffix?.[0] ?? ""),

                sourceOffset:
                    match.index -
                    (prefix?.[0]?.length ?? 0)
            };

            // RANGE REFERENCES

            if (
                /\b(?:to|through)\b|[-–—]/i
                    .test(listText)
            ) {

                const endpoints = [
                    ...listText.matchAll(
                        new RegExp(number, "g")
                    )
                ].map(item => item[0]);

                references.push({

                    ...common,

                    relation: "REFERENCES_RANGE",

                    target: null,

                    targetSection: null,

                    rangeStart:
                        endpoints[0] ?? null,

                    rangeEnd:
                        endpoints.at(-1) ?? null,

                    rawRange: listText,

                    resolution: "range_not_expanded",

                    url: null,

                    endpointURLs:
                        endpoints.map(item =>
                            sectionURL(targetCode, item)
                        )
                });

                continue;
            }

            // INDIVIDUAL AND COMPOUND REFERENCES

            for (const item of listText.matchAll(
                new RegExp(number, "g")
            )) {

                const targetSection = item[0];

                references.push({

                    ...common,

                    relation: "REFERENCES",

                    targetSection,

                    target: targetCode
                        ? `${targetCode}:${targetSection}${subdivision ?? ""}`
                        : null,

                    url: sectionURL(
                        targetCode,
                        targetSection
                    )
                });
            }
        }

        // INTERNAL SUBDIVISION REFERENCES

        const localPattern =
            /\b(subdivision|paragraph|subparagraph|clause|subclause)\s+((?:\([A-Za-z0-9]+\)\s*)+)/gi;

        for (const match of text.matchAll(localPattern)) {

            const followingText = text.slice(
                match.index + match[0].length
            );

            if (
                /^\s*of\s+Sections?\b/i
                    .test(followingText)
            ) {
                continue;
            }

            references.push({

                source: sectionId,

                sourceNodeId,

                relation: "REFERENCES_LOCAL_MARKER",

                target: null,

                targetSection:
                    sectionId.split(":").at(-1),

                targetCode: lawCode,

                targetSubdivision:
                    match[2].replace(/\s/g, ""),

                markerKind:
                    match[1].toLowerCase(),

                resolution:
                    "parent_path_not_inferred",

                matchedText:
                    match[0].trim(),

                sourceOffset:
                    match.index
            });
        }

        return references;
    }

    // ==========================================
    // RECURSIVE SUBDIVISION TREE
    // ==========================================

    function buildSubdivisionTree(
        container,
        versionId,
        sectionId,
        lawCode
    ) {

        const nodes = [];

        const stack = [];

        const introduction = [];

        const flatParagraphs = [];

        const warnings = [];

        const crossReferences = [];

        const usedIds = new Map();

        let sourceOrder = 0;

        for (const paragraph of container.querySelectorAll(
            ":scope > p"
        )) {

            const originalText = normalize(
                paragraph.textContent
            );

            if (!originalText) continue;

            if (
                paragraph.querySelector("i") &&
                /^\((Amended|Added|Repealed)/i
                    .test(originalText)
            ) {
                continue;
            }

            sourceOrder++;

            const markers = [];

            let remaining = originalText;

            while (true) {

                const match = remaining.match(
                    /^\(([a-zA-Z0-9]+)\)\s*/
                );

                if (!match) break;

                markers.push(match[1]);

                remaining = remaining
                    .slice(match[0].length)
                    .trim();
            }

            // PRESERVE UNLABELED TEXT

            if (!markers.length) {

                const current = stack.at(-1);

                if (current) {

                    current.continuations.push(
                        originalText
                    );

                    current.crossReferences.push(
                        ...extractCrossReferences(
                            originalText,
                            lawCode,
                            sectionId,
                            current.id
                        )
                    );

                } else {

                    introduction.push(
                        originalText
                    );

                    crossReferences.push(
                        ...extractCrossReferences(
                            originalText,
                            lawCode,
                            sectionId,
                            versionId
                        )
                    );
                }

                continue;
            }

            // BUILD NESTED SUBDIVISION NODES

            markers.forEach((label, index) => {

                const classification = classify(
                    label,
                    stack
                );

                while (
                    stack.length &&
                    stack.at(-1).depth >=
                        classification.depth
                ) {
                    stack.pop();
                }

                const parent =
                    stack.at(-1) ?? null;

                const path = [

                    ...(parent?.path ?? []),

                    label
                ];

                const reference = path.map(
                    value => `(${value})`
                ).join("");

                const baseId =
                    `${versionId}:${reference}`;

                const occurrence =
                    (usedIds.get(baseId) ?? 0) + 1;

                usedIds.set(baseId, occurrence);

                const id = occurrence === 1
                    ? baseId
                    : `${baseId}:occurrence:${occurrence}`;

                if (occurrence > 1) {

                    warnings.push({

                        sourceOrder,

                        label,

                        reason:
                            "Repeated marker path; occurrence preserved"
                    });
                }

                if (classification.ambiguous) {

                    warnings.push({

                        sourceOrder,

                        label,

                        reason:
                            "Ambiguous marker classified by context"
                    });
                }

                if (
                    classification.depth > 0 &&
                    (
                        !parent ||
                        parent.depth !==
                            classification.depth - 1
                    )
                ) {

                    warnings.push({

                        sourceOrder,

                        label,

                        reason:
                            "Expected parent level not found"
                    });
                }

                const text =
                    index === markers.length - 1
                        ? remaining
                        : "";

                const node = {

                    id,

                    parentId:
                        parent?.id ?? null,

                    type:
                        classification.type,

                    depth:
                        classification.depth,

                    label,

                    path,

                    reference,

                    sourceOrder,

                    text,

                    continuations: [],

                    children: [],

                    crossReferences:
                        extractCrossReferences(
                            text,
                            lawCode,
                            sectionId,
                            id
                        )
                };

                if (parent) {

                    parent.children.push(node);

                } else {

                    nodes.push(node);
                }

                stack.push(node);
            });
        }

        // FLATTEN RECURSIVE TREE FOR SQL

        function flatten(list) {

            for (const node of list) {

                const {
                    children,
                    ...flat
                } = node;

                flatParagraphs.push(flat);

                crossReferences.push(
                    ...node.crossReferences
                );

                flatten(children);
            }
        }

        flatten(nodes);

        return {

            introduction,

            subdivisions: nodes,

            flatParagraphs,

            warnings,

            crossReferences
        };
    }

    // ==========================================
    // BILL → STATUTE → AFFECTED CODE SECTION
    // ==========================================

    function buildBillStatuteRelationship({

        lawCode,

        section,

        sectionId,

        versionId,

        year,

        chapter,

        amendmentSection,

        annotation,

        archive,

        article = ""

    }) {

        const action = annotation.match(
            /^\s*\(\s*(Amended|Added|Repealed)\b/i
        )?.[1]?.toLowerCase() ?? null;

        const relationship =

            action === "added"
                ? "ADDS"

                : action === "amended"
                    ? "AMENDS"

                    : action === "repealed"
                        ? "REPEALS"

                        : "AMENDS_OR_ENACTS_UNSPECIFIED";

        const affectedSection = {

            lawCode,

            section,

            sectionId,

            versionId
        };

        const enactedStatute = {

            year,

            chapter,

            amendmentSection,

            statuteId:
                `CA:STATS:${year}:${chapter}`,

            amendmentId:
                `CA:STATS:${year}:${chapter}:${amendmentSection}`
        };

        return {

            bill:
                archive.bill,

            billId:
                archive.billId,

            billResolution:
                archive.billResolution,

            enactedStatute,

            affectedSection,

            action,

            relationship,

            sourceAnnotation:
                annotation,

            urls: {

                bill:
                    archive.candidateURLs.bill
                    ?? null,

                billURLStatus: archive.bill
                    ? "generated_candidate"
                    : "unresolved",

                codeSection:
                    sectionURL(
                        lawCode,
                        section,
                        article
                    ),

                statuteSearch,

                statuteArchives:
                    archiveIndex
            },

            historicalReferences:

                legislativeReferences(annotation)
                    .map(reference => ({

                        ...reference,

                        relationship:

                            reference.year === year &&
                            reference.chapter === chapter &&
                            reference.amendmentSection === amendmentSection

                                ? "CITES_PRIMARY_ENACTMENT"

                                : "CITES_LEGISLATIVE_REFERENCE",

                        affectedSectionId:
                            sectionId,

                        sourceVersionId:
                            versionId
                    }))
        };
    }

    // ==========================================
    // COMPLETE CURRENT-PAGE EXTRACTION
    // ==========================================

    function extractPage(
        root,
        lawCode,
        article,
        sourcePage,
        capturedAt
    ) {

        if (!root || !lawCode) {

            throw new Error(
                "Open a LegInfo statutory text page."
            );
        }

        const hierarchy = [];

        const records = [];

        const warnings = [];

        const ids = new Map();

        for (const element of root.querySelectorAll(
            "h3,h4,h5,h6"
        )) {

            if (element.tagName !== "H6") {

                updateHierarchy(
                    hierarchy,
                    parseHeading(element, lawCode)
                );

                continue;
            }

            const anchor = element.querySelector(

                'a[href*="submitCodesValues"],' +

                'a[data-original-call]'
            );

            if (!anchor) continue;

            const call =

                anchor.getAttribute(
                    "data-original-call"
                )

                ?? anchor.getAttribute("href")

                ?? "";

            const args = [

                ...call.matchAll(/'([^']*)'/g)

            ].map(match => match[1]);

            if (args.length !== 6) {

                warnings.push({

                    reason:
                        "Unexpected navigation arguments",

                    call
                });

                continue;
            }

            const [

                section,

                hierarchyKey,

                year,

                chapter,

                amendmentSection,

                sourceNodeId

            ] = args;

            const sectionId =
                `${lawCode}:${section.replace(/\.$/, "")}`;

            const baseId =

                `${sectionId}:${year}:${chapter}:` +

                `${amendmentSection}:${sourceNodeId}`;

            const occurrence =
                (ids.get(baseId) ?? 0) + 1;

            ids.set(baseId, occurrence);

            const versionId = occurrence === 1

                ? baseId

                : `${baseId}:occurrence:${occurrence}`;

            const container =
                element.closest("div");

            const annotation = [

                ...container.querySelectorAll("i")

            ].map(node =>
                normalize(node.textContent)

            ).find(text =>
                /Amended|Added|Repealed/i.test(text)

            ) ?? "";

            const archive = archiveURLs(

                year,

                chapter,

                annotation
            );

            const tree = buildSubdivisionTree(

                container,

                versionId,

                sectionId,

                lawCode
            );

            const billStatuteRelationship =
                buildBillStatuteRelationship({

                    lawCode,

                    section,

                    sectionId,

                    versionId,

                    year,

                    chapter,

                    amendmentSection,

                    annotation,

                    archive,

                    article
                });

            if (occurrence > 1) {

                tree.warnings.push({

                    reason:
                        "Repeated statutory version; occurrence preserved"
                });
            }

            // ==================================
            // UNIFIED STATUTORY RECORD
            // ==================================

            records.push({

                lawCode,

                section,

                sectionId,

                versionId,

                hierarchyKey,

                hierarchy: JSON.parse(
                    JSON.stringify(hierarchy)
                ),

                statuteString: (

                    container.innerText ??

                    container.textContent

                ).trim(),

                statuteHTML:
                    container.outerHTML,

                ...tree,

                billStatuteRelationship,

                legislativeHistory: {

                    year,

                    chapter,

                    amendmentSection,

                    statuteId:
                        `CA:STATS:${year}:${chapter}`,

                    amendmentId:
                        `CA:STATS:${year}:${chapter}:${amendmentSection}`,

                    annotation,

                    bill:
                        archive.bill,

                    billId:
                        archive.billId,

                    billResolution:
                        archive.billResolution,

                    chapteredDate:
                        archive.chapteredDate,

                    references:
                        legislativeReferences(annotation),

                    temporalEvents:
                        temporalEvents(annotation)
                },

                urls: {

                    section:
                        sectionURL(
                            lawCode,
                            section,
                            article
                        ),

                    sourcePage,

                    statuteSearch,

                    statuteArchives:
                        archiveIndex,

                    bill:
                        archive.candidateURLs.bill
                        ?? null,

                    billURLStatus: archive.bill
                        ? "generated_candidate"
                        : "unresolved",

                    billLookup:
                        archive.lookup,

                    archivalURLs:
                        archive.archivalURLs,

                    candidateURLs:
                        archive.candidateURLs
                },

                sourceNodeId,

                provenance: {

                    sourcePage,

                    capturedAt,

                    extraction:
                        "passive_DOM_current_page"
                }

            });
        }

        if (warnings.length) {

            console.warn(

                "Page extraction warnings",

                warnings
            );
        }

        return records;
    }

    // ==========================================
    // NODE.JS TEST EXPORT
    // ==========================================

    if (
        typeof module !== "undefined" &&
        module.exports &&
        typeof document === "undefined"
    ) {

        module.exports = {

            buildBillStatuteRelationship,

            extractCrossReferences,

            temporalEvents,

            legislativeReferences,

            archiveURLs,

            sectionURL,

            buildSubdivisionTree,

            extractPage
        };

        return;
    }

    // ==========================================
    // EXECUTE CURRENT PAGE
    // ==========================================

    const root = document.getElementById(
        "manylawsections"
    );

    const lawCode = normalize(

        document.getElementById(
            "codesdistxtnavfrm:codeParam"
        )?.textContent

    ) || normalize(

        root?.querySelector("h3")?.textContent

    ).match(/-\s*([A-Z]+)$/)?.[1];

    const article = normalize(

        document.getElementById(
            "codesdistxtnavfrm:articleParam"
        )?.textContent
    );

    const records = extractPage(

        root,

        lawCode,

        article,

        location.href,

        new Date().toISOString()
    );

    // ==========================================
    // STATISTICS
    // ==========================================

    console.table(

        records.map(record => ({

            section:
                record.section,

            version:
                record.versionId,

            paragraphs:
                record.flatParagraphs.length,

            crossReferences:
                record.crossReferences.length,

            warnings:
                record.warnings.length
        }))
    );

    console.log(
        JSON.stringify(records, null, 2)
    );

    // ==========================================
    // JSON DOWNLOAD
    // ==========================================

    const blob = new Blob(

        [JSON.stringify(records, null, 2)],

        {
            type: "application/json;charset=utf-8"
        }
    );

    const objectURL = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = objectURL;

    link.download =
        `${lawCode}_unified_recursive_statutes.json`;

    link.click();

    setTimeout(

        () => URL.revokeObjectURL(objectURL),

        1000
    );

})();
