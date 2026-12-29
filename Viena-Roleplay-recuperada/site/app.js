const $ = id => document.getElementById(id);

const state = { site: {}, data: { categories: [], updates: [] }, topics: [], current: "", index: null, filter: "" };

/* ===== Utilidades ===== */

const esc = value => String(value ?? "").replace(/[&<>"'`]/g, c => `&#${c.charCodeAt(0)};`);

const slug = value => fold(value).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

/** Minúsculas e sem acento, com o mesmo tamanho do texto original */
function fold(value) {
  return String(value ?? "").normalize("NFC").replace(/[À-ÿ]/g, c => c.normalize("NFD")[0]).toLowerCase();
}

/** Só aceita endereço http(s) ou arquivo do próprio site */
function safeUrl(path) {
  const value = String(path || "").trim();
  if (/^https?:\/\//i.test(value)) return value;
  return /^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith("//") ? "" : value.replace(/^\/+/, "./");
}

/* ===== Markdown ===== */

function inline(text) {
  return esc(text)
    .replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\.\/[^\s)]+)\)/g, '<img src="$2" alt="$1" loading="lazy">')
    .replace(/\[([^\]]+)\]\((#[^\s)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/&#96;([^&]+)&#96;/g, "<code>$1</code>")
    .replace(/==(azul|verde|vermelho):(.+?)==/g, '<strong class="cor-$1">$2</strong>')
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^\w*])\*([^*\s][^*]*)\*(?![\w*])/g, "$1<em>$2</em>")
    .replace(/(^|[^\w])_([^_]+)_(?!\w)/g, "$1<em>$2</em>");
}

const cells = row => row.trim().replace(/^\||\|$/g, "").split("|").map(cell => cell.trim());
const isDivider = row => /^\|?[\s:|-]+\|[\s:|-]*$/.test(row || "") && row.includes("---");

function table(rows) {
  const [head, , ...body] = rows.map(cells);
  const line = (row, tag) => `<tr>${head.map((_, i) => `<${tag}>${inline(row[i] || "")}</${tag}>`).join("")}</tr>`;
  return `<div class="table"><table><thead>${line(head, "th")}</thead><tbody>${body.map(row => line(row, "td")).join("")}</tbody></table></div>`;
}

/** Lista com um nível de recuo */
function list(rows) {
  let html = "", depth = 0;
  const tag = /^\s*\d/.test(rows[0]) ? "ol" : "ul";
  for (const row of rows) {
    const [, indent, item] = row.match(/^(\s*)(?:[-*+]|\d+\.)\s+(.+)$/);
    const level = indent.length >= 2 ? 2 : 1;
    if (level > depth) html += `<${tag}>`.repeat(level - depth);
    else html += "</li>" + `</${tag}></li>`.repeat(depth - level);
    html += `<li>${inline(item)}`;
    depth = level;
  }
  return html + `</li></${tag}>`.repeat(depth);
}

const CALLOUTS = [
  [/^(🚨|❌|⛔)/u, "danger", "!"],
  [/^⚠/u, "warning", "!"],
  [/^(💡|✅)/u, "success", "✓"],
];

function callout(rows) {
  const [, type, icon] = CALLOUTS.find(([mark]) => mark.test(rows[0])) || [0, "info", "i"];
  const body = rows.join("\n").replace(/^\S+\s+\*\*(ATENÇÃO|INFORMAÇÃO|DICA|PROIBIDO|PERMITIDO)\*\*:?/u, "");
  return `<aside class="note ${type}"><i aria-hidden="true">${icon}</i><div>${markdown(body)}</div></aside>`;
}

function markdown(source) {
  const lines = String(source || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  const take = test => {
    const rows = [];
    while (i < lines.length && test(lines[i])) rows.push(lines[i++]);
    return rows;
  };
  const isItem = line => /^\s*([-*+]|\d+\.)\s+\S/.test(line);
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || /^\*{3,}$|^-{3,}$/.test(line.trim())) { i++; continue; }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) { out.push(`<h4>${inline(heading[2])}</h4>`); i++; continue; }

    if (line.startsWith(">")) out.push(callout(take(l => l.startsWith(">")).map(l => l.replace(/^>\s?/, ""))));
    else if (line.includes("|") && isDivider(lines[i + 1])) out.push(table(take(l => l.includes("|"))));
    else if (isItem(line)) out.push(list(take(isItem)));
    else { out.push(`<p>${inline(line)}</p>`); i++; }
  }
  return out.join("");
}

