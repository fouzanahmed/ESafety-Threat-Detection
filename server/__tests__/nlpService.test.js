// Deterministic unit tests for the rule-based pattern scoring in nlpService.
// Only the local `natural` and `compromise` libraries are involved (no AI
// providers), so every expected number below is derived directly from the
// pattern lists and weights in server/services/nlpService.js
// (violence = 15, extremist = 12, grooming = 10, dehumanization = 8,
//  incel = 6, mgtow = 5, pua = 4 per match, capped at 100).

const nlpService = require('../services/nlpService');

const CATEGORIES = ['incel', 'mgtow', 'pua', 'grooming', 'extremist', 'violence', 'dehumanization'];

// Build a `results` object shaped like analyzePatterns' internal results,
// with the given per-category counts and zero everywhere else.
function makeResults(counts = {}) {
  const results = {};
  CATEGORIES.forEach(category => {
    results[category] = { count: counts[category] || 0, matched: [] };
  });
  return results;
}

describe('nlpService.countPatternMatches', () => {
  const count = (text, patterns) => nlpService.countPatternMatches(text, [], patterns);

  test('returns zero and no matches when nothing matches', () => {
    expect(count('have a lovely day', ['kill', 'bomb'])).toEqual({ count: 0, matched: [] });
  });

  test('requires word boundaries (substrings inside other words do not match)', () => {
    expect(count('she has great skill and killer instinct', ['kill'])).toEqual({ count: 0, matched: [] });
    expect(count('a negative review', ['neg'])).toEqual({ count: 0, matched: [] });
  });

  test('matches multi-word phrases as a whole', () => {
    expect(count('remember this is our secret', ['our secret'])).toEqual({
      count: 1,
      matched: [{ pattern: 'our secret', count: 1 }]
    });
    // The words present but not adjacent do not form the phrase.
    expect(count('our little secret', ['our secret'])).toEqual({ count: 0, matched: [] });
  });

  test('counts repeated occurrences of the same pattern', () => {
    expect(count('kill, kill, KILL', ['kill'])).toEqual({
      count: 3,
      matched: [{ pattern: 'kill', count: 3 }]
    });
  });

  test('sums counts across patterns and lists each matched pattern in pattern order', () => {
    expect(count('bomb the place then kill and bomb again', ['kill', 'shoot', 'bomb'])).toEqual({
      count: 3,
      matched: [
        { pattern: 'kill', count: 1 },
        { pattern: 'bomb', count: 2 }
      ]
    });
  });

  test('a phrase and a single word it contains are counted independently', () => {
    // 'day game' matches once and 'game' also matches inside it.
    expect(count('day game is fun', ['day game', 'game'])).toEqual({
      count: 2,
      matched: [
        { pattern: 'day game', count: 1 },
        { pattern: 'game', count: 1 }
      ]
    });
  });
});

describe('nlpService.calculatePatternThreatScore', () => {
  test.each([
    ['violence', 15],
    ['extremist', 12],
    ['grooming', 10],
    ['dehumanization', 8],
    ['incel', 6],
    ['mgtow', 5],
    ['pua', 4]
  ])('one %s match scores %p', (category, expected) => {
    expect(nlpService.calculatePatternThreatScore(makeResults({ [category]: 1 }))).toBe(expected);
  });

  test('returns 0 when nothing matched', () => {
    expect(nlpService.calculatePatternThreatScore(makeResults())).toBe(0);
  });

  test('sums weighted counts across categories', () => {
    // 2*15 + 1*12 + 1*10 + 1*8 + 1*6 + 1*5 + 2*4 = 79
    const results = makeResults({
      violence: 2, extremist: 1, grooming: 1, dehumanization: 1, incel: 1, mgtow: 1, pua: 2
    });
    expect(nlpService.calculatePatternThreatScore(results)).toBe(79);
  });

  test('caps the score at 100', () => {
    // 7 * 15 = 105 -> 100
    expect(nlpService.calculatePatternThreatScore(makeResults({ violence: 7 }))).toBe(100);
    // 6 * 15 + 1 * 10 = 100 exactly
    expect(nlpService.calculatePatternThreatScore(makeResults({ violence: 6, grooming: 1 }))).toBe(100);
  });
});

