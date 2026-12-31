module.exports = {
  up: async (db) => {
    const run = (sql, params = []) => new Promise((resolve, reject) => {
      db.run(sql, params, function(err){ if (err) return reject(err); resolve(this); });
    });

    // Seed USD->EGP and EUR->EGP for the last 10 days
    const today = new Date();
    today.setUTCHours(0,0,0,0);

    const days = 10;
    const pairs = [
      { from: 'USD', to: 'EGP', base: 49.85, daily: 0.03 },
      { from: 'EUR', to: 'EGP', base: 53.20, daily: 0.02 },
    ];

    for (let i = 0; i < days; i++) {
      const d = new Date(today);
      d.setUTCDate(today.getUTCDate() - i);
      const rateDate = d.toISOString();
      for (const p of pairs) {
        const rate = Math.round((p.base + (i * p.daily)) * 10000) / 10000;
        await run(
          `INSERT OR IGNORE INTO exchange_rates (from_currency, to_currency, rate, rate_date, source) VALUES (?, ?, ?, ?, 'seed')`,
          [p.from, p.to, rate, rateDate]
        );
      }
    }
  },
  down: async (db) => {
    const run = (sql, params = []) => new Promise((resolve, reject) => {
      db.run(sql, params, function(err){ if (err) return reject(err); resolve(this); });
    });
    await run(`DELETE FROM exchange_rates WHERE source = 'seed'`);
  }
};