/** Texto puro da regra, usado na pesquisa */
function plain(source) {
  return String(source || "")
    .replace(/^>\s?\S+\s+\*\*(ATENÇÃO|INFORMAÇÃO|DICA|PROIBIDO|PERMITIDO)\*\*:?$/gmu, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/==\w+:(.+?)==/g, "$1")
    .replace(/^#{1,6}\s+(.+?)[.:]?$/gm, "$1.")
    .replace(/^\s*(>\s?)?([-*+]|\d+\.)\s+/gm, "")
    .replace(/\p{Extended_Pictographic}[\uFE0F\u200D\u{1F3FB}-\u{1F3FF}]*/gu, "")
    .replace(/^\|?[\s:|-]+\|[\s:|-]*$/gm, "")
    .replace(/\*{2,3}/g, "")
    .replace(/[|>`]/g, " ")
    .replace(/(^|\s)_|_(?=\s|$|[.,])/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .normalize("NFC");
}

/* ===== Dados ===== */

async function getJson(path) {
  const response = await fetch(path, { cache: "no-cache" });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

function setData(site, data) {
  state.site = site || {};
  state.data = { categories: data?.categories || [], updates: data?.updates || [] };
  state.index = null;
  state.current = "";

  state.topics = state.data.categories.flatMap((cat, c) => {
    cat.id ||= slug(cat.name || cat.short) || `categoria-${c + 1}`;
    cat.short ||= cat.name || `Categoria ${c + 1}`;
    const subs = [...(cat.subcategories || [])];
    if (cat.rules?.length) subs.unshift({ id: "geral", name: cat.short, rules: cat.rules });
    return subs.map((sub, s) => {
      const id = sub.id || slug(sub.name || sub.title) || `topico-${s + 1}`;
      return { cat, id, path: `${cat.id}/${id}`, name: sub.name || sub.title || id, icon: sub.icon || "", desc: sub.desc || "", rules: sub.rules || [] };
    });
  });
}

const topicsOf = cat => state.topics.filter(topic => topic.cat === cat);
const ruleKey = (rule, i) => rule.code || String(i + 1);

function applySite() {
  const s = state.site;
  for (const [key, value] of Object.entries(s.theme || {})) {
    if (value) document.documentElement.style.setProperty(`--${key === "accent_light" ? "accent2" : key}`, value);
  }
  const logo = safeUrl(s.logo) || "uploads/logo-viena.webp";
  $("headerLogo").src = logo;
  $("favicon").href = safeUrl(s.favicon) || logo;
  $("brandTitle").textContent = s.site_title || "Código da Rua";
  $("brandSite").textContent = s.site_name || "Viena Roleplay";
  $("footerText").textContent = s.footer_text || "";
  $("discordBtn").href = $("footerDiscord").href = safeUrl(s.discord_url) || "#inicio";
}

/* ===== Telas ===== */

const topicLabel = topic => `<i class="ico" aria-hidden="true">${esc(topic.icon)}</i>${esc(topic.name)}`;

function renderNav() {
  $("nav").innerHTML = state.data.categories.map(cat => `
    <details name="categorias" data-cat="${esc(cat.id)}">
      <summary><span>${esc(cat.code)}</span>${esc(cat.short)}</summary>
      <ul>${topicsOf(cat).map(topic => `<li><a href="#${esc(topic.path)}">${topicLabel(topic)}</a></li>`).join("")}</ul>
    </details>`).join("");
}

function homeView() {
  const s = state.site, layout = s.layout || {};
  const image = layout.show_hero_image === false ? "" : safeUrl(s.hero_image);
  const updates = layout.show_updates === false ? [] : state.data.updates;
  return `
    <section class="hero"${image ? ` style="--image:url('${esc(encodeURI(decodeURI(image)))}')"` : ""}>
      <h1>${esc(s.hero_title)}</h1>
      <p>${esc(s.hero_text)}</p>
      <button type="button" class="hero-search" data-search>Pesquisar uma regra</button>
    </section>
    ${layout.show_notice === false || !s.notice_title ? "" : `<p class="notice"><strong>${esc(s.notice_title)}</strong> ${esc(s.notice_text)}</p>`}
    <h2 class="section">Mapa da rua</h2>
    <div class="cards">${state.data.categories.map(cat => `
      <a class="card" href="#${esc(cat.id)}">
        <span>${esc(cat.code)}</span><strong>${esc(cat.short)}</strong><p>${esc(cat.desc)}</p>
      </a>`).join("")}
    </div>
    ${updates.length ? `<h2 class="section">Últimas alterações</h2>
    <ul class="updates">${updates.map(u => `
      <li><time>${esc(u.date)}</time><div><strong>${esc(u.title)}</strong><p>${esc(u.text)}</p></div></li>`).join("")}
    </ul>` : ""}`;
}

function categoryView(cat) {
  return `
    <nav class="crumbs" aria-label="Você está em"><a href="#inicio">Início</a></nav>
    <h1>${esc(cat.short)}</h1>
    <p class="lead">${esc(cat.desc)}</p>
    <ul class="topics">${topicsOf(cat).map(topic => `
      <li><a href="#${esc(topic.path)}">${topicLabel(topic)}<small>${topic.rules.length} ${topic.rules.length === 1 ? "regra" : "regras"}</small></a></li>`).join("")}
    </ul>`;
}

function topicView(topic) {
  const near = [-1, 1].map(step => state.topics[state.topics.indexOf(topic) + step]);
  const anchor = (rule, i) => `#${esc(topic.path)}/${esc(ruleKey(rule, i))}`;
  return `
    <nav class="crumbs" aria-label="Você está em"><a href="#inicio">Início</a> / <a href="#${esc(topic.cat.id)}">${esc(topic.cat.short)}</a></nav>
    <h1>${topicLabel(topic)}</h1>
    ${topic.desc ? `<p class="quote">“${esc(topic.desc)}”</p>` : ""}
    <div class="columns">
      <details class="toc" id="toc">
        <summary>Nesta página</summary>
        <ol>${topic.rules.map((rule, i) => `${rule.group ? `<li class="group">${inline(rule.group)}</li>` : ""}
          <li><a href="${anchor(rule, i)}">${inline(rule.title || "Regra")}</a></li>`).join("")}
        </ol>
      </details>
      <div class="rules" id="rules">${topic.rules.map((rule, i) => `
        ${rule.group ? `<h2 class="section">${inline(rule.group)}</h2>` : ""}
        <article class="rule" id="r-${esc(ruleKey(rule, i))}" data-key="${esc(ruleKey(rule, i))}">
          <h3>${inline(rule.title || "Regra")} <a class="code" href="${anchor(rule, i)}" title="Link desta regra">${esc(rule.code)}</a></h3>
          ${markdown(rule.text)}
          ${rule.image && safeUrl(rule.image) ? `<img src="${esc(safeUrl(rule.image))}" alt="" loading="lazy">` : ""}
        </article>`).join("")}
      </div>
    </div>
    <nav class="pager" aria-label="Outros tópicos">${near.map((other, i) => other
      ? `<a href="#${esc(other.path)}"><small>${i ? "Próximo" : "Anterior"}</small>${esc(other.name)}</a>` : "<span></span>").join("")}
    </nav>`;
}

/* ===== Rotas: #categoria, #categoria/topico e #categoria/topico/codigo ===== */

let spy;

/** Marca no índice a regra que está na tela */
function watchRules() {
  spy?.disconnect();
  const links = new Map([...document.querySelectorAll("#toc a")].map(a => [a.hash.split("/").pop(), a]));
  if (!links.size) return;
  spy = new IntersectionObserver(entries => {
    const seen = entries.find(entry => entry.isIntersecting);
    if (!seen) return;
    links.forEach(a => a.removeAttribute("aria-current"));
    const link = links.get(seen.target.dataset.key);
    link?.setAttribute("aria-current", "true");
    const toc = $("toc");
    if (link && toc.scrollHeight > toc.clientHeight) toc.scrollTop = link.offsetTop - toc.clientHeight / 2;
  }, { rootMargin: "-90px 0px -75% 0px" });
  document.querySelectorAll(".rule").forEach(rule => spy.observe(rule));
}

function route() {
  const [catId = "", topicId = "", key = ""] = decodeURIComponent(location.hash.slice(1)).split("/");
  const cat = state.data.categories.find(item => item.id === catId);
  const topic = cat && state.topics.find(item => item.cat === cat && item.id === topicId);
  const page = topic ? topic.path : cat ? cat.id : "inicio";
  const changed = page !== state.current;

  if (changed) {
    clearHits();
    state.current = page;
    $("view").innerHTML = topic ? topicView(topic) : cat ? categoryView(cat) : homeView();
    document.title = `${topic?.name || cat?.short || "Código da Rua"} · Viena RP`;
    if (topic) $("toc").open = innerWidth > 1180;
    document.querySelectorAll("#nav details").forEach(item => { item.open = item.dataset.cat === catId; });
    document.querySelectorAll("#nav a").forEach(a => a.toggleAttribute("aria-current", a.hash === `#${page}`));
    watchRules();
  }
  closeMenu();

  const target = key && document.getElementById(`r-${key}`);
  if (target) target.scrollIntoView();
  else if (changed) scrollTo(0, 0);
  if (catId === "pesquisa") openSearch();
}

/* ===== Pesquisa ===== */

const STOPWORDS = new Set("a o e as os um uma de do da dos das em no na nos nas ao aos que se por para com ou é".split(" ").map(fold));

/** Formas aceitas de uma palavra, da mais exata para a mais solta */
function wordPatterns(word) {
  const start = "(?<![a-z0-9])";
  const loose = [...word].join("[ .-]?");
  if (word.length < 4) return [`${start}${word}s?(?![a-z0-9])`, `${start}${word}[a-z0-9]*`];
  const stem = word
    .replace(/(ao|oes|aes)$/, "(?:ao|oes|aes)")
    .replace(/([rz])es$/, "$1")
    .replace(/(al|el|ol|ul|ais|eis|ois|uis)$/, end => `${end[0]}(?:l|is)`)
    .replace(/(m|ns)$/, "(?:m|ns)")
    .replace(/([^s])s$/, "$1");
  return [`${start}${stem}[a-z0-9]*`, `${start}${loose}[a-z0-9]*`];
}

/** Uma expressão por palavra, usando a forma mais exata que existe nas regras */
function parseQuery(query) {
  const index = buildIndex();
  const has = (text, pattern) => text.search(pattern) >= 0;
  const exists = pattern => index.some(item => has(item.foldTitle, pattern) || has(item.foldText, pattern));
  const choose = word => {
    const options = wordPatterns(word).map(source => new RegExp(source, "g"));
    return options.find(exists) || options[0];
  };
  const words = [...new Set(fold(query).match(/[a-z0-9]+/g) || [])];
  const useful = words.filter(word => !STOPWORDS.has(word));
  const patterns = (useful.length ? useful : words).map(choose);
  const together = index.some(item => patterns.every(pattern => has(item.foldAll, pattern)));
  if (patterns.length < 2 || together) return patterns;
  const joined = choose(words.join(""));
  return exists(joined) ? [joined] : patterns;
}

/** Posições de todas as palavras no texto, em ordem */
function findAll(folded, patterns) {
  return patterns
    .flatMap((pattern, word) => [...folded.matchAll(pattern)].map(m => ({ at: m.index, end: m.index + m[0].length, word })))
    .sort((a, b) => a.at - b.at);
}

/** Primeira ocorrência do trecho que junta mais palavras da busca, o mais perto possível */
function bestSpot(found) {
  let best = { at: 0, words: 0, span: Infinity };
  found.forEach((first, i) => {
    const seen = new Set();
    let end = first.end;
    for (let j = i; j < found.length && found[j].at - first.at < 160; j++) {
      if (!seen.has(found[j].word)) { seen.add(found[j].word); end = found[j].end; }
    }
    const span = end - first.at;
    if (seen.size > best.words || (seen.size === best.words && span < best.span)) best = { at: first.at, words: seen.size, span, i };
  });
  return best;
}

function buildIndex() {
  state.index ||= state.topics.flatMap(topic => topic.rules.map((rule, i) => {
    const text = plain(rule.text);
    const title = plain(rule.title);
    const item = { topic, key: ruleKey(rule, i), title, text, foldTitle: fold(title), foldText: fold(text), foldTopic: fold(topic.name) };
    return { ...item, foldAll: `${item.foldTopic} ${item.foldTitle} ${item.foldText}` };
  }));
  return state.index;
}

function searchRules(query, catId) {
  const patterns = parseQuery(query);
  if (!patterns.length) return { patterns, results: [] };

  let results = buildIndex().filter(item => !catId || item.topic.cat.id === catId).map(item => {
    const inTitle = findAll(item.foldTitle, patterns);
    const inText = findAll(item.foldText, patterns);
    const titleWords = new Set(inTitle.map(m => m.word)).size;
    const inTopic = findAll(item.foldTopic, patterns);
    const topicWords = new Set(inTopic.map(m => m.word)).size;
    const own = [...inTitle, ...inText];
    const words = own.length ? new Set([...own, ...inTopic].map(m => m.word)).size : 0;
    const spot = bestSpot(inText);
    const near = spot.words === patterns.length ? 40 - Math.min(30, spot.span / 5) : 0;
    const score = titleWords / patterns.length * 60 + near + topicWords / patterns.length * 15 + Math.min(inText.length, 10);
    return { ...item, inText, spot, words, score, count: own.length };
  }).filter(item => item.words);

  const complete = results.filter(item => item.words === patterns.length);
  const partial = !complete.length;
  results = (partial ? results : complete).sort((a, b) => b.words - a.words || b.score - a.score);
  return { patterns, results, partial };
}

/** Texto com as palavras encontradas destacadas */
function marked(text, found) {
  let html = "", from = 0;
  for (const m of found) {
    if (m.at < from) continue;
    html += `${esc(text.slice(from, m.at))}<mark>${esc(text.slice(m.at, m.end))}</mark>`;
    from = m.end;
  }
  return html + esc(text.slice(from));
}

function snippet(item) {
  const start = item.spot.at > 70 ? item.text.indexOf(" ", item.spot.at - 70) + 1 : 0;
  const stop = item.text.length > start + 230 ? item.text.lastIndexOf(" ", start + 230) : item.text.length;
  const inside = item.inText.filter(m => m.at >= start && m.end <= stop).map(m => ({ ...m, at: m.at - start, end: m.end - start }));
  return `${start ? "… " : ""}${marked(item.text.slice(start, stop), inside)}${stop < item.text.length ? " …" : ""}`;
}

const LIMIT = 40;

function renderSearch() {
  const query = $("searchInput").value.trim();
  $("searchChips").innerHTML = [{ id: "", short: "Todas" }, ...state.data.categories].map(cat =>
    `<button type="button" data-filter="${esc(cat.id)}" aria-pressed="${cat.id === state.filter}">${esc(cat.short)}</button>`).join("");

  if (fold(query).replace(/[^a-z0-9]/g, "").length < 2) {
    $("searchResults").innerHTML = `<p class="empty">Digite uma palavra ou frase. Acento, maiúscula e plural não fazem diferença.</p>`;
    return;
  }

  const { patterns, results, partial } = searchRules(query, state.filter);
  if (!results.length) {
    $("searchResults").innerHTML = `<p class="empty">Nada encontrado para “${esc(query)}”${state.filter ? " nesta categoria" : ""}. Tente uma palavra só, como “refém” ou “colete”.</p>`;
    return;
  }

  const total = `${results.length} ${results.length === 1 ? "regra encontrada" : "regras encontradas"}`;
  $("searchResults").innerHTML = `
    <p class="total">${partial ? "Nenhuma regra tem todas as palavras. As mais próximas:" : results.length > LIMIT ? `${total}, mostrando as ${LIMIT} mais relevantes` : total}</p>
    ${results.slice(0, LIMIT).map(item => `
      <a class="result" href="#${esc(item.topic.path)}/${esc(item.key)}">
        <small>${esc(item.topic.cat.short)} / ${esc(item.topic.name)} <b>${esc(item.key)}</b></small>
        <strong>${marked(item.title, findAll(item.foldTitle, patterns))}</strong>
        <p>${snippet(item)}</p>
        ${patterns.length === 1 && item.count > 1 ? `<small>${item.count} ocorrências nesta regra</small>` : ""}
      </a>`).join("")}`;
}

function openSearch() {
  if ($("searchDialog").open) return;
  closeMenu();
  renderSearch();
  $("searchDialog").showModal();
  $("searchInput").select();
}

/* ===== Ocorrências destacadas na página ===== */

let hits = [], hitAt = 0;

function clearHits() {
  const parents = new Set(hits.map(hit => hit.parentNode));
  hits.forEach(hit => hit.replaceWith(hit.textContent));
  parents.forEach(parent => parent?.normalize());
  hits = [];
  $("hits").hidden = true;
}

function showHit(at) {
  hits[hitAt]?.classList.remove("now");
  hitAt = (at + hits.length) % hits.length;
  hits[hitAt].classList.add("now");
  hits[hitAt].scrollIntoView({ block: "center" });
  $("hitsText").textContent = `${hitAt + 1} de ${hits.length}`;
}

/** Destaca a busca na página aberta e rola até o trecho da regra escolhida */
function highlight(query, key) {
  clearHits();
  const patterns = parseQuery(query);
  const rules = $("rules");
  if (!rules || !patterns.length) return;

  const walker = document.createTreeWalker(rules, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) if (!walker.currentNode.parentElement.closest(".code, .note > i")) nodes.push(walker.currentNode);

  const inRule = [];
  let offset = 0;
  for (const node of nodes) {
    const text = node.data;
    const found = findAll(fold(text), patterns);
    const own = node.parentElement.closest(".rule")?.dataset.key === key && !node.parentElement.closest("h3");
    if (found.length) {
      const pieces = [];
      let from = 0;
      for (const m of found) {
        if (m.at < from) continue;
        const mark = document.createElement("mark");
        mark.textContent = text.slice(m.at, m.end);
        if (own) inRule.push({ ...m, at: m.at + offset, end: m.end + offset, hit: hits.length });
        hits.push(mark);
        pieces.push(text.slice(from, m.at), mark);
        from = m.end;
      }
      node.replaceWith(...pieces, text.slice(from));
    }
    offset += text.length + 1;
  }
  if (!hits.length) return;

  const title = hits.findIndex(hit => hit.closest(".rule")?.dataset.key === key);
  $("hits").hidden = false;
  showHit(inRule.length ? inRule[bestSpot(inRule).i].hit : Math.max(0, title));
}

/* ===== Eventos ===== */

function closeMenu() {
  document.body.classList.remove("menu-open");
  $("menuBtn").setAttribute("aria-expanded", "false");
}

$("menuBtn").addEventListener("click", () => {
  const open = document.body.classList.toggle("menu-open");
  $("menuBtn").setAttribute("aria-expanded", String(open));
});
$("scrim").addEventListener("click", closeMenu);
$("skip").addEventListener("click", event => { event.preventDefault(); $("conteudo").focus(); });
$("searchOpen").addEventListener("click", openSearch);
$("searchInput").addEventListener("input", renderSearch);
$("searchInput").addEventListener("keydown", event => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  $("searchResults").querySelector(".result")?.click();
});
$("searchDialog").addEventListener("click", event => {
  const chip = event.target.closest("[data-filter]");
  if (chip) { state.filter = chip.dataset.filter; renderSearch(); return; }

  const result = event.target.closest(".result");
  if (result && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    $("searchDialog").close();
    if (location.hash !== result.hash) history.pushState(null, "", result.hash);
    route();
    highlight($("searchInput").value, result.hash.split("/").pop());
    return;
  }
  if (event.target === $("searchDialog")) $("searchDialog").close();
});
$("hitPrev").addEventListener("click", () => showHit(hitAt - 1));
$("hitNext").addEventListener("click", () => showHit(hitAt + 1));
$("hitClose").addEventListener("click", clearHits);
$("view").addEventListener("click", event => { if (event.target.closest("[data-search]")) openSearch(); });

document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeMenu();
  const typing = event.target.closest?.("input, textarea, [contenteditable]");
  if ((event.key === "/" && !typing) || (event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey))) {
    event.preventDefault();
    openSearch();
  }
});
addEventListener("hashchange", route);
addEventListener("popstate", route);

/* Prévia ao vivo do editor visual */
addEventListener("message", event => {
  const payload = event.data;
  if (payload?.type !== "viena-preview" || !payload.site || !payload.data) return;
  setData(payload.site, payload.data);
  applySite();
  renderNav();
  route();
});

/* ===== Início ===== */

history.scrollRestoration = "manual";

Promise.all([getJson("./content/site.json"), getJson("./content/rules.json")])
  .then(([site, data]) => {
    setData(site, data);
    applySite();
    renderNav();
    route();
  })
  .catch(error => {
    console.error("Erro ao carregar o site:", error);
    $("view").innerHTML = `<p class="empty">Não foi possível carregar as regras. Atualize a página; se continuar, avise a equipe no Discord.</p>`;
  });
