// Deterministic unit tests for the rule-based deepfake detector.
// analyzeImage never touches the image buffer or any AI provider: it only does
// case-insensitive substring matching on aiAnalysis.explanation, so every
// expected number below comes straight from server/services/deepfakeDetectionService.js
// (visual indicator = +15, contextual indicator = +10, confidence capped at 100).

jest.mock('../utils/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn()
}));

const deepfakeService = require('../services/deepfakeDetectionService');

const analyze = (explanation) =>
  deepfakeService.analyzeImage(Buffer.alloc(0), { explanation });

describe('deepfakeDetectionService.calculateRiskLevel', () => {
  test.each([
    [0, 'low'],
    [29, 'low'],
    [30, 'moderate'],
    [59, 'moderate'],
    [60, 'high'],
    [79, 'high'],
    [80, 'critical'],
    [100, 'critical']
  ])('confidence %p -> %p', (confidence, expected) => {
    expect(deepfakeService.calculateRiskLevel(confidence)).toBe(expected);
  });
});

describe('deepfakeDetectionService.getRecommendations', () => {
  const strong = [
    'This image shows strong indicators of manipulation',
    'Verify source before sharing or believing content',
    'Use reverse image search to find original',
    'Check for other versions of this image online'
  ];
  const caution = [
    'Some signs of potential manipulation detected',
    'Exercise caution with this content',
    'Verify through multiple sources'
  ];
  const authentic = [
    'No strong deepfake indicators detected',
    'Image appears authentic'
  ];

  test.each([
    [0, authentic],
    [30, authentic],
    [31, caution],
    [60, caution],
    [61, strong],
    [100, strong]
  ])('confidence %p returns the matching tier', (confidence, expected) => {
    expect(deepfakeService.getRecommendations(confidence)).toEqual(expected);
  });
});

describe('deepfakeDetectionService.analyzeImage', () => {
  test('missing aiAnalysis yields zero confidence and authentic result', async () => {
    const result = await deepfakeService.analyzeImage(Buffer.alloc(0), undefined);
    expect(result).toEqual({
      isLikelyDeepfake: false,
      confidence: 0,
      indicators: [],
      riskLevel: 'low',
      recommendations: deepfakeService.getRecommendations(0)
    });
  });

  test('aiAnalysis without explanation yields zero confidence', async () => {
    const result = await deepfakeService.analyzeImage(Buffer.alloc(0), { score: 90 });
    expect(result.confidence).toBe(0);
    expect(result.indicators).toEqual([]);
    expect(result.isLikelyDeepfake).toBe(false);
  });

  test('empty explanation yields zero confidence', async () => {
    const result = await analyze('');
    expect(result.confidence).toBe(0);
    expect(result.indicators).toEqual([]);
  });

  test('explanation with no indicators yields zero confidence', async () => {
    const result = await analyze('A normal photo of a dog in a park.');
    expect(result.confidence).toBe(0);
    expect(result.riskLevel).toBe('low');
  });

  test('a single visual indicator adds 15 with high severity', async () => {
    const result = await analyze('There is inconsistent lighting on the subject.');
    expect(result.confidence).toBe(15);
    expect(result.indicators).toEqual([
      { type: 'visual', indicator: 'inconsistent lighting', severity: 'high' }
    ]);
  });

  test('a single contextual indicator adds 10 with medium severity', async () => {
    const result = await analyze('This looks like a face swap.');
    expect(result.confidence).toBe(10);
    expect(result.indicators).toEqual([
      { type: 'contextual', indicator: 'face swap', severity: 'medium' }
    ]);
  });

  test('matching is case-insensitive', async () => {
    const result = await analyze('LIP SYNC ISSUES and a Synthetic Voice were found');
    expect(result.confidence).toBe(25);
    expect(result.indicators.map((i) => i.indicator)).toEqual([
      'lip sync issues',
      'synthetic voice'
    ]);
  });

  test('visual indicators are listed before contextual ones', async () => {
    const result = await analyze('manipulated video with mismatched skin tone');
    expect(result.indicators.map((i) => i.type)).toEqual(['visual', 'contextual']);
    expect(result.confidence).toBe(25);
  });

  test('confidence of exactly 30 is not flagged as likely deepfake', async () => {
    // 2 visual (+30)
    const result = await analyze('inconsistent lighting, lip sync issues');
    expect(result.confidence).toBe(30);
    expect(result.isLikelyDeepfake).toBe(false);
    expect(result.riskLevel).toBe('moderate');
    expect(result.recommendations).toEqual(deepfakeService.getRecommendations(30));
  });

  test('confidence just above 30 is flagged as likely deepfake', async () => {
    // 2 visual (+30) + 1 contextual (+10) = 40
    const result = await analyze('inconsistent lighting, lip sync issues, face swap');
    expect(result.confidence).toBe(40);
    expect(result.isLikelyDeepfake).toBe(true);
    expect(result.riskLevel).toBe('moderate');
    expect(result.recommendations[0]).toBe('Some signs of potential manipulation detected');
  });

  test('high-confidence result uses the strong recommendation tier', async () => {
    // 4 visual (+60) + 1 contextual (+10) = 70
    const result = await analyze(
      'unnatural eye movement, inconsistent lighting, blurred edges around face, ' +
        'mismatched skin tone, fake celebrity'
    );
    expect(result.confidence).toBe(70);
    expect(result.riskLevel).toBe('high');
    expect(result.recommendations[0]).toBe(
      'This image shows strong indicators of manipulation'
    );
  });

  test('confidence is capped at 100 when every indicator matches', async () => {
    const explanation = [
      ...deepfakeService.visualIndicators,
      ...deepfakeService.contextualIndicators
    ].join('; ');
    const result = await analyze(explanation);
    // 7 * 15 + 6 * 10 = 165 raw, capped to 100
    expect(result.indicators).toHaveLength(13);
    expect(result.confidence).toBe(100);
    expect(result.isLikelyDeepfake).toBe(true);
    expect(result.riskLevel).toBe('critical');
  });

  test('a repeated indicator is only counted once', async () => {
    const result = await analyze('face swap face swap face swap');
    expect(result.confidence).toBe(10);
    expect(result.indicators).toHaveLength(1);
  });
});
