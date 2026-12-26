// ==UserScript==
// @name         LegInfo — Bill History Full Extractor
// @namespace    local.leginfo.archive
// @version      1.0.0
// @description  Legislative history, timeline, votes, DOM, JSF, dependencies and exports
// @match        https://leginfo.legislature.ca.gov/faces/billHistoryClient.xhtml*
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==

(function () {

    "use strict";

    const VERSION = "1.0.0";
    const URL_CURRENT = new URL(location.href);

    const BILL_ID =
        URL_CURRENT.searchParams.get("bill_id");

    const clean = s =>
        String(s ?? "").replace(/\s+/g, " ").trim();

    /* =====================================
       01. ERROR DETECTION
    ===================================== */

    const errorText =
        document.title + " " +
        (document.body?.innerText || "").slice(0, 1000);

    if (
        /503 Service Unavailable|HTTP Error 503|Service Temporarily Unavailable/i
            .test(errorText)
    ) {
        console.warn(
            "[LegInfo] Error page detected. Extraction stopped."
        );

        return;
    }

    /* =====================================
       02. DATE NORMALIZATION
    ===================================== */

    function parseDate(value) {

        const m = clean(value).match(
            /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/
        );

        if (!m) return null;

        const year = m[3].length === 2
            ? 2000 + Number(m[3])
            : Number(m[3]);

        const date = new Date(
            Date.UTC(year, +m[1] - 1, +m[2])
        );

        if (
            date.getUTCFullYear() !== year ||
            date.getUTCMonth() !== +m[1] - 1 ||
            date.getUTCDate() !== +m[2]
        ) return null;

        return date.toISOString().slice(0, 10);
    }

    /* =====================================
       03. EVENT CLASSIFICATION
    ===================================== */

    function classify(action) {

        const rules = [

            [/^Chaptered by/i, "CHAPTERED"],

            [/Approved by the Governor/i,
                "GOVERNOR_APPROVAL"],

            [/presented to the Governor/i,
                "GOVERNOR_PRESENTATION"],

            [/amendments concurred in/i,
                "CONCURRENCE"],

            [/read third time and amended/i,
                "AMENDMENT"],

            [/\bPassed\./i,
                "PASSAGE"],

            [/From committee: Do pass/i,
                "COMMITTEE_RECOMMENDATION"],

            [/Referred to Com\./i,
                "COMMITTEE_REFERRAL"],

            [/Consent Calendar/i,
                "CONSENT_CALENDAR"],

            [/Read first time/i,
                "FIRST_READING"],

            [/Read second time/i,
                "SECOND_READING"],

            [/third reading/i,
                "THIRD_READING_ORDER"],

            [/From printer/i,
                "PRINTED"]
        ];

        return rules.find(([pattern]) =>
            pattern.test(action)
        )?.[1] || "OTHER";
    }

    /* =====================================
       04. HISTORY EXTRACTION
    ===================================== */

    function extractHistory() {

        const table =
            document.getElementById("billhistory");

        if (!table) {
            throw new Error(
                "#billhistory not found."
            );
        }

        const records = [];
        const warnings = [];

        for (const row of table.querySelectorAll("tr")) {

            const cells = [...row.cells].map(
                e => clean(e.textContent)
            );

            if (
                cells[0] === "Date" &&
                cells[1] === "Action"
            ) continue;

            if (cells.length !== 2) {

                warnings.push({
                    type: "INVALID_ROW",
                    cells
                });

                continue;
            }

            const sourceDate = cells[0];
            const action = cells[1];

            const date = parseDate(sourceDate);

            const vote = action.match(
                /\bAyes\s+(\d+)\.\s+Noes\s+(\d+)\./i
            );

            const page = action.match(
                /\bPage\s+(\d+)/i
            );

            const chapter = action.match(
                /\bChapter\s+(\d+),\s+Statutes of\s+(\d{4})/i
            );

            const index = records.length + 1;

            if (!date) {
                warnings.push({
                    type: "INVALID_DATE",
                    sourceDate
                });
            }

            records.push({

                history_id:
                    `${BILL_ID}:H${String(index).padStart(3, "0")}`,

                bill_id: BILL_ID,

                source_order: index,

                date,

                source_date: sourceDate,

                event_type: classify(action),

                action,

                ayes: vote ? Number(vote[1]) : null,

                noes: vote ? Number(vote[2]) : null,

                journal_page: page
                    ? Number(page[1])
                    : null,

                chapter: chapter
                    ? Number(chapter[1])
                    : null,

                statutes_year: chapter
                    ? Number(chapter[2])
                    : null,

                source_url: location.href
            });
        }

        return {

            records,

            audit: {

                total_events: records.length,

                distinct_dates: new Set(
                    records.map(r => r.date)
                        .filter(Boolean)
                ).size,

                vote_events: records.filter(
                    r => r.ayes !== null
                ).length,

                warnings
            }
        };
    }

    /* =====================================
       05. DOM TREE
    ===================================== */

    function extractTree(element, path = "0") {

        return {

            path,

            tag: element.localName,

            id: element.id || null,

            namespace: element.namespaceURI,

            attributes: [
                ...element.attributes
            ].map(a => ({
                name: a.name,
                value: a.value
            })),

            content: [
                ...element.childNodes
            ].map((node, index) => {

                if (node.nodeType === 1) {

                    return {
                        type: "element",
                        node: extractTree(
                            node,
                            `${path}/${index}`
                        )
                    };
                }

                return {
                    type: node.nodeType === 3
                        ? "text"
                        : node.nodeType === 8
                            ? "comment"
                            : "other",

                    value: node.nodeValue
                };
            })
        };
    }

    /* =====================================
       06. ENDPOINT NAVIGATION
    ===================================== */

    function extractNavigation() {

        return [
            ...document.querySelectorAll("a[href]")
        ].map((a, index) => {

            let url;

            try {
                url = new URL(
                    a.getAttribute("href"),
                    document.baseURI
                );
            } catch {
                return null;
            }

            return {

                index,

                id: a.id || null,

                label: clean(a.textContent),

                url: url.href,

                endpoint:
                    url.pathname.split("/").pop(),

                parameters: [
                    ...url.searchParams
                ].map(([name, value]) => ({
                    name,
                    value
                })),

                onclick: a.getAttribute("onclick")
            };

        }).filter(Boolean);
    }

    /* =====================================
       07. BILL VERSION SELECTOR
    ===================================== */

    function extractVersions() {

        return [
            ...document.querySelectorAll(
                "select#version option"
            )
        ].map(e => ({

            bill_id: BILL_ID,

            version_id: e.value,

            label: clean(e.textContent),

            selected: e.selected
        }));
    }

    /* =====================================
       08. INLINE AND EXTERNAL JAVASCRIPT
    ===================================== */

    function extractScripts() {

        return [...document.scripts].map((s, index) => ({

            index,

            id: s.id || null,

            type: s.hasAttribute("src")
                ? "EXTERNAL"
                : "INLINE",

            src: s.src || null,

            content: s.hasAttribute("src")
                ? null
                : s.textContent,

            length: s.textContent.length,

            mimeType: s.type,

            async: s.async,

            defer: s.defer,

            integrity: s.integrity || null
        }));
    }

    /* =====================================
       09. CSS DEPENDENCIES
    ===================================== */

    function extractCSS() {

        return {

            external: [
                ...document.querySelectorAll(
                    'link[rel~="stylesheet"]'
                )
            ].map(e => ({
                url: e.href,
                media: e.media,
                type: e.type
            })),

            inline: [
                ...document.querySelectorAll("style")
            ].map(e => ({
                media: e.media,
                content: e.textContent
            }))
        };
    }

    /* =====================================
       10. JSF COMMANDS
    ===================================== */

    function extractJSF() {

        return [
            ...document.querySelectorAll("[onclick]")
        ].map(e => ({

            id: e.id || null,

            tag: e.localName,

            label: clean(e.textContent),

            onclick: e.getAttribute("onclick")

        })).filter(e =>
            /mojarra\.jsfcljs|jsf\.ajax/i.test(
                e.onclick || ""
            )
        );
    }

    /* =====================================
       11. FORMS
    ===================================== */

    function extractForms() {

        return [...document.forms].map(f => ({

            id: f.id,

            action: f.action,

            method: f.method,

            fields: [...f.elements].map(e => ({
                id: e.id,
                name: e.name,
                type: e.type,
                disabled: e.disabled
            }))
        }));
    }

    /* =====================================
       12. H1–H6 HEADING TREE
    ===================================== */

    function extractHeadings() {

        return [
            ...document.querySelectorAll(
                "h1,h2,h3,h4,h5,h6"
            )
        ].map((h, index) => ({

            index,

            tag: h.localName,

            level: Number(h.localName.slice(1)),

            id: h.id || null,

            text: clean(h.textContent)
        }));
    }

    /* =====================================
       13. NAMESPACE REGISTRY
    ===================================== */

    function extractNamespaces() {

        return [
            ...document.documentElement.attributes
        ].filter(a =>
            a.name === "xmlns" ||
            a.name.startsWith("xmlns:")
        ).map(a => ({
            name: a.name,
            value: a.value
        }));
    }

    /* =====================================
       14. DOCUMENT SNAPSHOT
    ===================================== */

    function snapshot() {

        const clone =
            document.documentElement.cloneNode(true);

        clone.querySelector(
            "#leginfo-history-panel"
        )?.remove();

        for (const input of clone.querySelectorAll("input")) {

            if (
                /javax\.faces\.ViewState|jakarta\.faces\.ViewState/i
                    .test(input.name + " " + input.id)
            ) {

                input.setAttribute(
                    "value", "[redacted]"
                );
            }
        }

        return clone;
    }

    /* =====================================
       15. SHA-256
    ===================================== */

    async function hash(content) {

        const bytes = new TextEncoder()
            .encode(content);

        const digest = await crypto.subtle.digest(
            "SHA-256",
            bytes
        );

        return [...new Uint8Array(digest)]
            .map(b => b.toString(16).padStart(2, "0"))
            .join("");
    }

    /* =====================================
       16. COMPLETE ACQUISITION
    ===================================== */

    async function capture() {

        const clone = snapshot();

        const html =
            "<!DOCTYPE html>\n" + clone.outerHTML;

        const history = extractHistory();

        return {

            schema_version: VERSION,

            acquired_at: new Date().toISOString(),

            source_url: location.href,

            endpoint:
                URL_CURRENT.pathname.split("/").pop(),

            bill_id: BILL_ID,

            title: document.title,

            provenance:
                "Rendered DOM with JSF ViewState redacted",

            sha256: await hash(html),

            parameters: [
                ...URL_CURRENT.searchParams
            ].map(([name, value]) => ({
                name,
                value
            })),

            versions: extractVersions(),

            history: history.records,

            audit: history.audit,

            navigation: extractNavigation(),

            namespaces: extractNamespaces(),

            headings: extractHeadings(),

            scripts: extractScripts(),

            css: extractCSS(),

            jsf: extractJSF(),

            forms: extractForms(),

            images: [...document.images].map(e => ({
                src: e.currentSrc || e.src,
                alt: e.alt
            })),

            dom_tree: extractTree(clone),

            html
        };
    }

    /* =====================================
       17. DOWNLOAD ENGINE
    ===================================== */

    function filename(ext) {

        const stamp = new Date()
            .toISOString()
            .replace(/[:.]/g, "-");

        const bill = String(BILL_ID || "bill")
            .replace(/[^\w.-]+/g, "_");

        return `${bill}_billhistoryclient_${stamp}.${ext}`;
    }

    function download(name, content, type) {

        const blob = new Blob([content], { type });

        const url = URL.createObjectURL(blob);

        const a = document.createElement("a");

        a.href = url;

        a.download = name;

        a.click();

        setTimeout(
            () => URL.revokeObjectURL(url),
            30000
        );
    }

    /* =====================================
       18. JSON EXPORT
    ===================================== */

    async function exportJSON() {

        const data = await capture();

        download(
            filename("json"),
            JSON.stringify(data, null, 2),
            "application/json"
        );

        return data.audit;
    }

    /* =====================================
       19. CSV EXPORT
    ===================================== */

    function exportCSV() {

        const { records, audit } = extractHistory();

        if (!records.length) {
            throw new Error("No history records.");
        }

        const keys = Object.keys(records[0]);

        const escape = value => {

            let s = String(value ?? "");

            if (
                typeof value === "string" &&
                /^[=+\-@\t\r]/.test(s)
            ) s = "'" + s;

            return `"${s.replace(/"/g, '""')}"`;
        };

        const csv = "\uFEFF" + [

            keys.map(escape).join(","),

            ...records.map(row =>
                keys.map(k =>
                    escape(row[k])
                ).join(",")
            )

        ].join("\r\n");

        download(
            filename("csv"),
            csv,
            "text/csv;charset=utf-8"
        );

        return audit;
    }

    /* =====================================
       20. TXT EXPORT
    ===================================== */

    function exportTXT() {

        const { records, audit } = extractHistory();

        const lines = [
            document.title,
            location.href,
            ""
        ];

        records.forEach(r => {

            lines.push(
                "=".repeat(60),
                `DATE: ${r.date}`,
                `ACTION: ${r.action}`,
                `EVENT TYPE: ${r.event_type}`,
                `AYES: ${r.ayes ?? ""}`,
                `NOES: ${r.noes ?? ""}`,
                `JOURNAL PAGE: ${r.journal_page ?? ""}`
            );
        });

        download(
            filename("txt"),
            lines.join("\n"),
            "text/plain;charset=utf-8"
        );

        return audit;
    }

    /* =====================================
       21. HTML / HTM / XHTML / XML
    ===================================== */

    async function exportDocument(ext = "html") {

        const clone = snapshot();

        const content =
            ext === "xml" || ext === "xhtml"
                ? new XMLSerializer()
                    .serializeToString(clone)
                : "<!DOCTYPE html>\n" + clone.outerHTML;

        const type = ext === "xml"
            ? "application/xml"
            : ext === "xhtml"
                ? "application/xhtml+xml"
                : "text/html";

        const name = filename(ext);

        download(name, content, type);

        return {

            filename: name,

            sha256: await hash(content)
        };
    }

    /* =====================================
       22. SHA-256 MANIFEST
    ===================================== */

    async function exportSHA256() {

        const content =
            "<!DOCTYPE html>\n" + snapshot().outerHTML;

        const name = filename("html");

        const digest = await hash(content);

        download(
            name,
            content,
            "text/html"
        );

        download(
            name + ".sha256",
            `${digest}  ${name}\n`,
            "text/plain"
        );

        return {
            filename: name,
            sha256: digest
        };
    }

    /* =====================================
       23. INLINE JS EXPORT
    ===================================== */

    function exportInlineJS() {

        const scripts = extractScripts().filter(
            s => s.type === "INLINE"
        );

        download(
            filename("inline.js"),

            scripts.map(s =>
                `/* SCRIPT ${s.index} */\n` +
                s.content
            ).join("\n\n"),

            "text/javascript"
        );

        return {
            scripts: scripts.length
        };
    }

    /* =====================================
       24. DEPENDENCY EXPORT
    ===================================== */

    function exportDependencies() {

        download(

            filename("dependencies.json"),

            JSON.stringify({

                bill_id: BILL_ID,

                source_url: location.href,

                navigation: extractNavigation(),

                scripts: extractScripts(),

                css: extractCSS(),

                namespaces: extractNamespaces(),

                jsf: extractJSF(),

                forms: extractForms()

            }, null, 2),

            "application/json"
        );

        return "Dependencies exported.";
    }

    /* =====================================
       25. VOTE RECONCILIATION
    ===================================== */

    function reconcileVotes(votes) {

        const { records } = extractHistory();

        const links = [];

        for (const r of records) {

            if (r.ayes === null) continue;

            const matches = votes.filter(v =>

                v.bill_id === BILL_ID &&

                v.date === r.date &&

                v.ayes === r.ayes &&

                v.noes === r.noes
            );

            for (const v of matches) {

                links.push({

                    history_id: r.history_id,

                    vote_id: v.vote_id,

                    date: r.date,

                    method:
                        "bill_id+date+ayes+noes",

                    status: matches.length === 1
                        ? "UNIQUE_COUNT_DATE_MATCH"
                        : "AMBIGUOUS_CANDIDATE"
                });
            }
        }

        return links;
    }

    /* =====================================
       26. GUI
    ===================================== */

    const panel = document.createElement("div");

    panel.id = "leginfo-history-panel";

    Object.assign(panel.style, {

        position: "fixed",

        right: "12px",

        bottom: "12px",

        width: "360px",

        maxHeight: "80vh",

        overflow: "auto",

        zIndex: "2147483647",

        background: "#0f172a",

        color: "#e2e8f0",

        padding: "15px",

        borderRadius: "10px",

        border: "1px solid #334155",

        font: "12px monospace",

        boxShadow: "0 10px 30px #0006"
    });

    const title = document.createElement("h3");

    title.textContent = "LEGINFO · BILL HISTORY";

    title.style.margin = "0 0 10px";

    panel.append(title);

    const status = document.createElement("pre");

    Object.assign(status.style, {

        whiteSpace: "pre-wrap",

        color: "#86efac",

        fontSize: "11px"
    });

    async function run(fn) {

        try {

            const data = await fn();

            status.textContent =
                typeof data === "string"
                    ? data
                    : JSON.stringify(data, null, 2);

        } catch (e) {

            status.textContent = e.message;

            console.error(e);
        }
    }

    function button(label, fn) {

        const b = document.createElement("button");

        b.type = "button";

        b.textContent = label;

        Object.assign(b.style, {

            margin: "3px",

            padding: "7px 10px",

            border: "0",

            borderRadius: "6px",

            background: "#2563eb",

            color: "#fff",

            cursor: "pointer"
        });

        b.addEventListener(
            "click",
            () => run(fn)
        );

        panel.appendChild(b);
    }

    button("Inspect", () => extractHistory().audit);

    button("JSON", exportJSON);

    button("CSV", exportCSV);

    button("TXT", exportTXT);

    button("HTML", () => exportDocument("html"));

    button("HTM", () => exportDocument("htm"));

    button("XHTML", () => exportDocument("xhtml"));

    button("XML", () => exportDocument("xml"));

    button("SHA256", exportSHA256);

    button("INLINE JS", exportInlineJS);

    button("Dependencies", exportDependencies);

    button("Console", async () => {

        const data = await capture();

        console.log(data);

        console.table(data.history);

        return data.audit;
    });

    button("Hide", () => {

        panel.style.display = "none";

        return "";
    });

    panel.appendChild(status);

    document.body.appendChild(panel);

    run(() => extractHistory().audit);

    /* =====================================
       27. KEYBOARD SHORTCUTS
    ===================================== */

    document.addEventListener("keydown", e => {

        if (
            !e.ctrlKey ||
            !e.altKey ||
            e.shiftKey ||
            e.metaKey ||
            e.repeat
        ) return;

        if (
            e.target?.matches?.(
                "input,textarea,[contenteditable=true]"
            )
        ) return;

        switch (e.code) {

            case "KeyH":

                e.preventDefault();

                run(exportJSON);

                break;

            case "KeyT":

                e.preventDefault();

                run(exportTXT);

                break;

            case "KeyC":

                e.preventDefault();

                run(exportCSV);

                break;

            case "KeyI":

                e.preventDefault();

                run(exportInlineJS);

                break;

            case "KeyD":

                e.preventDefault();

                run(exportDependencies);

                break;

            case "KeyB":

                e.preventDefault();

                panel.style.display =
                    panel.style.display === "none"
                        ? "block"
                        : "none";

                break;
        }
    });

    /* =====================================
       28. PUBLIC JAVASCRIPT CONSOLE API
    ===================================== */

    window.LegInfoHistory = {

        capture,

        extractHistory,

        extractTree,

        extractNavigation,

        extractVersions,

        extractScripts,

        extractCSS,

        extractJSF,

        extractForms,

        extractHeadings,

        extractNamespaces,

        reconcileVotes,

        exportJSON,

        exportCSV,

        exportTXT,

        exportDocument,

        exportSHA256,

        exportInlineJS,

        exportDependencies
    };

    console.info(
        "[LegInfo] Bill History Extractor initialized",
        BILL_ID
    );

})();
