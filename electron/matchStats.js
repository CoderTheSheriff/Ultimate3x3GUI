const Z_95 = 1.959963984540054;
const LOG10 = Math.LN10;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function erf(x) {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return sign * y;
}

function normalCdf(x) {
  return 0.5 * (1 + erf(x / Math.SQRT2));
}

function eloToScore(elo) {
  return 1 / (1 + Math.pow(10, -elo / 400));
}

function scoreToElo(score) {
  const s = clamp(score, 1e-6, 1 - 1e-6);
  return -400 * Math.log10(1 / s - 1);
}

function bayesProbabilities(eloDiff, drawElo) {
  const win = 1 / (1 + Math.pow(10, (-eloDiff + drawElo) / 400));
  const loss = 1 / (1 + Math.pow(10, (eloDiff + drawElo) / 400));
  const draw = Math.max(0, 1 - win - loss);
  return { win, draw, loss };
}

function computeBayesElo(wins, draws, losses, baseElo = null) {
  const n = wins + draws + losses;
  if (n === 0) {
    return {
      ready: false,
      diff: null,
      error95: null,
      drawElo: null,
      absoluteElo: null,
      saturated: false
    };
  }

  const saturated = wins === 0 || losses === 0;
  const wRaw = wins / n;
  const dRaw = draws / n;
  const lRaw = losses / n;

  const eps = 0.5 / (n + 1);
  const w = clamp(wRaw === 0 ? eps : wRaw, 1e-6, 1 - 2e-6);
  const l = clamp(lRaw === 0 ? eps : lRaw, 1e-6, 1 - 2e-6);

  let diff;
  let drawElo;

  if (draws === 0 && !saturated) {
    diff = 400 * Math.log10(w / l);
    drawElo = 0;
  } else {
    const wAdj = w + l >= 1 ? w / (w + l + 1e-6) : w;
    const lAdj = w + l >= 1 ? l / (w + l + 1e-6) : l;
    diff = 200 * Math.log10((wAdj * (1 - lAdj)) / (lAdj * (1 - wAdj)));
    drawElo = 200 * Math.log10(((1 - wAdj) * (1 - lAdj)) / (wAdj * lAdj));
    if (!Number.isFinite(drawElo) || drawElo < 0) drawElo = 0;
  }

  let error95 = null;
  if (n >= 2) {
    const scale = 200 / LOG10;
    const wVar = clamp(wRaw === 0 ? 0.5 / n : wRaw, 1e-5, 1 - 1e-5);
    const lVar = clamp(lRaw === 0 ? 0.5 / n : lRaw, 1e-5, 1 - 1e-5);
    const variance = (scale * scale / n) * (
      1 / (wVar * (1 - wVar)) +
      1 / (lVar * (1 - lVar)) +
      2 / ((1 - wVar) * (1 - lVar))
    );
    const se = Math.sqrt(Math.max(0, variance));
    error95 = Number.isFinite(se) ? Z_95 * se : null;
  }

  const hasBase = baseElo !== null && baseElo !== '' && Number.isFinite(Number(baseElo));
  const absoluteElo = hasBase && Number.isFinite(diff) ? Number(baseElo) + diff : null;

  return {
    ready: true,
    diff: Number.isFinite(diff) ? diff : null,
    error95,
    drawElo: Number.isFinite(drawElo) ? drawElo : 0,
    absoluteElo,
    saturated,
    drawRatio: dRaw
  };
}

function computeStandardElo(wins, draws, losses, baseElo = null) {
  const n = wins + draws + losses;
  if (n === 0) {
    return {
      ready: false,
      score: 0,
      elo: null,
      error95: null,
      los: null,
      drawRatio: 0,
      absoluteElo: null,
      saturated: false
    };
  }

  const score = (wins + 0.5 * draws) / n;
  const saturated = score <= 0 || score >= 1;
  const w = wins / n;
  const d = draws / n;
  const l = losses / n;

  const variance = w * Math.pow(1 - score, 2) + d * Math.pow(0.5 - score, 2) + l * Math.pow(0 - score, 2);
  const stdev = Math.sqrt(Math.max(0, variance) / n);

  const clampedScore = clamp(score, 0.5 / (n + 1), 1 - 0.5 / (n + 1));
  const elo = scoreToElo(clampedScore);

  let error95 = null;
  if (n >= 2 && stdev > 0) {
    const scoreHi = clamp(score + Z_95 * stdev, 1e-6, 1 - 1e-6);
    const scoreLo = clamp(score - Z_95 * stdev, 1e-6, 1 - 1e-6);
    error95 = (scoreToElo(scoreHi) - scoreToElo(scoreLo)) / 2;
  }

  let los = null;
  if (wins + losses > 0) {
    const z = (wins - losses) / Math.sqrt(wins + losses);
    los = normalCdf(z) * 100;
  } else {
    los = 50;
  }

  const hasBase = baseElo !== null && baseElo !== '' && Number.isFinite(Number(baseElo));
  const absoluteElo = hasBase && Number.isFinite(elo) ? Number(baseElo) + elo : null;

  return {
    ready: true,
    score,
    elo,
    error95,
    los,
    drawRatio: d,
    absoluteElo,
    saturated
  };
}

