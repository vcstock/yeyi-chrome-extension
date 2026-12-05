(() => {
  const drop = "script,style,link,meta,base,noscript,template,iframe,object,embed,canvas,svg,video,audio," +
    "nav,footer,form,button,input,textarea,select,dialog,menu,[hidden],[inert],[aria-hidden='true'],[role='search']," +
    "[role='navigation'],[role='banner'],[role='contentinfo'],[role='complementary'],[role='dialog']";
  const noise = /(?:^|[\s_-])(?:ads?|advert(?:isement|ising)?|adslot|adserver|sponsored|sidebar|breadcrumb[s]?|social[-_]?share|share[-_]?(?:buttons|bar|tools)|cookie[-_]?(?:banner|notice|consent)|newsletter|(?:related|recommended)[-_]?(?:posts|articles|stories|content|products)?|recommendations|trending[-_]?articles?|article[-_]?ratings?|comments?|commentlist|promo|popup|pagination|masthead|site[-_]?header|site[-_]?footer)(?:$|[\s_-])/i;
  const paywall = /(?:^|[\s_-])paywall(?:$|[\s_-])/i;
  const articleBody = "[itemprop~='articleBody'],[data-layer-region='article-body']";
  const restricted = "[hidden],[inert],[aria-hidden='true'],[data-paywall-locked='true'],[data-paywall-state='locked'],[data-paywall-state='closed'],[data-access='restricted'],.paywall-locked,.paywall-active";
  const gateOverlay = "#paywall-content,#paywall-overlay,.paywall-overlay,[data-testid='paywall-overlay'],[data-paywall-overlay]";
  const sharing = /(?:^|[\s_-])(?:share|sharing|social)(?:$|[\s]|[-_](?:bar|block|box|buttons?|container|controls?|dropdown|icons?|links?|menu|panel|share|sharing|toolbar|tools?|widget)(?:$|[\s_-]))|(?:^|[\s_-])(?:sharedaddy|addtoany|a2a|addthis|sharethis|bdshare)(?:$|[\s_-])/i;
  const shareLabel = /^(?:share(?: this (?:article|page|story|post))?(?:\s+(?:on|via|to)\s+.{1,35})?|copy link|social sharing|分享(?:文章|到|至|本文|此页)?(?:[：:]\s*.{0,35})?|分享到.{1,15}|转发(?:本文)?|复制链接)[\s:：!！]*$/i;
  const utilityLabel = /^(?:save (?:it|this article) for later|ai summary(?: by .{1,40})?|use .{1,50} to summarize (?:this|the) article|summarize (?:this )?article)[\s:：.!！]*$/i;
  const shareLink = /(?:\/\/(?:www\.)?(?:facebook\.com\/sharer|linkedin\.com\/sharing|(?:twitter|x)\.com\/intent\/(?:tweet|post)|reddit\.com\/submit|t\.me\/share|api\.whatsapp\.com\/send|service\.weibo\.com\/share)|\/(?:share|sharer|sharing)\/?\?(?:[^#]*&)?(?:url|u)=)/i;
  const authorSelector = "[rel~='author'],[itemprop~='author'],.author,.byline,.author-name,.article-author,.post-author,.entry-author,.article-byline,.post-byline,.entry-byline,[data-testid='byline']";
  const sourceSelector = "[itemprop~='isBasedOn'],.article-source,.post-source,.news-source,.entry-source,.source-name,[data-testid='article-source']";
  const credit = /^(?:(作者|撰文|记者|来源|出处|稿源|authors?|source)\s*[:：]|(文)[\/：]|(by)\s+)\s*(.+)$/i;
  const tags = new Set("article section div header p h1 h2 h3 h4 h5 h6 ul ol li dl dt dd blockquote pre code figure figcaption table thead tbody tfoot tr th td caption img strong em b i u s del ins mark small sup sub q abbr time ruby rt rp br hr".split(" "));
  const raster = /^data:image\/(?:png|jpe?g|webp|gif|avif|bmp);base64,[\w+/=\s]+$/i;

  function safeImage(value) {
    if (!value || !value.trim()) return "";
    if (value.length <= 8_000_000 && raster.test(value)) return value;
    if (value.length > 4096) return "";
    try {
      const url = new URL(value, document.baseURI);
      if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return url.href;
    } catch {
      return "";
    }
    return "";
  }

  function visibleArticleWrapper(element) {
    // Some sites use #paywall as the article wrapper even for fully visible articles.
    if (element.id !== "paywall") return false;
    const body = element.querySelector(articleBody);
    if (!body?.getClientRects().length) return false;
    for (const gate of document.querySelectorAll(gateOverlay)) {
      const style = getComputedStyle(gate);
      if (gate.getClientRects().length && style.visibility === "visible" && style.opacity !== "0") return false;
    }
    for (let node = body; node; node = node.parentElement) {
      if (node.matches(restricted)) return false;
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || style.contentVisibility === "hidden") return false;
      if (["hidden", "clip"].includes(style.overflowY) && node.scrollHeight > node.clientHeight + 1) return false;
    }
    return true;
  }

  function excluded(element) {
    if (element.matches(drop)) return true;
    const identifiers = [element.id, element.getAttribute("class")].join(" ").replace(/([a-z])([A-Z])/g, "$1-$2");
    if (noise.test(identifiers) || sharing.test(identifiers) ||
        element.matches("[data-ad-slot],[data-ad-client],[data-testid='ad'],[data-share-url],[data-module-category='StandalonePromo']")) return true;
    if (paywall.test(identifiers) && !visibleArticleWrapper(element)) return true;
    if (shareLabel.test(element.getAttribute("aria-label")?.trim() || "") ||
        shareLabel.test(element.getAttribute("title")?.trim() || "")) return true;
    if (element.matches("a,div,p,span,h2,h3,aside") && element.textContent.length < 65 &&
        (shareLabel.test(element.textContent.trim()) || utilityLabel.test(element.textContent.trim())) &&
        !element.querySelector("img")) return true;
    if (element.matches("a[href]") && shareLink.test(element.getAttribute("href"))) return true;
    const style = getComputedStyle(element);
    return style.display === "none" || style.visibility === "hidden" || style.contentVisibility === "hidden";
  }

  function available(element, boundary = document.body) {
    for (let ancestor = element; ancestor && ancestor !== boundary; ancestor = ancestor.parentElement) {
      if (excluded(ancestor)) return false;
    }
    return true;
  }

  function contentRoot() {
    const candidates = [...document.querySelectorAll(
      "article,main,[role='main'],#article-content,.article-content,.article-body,.post-content,.entry-content,.article__body," + articleBody
    )].slice(0, 100);
    let best = document.body;
    let bestScore = 0;
    for (const candidate of candidates) {
      if (!available(candidate)) continue;
      let words = 0;
      let paragraphs = 0;
      for (const paragraph of candidate.querySelectorAll("p,pre,li,blockquote,figcaption")) {
        if (words > 28000) break;
        if (!available(paragraph)) continue;
        const length = paragraph.textContent.trim().length;
        if (length < 22) continue;
        const linked = Array.from(paragraph.querySelectorAll("a")).reduce((sum, link) => sum + link.textContent.trim().length, 0);
        words += Math.max(0, length - linked * 0.75);
        paragraphs++;
      }
      const explicitBody = candidate.matches(articleBody);
      const article = candidate.tagName === "ARTICLE" || candidate.matches(".article-content,.article-body,.post-content,.entry-content,.article__body,#article-content");
      const multipleArticles = candidate.querySelectorAll("article").length > 1;
      const text = candidate.innerText.trim().length;
      const score = (Math.min(words, 2000) + Math.min(160, paragraphs * 14) + Math.min(110, text / 4)) *
        (explicitBody ? 1.45 : article ? 1.26 : 1) * (multipleArticles ? 0.73 : 1);
      if (score > bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    return best;
  }

  function pictureSource(source) {
    const current = source.currentSrc || source.getAttribute("src");
    const lazy = source.getAttribute("data-src") || source.getAttribute("data-original") ||
      source.getAttribute("data-lazy-src") || source.getAttribute("data-url");
    const set = source.getAttribute("data-srcset") || source.getAttribute("srcset");
    const first = set && !set.trimStart().startsWith("data:") ? set.split(",")[0].trim().split(/\s+/)[0] : "";
    const placeholder = !current || /^data:image\/gif/i.test(current) ||
      /(?:placeholder|spacer|blank|transparent)[._-]/i.test(current) ||
      (source.naturalWidth > 0 && source.naturalWidth < 3);
    const primary = placeholder ? lazy || first || current : current;
    return safeImage(primary) || safeImage(lazy || first);
  }

  function tidy(value) {
    return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  }

  function removeMckinseyRecruitment(root, removals) {
    const mckinsey = /(?:^|\.)mckinsey\.com$/i;
    if (!mckinsey.test(location.hostname)) return;
    const isJobsLink = link => mckinsey.test(link.hostname) && /^\/careers\/search-jobs\/?$/i.test(link.pathname);
    const recruitment = /\bjoin us\b.{0,55}\bcareers?\b|加入我们\s*[，,。]?\s*(?:开启|开始)(?:您|你)?的职业生涯/i;
    for (const link of root.querySelectorAll("a[href*='/careers/search-jobs']")) {
      if (!isJobsLink(link) || !available(link, root)) continue;
      let card;
      for (let container = link.parentElement; container && container !== root; container = container.parentElement) {
        // Stop at article content adjacent to the call to action.
        if (container.matches("main,article,footer") || container.querySelector("li,figure,table,blockquote,article,main,footer") ||
            Array.from(container.querySelectorAll("a[href]")).some(anchor => !isJobsLink(anchor)) ||
            Array.from(container.querySelectorAll("p")).some(paragraph => tidy(paragraph.textContent) !== tidy(link.textContent))) break;
        const headings = Array.from(container.querySelectorAll("h1,h2,h3,h4,h5,h6,[role='heading']"));
        if (!headings.length) continue;
        if (headings.some(heading => !recruitment.test(tidy(heading.innerText || heading.textContent)))) break;
        card = container;
      }
      if (card) removals.add(card);
    }
  }

  function structuredArticle() {
    const supported = /(?:^|[/#])(?:Article|NewsArticle|BlogPosting|Report|TechArticle|ScholarlyArticle|AnalysisNewsArticle|OpinionNewsArticle)$/;
    const records = [];
    for (const script of document.querySelectorAll("script[type='application/ld+json']")) {
      if (script.textContent.length > 500_000) continue;
      try {
        const data = JSON.parse(script.textContent);
        for (const record of [...(Array.isArray(data) ? data : [data]), ...(Array.isArray(data?.["@graph"]) ? data["@graph"] : [])]) {
          if ([record?.["@type"]].flat().some(type => typeof type === "string" && supported.test(type))) records.push(record);
        }
      } catch { /* Skip malformed site metadata. */ }
    }
    const canonical = document.querySelector("link[rel='canonical']")?.href || location.href;
    const title = tidy(document.querySelector("meta[property='og:title']")?.content || document.querySelector("h1")?.textContent);
    return records.find(record => [record.url, record.mainEntityOfPage?.["@id"], record.mainEntityOfPage].includes(canonical)) ||
      records.find(record => title && tidy(record.headline) === title) || (records.length === 1 ? records[0] : {});
  }

  function names(value) {
    return [...new Set([value].flat().map(item => tidy(item?.name || item?.["@id"] || item)).filter(name =>
      name && name.length <= 160 && !/^(?:https?:|mailto:|\/\/)/i.test(name)))].join("、");
  }

  function metadata(root) {
    const scope = root.closest("article") || root.closest("main,[role='main']") || root;
    const removals = new Set();
    const groups = {author: [], source: []};
    const lines = Array.from(scope.querySelectorAll("p,div,span,small"))
      .filter(node => node.textContent.length < 100 && credit.test(tidy(node.textContent)) &&
        !node.querySelector("p,div,ul,ol,section,h1,h2,h3,figure"));
    for (const node of [...scope.querySelectorAll(authorSelector + "," + sourceSelector), ...lines]) {
      if (node.matches("meta,link") || (!available(node) && !node.closest("article footer")) ||
          node.closest("figure,blockquote,table,pre,code")) continue;
      const value = tidy(node.textContent);
      if (!value || value.length > 180) continue;
      const labeled = value.match(credit);
      const explicitSource = node.matches(sourceSelector) || /^(来源|出处|稿源|source)$/i.test(labeled?.[1] || "");

      // Standalone credits and byline containers can be moved. An author link
      // in the middle of a sentence is kept as ordinary text.
      const parent = node.parentElement;
      const container = node.closest(".byline,.article-byline,.entry-byline,.post-byline,.article-author,.post-author,.entry-author") || node;
      const parentText = tidy(parent?.textContent);
      const standalone = parentText === value || credit.test(parentText) && parentText.length < 180;
      const byline = container !== node || node.matches(".byline,.article-byline,.entry-byline,.post-byline,.article-author,.post-author,.entry-author");
      const header = node.closest("header,.article-meta,.entry-meta,.post-meta");
      const hasMixedText = !labeled && parent?.matches("p") && !standalone && !byline;
      if (hasMixedText) continue;
      if (standalone && parent !== root && !parent.matches("header,main,article,body")) removals.add(parent);
      else if (explicitSource || labeled || byline || header || !parent?.matches("p,li")) removals.add(container);
      else continue;
      const nestedNames = explicitSource ? [] : Array.from(node.querySelectorAll("[itemprop~='name'],[rel~='author']"),
        item => tidy(item.textContent));
      const name = names(nestedNames.length ? nestedNames : labeled?.[4] || value);
      if (name) groups[explicitSource ? "source" : "author"].push(name);
    }
    const found = structuredArticle();
    const declaredAuthor = document.querySelector("meta[name='author'],meta[itemprop='author'],meta[property='article:author']")?.content;
    const citationAuthors = Array.from(document.querySelectorAll("meta[name='citation_author']"), node => node.content);
    const author = names(found.author) || names(declaredAuthor) || names(citationAuthors) || names(groups.author);
    const source = names(groups.source) || names(found.isBasedOn) ||
      names(document.querySelector("meta[property='og:site_name'],meta[name='application-name']")?.content) ||
      names(found.publisher) || location.hostname;
    return {author, source, removals};
  }

  function copy(node, destination, removals) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (shareLabel.test(node.data.trim()) || utilityLabel.test(node.data.trim())) return;
      destination.append(document.createTextNode(node.data));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || removals.has(node) || excluded(node)) return;

    let tag = node.localName;
    if (tag === "a") {
      for (const child of node.childNodes) copy(child, destination, removals);
      return;
    }
    if (!tags.has(tag)) {
      if (["div", "aside"].includes(tag) || /^(?:block|flow-root|flex|grid)$/.test(getComputedStyle(node).display)) tag = "div";
      else {
        for (const child of node.childNodes) copy(child, destination, removals);
        return;
      }
    }
    const clean = document.createElement(tag);
    if (tag === "img") {
      const source = pictureSource(node);
      if (!source) return;
      const width = node.getAttribute("width");
      const height = node.getAttribute("height");
      if ((Number(width) === 1 && Number(height) === 1) || (node.naturalWidth === 1 && node.naturalHeight === 1)) return;
      clean.src = source;
      clean.alt = node.getAttribute("alt") || "";
      for (const [attribute, measured] of [["width", node.naturalWidth || Number(width)], ["height", node.naturalHeight || Number(height)]]) {
        if (Number.isInteger(measured) && measured > 0 && measured <= 30000) clean.setAttribute(attribute, measured);
      }
    }
    for (const attribute of ["colspan", "rowspan", "start", "value"]) {
      if ((["td", "th"].includes(tag) && ["colspan", "rowspan"].includes(attribute)) ||
          (tag === "ol" && attribute === "start") || (tag === "li" && attribute === "value")) {
        const value = node.getAttribute(attribute);
        if (value && /^-?\d{1,5}$/.test(value)) clean.setAttribute(attribute, value);
      }
    }
    if (tag === "th" && /^(?:row|col|rowgroup|colgroup)$/.test(node.getAttribute("scope") || "")) {
      clean.setAttribute("scope", node.getAttribute("scope"));
    }
    if (tag === "ol" && node.hasAttribute("reversed")) clean.setAttribute("reversed", "");
    if (tag !== "img") for (const child of node.childNodes) copy(child, clean, removals);
    if (!clean.textContent.trim() && !clean.querySelector("img,hr,br,td,th") && !["img", "br", "hr", "td", "th"].includes(tag)) return;
    destination.append(clean);
  }

  function openingContent(heading, root, article, removals) {
    const fragment = document.createDocumentFragment();
    copy(heading, fragment, removals);
    const banner = heading.closest("header,[role='banner']");
    let opening = banner && !banner.contains(root) ? banner : heading.parentElement;
    while (opening !== banner && opening.parentElement && opening.parentElement !== document.body &&
        !opening.parentElement.contains(root)) opening = opening.parentElement;
    const afterHeading = node => Boolean(heading.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING);
    const intro = Array.from(opening.querySelectorAll("h2,h3,h4,[role='heading']")).find(node =>
      /^(?:key (?:takeaways|points|findings|messages)|highlights|executive summary|主要发现|关键要点|核心观点|内容摘要)$/i.test(tidy(node.textContent)) &&
      afterHeading(node) && available(node, opening));
    const isCoverSize = node => node.clientWidth >= 320 && node.clientHeight >= 125 &&
      afterHeading(node) && !node.closest(".author,.byline,.avatar");
    const media = Array.from(opening.querySelectorAll("img")).find(isCoverSize);
    let image = media && pictureSource(media);
    if (!image) {
      for (const node of opening.querySelectorAll("div,figure,section,[role='img']")) {
        if (!isCoverSize(node)) continue;
        const match = /url\("([^"]+)"\)/.exec(getComputedStyle(node).backgroundImage);
        if (match && (image = safeImage(match[1]))) break;
      }
    }
    image ||= safeImage(document.querySelector("meta[property='og:image'],meta[name='twitter:image']")?.content);
    if (image && !Array.from(article.querySelectorAll("img")).some(item => item.src === image)) {
      const cover = document.createElement("img");
      cover.src = image;
      cover.alt = media?.getAttribute("alt") || "";
      fragment.append(cover);
    }
    if (intro) {
      let container = intro.parentElement;
      let list;
      while (opening.contains(container)) {
        list = Array.from(container.querySelectorAll("ul,ol")).find(node =>
          Boolean(intro.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          node.children.length <= 12 && available(node, opening));
        if (list || container === opening) break;
        container = container.parentElement;
      }
      if (list) {
        const title = document.createElement("h2");
        title.textContent = tidy(intro.textContent);
        fragment.append(title);
        copy(list, fragment, removals);
      }
    }
    return fragment;
  }

  function extract() {
    const root = contentRoot();
    const article = document.createElement("article");
    if (!root) return article;
    const credits = metadata(root);
    removeMckinseyRecruitment(root, credits.removals);
    for (const node of root.childNodes) copy(node, article, credits.removals);
    if (!article.querySelector("h1")) {
      const outside = document.querySelector("main h1, [role='main'] h1, h1");
      const title = document.querySelector("meta[property='og:title']")?.content || document.title;
      if (outside && !root.contains(outside) && available(outside, outside.closest("header,[role='banner']") || document.body)) {
        article.prepend(openingContent(outside, root, article, credits.removals));
      } else if (title.trim() && (article.textContent.trim() || article.querySelector("img"))) {
        const header = document.createElement("h1");
        header.textContent = title.trim().slice(0, 500);
        article.prepend(header);
      }
    }
    if (article.textContent.trim() || article.querySelector("img")) {
      const footer = document.createElement("footer");
      for (const [label, value, url] of [
        ["作者", credits.author],
        ["来源", credits.source, location.href]
      ]) {
        if (!value) continue;
        const line = document.createElement("p");
        line.append(label + "：");
        if (url) {
          const link = document.createElement("a");
          link.href = url;
          link.textContent = value;
          line.append(link);
        } else {
          line.append(value);
        }
        footer.append(line);
      }
      article.append(document.createElement("hr"), footer);
    }
    return article;
  }

  globalThis.PageTranslatorExtract = {extract};
})();
