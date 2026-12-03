 /* CA ROOT — optimized discovery profile 1.0
   Paste into DevTools on codes.xhtml. No navigation, fetch, or live DOM changes.
   await CA_ROOT.capture() / await CA_ROOT.download() */
(() => {
  'use strict';
  const BASE = 'https://leginfo.legislature.ca.gov';
  const ROOT = BASE + '/faces/codes.xhtml';
  const EXPECTED = 'CONS BPC CIV CCP COM CORP EDC ELEC EVID FAM FIN FGC FAC GOV HNC HSC INS LAB MVC PEN PROB PCC PRC PUC RTC SHC UIC VEH WAT WIC'.split(' ');
  const SELECTOR = '#codetocfrm2 #codestocheader a[href]';
  const normalize = s => s.replace(/\s+/g, ' ').trim();
  const bytes = s => new TextEncoder().encode(s);
  async function hash(s) {
    if (!globalThis.crypto?.subtle) throw new Error('SHA-256 requires a secure browser context');
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(s))), x=>x.toString(16).padStart(2,'0')).join('');
  }
  function resources(doc) {
    const map = new Map();
    for (const [kind, selector, attr] of [['CSS','link[rel~="stylesheet"][href]','href'],['JS','script[src]','src'],['IMAGE','img[src]','src']]) {
      for (const el of doc.querySelectorAll(selector)) {
        let u; try { u = new URL(el.getAttribute(attr), ROOT); } catch { continue; }
        if (!['https:','http:'].includes(u.protocol)) continue;
        const key = kind+' '+u.href;
        if (!map.has(key)) map.set(key,{kind,url:u.href,occurrences:[]});
        const occurrence = {raw:el.getAttribute(attr)};
        if (el.hasAttribute('media')) occurrence.media=el.getAttribute('media');
        map.get(key).occurrences.push(occurrence);
      }
    }
    return [...map.values()];
  }
  function clean(doc, options) {
    const root=doc.documentElement.cloneNode(true);
    let values=0, viewstate=0, comments=0;
    for (const el of root.querySelectorAll('input')) {
      const vs=/(?:^|:)(?:javax|jakarta)\.faces\.ViewState(?:$|:)/i.test(el.name||'') || /(?:^|:)(?:javax|jakarta)\.faces\.ViewState(?:$|:)/i.test(el.id||'');
      if (vs) viewstate++;
      if ((vs || ['hidden','password'].includes(el.type)) && el.hasAttribute('value')) { el.removeAttribute('value'); values++; }
    }
    if (options.removeComments) {
      const walker=doc.createTreeWalker(root,128), nodes=[];
      while(walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(n=>n.remove()); comments=nodes.length;
    }
    if (options.removeBrowserStyle) root.querySelectorAll('style#ctre_styles').forEach(n=>n.remove());
    return {html:'<!DOCTYPE html>\n'+root.outerHTML,redaction:{viewstate_fields:viewstate,values_removed:values,comments_removed:comments}};
  }
  async function capture(options={}, doc=document, pageUrl=location.href) {
    const page=new URL(pageUrl);
    if(page.origin!==BASE || page.pathname!=='/faces/codes.xhtml') throw new Error('ROOT profile requires codes.xhtml');
    const rows=[], seen=new Set();
    for (const a of doc.querySelectorAll(SELECTOR)) {
      const raw=a.getAttribute('href'), u=new URL(raw,ROOT), code=u.searchParams.get('tocCode');
      if(u.origin!==BASE || u.pathname!=='/faces/codesTOCSelected.xhtml' || !EXPECTED.includes(code) || u.searchParams.getAll('tocCode').length!==1) continue;
      if(seen.has(code)) throw new Error('Duplicate code: '+code);
      seen.add(code); rows.push({code,title:normalize(a.textContent),toc_href:raw});
    }
    const missing=EXPECTED.filter(c=>!seen.has(c));
    if(missing.length || rows.some(r=>!r.title)) throw new Error('Incomplete root: '+missing.join(', '));
    const identity={source:ROOT,base:BASE,expand_template:'/faces/codedisplayexpand.xhtml?tocCode={code}',codes:rows};
    const out={schema:'CA_ROOT_INDEX_1',captured_at:new Date().toISOString(),...identity,expand_status:'derived_pending',hierarchy:'flat_siblings',discovery_sha256:await hash(JSON.stringify(identity))};
    if(options.resources) out.resources=resources(doc);
    // Optional clean archival representation; comments/browser styles preserved by default.
    if(options.archive) {
      out.archive=clean(doc,{});
      out.archive.sha256=await hash(out.archive.html);
      out.archive.bytes=bytes(out.archive.html).length;
      out.archive.representation='redacted_rendered_dom';
    }
    if(options.normalized) {
      out.normalized=clean(doc,{removeComments:options.removeComments!==false,removeBrowserStyle:options.removeBrowserStyle!==false});
      out.normalized.sha256=await hash(out.normalized.html);
      out.normalized.bytes=bytes(out.normalized.html).length;
      out.normalized.representation='normalized_rendered_dom_not_inert';
    }
    return out;
  }
  async function download(options={}) {
    const data=await capture(options), blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
    const a=document.createElement('a'), url=URL.createObjectURL(blob);
    a.href=url;a.download='CA_ROOT_INDEX.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return data;
  }
  globalThis.CA_ROOT={capture,download};
  console.info('CA_ROOT ready: await CA_ROOT.capture() or await CA_ROOT.download()');
})();
