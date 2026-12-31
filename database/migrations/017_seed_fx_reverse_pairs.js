module.exports = {
  up: async (db) => {
    const run = (sql, params = []) => new Promise((resolve, reject) => {
      db.run(sql, params, function(err){ if (err) return reject(err); resolve(this); });
    });
    const all = (sql, params = []) => new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });

    // Read seeded USD->EGP and EUR->EGP series
    const usdEgp = await all(`
      SELECT rate, rate_date FROM exchange_rates
      WHERE UPPER(from_currency) = 'USD' AND UPPER(to_currency) = 'EGP' AND source = 'seed'
    `);
    const eurEgp = await all(`
      SELECT rate, rate_date FROM exchange_rates
      WHERE UPPER(from_currency) = 'EUR' AND UPPER(to_currency) = 'EGP' AND source = 'seed'
    `);

    // Build maps by date for cross calculation
    const usdMap = new Map();
    for (const r of usdEgp) {
      const date = String(r.rate_date);
      const rate = Number(r.rate || 0);
      if (rate > 0) usdMap.set(date, rate);
    }
    const eurMap = new Map();
    for (const r of eurEgp) {
      const date = String(r.rate_date);
      const rate = Number(r.rate || 0);
      if (rate > 0) eurMap.set(date, rate);
    }

    // Seed inverse pairs: EGP->USD, EGP->EUR
    for (const [date, rate] of usdMap.entries()) {
      const inv = 1 / rate;
      const rounded = Math.round(inv * 1000000) / 1000000; // 6 decimals
      await run(
        `INSERT OR IGNORE INTO exchange_rates (from_currency, to_currency, rate, rate_date, source)
         VALUES ('EGP', 'USD', ?, ?, 'seed')`,
        [rounded, date]
      );
    }
    for (const [date, rate] of eurMap.entries()) {
      const inv = 1 / rate;
      const rounded = Math.round(inv * 1000000) / 1000000;
      await run(
        `INSERT OR IGNORE INTO exchange_rates (from_currency, to_currency, rate, rate_date, source)
         VALUES ('EGP', 'EUR', ?, ?, 'seed')`,
        [rounded, date]
      );
    }

    // Seed USD<->EUR using cross via EGP on matching dates
    for (const [date, usdToEgp] of usdMap.entries()) {
      const eurToEgp = eurMap.get(date);
      if (!eurToEgp || eurToEgp <= 0) continue;
      const usdToEur = usdToEgp / eurToEgp; // EGP/USD divided by EGP/EUR => EUR/USD
      const eurToUsd = eurToEgp / usdToEgp; // inverse of above
      const usdToEurRounded = Math.round(usdToEur * 1000000) / 1000000;
      const eurToUsdRounded = Math.round(eurToUsd * 1000000) / 1000000;
      await run(
        `INSERT OR IGNORE INTO exchange_rates (from_currency, to_currency, rate, rate_date, source)
         VALUES ('USD', 'EUR', ?, ?, 'seed')`,
        [usdToEurRounded, date]
      );
      await run(
        `INSERT OR IGNORE INTO exchange_rates (from_currency, to_currency, rate, rate_date, source)
         VALUES ('EUR', 'USD', ?, ?, 'seed')`,
        [eurToUsdRounded, date]
      );
    }
  },
  down: async (db) => {
    const run = (sql, params = []) => new Promise((resolve, reject) => {
      db.run(sql, params, function(err){ if (err) return reject(err); resolve(this); });
    });
    await run(`
      DELETE FROM exchange_rates
      WHERE source = 'seed' AND (
        (UPPER(from_currency) = 'EGP' AND UPPER(to_currency) IN ('USD','EUR')) OR
        (UPPER(from_currency) = 'USD' AND UPPER(to_currency) = 'EUR') OR
        (UPPER(from_currency) = 'EUR' AND UPPER(to_currency) = 'USD')
      )
    `);
  }
};
