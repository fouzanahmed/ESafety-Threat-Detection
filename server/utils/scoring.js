function calculateThreatScore(aiAnalysis, ruleBasedAnalysis) {
  const aiScore = aiAnalysis?.threatScore || 0;
  const ruleScore = ruleBasedAnalysis?.threatScore || 0;

  // Weighted average: 70% AI, 30% rule-based
  return Math.round(aiScore * 0.7 + ruleScore * 0.3);
}

function combineScores(analysis1, analysis2) {
  if (!analysis2) return analysis1?.threatScore || 0;
  if (!analysis1) return analysis2?.threatScore || 0;
  return Math.max(analysis1.threatScore, analysis2.threatScore);
}

function determineCategory(analysis1, analysis2) {
  const categories = ['safe', 'concerning', 'incel', 'mgtow', 'pua', 'grooming', 'extremist'];

  const cat1 = analysis1?.category || 'safe';
  const cat2 = analysis2?.category || 'safe';

  // Return the more severe category
  const index1 = categories.indexOf(cat1);
  const index2 = categories.indexOf(cat2);

  return index1 > index2 ? cat1 : cat2;
}

function generateExplanation(imageAnalysis, textAnalysis) {
  const parts = [];

  if (imageAnalysis?.explanation) {
    parts.push(`Image: ${imageAnalysis.explanation}`);
  }

  if (textAnalysis?.explanation) {
    parts.push(`Text: ${textAnalysis.explanation}`);
  }

  return parts.join(' | ');
}

function calculateConfidence(analysis1, analysis2) {
  if (!analysis2) return analysis1?.confidence || 0.5;
  if (!analysis1) return analysis2?.confidence || 0.5;
  return (analysis1.confidence + analysis2.confidence) / 2;
}

function generateRecommendations(category, score) {
  const recommendations = [];

  if (score >= 70) {
    recommendations.push('Consider reporting this content to the platform');
    recommendations.push('Document the content for your records');
  }

  if (category === 'grooming') {
    recommendations.push('If this involves a minor, contact local authorities immediately');
    recommendations.push('Visit NCMEC.org for resources');
  }

  if (category === 'extremist') {
    recommendations.push('Report to platform moderators');
    recommendations.push('Consider reporting to relevant authorities');
  }

  if (['incel', 'mgtow', 'pua'].includes(category)) {
    recommendations.push('Be cautious about engaging with this content');
    recommendations.push('Seek support resources if this content is affecting you');
  }

  if (score < 30) {
    recommendations.push('This content appears safe');
  }

  return recommendations;
}

module.exports = {
  calculateThreatScore,
  combineScores,
  determineCategory,
  generateExplanation,
  calculateConfidence,
  generateRecommendations
};
