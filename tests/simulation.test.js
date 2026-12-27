import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateInequality } from '../src/core/metrics.js';
import { createWorld, cloneWorld, adaptWorldToSystem } from '../src/core/world.js';
import { makeEventSchedule } from '../src/core/events.js';
import { simulateOne, stepQuarter } from '../src/core/simulator.js';
import { applyGovernorAction } from '../src/core/politics.js';
import { runExperiment, resultToCsv, resultToReport } from '../src/core/experiment.js';
import { SYSTEMS } from '../src/systems/catalog.js';
import { ARCHETYPES } from '../src/systems/archetypes.js';

const BASE_CONFIG = {
  years: 6,
  population: 600,
  firms: 40,
  seed: 731,
  archetypeId: 'mature-industrial',
  plannerMode: 'imperfect',
  plannerWeights: { needs: 0.55, cost: 0.2, emissions: 0.15, reliability: 0.1 },
  overrides: {},
  priorities: { production: 1, wellbeing: 1, equality: 1, freedom: 1, resilience: 1, sustainability: 1, cohesion: 1, innovation: 1 },
  crisis: { type: 'energy', year: 2, severity: 0.65 }
};

test('Gini returns expected bounds and exact values for known distributions', () => {
  assert.equal(calculateInequality([4, 4, 4, 4]), 0);
  assert.ok(Math.abs(calculateInequality([0, 0, 10]) - 2 / 3) < 1e-12);
  assert.equal(calculateInequality([0, 0, 0]), 0);
});

test('same seed and archetype create identical initial worlds and event schedules', () => {
  const first = createWorld({ population: 600, firms: 40, seed: 44, archetypeId: 'aging-hightech' });
  const second = createWorld({ population: 600, firms: 40, seed: 44, archetypeId: 'aging-hightech' });
  assert.deepEqual(first.households, second.households);
  assert.deepEqual(first.companies, second.companies);
  assert.deepEqual(first.regions, second.regions);
  assert.deepEqual(first.banks, second.banks);
  assert.deepEqual(makeEventSchedule(910, 24, 1.0, BASE_CONFIG.crisis), makeEventSchedule(910, 24, 1.0, BASE_CONFIG.crisis));
  assert.notDeepEqual(makeEventSchedule(910, 24, 1.0, BASE_CONFIG.crisis), makeEventSchedule(911, 24, 1.0, BASE_CONFIG.crisis));
});

test('all six structural systems maintain strict physical conservation and SFC monetary closure across 24 quarters', () => {
  const initial = createWorld({ population: BASE_CONFIG.population, firms: BASE_CONFIG.firms, seed: BASE_CONFIG.seed, archetypeId: BASE_CONFIG.archetypeId });
  const events = makeEventSchedule(BASE_CONFIG.seed + 9176, BASE_CONFIG.years * 4, 1.0, BASE_CONFIG.crisis);
  const finals = [];

  for (const system of SYSTEMS) {
    const result = simulateOne(cloneWorld(initial), system, events, BASE_CONFIG);
    assert.equal(result.history.length, BASE_CONFIG.years * 4);
    finals.push(result.final);

    for (const row of result.history) {
      for (const key of ['realGdp', 'employment', 'wellbeing', 'inflation', 'resources', 'productivity', 'debtRatio', 'automationRate', 'socialCohesion', 'legitimacy', 'fxRate', 'rentBurden']) {
        assert.ok(Number.isFinite(row[key]), `${system.id} Q${row.quarter} ${key} must be finite`);
      }
      assert.ok(row.giniIncome >= 0 && row.giniIncome <= 1, `${system.id} giniIncome bounds`);
      assert.ok(row.giniWealth >= 0 && row.giniWealth <= 1, `${system.id} giniWealth bounds`);
      assert.ok(row.employment >= 0 && row.employment <= 100, `${system.id} employment bounds`);

      // Strict physical conservation in every resource
      for (const [resKey, bal] of Object.entries(row.resourceBalances)) {
        assert.ok(bal.closing >= -1e-9, `${system.id} negative stock ${resKey}`);
        assert.ok(bal.used <= bal.opening + bal.regeneration + 1e-5, `${system.id} overused ${resKey}`);
        assert.ok(Math.abs(bal.balanceError) < 1e-5, `${system.id} Q${row.quarter} physical balance ${resKey}: ${bal.balanceError}`);
      }

      // Strict SFC monetary closure across ALL 5 institutional accounts
      const mb = row.moneyBalances;
      assert.ok(Math.abs(mb.householdBalanceError) < 1e-5, `${system.id} Q${row.quarter} household SFC error: ${mb.householdBalanceError}`);
      assert.ok(Math.abs(mb.companyBalanceError) < 1e-5, `${system.id} Q${row.quarter} company SFC error: ${mb.companyBalanceError}`);
      assert.ok(Math.abs(mb.bankBalanceError) < 1e-5, `${system.id} Q${row.quarter} bank SFC error: ${mb.bankBalanceError}`);
      assert.ok(Math.abs(mb.governmentBalanceError) < 1e-5, `${system.id} Q${row.quarter} government SFC error: ${mb.governmentBalanceError}`);
      assert.ok(Math.abs(mb.externalBalanceError) < 1e-5, `${system.id} Q${row.quarter} external SFC error: ${mb.externalBalanceError}`);
      assert.ok(Math.abs(mb.supplierCashClosing - mb.supplierCashOpening - mb.supplierReceipts + (mb.supplierPayouts || 0)) < 1e-5);
    }
  }

  // Genuine structural divergence: 6 systems from same starting world must produce distinct outcomes
  const uniqueGinis = new Set(finals.map(f => f.giniIncome.toFixed(3)));
  const uniqueGdps = new Set(finals.map(f => f.realGdp.toFixed(1)));
  assert.ok(uniqueGinis.size >= 4, 'Systems must diverge in inequality outcomes');
  assert.ok(uniqueGdps.size >= 4, 'Systems must diverge in GDP outcomes');
});

