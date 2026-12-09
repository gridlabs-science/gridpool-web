const url = "https://main.gridpool.net/api/donations/v1/256foundation";
const unavailable = "Unavailable";
const integer = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const bitcoin = new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 });
const short = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 2 });
const number = (value, formatter = integer) => Number.isFinite(value) && value >= 0 ? formatter.format(value) : unavailable;
const btc = (sats) => Number.isSafeInteger(sats) && sats >= 0 ? `${bitcoin.format(sats / 100_000_000)} BTC` : unavailable;
const rate = (value) => Number.isFinite(value) && value >= 0 ? `${short.format(value)}H/s` : unavailable;
const set = (id, value) => { document.getElementById(id).textContent = value; };
const copy = document.getElementById("copy-rundown");
const table = document.getElementById("donors");
const tbody = table.tBodies[0];
const summaryIds = ["locked", "potential-payout", "retained", "ranks", "rate5", "rate60", "shares", "best", "active"];

function render(data) {
  const { payout, telemetry } = data;
  const updated = new Date(telemetry.generatedAtUtc);
  if (!Number.isFinite(updated.getTime()) || Date.now() - updated.getTime() > 180_000) {
    throw new Error("Donation response is stale");
  }
  set("locked", number(payout.lockedSlotCount));
  const potentialPayout = btc(payout.lockedValueSats);
  set("potential-payout", potentialPayout);
  set("retained", number(payout.bestProvisionalDifficulty, short));
  const ranks = payout.provisionalPositions.filter(Number.isSafeInteger);
  set("ranks", ranks.length ? ranks.join(", ") : "None");
  set("rate5", rate(telemetry.hashrate5mHs));
  set("rate60", rate(telemetry.hashrate1hHs));
  const hasBatch = Boolean(telemetry.lastAdapterBatchUtc);
  set("shares", hasBatch ? number(telemetry.acceptedShares24h) : unavailable);
  set("best", number(telemetry.bestSubmittedDifficulty24h, short));
  set("active", !telemetry.stale ? number(telemetry.activePublicDonors1h) : unavailable);
  const donors = hasBatch ? telemetry.donors.filter((d) => /^[a-z0-9][a-z0-9_-]{0,23}$/.test(d.alias)).slice(0, 64) : [];
  tbody.replaceChildren(...donors.map((donor) => {
    const row = document.createElement("tr");
    for (const value of [donor.alias, rate(donor.hashrate1hHs), number(donor.acceptedShares24h), number(donor.bestSubmittedDifficulty24h, short)]) {
      const cell = row.insertCell();
      cell.textContent = value;
    }
    return row;
  }));
  table.hidden = donors.length === 0;
  const coverage = [
    `As of ${updated.toISOString()}`,
    telemetry.stale ? "Hosted share feed quiet or stale; live rates unavailable" : "Hosted share feed current",
    telemetry.partialCoverage ? `Partial coverage (collector started ${new Date(telemetry.coverageStartUtc).toISOString()})` : "",
  ].filter(Boolean).join(" · ");
  set("feed-status", coverage);
  copy.dataset.copy = [
    "GridPool / 256 Foundation", coverage,
    `Current payout slots: ${number(payout.lockedSlotCount)}; potential payout: ${potentialPayout}. Based on the current payout snapshot, excluding the separate block-finder reward. Not yet paid.`,
    `Hosted SV2 donated hashrate: ${rate(telemetry.hashrate5mHs)} (5m), ${rate(telemetry.hashrate1hHs)} (1h).`,
    `Hosted accepted shares (24h): ${hasBatch ? number(telemetry.acceptedShares24h) : unavailable}; best submitted difficulty: ${number(telemetry.bestSubmittedDifficulty24h, short)}.`,
    ...donors.map((d) => `${d.alias}: ${rate(d.hashrate1hHs)} (1h), best ${number(d.bestSubmittedDifficulty24h, short)} (24h)`),
  ].join("\n");
  copy.disabled = false;
}

async function refresh() {
  try {
    const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error("Donation feed unavailable");
    const data = await response.json();
    if (data.schemaVersion !== 1 || data.scope !== "main-hosted-sv2") throw new Error("Unexpected donation feed");
    render(data);
  } catch {
    for (const id of summaryIds) set(id, unavailable);
    set("feed-status", "Live stats are unavailable. Check the Mainnet dashboard or try again shortly.");
    table.hidden = true;
    copy.disabled = true;
  }
}

void refresh();
window.setInterval(() => {
  if (!document.hidden) void refresh();
}, 60_000);
