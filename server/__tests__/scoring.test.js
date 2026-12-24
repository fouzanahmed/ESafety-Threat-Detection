const {
  calculateThreatScore,
  combineScores,
  determineCategory,
  generateExplanation,
  calculateConfidence,
  generateRecommendations
} = require('../utils/scoring');

const REPORT = 'Consider reporting this content to the platform';
const DOCUMENT = 'Document the content for your records';
const SAFE = 'This content appears safe';

describe('calculateThreatScore', () => {
  it('weights the AI score at 70% and the rule-based score at 30%', () => {
    expect(calculateThreatScore({ threatScore: 100 }, { threatScore: 0 })).toBe(70);
    expect(calculateThreatScore({ threatScore: 0 }, { threatScore: 100 })).toBe(30);
    expect(calculateThreatScore({ threatScore: 80 }, { threatScore: 40 })).toBe(68);
  });

  it('rounds to the nearest integer', () => {
    expect(calculateThreatScore({ threatScore: 11 }, { threatScore: 0 })).toBe(8); // 7.7
    expect(calculateThreatScore({ threatScore: 0 }, { threatScore: 11 })).toBe(3); // 3.3
  });

  it('treats a missing analysis or score as 0', () => {
    expect(calculateThreatScore(null, { threatScore: 50 })).toBe(15);
    expect(calculateThreatScore({ threatScore: 50 }, undefined)).toBe(35);
    expect(calculateThreatScore({}, {})).toBe(0);
  });
});

describe('combineScores', () => {
  it('returns the higher score regardless of argument order', () => {
    expect(combineScores({ threatScore: 20 }, { threatScore: 90 })).toBe(90);
    expect(combineScores({ threatScore: 90 }, { threatScore: 20 })).toBe(90);
  });

  it('uses the only available analysis, or 0 when there is none', () => {
    expect(combineScores({ threatScore: 45 }, null)).toBe(45);
    expect(combineScores(null, { threatScore: 45 })).toBe(45);
    expect(combineScores(null, null)).toBe(0);
  });
});

describe('determineCategory', () => {
  const bySeverity = ['safe', 'concerning', 'incel', 'mgtow', 'pua', 'grooming', 'extremist'];

  it.each(bySeverity.slice(1).map((category, i) => [category, bySeverity[i]]))(
    'ranks %s above %s in either argument position',
    (higher, lower) => {
      expect(determineCategory({ category: higher }, { category: lower })).toBe(higher);
      expect(determineCategory({ category: lower }, { category: higher })).toBe(higher);
    }
  );

  it('defaults a missing analysis or category to safe', () => {
    expect(determineCategory(null, null)).toBe('safe');
    expect(determineCategory({}, {})).toBe('safe');
    expect(determineCategory({ category: 'grooming' }, null)).toBe('grooming');
    expect(determineCategory(null, { category: 'grooming' })).toBe('grooming');
  });
});

describe('generateExplanation', () => {
  it('labels and joins both explanations', () => {
    expect(generateExplanation({ explanation: 'a meme' }, { explanation: 'an insult' }))
      .toBe('Image: a meme | Text: an insult');
  });

  it('omits whichever explanation is missing', () => {
    expect(generateExplanation({ explanation: 'a meme' }, null)).toBe('Image: a meme');
    expect(generateExplanation({}, { explanation: 'an insult' })).toBe('Text: an insult');
    expect(generateExplanation(null, null)).toBe('');
  });
});

describe('calculateConfidence', () => {
  it('averages the two confidences', () => {
    expect(calculateConfidence({ confidence: 0.5 }, { confidence: 1 })).toBe(0.75);
  });

  it('uses the only available analysis', () => {
    expect(calculateConfidence({ confidence: 0.9 }, null)).toBe(0.9);
    expect(calculateConfidence(null, { confidence: 0.9 })).toBe(0.9);
  });

  it('falls back to 0.5 when no confidence is available', () => {
    expect(calculateConfidence(null, null)).toBe(0.5);
    expect(calculateConfidence({}, null)).toBe(0.5);
    expect(calculateConfidence(null, {})).toBe(0.5);
  });
});

describe('generateRecommendations', () => {
  it('recommends reporting from a score of 70 upwards', () => {
    expect(generateRecommendations('concerning', 69)).toEqual([]);
    expect(generateRecommendations('concerning', 70)).toEqual([REPORT, DOCUMENT]);
  });

  it('marks content as safe only below a score of 30', () => {
    expect(generateRecommendations('safe', 29)).toEqual([SAFE]);
    expect(generateRecommendations('safe', 30)).toEqual([]);
  });

  it('adds grooming guidance', () => {
    expect(generateRecommendations('grooming', 50)).toEqual([
      'If this involves a minor, contact local authorities immediately',
      'Visit NCMEC.org for resources'
    ]);
  });

  it('adds extremism guidance', () => {
    expect(generateRecommendations('extremist', 50)).toEqual([
      'Report to platform moderators',
      'Consider reporting to relevant authorities'
    ]);
  });

  it.each(['incel', 'mgtow', 'pua'])('adds the shared ideology guidance for %s', (category) => {
    expect(generateRecommendations(category, 50)).toEqual([
      'Be cautious about engaging with this content',
      'Seek support resources if this content is affecting you'
    ]);
  });

  it('puts score-based advice before category advice', () => {
    expect(generateRecommendations('grooming', 95)).toEqual([
      REPORT,
      DOCUMENT,
      'If this involves a minor, contact local authorities immediately',
      'Visit NCMEC.org for resources'
    ]);
  });
});