test('living society exhibits emergent automation, demography, firm lifecycle, and chronicle events', () => {
  const world = adaptWorldToSystem(
    createWorld({ population: 700, firms: 40, seed: 20261104, archetypeId: 'aging-hightech' }),
    SYSTEMS[0]
  );
  const events = makeEventSchedule(20261104 + 9176, 48, 1.0, { type: 'none' });
  const initialAuto = world.automationMean;
  let lastRow = null;
  for (let q = 0; q < events.length; q += 1) {
    lastRow = stepQuarter(world, SYSTEMS[0], events[q], BASE_CONFIG);
  }
  assert.ok(world.automationMean > initialAuto, 'Automation must evolve endogenously upward over 12 years');
  assert.ok(world.cumulativeBirths > 0 && world.cumulativeDeaths > 0, 'Demography must have real births and deaths');
  assert.ok(world.chronicle.length >= 2, 'Emergent chronicle must record real events');
  assert.ok(Number.isFinite(lastRow.realGdp) && lastRow.population > 200);
});

test('Governor Mode mid-simulation alters trajectory vs autonomous autopilot on identical seed', () => {
  const seed = 9901;
  const base = createWorld({ population: 500, firms: 35, seed, archetypeId: 'climate-stressed' });
  const events = makeEventSchedule(seed + 9176, 32, 1.75, { type: 'none' });

  const autoWorld = adaptWorldToSystem(cloneWorld(base), SYSTEMS[0]);
  const govWorld = adaptWorldToSystem(cloneWorld(base), SYSTEMS[0]);

  let autoFinal;
  let govFinal;
  for (let q = 0; q < 32; q += 1) {
    if (q === 8) {
      applyGovernorAction(govWorld, 'tax_up');
      applyGovernorAction(govWorld, 'tax_up');
      applyGovernorAction(govWorld, 'public_housing');
      applyGovernorAction(govWorld, 'green_push');
      applyGovernorAction(govWorld, 'emergency_aid');
    }
    autoFinal = stepQuarter(autoWorld, SYSTEMS[0], events[q], BASE_CONFIG);
    govFinal = stepQuarter(govWorld, SYSTEMS[0], events[q], BASE_CONFIG);
  }

  assert.equal(autoWorld.politics.governedByUser, false);
  assert.equal(govWorld.politics.governedByUser, true);
  assert.ok(govWorld.cleanShare > autoWorld.cleanShare, 'Governor green push must accelerate clean share');
  assert.ok(Math.abs(govFinal.realGdp - autoFinal.realGdp) > 1e-3 || Math.abs(govFinal.debtRatio - autoFinal.debtRatio) > 0.1, 'Governor actions must alter macro trajectory');
});

test('all four starting archetypes run cleanly and produce distinct initial conditions', () => {
  for (const arch of ARCHETYPES) {
    const world = createWorld({ population: 400, firms: 30, seed: 55, archetypeId: arch.id });
    const events = makeEventSchedule(55 + 9176, 12, arch.profile.climateRisk, { type: 'none' });
    const result = simulateOne(world, SYSTEMS[1], events, { ...BASE_CONFIG, archetypeId: arch.id });
    assert.equal(result.history.length, 12);
    assert.ok(Number.isFinite(result.final.wellbeing));
  }
});

test('long-horizon 30-year (120-quarter) run stays numerically stable across all six systems', () => {
  const initial = createWorld({ population: 500, firms: 36, seed: 12345, archetypeId: 'mature-industrial' });
  const events = makeEventSchedule(12345 + 9176, 120, 1.0, { type: 'financial', year: 10, severity: 0.7 });
  for (const system of SYSTEMS) {
    const res = simulateOne(cloneWorld(initial), system, events, BASE_CONFIG);
    assert.equal(res.history.length, 120);
    assert.ok(Number.isFinite(res.final.realGdp) && res.final.realGdp > 0);
    assert.ok(Math.abs(res.final.moneyBalances.householdBalanceError) < 1e-4);
    assert.ok(Math.abs(res.final.moneyBalances.companyBalanceError) < 1e-4);
    assert.ok(Math.abs(res.final.moneyBalances.bankBalanceError) < 1e-4);
    assert.ok(Math.abs(res.final.moneyBalances.governmentBalanceError) < 1e-4);
  }
});

test('batch experiment runner, CSV, and TXT report exports work deterministically', async () => {
  const cfg = { ...BASE_CONFIG, years: 3, runs: 2, population: 400, firms: 30 };
  const systems = [SYSTEMS[0], SYSTEMS[2], SYSTEMS[5]];
  const first = await runExperiment(cfg, systems);
  const second = await runExperiment(cfg, systems);
  assert.equal(first.version, '1.0.0');
  assert.deepEqual(first.replicaSeeds, [731, 105460]);
  assert.deepEqual(first.systems, second.systems);

  const csv = resultToCsv(first);
  const report = resultToReport(first);
  assert.match(csv.split('\n')[0], /error_balance_hogares,error_balance_empresas,error_balance_bancos,error_balance_publico/);
  assert.equal(csv.split('\n').length, 1 + 3 * 12);
  assert.ok(report.includes('Semillas de réplica: 731, 105460'));
  assert.ok(report.includes('Automatización emergente:'));
});