function computePentanomialStats(penta, baseElo = null) {
  const ll = penta.ll || 0;
  const ld = penta.ld || 0;
  const mid = (penta.dd || 0) + (penta.wl || 0);
  const wd = penta.wd || 0;
  const ww = penta.ww || 0;
  const counts = [ll, ld, mid, wd, ww];
  const scores = [0, 0.25, 0.5, 0.75, 1];
  const pairs = counts.reduce((a, b) => a + b, 0);
  if (pairs === 0) {
    return {
      ready: false,
      pairs: 0,
      mean: 0,
      variance: 0,
      elo: null,
      error95: null,
      nElo: null,
      nEloError95: null,
      los: null,
      pairsRatio: null,
      absoluteElo: null
    };
  }

  let mean = 0;
  for (let i = 0; i < 5; i++) {
    mean += (counts[i] / pairs) * scores[i];
  }
  let variance = 0;
  for (let i = 0; i < 5; i++) {
    variance += (counts[i] / pairs) * Math.pow(scores[i] - mean, 2);
  }
  const se = Math.sqrt(Math.max(0, variance) / pairs);

  const clampedMean = clamp(mean, 0.25 / (pairs + 1), 1 - 0.25 / (pairs + 1));
  const elo = scoreToElo(clampedMean);

  let error95 = null;
  if (pairs >= 2 && se > 0) {
    const hi = clamp(mean + Z_95 * se, 1e-6, 1 - 1e-6);
    const lo = clamp(mean - Z_95 * se, 1e-6, 1 - 1e-6);
    error95 = (scoreToElo(hi) - scoreToElo(lo)) / 2;
  }

  const t = variance > 1e-12 ? (mean - 0.5) / Math.sqrt(2 * variance) : 0;
  const nElo = (800 / LOG10) * t;
  const nEloError95 = pairs >= 2 && variance > 1e-12
    ? (800 / LOG10) * Z_95 / Math.sqrt(2 * pairs)
    : null;

  let los = 50;
  if (se > 1e-12) {
    los = normalCdf((mean - 0.5) / se) * 100;
  } else if (mean > 0.5) {
    los = 100;
  } else if (mean < 0.5) {
    los = 0;
  }

  const posPairs = wd + ww;
  const negPairs = ld + ll;
  const pairsRatio = negPairs > 0 ? posPairs / negPairs : (posPairs > 0 ? Infinity : null);

  const hasBase = baseElo !== null && baseElo !== '' && Number.isFinite(Number(baseElo));
  const absoluteElo = hasBase && Number.isFinite(elo) ? Number(baseElo) + elo : null;

  return {
    ready: true,
    pairs,
    mean,
    variance,
    elo,
    error95,
    nElo: Number.isFinite(nElo) ? nElo : 0,
    nEloError95,
    los,
    pairsRatio,
    absoluteElo
  };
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
    if (val > 0) {
      lo = mid;
    } else {
      hi = mid;
    }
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
    if (counts[i] > 0) {
      llr += counts[i] * Math.log(q1[i] / q0[i]);
    }
  }
  return Number.isFinite(llr) ? llr : 0;
}

function computeSprt(wins, draws, losses, penta, config) {
  const elo0 = Number(config.elo0 ?? 0);
  const elo1 = Number(config.elo1 ?? 10);
  const alpha = clamp(Number(config.alpha ?? 0.05), 1e-5, 0.49);
  const beta = clamp(Number(config.beta ?? 0.05), 1e-5, 0.49);
  const model = config.model || 'pentanomial';

  const lowerBound = Math.log(beta / (1 - alpha));
  const upperBound = Math.log((1 - beta) / alpha);

  const pairs = (penta.ll || 0) + (penta.ld || 0) + (penta.dd || 0) + (penta.wl || 0) + (penta.wd || 0) + (penta.ww || 0);
  const usePenta = model === 'pentanomial' && pairs > 0;

  const mu0 = eloToScore(elo0);
  const mu1 = eloToScore(elo1);

  let llr = 0;
  let activeModel = 'trinomial';

  if (usePenta) {
    activeModel = 'pentanomial';
    const counts = [
      penta.ll || 0,
      penta.ld || 0,
      (penta.dd || 0) + (penta.wl || 0),
      penta.wd || 0,
      penta.ww || 0
    ];
    llr = computeGeneralizedLlr(counts, [0, 0.25, 0.5, 0.75, 1], mu0, mu1);
  } else {
    activeModel = 'trinomial';
    const counts = [losses, draws, wins];
    llr = computeGeneralizedLlr(counts, [0, 0.5, 1], mu0, mu1);
  }

  let status = 'running';
  if (llr >= upperBound) {
    status = 'H1';
  } else if (llr <= lowerBound) {
    status = 'H0';
  }

  return {
    enabled: Boolean(config.enabled),
    model: activeModel,
    elo0,
    elo1,
    alpha,
    beta,
    llr,
    lowerBound,
    upperBound,
    status
  };
}

function computeMatchStatistics(wins, draws, losses, penta, baseElo, sprtConfig) {
  const totalGames = wins + draws + losses;
  const standard = computeStandardElo(wins, draws, losses, baseElo);
  const bayes = computeBayesElo(wins, draws, losses, baseElo);
  const pentanomial = computePentanomialStats(penta, baseElo);
  const sprt = computeSprt(wins, draws, losses, penta, sprtConfig || {});

  return {
    totalGames,
    wins,
    draws,
    losses,
    penta,
    standard,
    bayes,
    pentanomial,
    sprt
  };
}

module.exports = {
  eloToScore,
  scoreToElo,
  bayesProbabilities,
  computeBayesElo,
  computeStandardElo,
  computePentanomialStats,
  computeSprt,
  computeMatchStatistics
};
