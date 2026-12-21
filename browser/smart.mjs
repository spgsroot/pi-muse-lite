// Executed inside the page. Arguments are data, never selectors or JavaScript.
export function collect({kind, query = '', offset = 0, budget = 3900}) {
  const clean = s => String(s ?? '').replace(/\s+/gu, ' ').trim();
  const visible = el => !el.closest('[hidden],[aria-hidden=true],script,style,noscript,template') &&
    el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const skip = 'nav,footer,aside,[role=navigation],[role=banner],[role=contentinfo],[role=complementary],[aria-label="advertisement" i]';
  const url = el => {
    try {
      let u = new URL(el.href);
      if ((u.hostname === 'duckduckgo.com' || u.hostname.endsWith('.duckduckgo.com')) && u.pathname === '/l/' && u.searchParams.has('uddg')) u = new URL(u.searchParams.get('uddg'));
      if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.href.length > 960) return '';
      return u.href;
    } catch { return ''; }
  };
  const selectors = {
    links:'a[href]', tables:'table tr,[role=row]',
    cards:'article,[role=article],.card,[itemtype*="Product"],.result,[data-testid*="result"]',
    results:'a.result__a,a[data-testid=result-title-a],.result a[href]'
  };
  const needle = clean(query).toLowerCase();
  let lines = [], size = 0, count = 0, scanned = 0, more = false;
  const seen = new Set();
  function emit(line) {
    if (!line || (needle && !line.toLowerCase().includes(needle))) return true;
    if (count++ < offset) return true;
    if (size + line.length + 1 > budget && lines.length) { more = true; return false; }
    if (line.length > budget) line = line.slice(0, budget - 1) + '…';
    lines.push(line); size += line.length + 1;
    return true;
  }
  if (kind === 'text') {
    // Walk only rendered text nodes. Never serialize scripts, controls or navigation.
    const root = document.querySelector('main,[role=main]') || document.body;
    if (root) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node;
      outer: while ((node = walker.nextNode()) && ++scanned <= 25000) {
        const el = node.parentElement;
        if (!el || el.closest(skip + ',textarea,select,option') || !visible(el)) continue;
        const text = clean(node.data);
        for (let n = 0; n < text.length; n += 700) if (!emit(text.slice(n,n+700))) break outer;
      }
    }
  } else {
    for (const el of document.querySelectorAll(selectors[kind])) {
      if (++scanned > 25000) break;
      if (!visible(el)) continue;
      let line;
      if (kind === 'tables') {
        const cells = Array.from(el.querySelectorAll(':scope > th,:scope > td,:scope > [role=cell],:scope > [role=columnheader]'));
        line = cells.filter(visible).map(c => clean(c.innerText).slice(0,240)).join(' | ').slice(0,1000);
      } else {
        const link = kind === 'cards' ? el.querySelector('a[href]') : el;
        const href = link && url(link);
        if (kind !== 'cards' && (!href || seen.has(href))) continue;
        if (href) seen.add(href);
        const label = clean(el.innerText || el.getAttribute('aria-label') || el.title).slice(0,kind === 'cards' ? 500 : 160);
        line = [label, href].filter(Boolean).join(' → ');
      }
      if (!emit(line)) break;
    }
  }
  const note = more ? `\nMore: offset=${offset+lines.length}` : scanned > 25000 ? '\n[DOM scan limit]' : '';
  return (lines.join('\n') || 'No visible matches.') + note;
}

// Snapshot search keeps the original actionable refs, including matches beyond page one.
export function filterSnapshot(snapshot, query, offset = 0) {
  const term = query?.trim().toLowerCase();
  if (!term) throw Error('Provide text to find.');
  const lines = snapshot.split('\n');
  const output = [];
  let size = 0;
  for (let i = offset; i < lines.length; i++) {
    const at = lines[i].toLowerCase().indexOf(term);
    if (at < 0) continue;
    let match = lines[i];
    if (match.length > 900) {
      const ref = match.match(/\[ref=[a-z0-9]+\]/i)?.[0] ?? '';
      match = '…' + match.slice(Math.max(0,at-160), at+650) + '… ' + ref;
    }
    if (size + match.length > 3900) { output.push(`More: find offset=${i}`); break; }
    output.push(match); size += match.length + 1;
  }
  return output.join('\n') || 'No visible matches.';
}
