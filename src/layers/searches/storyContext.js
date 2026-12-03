function text(value, limit) {
  return typeof value === 'string'
    ? value.trim().replace(/\s+/gu, ' ').slice(0, limit)
    : '';
}

function completeText(value, limit) {
  const normalized = text(value, limit + 1);
  return normalized.length <= limit ? normalized : '';
}

function articleHref(value) {
  if (typeof value !== 'string' || value.length > 800) return '';
  try {
    const url = new URL(value);
    if (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.port &&
      url.href.length <= 800
    )
      return url.href;
  } catch {
    // A malformed saved URL cannot serve as a citation.
  }
  return '';
}

const list = (value) => (Array.isArray(value) ? value : []);
const encoder = new TextEncoder();

export function normalizeSearchStoryContext(value) {
  const title = text(value?.title, 220);
  if (!title) return null;
  const savedArticles = [];
  const context = {
    title,
    summary: completeText(value.summary, 800),
    whatsNew: completeText(value.whatsNew, 500),
    whyNow: completeText(value.whyNow, 500),
    uncertainty: completeText(value.uncertainty, 600),
    savedArticles,
    savedClaims: [],
    contextQuestion: null,
    followUpQuestions: [],
  };
  const fits = () => encoder.encode(JSON.stringify(context)).length <= 12_000;
  const seen = new Set();
  const contextSources = new Set(
    list(value.contextQuestion?.sources)
      .slice(0, 12)
      .map((item) => articleHref(item?.href)),
  );
  const articles = list(value.savedArticles)
    .slice(0, 24)
    .sort(
      (a, b) =>
        Number(contextSources.has(articleHref(b?.href))) -
        Number(contextSources.has(articleHref(a?.href))),
    );
  for (const item of articles) {
    const href = articleHref(item?.href);
    if (!href || seen.has(href)) continue;
    savedArticles.push({
      href,
      outlet: text(item.outlet, 80),
      headline: completeText(item.headline, 240),
      snippet: completeText(item.snippet, 700),
      date: text(item.date, 40),
    });
    if (!fits()) {
      savedArticles.pop();
      continue;
    }
    seen.add(href);
    if (savedArticles.length === 8) break;
  }
  if (!savedArticles.length) return null;
  const refs = (items) => {
    const links = list(items);
    if (links.length > 12) return [];
    const linked = [...new Set(links.map((item) => articleHref(item?.href)))];
    if (linked.some((href) => !seen.has(href))) return [];
    return linked.map((href) => ({ href }));
  };
  const normalizeQuestion = (item) => ({
    question: completeText(item?.question, 240),
    answer: completeText(item?.answer, 700),
    basis: text(item?.basis, 24),
    sources: refs(item?.sources),
  });
  for (const item of list(value.savedClaims).slice(0, 8)) {
    const claim = {
      text: completeText(item?.text, 700),
      actor: text(item?.actor, 80),
      status: text(item?.status, 24),
      sources: refs(item?.sources),
    };
    if (!claim.text || !claim.sources.length) continue;
    context.savedClaims.push(claim);
    if (!fits()) context.savedClaims.pop();
  }
  const question = normalizeQuestion(value.contextQuestion);
  if (question.question && question.answer && question.sources.length) {
    context.contextQuestion = question;
    if (!fits()) context.contextQuestion = null;
  }
  for (const item of list(value.followUpQuestions).slice(0, 4)) {
    const followUp = normalizeQuestion(item);
    if (!followUp.question || !followUp.answer || !followUp.sources.length)
      continue;
    context.followUpQuestions.push(followUp);
    if (!fits()) context.followUpQuestions.pop();
  }
  return context;
}