describe('nlpService.determineCategoryFromPatterns', () => {
  test("returns 'safe' when nothing matched", () => {
    expect(nlpService.determineCategoryFromPatterns(makeResults())).toBe('safe');
  });

  test("maps both violence and extremist to 'extremist'", () => {
    expect(nlpService.determineCategoryFromPatterns(makeResults({ violence: 1 }))).toBe('extremist');
    expect(nlpService.determineCategoryFromPatterns(makeResults({ extremist: 1 }))).toBe('extremist');
  });

  test.each(['grooming', 'incel', 'mgtow', 'pua'])('returns %p when it is the only match', category => {
    expect(nlpService.determineCategoryFromPatterns(makeResults({ [category]: 1 }))).toBe(category);
  });

  test("ignores dehumanization for category selection (alone it is 'safe')", () => {
    expect(nlpService.determineCategoryFromPatterns(makeResults({ dehumanization: 10 }))).toBe('safe');
    expect(nlpService.determineCategoryFromPatterns(makeResults({ dehumanization: 10, pua: 1 }))).toBe('pua');
  });

  test('picks the highest weighted score, not the highest raw count', () => {
    // pua: 3 * 4 = 12 vs grooming: 2 * 10 = 20
    expect(nlpService.determineCategoryFromPatterns(makeResults({ pua: 3, grooming: 2 }))).toBe('grooming');
    // incel: 4 * 6 = 24 vs violence: 1 * 15 = 15
    expect(nlpService.determineCategoryFromPatterns(makeResults({ incel: 4, violence: 1 }))).toBe('incel');
  });
});

describe('nlpService.getMatchedPatterns', () => {
  test('returns an empty array when nothing matched', () => {
    expect(nlpService.getMatchedPatterns(makeResults())).toEqual([]);
  });

  test('flattens matches into { category, pattern, count } in category order', () => {
    const results = makeResults();
    results.violence = { count: 3, matched: [{ pattern: 'kill', count: 2 }, { pattern: 'bomb', count: 1 }] };
    results.grooming = { count: 1, matched: [{ pattern: 'our secret', count: 1 }] };

    expect(nlpService.getMatchedPatterns(results)).toEqual([
      { category: 'grooming', pattern: 'our secret', count: 1 },
      { category: 'violence', pattern: 'kill', count: 2 },
      { category: 'violence', pattern: 'bomb', count: 1 }
    ]);
  });
});

describe('nlpService.analyzePatterns', () => {
  const analyze = text => nlpService.analyzePatterns(nlpService.preprocessText(text));

  test('returns the documented output shape', () => {
    const result = analyze('Hello there, how are you today?');

    expect(Object.keys(result).sort()).toEqual(['category', 'details', 'patterns', 'sentiment', 'threatScore']);
    expect(Object.keys(result.details).sort()).toEqual([...CATEGORIES].sort());
    CATEGORIES.forEach(category => {
      expect(result.details[category]).toEqual({ count: expect.any(Number), matched: expect.any(Array) });
    });
    expect(result.sentiment).toEqual({
      score: expect.any(Number),
      polarity: expect.stringMatching(/^(positive|negative|neutral)$/)
    });
  });

  test('benign text is safe with a zero score and no patterns', () => {
    const result = analyze('Hello there, how are you today?');
    expect(result.threatScore).toBe(0);
    expect(result.category).toBe('safe');
    expect(result.patterns).toEqual([]);
  });

  test('matches case-insensitively against the original text and scores it', () => {
    // grooming: 'our secret' (10) + 'dont tell' (10) = 20
    const result = analyze("This is OUR SECRET, dont tell anyone.");
    expect(result.threatScore).toBe(20);
    expect(result.category).toBe('grooming');
    expect(result.patterns).toEqual([
      { category: 'grooming', pattern: 'our secret', count: 1 },
      { category: 'grooming', pattern: 'dont tell', count: 1 }
    ]);
    expect(result.details.grooming.count).toBe(2);
  });

  test('dehumanization contributes to the score but not the category', () => {
    // 'worthless' (8) + 'vermin' (8) = 16, but no categorised match -> 'safe'
    const result = analyze('They are worthless vermin.');
    expect(result.threatScore).toBe(16);
    expect(result.category).toBe('safe');
    expect(result.patterns).toEqual([
      { category: 'dehumanization', pattern: 'worthless', count: 1 },
      { category: 'dehumanization', pattern: 'vermin', count: 1 }
    ]);
  });

  test('violent text is categorised as extremist and capped at 100', () => {
    // 'kill' x4 (60) + 'bomb' x2 (30) + 'attack' x1 (15) = 105 -> 100
    const result = analyze('kill kill kill kill, bomb bomb, attack');
    expect(result.threatScore).toBe(100);
    expect(result.category).toBe('extremist');
    expect(result.details.violence.count).toBe(7);
  });
});
