const {
  saveMissingSnapshots,
} = require("../modules/dailyFinancialOverview/dailyFinancialOverview.service");
const { businessDate } = require("../../shared/stockReportBalances");

const CHECK_INTERVAL_MS = 60 * 1000;
const RETRY_DELAY_MS = 10 * 60 * 1000;

let intervalHandle = null;
let running = false;
let doneForDay = null;
let nextAttemptAt = 0;

// Checks every minute, so the closed day is saved within a minute of midnight
// (Asia/Dhaka), and on the first check after a restart if midnight was missed.
const runCheck = async () => {
  const today = businessDate();
  if (running || doneForDay === today || Date.now() < nextAttemptAt) return;
  running = true;
  try {
    const saved = await saveMissingSnapshots(today);
    if (saved.length) {
      console.log(`[dailyFinancialSnapshot] saved ${saved.join(", ")}`);
    }
    doneForDay = today;
  } catch (error) {
    nextAttemptAt = Date.now() + RETRY_DELAY_MS;
    console.error("[dailyFinancialSnapshot] save failed:", error.message);
  } finally {
    running = false;
  }
};

const startDailyFinancialSnapshotJob = () => {
  if (intervalHandle) return;
  intervalHandle = setInterval(runCheck, CHECK_INTERVAL_MS);
  intervalHandle.unref?.();
};

const stopDailyFinancialSnapshotJob = () => {
  clearInterval(intervalHandle);
  intervalHandle = null;
};

module.exports = { startDailyFinancialSnapshotJob, stopDailyFinancialSnapshotJob };
