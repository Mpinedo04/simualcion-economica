import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateInequality } from '../src/core/metrics.js';
import { createWorld, cloneWorld, makeShockSchedule } from '../src/core/world.js';
import { simulateOne } from '../src/core/simulator.js';
import { runExperiment, resultToCsv, resultToReport } from '../src/core/experiment.js';
import { SYSTEMS } from '../src/systems/catalog.js';

const CONFIG = {
  years: 6, population: 1000, firms: 20, seed: 731, automation: 0.75,
  plannerMode: 'imperfect',
  plannerWeights: { needs: 0.55, cost: 0.2, emissions: 0.15, reliability: 0.1 },
  overrides: {},
  priorities: { production: 1, wellbeing: 1, equality: 1, freedom: 1, resilience: 1, sustainability: 1, time: 1, innovation: 1 },
  crisis: { type: 'energy', year: 2, severity: 0.65 }
};

test('Gini returns expected bounds and value for a known distribution', () => {
  assert.equal(calculateInequality([4, 4, 4, 4]), 0);
  assert.ok(Math.abs(calculateInequality([0, 0, 10]) - 2 / 3) < 1e-12);
  assert.equal(calculateInequality([0, 0, 0]), 0);
});

test('same seed creates a common initial world and common external shocks', () => {
  const first = createWorld({ population: 1000, firms: 20, seed: 44 });
  const second = createWorld({ population: 1000, firms: 20, seed: 44 });
  assert.deepEqual(first.households, second.households);
  assert.deepEqual(first.companies, second.companies);
  assert.deepEqual(first.stocks, second.stocks);
  assert.deepEqual(makeShockSchedule(910, 20, CONFIG.crisis), makeShockSchedule(910, 20, CONFIG.crisis));
  assert.notDeepEqual(makeShockSchedule(910, 20, CONFIG.crisis), makeShockSchedule(911, 20, CONFIG.crisis));
});

test('six institutional rules run without invalid outputs or negative reserves', () => {
  const initial = createWorld({ population: CONFIG.population, firms: CONFIG.firms, seed: CONFIG.seed });
  const shocks = makeShockSchedule(CONFIG.seed + 9176, CONFIG.years, CONFIG.crisis);
  for (const system of SYSTEMS) {
    const result = simulateOne(cloneWorld(initial), system, shocks, CONFIG);
    assert.equal(result.history.length, CONFIG.years);
    for (const row of result.history) {
      for (const key of ['realGdp', 'employment', 'wellbeing', 'inflation', 'resources', 'productivity', 'debtRatio']) {
        assert.ok(Number.isFinite(row[key]), system.id + ' ' + key + ' must be finite');
      }
      assert.ok(row.giniIncome >= 0 && row.giniIncome <= 1);
      assert.ok(row.giniWealth >= 0 && row.giniWealth <= 1);
      assert.ok(row.employment >= 0 && row.employment <= 100);
      assert.ok(row.resourceBalances.water.remaining >= 0);
      for (const [key, balance] of Object.entries(row.resourceBalances)) {
        assert.ok(balance.used <= balance.opening + balance.regeneration + 1e-7, system.id + ' overused ' + key);
        assert.ok(Math.abs(balance.balanceError) < 1e-6, system.id + ' resource balance ' + key);
      }
      assert.ok(Math.abs(row.moneyBalances.householdBalanceError) < 1e-6, system.id + ' household money balance ' + JSON.stringify(row.moneyBalances));
      assert.ok(Math.abs(row.moneyBalances.governmentBalanceError) < 1e-6, system.id + ' public budget balance');
      assert.ok(Math.abs(row.moneyBalances.companyBalanceError) < 1e-6, system.id + ' company money balance');
      assert.ok(Math.abs(row.moneyBalances.supplierCashClosing - row.moneyBalances.supplierCashOpening - row.moneyBalances.supplierReceipts) < 1e-6);
      assert.ok(row.sectorResults.every(sector => sector.outputPerPerson >= 0 && sector.coverage >= 0 && sector.coverage <= 100));
    }
  }
});

test('same system, initial world and perturbations produce identical trajectories', () => {
  const initial = createWorld({ population: CONFIG.population, firms: 17, seed: CONFIG.seed });
  const shocks = makeShockSchedule(CONFIG.seed + 2, CONFIG.years, { type: 'climate', year: 1, severity: 0.7 });
  const first = simulateOne(cloneWorld(initial), SYSTEMS[2], shocks, CONFIG);
  const second = simulateOne(cloneWorld(initial), SYSTEMS[2], shocks, CONFIG);
  assert.deepEqual(first.history, second.history);
});

test('experiment repeats the same six-model trajectories and records each seed', async () => {
  const config = { ...CONFIG, years: 4, runs: 3, crisis: { type: 'none', year: 2, severity: 0 } };
  const systems = [SYSTEMS[0], SYSTEMS[2], SYSTEMS[5]];
  const first = await runExperiment(config, systems);
  const second = await runExperiment(config, systems);
  assert.equal(first.version, '0.2.0');
  assert.deepEqual(first.replicaSeeds, [731, 105460, 210189]);
  assert.deepEqual(first.shockSeeds, [9907, 114636, 219365]);
  assert.deepEqual(first.systems, second.systems);
});

test('CSV and report exports retain reproducibility and balance details', async () => {
  const result = await runExperiment({ ...CONFIG, years: 2, runs: 2 }, [SYSTEMS[0]]);
  const csv = resultToCsv(result);
  const report = resultToReport(result);
  assert.match(csv.split('\n')[0], /error_balance_hogares,error_balance_empresas,error_balance_publico,error_stock_maximo/);
  assert.equal(csv.split('\n').length, 3);
  assert.ok(report.includes('Semillas de réplica: 731, 105460'));
  assert.ok(report.includes('Atrasos públicos/persona:'));
});

test('50-year automation and energy experiment keeps physical and money balances closed', async () => {
  const config = {
    ...CONFIG,
    years: 50,
    runs: 10,
    automation: 0.75,
    crisis: { type: 'energy', year: 24, severity: 0.65 }
  };
  const result = await runExperiment(config, SYSTEMS);
  assert.equal(result.replicaSeeds.length, 10);
  assert.equal(result.systems.length, 6);
  for (const system of result.systems) {
    assert.equal(system.history.length, 50);
    for (const row of system.history) {
      for (const [key, balance] of Object.entries(row.resourceBalances)) {
        assert.ok(balance.used <= balance.opening + balance.regeneration + 1e-6, system.systemId + ' overused ' + key);
        assert.ok(balance.balanceError < 1e-6, system.systemId + ' resource balance ' + key);
      }
      for (const key of ['householdBalanceError', 'companyBalanceError', 'governmentBalanceError']) {
        assert.ok(row.moneyBalances[key] < 1e-6, system.systemId + ' ' + key);
      }
    }
  }
});
