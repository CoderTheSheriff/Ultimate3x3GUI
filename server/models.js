const mongoose = require('mongoose');

const WorkerSchema = new mongoose.Schema({
  uuid: { type: String, required: true, unique: true, index: true },
  username: { type: String, required: true },
  cores: { type: Number, default: 1 },
  mnps: { type: Number, default: 0 },
  ram: { type: String, default: '' },
  system: { type: String, default: '' },
  arch: { type: String, default: '' },
  compiler: { type: String, default: '' },
  workerVersion: { type: String, default: 'QOXWorker 1.0.0' },
  runningOn: { type: String, default: 'Idle' },
  activeTestId: { type: mongoose.Schema.Types.ObjectId, ref: 'TestRun', default: null },
  status: { type: String, default: 'idle' },
  lastSeen: { type: Date, default: Date.now, index: true }
}, { timestamps: true });

const SpsaParamSchema = new mongoose.Schema({
  name: String,
  value: Number,
  start: Number,
  min: Number,
  max: Number,
  c: Number,
  r: Number
}, { _id: false });

const TestRunSchema = new mongoose.Schema({
  author: { type: String, default: 'dev' },
  repo: { type: String, required: true },
  branch: { type: String, required: true },
  baseRepo: { type: String, default: 'https://github.com/official-quantumox/QuantumOX' },
  baseBranch: { type: String, default: 'master' },
  commitSha: { type: String, default: '' },
  customBuildCmd: { type: String, default: '' },
  gridSpec: { type: String, default: '3x3' },
  testType: { type: String, enum: ['SPRT', 'SPSA', 'NumGames'], default: 'SPRT' },
  tcType: { type: String, enum: ['STC', 'LTC'], default: 'STC' },
  tcBaseMs: { type: Number, default: 10000 },
  tcIncMs: { type: Number, default: 100 },
  threads: { type: Number, default: 1 },
  numGames: { type: Number, default: null },
  prevStcPassed: { type: Boolean, default: false },
  info: { type: String, default: '' },
  status: {
    type: String,
    enum: ['pending', 'active', 'paused', 'finished', 'failed'],
    default: 'active',
    index: true
  },
  verdict: { type: String, default: '' },
  wins: { type: Number, default: 0 },
  draws: { type: Number, default: 0 },
  losses: { type: Number, default: 0 },
  penta: {
    ll: { type: Number, default: 0 },
    ld: { type: Number, default: 0 },
    dd: { type: Number, default: 0 },
    wl: { type: Number, default: 0 },
    wd: { type: Number, default: 0 },
    ww: { type: Number, default: 0 }
  },
  sprt: {
    elo0: { type: Number, default: 0 },
    elo1: { type: Number, default: 2 },
    alpha: { type: Number, default: 0.05 },
    beta: { type: Number, default: 0.05 },
    llr: { type: Number, default: 0 },
    lowerBound: { type: Number, default: -2.9444 },
    upperBound: { type: Number, default: 2.9444 }
  },
  elo: { type: Number, default: null },
  eloError95: { type: Number, default: null },
  pairsRatio: { type: Number, default: null },
  spsaParams: { type: [SpsaParamSchema], default: [] },
  spsaIter: { type: Number, default: 0 },
  totalNodes: { type: Number, default: 0 },
  totalElapsedMs: { type: Number, default: 0 }
}, { timestamps: true });

module.exports = {
  Worker: mongoose.model('Worker', WorkerSchema),
  TestRun: mongoose.model('TestRun', TestRunSchema)
};
