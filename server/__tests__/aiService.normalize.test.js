// Unit tests for the clean-up applied to raw LLM JSON. normalizeResponse is
// pure, so no provider or API key is needed.
const aiService = require('../services/aiService');

const normalize = (overrides) => aiService.normalizeResponse({
  threatScore: 42,
  category: 'grooming',
  confidence: 0.8,
  explanation: 'Because.',
  ...overrides
});

describe('aiService.normalizeResponse', () => {
  test('passes a well-formed response through unchanged', () => {
    expect(normalize()).toEqual({
      threatScore: 42,
      category: 'grooming',
      confidence: 0.8,
      explanation: 'Because.'
    });
  });

  test('fills in every default for an empty object', () => {
    expect(aiService.normalizeResponse({})).toEqual({
      threatScore: 0,
      category: 'safe',
      confidence: 0.5,
      explanation: 'Analysis completed'
    });
  });

  test.each([
    [0, 0],
    [100, 100],
    [150, 100],
    [-5, 0],
    ['85', 85],
    [' 85 ', 85],
    ['high', 0],
    ['', 0],
    [null, 0],
    [undefined, 0],
    [NaN, 0],
    [Infinity, 0],
    [true, 0],
    [[70], 0],
    [{ value: 70 }, 0]
  ])('threatScore %p becomes %p', (input, expected) => {
    expect(normalize({ threatScore: input }).threatScore).toBe(expected);
  });

  test.each([
    [0, 0],
    ['0', 0],
    [1, 1],
    [1.7, 1],
    [-0.2, 0],
    ['0.9', 0.9],
    ['very sure', 0.5],
    ['  ', 0.5],
    [null, 0.5],
    [undefined, 0.5],
    [NaN, 0.5],
    [false, 0.5],
    [{}, 0.5]
  ])('confidence %p becomes %p', (input, expected) => {
    expect(normalize({ confidence: input }).confidence).toBe(expected);
  });

  test.each([
    ['incel', 'incel'],
    ['mgtow', 'mgtow'],
    ['pua', 'pua'],
    ['grooming', 'grooming'],
    ['extremist', 'extremist'],
    ['concerning', 'concerning'],
    ['safe', 'safe'],
    ['Grooming', 'grooming'],
    [' SAFE ', 'safe'],
    ['hate speech', 'concerning'],
    [7, 'concerning'],
    [['grooming'], 'concerning'],
    [undefined, 'safe'],
    [null, 'safe'],
    ['', 'safe'],
    ['  ', 'safe']
  ])('category %p becomes %p', (input, expected) => {
    expect(normalize({ category: input }).category).toBe(expected);
  });

  test.each([
    [undefined],
    [null],
    [''],
    ['   '],
    [12],
    [['a', 'b']],
    [{ text: 'a' }]
  ])('explanation %p falls back to the default', (input) => {
    expect(normalize({ explanation: input }).explanation).toBe('Analysis completed');
  });
});
