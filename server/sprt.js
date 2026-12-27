const Z_95 = 1.959963984540054;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function eloToScore(elo) {
  return 1 / (1 + Math.pow(10, -elo / 400));
}

function scoreToElo(score) {
  const s = clamp(score, 1e-6, 1 - 1e-6);
  return -400 * Math.log10(1 / s - 1);
}

function solveConstrainedMle(probs, scores, targetMean) {
  const minS = scores[0];
  const maxS = scores[scores.length - 1];
  const target = clamp(targetMean, minS + 1e-6, maxS - 1e-6);
  let lo = -1 / (maxS - target) + 1e-9;
  let hi = -1 / (minS - target) - 1e-9;

  for (let iter = 0; iter < 60; iter++) {
    const mid = 0.5 * (lo + hi);
    let val = 0;
    for (let i = 0; i < probs.length; i++) {
      val += (probs[i] * (scores[i] - target)) / (1 + mid * (scores[i] - target));
    }
    if (val > 0) lo = mid;
    else hi = mid;
    if (Math.abs(hi - lo) < 1e-12) break;
  }

  const lam = 0.5 * (lo + hi);
  const q = probs.map((p, i) => Math.max(1e-15, p / (1 + lam * (scores[i] - target))));
  const sumQ = q.reduce((a, b) => a + b, 0);
  return q.map((v) => v / sumQ);
}

function computeGeneralizedLlr(counts, scores, mu0, mu1) {
  const n = counts.reduce((a, b) => a + b, 0);
  if (n === 0) return 0;
  const reg = counts.map((c) => c + 0.5);
  const regN = reg.reduce((a, b) => a + b, 0);
  const emp = reg.map((c) => c / regN);
  const q0 = solveConstrainedMle(emp, scores, mu0);
  const q1 = solveConstrainedMle(emp, scores, mu1);

  let llr = 0;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] > 0) llr += counts[i] * Math.log(q1[i] / q0[i]);
  }
  return Number.isFinite(llr) ? llr : 0;
}

function evaluateStats(wins, draws, losses, penta, sprtCfg) {
  const n = wins + draws + losses;
  const ll = penta.ll || 0;
  const ld = penta.ld || 0;
  const mid = (penta.dd || 0) + (penta.wl || 0);
  const wd = penta.wd || 0;
  const ww = penta.ww || 0;
  const pairs = ll + ld + mid + wd + ww;

  let elo = null;
  let eloError95 = null;
  if (n > 0) {
    const score = (wins + 0.5 * draws) / n;
    const w = wins / n;
    const d = draws / n;
    const l = losses / n;
    const variance = w * Math.pow(1 - score, 2) + d * Math.pow(0.5 - score, 2) + l * Math.pow(0 - score, 2);
    const stdev = Math.sqrt(Math.max(0, variance) / n);
    elo = scoreToElo(clamp(score, 0.5 / (n + 1), 1 - 0.5 / (n + 1)));
    if (n >= 2 && stdev > 0) {
      const hi = clamp(score + Z_95 * stdev, 1e-6, 1 - 1e-6);
      const lo = clamp(score - Z_95 * stdev, 1e-6, 1 - 1e-6);
      eloError95 = (scoreToElo(hi) - scoreToElo(lo)) / 2;
    }
  }

  const posPairs = wd + ww;
  const negPairs = ld + ll;
  const pairsRatio = negPairs > 0 ? posPairs / negPairs : (posPairs > 0 ? Infinity : null);

  let sprt = null;
  if (sprtCfg) {
    const elo0 = Number(sprtCfg.elo0 ?? 0);
    const elo1 = Number(sprtCfg.elo1 ?? 2);
    const alpha = clamp(Number(sprtCfg.alpha ?? 0.05), 1e-5, 0.49);
    const beta = clamp(Number(sprtCfg.beta ?? 0.05), 1e-5, 0.49);
    const lowerBound = Math.log(beta / (1 - alpha));
    const upperBound = Math.log((1 - beta) / alpha);
    const mu0 = eloToScore(elo0);
    const mu1 = eloToScore(elo1);

    const llr = pairs > 0
      ? computeGeneralizedLlr([ll, ld, mid, wd, ww], [0, 0.25, 0.5, 0.75, 1], mu0, mu1)
      : computeGeneralizedLlr([losses, draws, wins], [0, 0.5, 1], mu0, mu1);

    let verdict = 'running';
    if (llr >= upperBound) verdict = 'H1';
    else if (llr <= lowerBound) verdict = 'H0';

    sprt = { elo0, elo1, alpha, beta, llr, lowerBound, upperBound, verdict };
  }

  return { elo, eloError95, pairsRatio, sprt };
}

function generateSpsaPerturbation(spsaParams, iter, totalIters) {
  const k = Math.max(1, Number(iter) || 1);
  const A = Math.max(10, Math.floor((Number(totalIters) || 20000) * 0.1));
  const gamma = 0.101;
  const alpha = 0.602;
  const plus = {};
  const minus = {};
  const signs = {};

  for (const p of spsaParams) {
    const sign = Math.random() < 0.5 ? 1 : -1;
    signs[p.name] = sign;
    const ck = p.c / Math.pow(k, gamma);
    const ak = (p.r * p.c * p.c) / Math.pow(A + k, alpha);
    const delta = ck * sign;
    plus[p.name] = Math.round(clamp(p.value + delta, p.min, p.max));
    minus[p.name] = Math.round(clamp(p.value - delta, p.min, p.max));
    signs[`__step_${p.name}`] = { ck, ak, sign };
  }
  return { plus, minus, signs };
}

function applySpsaUpdate(spsaParams, signs, scoreDiff) {
  if (!signs || !Number.isFinite(scoreDiff)) return spsaParams;
  for (const p of spsaParams) {
    const meta = signs[`__step_${p.name}`];
    if (!meta || meta.ck <= 0) continue;
    const grad = scoreDiff / (2 * meta.ck * meta.sign);
    p.value = clamp(p.value + meta.ak * grad, p.min, p.max);
  }
  return spsaParams;
}

module.exports = {
  evaluateStats,
  generateSpsaPerturbation,
  applySpsaUpdate
};
