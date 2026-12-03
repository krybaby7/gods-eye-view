import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSearchStoryContext } from './storyContext.js';

test('uses complete linked evidence and prioritizes the story reader’s primary context', () => {
  const savedArticles = Array.from({ length: 10 }, (_, i) => ({
    headline: 'Report ' + i,
    href: 'https://example.org/report/' + i,
  }));
  const primary = {
    question: 'What happened?',
    answer: 'An agreement was announced.',
    sources: [savedArticles[9]],
  };
  const lostSource = {
    text: 'Both reports confirm the date.',
    sources: [...savedArticles],
  };
  const tooLong = {
    text: 'A reported deadline '.repeat(100) + 'is disputed.',
    sources: [savedArticles[9]],
  };
  const followUp = {
    question: 'Which date?',
    answer: 'A reported date '.repeat(100) + 'was later retracted.',
    sources: [savedArticles[9]],
  };
  const context = normalizeSearchStoryContext({
    title: 'Agreement',
    savedArticles,
    savedClaims: [lostSource, tooLong],
    contextQuestion: primary,
    followUpQuestions: [followUp],
  });
  assert.equal(context.savedArticles[0].href, savedArticles[9].href);
  assert.equal(context.savedArticles.length, 8);
  assert.equal(context.contextQuestion.answer, primary.answer);
  assert.deepEqual(context.contextQuestion.sources, [
    { href: savedArticles[9].href },
  ]);
  assert.deepEqual(context.savedClaims, []);
  assert.deepEqual(context.followUpQuestions, []);
});
