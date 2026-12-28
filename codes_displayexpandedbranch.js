const articles = Array.from(
  document.querySelectorAll(
    '#codestreeForm2 .codes_toc_list > a.portletNav[href]'
  ),
  (a, index) => {
    const url = new URL(a.href);

    return {
      index,
      heading: a.textContent.trim(),
      href: url.href,
      endpoint: url.pathname,
      parameters: Object.fromEntries(url.searchParams),
      spans: Array.from(
        a.querySelectorAll('span'),
        s => s.textContent.trim()
      )
    };
  }
);

console.table(articles);
