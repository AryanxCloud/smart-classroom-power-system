// ── SmartGrid Dashboard JS ──────────────────────────────────────────────────
// Simulation engine + room rendering + chart + export

const DAY_START = 7 * 60;   // 07:00 in minutes
const DAY_END   = 22 * 60;  // 22:00 in minutes

// Simulation state
let simMinutes    = getCurrentMinutes();  // simulated time in minutes from midnight
let simSpeed      = 1;                    // multiplier
let simPlaying    = true;
let lastTick      = Date.now();
let rafId         = null;

// Data cache
let roomsData     = [];
let energyHistory = [];  // {label, value}[]
let energyChart   = null;

// ── Helpers ──────────────────────────────────────────────────────────────────
function getCurrentMinutes() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
}

function minutesToHMS(mins) {
  const h = Math.floor(mins / 60) % 24;
  const m = Math.floor(mins % 60);
  const s = Math.floor((mins * 60) % 60);
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

function minutesToHM(mins) {
  const h = Math.floor(mins / 60) % 24;
  const m = Math.floor(mins % 60);
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
}

// ── Simulation tick ───────────────────────────────────────────────────────────
function tick() {
  if (simPlaying) {
    const now = Date.now();
    const elapsed = (now - lastTick) / 1000;  // seconds
    lastTick = now;
    simMinutes += elapsed * simSpeed / 60;
    if (simMinutes >= 24 * 60) simMinutes -= 24 * 60;
    document.getElementById('sim-clock').textContent = minutesToHMS(simMinutes);
    fetchStatus();
  } else {
    lastTick = Date.now();
  }
  rafId = requestAnimationFrame(tick);
}

// Rate-limit API fetches
let lastFetch = 0;
let fetchTimer = null;
function fetchStatus() {
  const now = Date.now();
  const minInterval = Math.max(200, 1000 / Math.max(simSpeed, 1));
  if (now - lastFetch < minInterval) return;
  lastFetch = now;

  const simTimeStr = minutesToHMS(simMinutes);
  fetch(`/api/status?sim_time=${encodeURIComponent(simTimeStr)}`)
    .then(r => r.json())
    .then(data => {
      updateSummary(data.summary);
      updateRooms(data.rooms);
      recordEnergy(data.summary.total_energy, simTimeStr);
    })
    .catch(() => {});
}

// ── Summary Cards ─────────────────────────────────────────────────────────────
function updateSummary(s) {
  setText('total-rooms',  s.total);
  setText('active-rooms', s.active);
  setText('vacant-rooms', s.vacant);
  setText('total-energy', s.total_energy + ' kWh');

  const now = new Date();
  document.getElementById('last-updated').textContent =
    `Updated ${now.toLocaleTimeString()}`;

  // quick stats
  document.getElementById('quick-stats').innerHTML = `
    <div>🏫 Total rooms: <strong>${s.total}</strong></div>
    <div>✅ Active: <strong style="color:var(--green)">${s.active}</strong></div>
    <div>🚫 Vacant: <strong style="color:var(--red)">${s.vacant}</strong></div>
    <div>⚡ Energy: <strong style="color:var(--amber)">${s.total_energy} kWh</strong></div>
    <div>💡 Lights: <strong>${s.active * 200}W</strong></div>
    <div>🌀 Fans: <strong>${s.active * 300}W</strong></div>
  `;
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el && el.textContent !== String(val)) el.textContent = val;
}

// ── Room Cards ────────────────────────────────────────────────────────────────
function updateRooms(rooms) {
  roomsData = rooms;
  const grid = document.getElementById('rooms-grid');

  rooms.forEach(room => {
    let card = document.getElementById(`room-${CSS.escape(room.room)}`);
    if (!card) {
      card = document.createElement('div');
      card.className = 'room-card';
      card.id = `room-${room.room}`;
      grid.appendChild(card);
    }
    renderRoomCard(card, room);
  });

  // Clear loading if first render
  const loading = grid.querySelector('.loading');
  if (loading && rooms.length > 0) loading.remove();
}

function renderRoomCard(card, room) {
  const wasActive = card.classList.contains('active');
  card.className = `room-card ${room.active ? 'active' : ''}`;

  const slotText = room.slot ? `🕐 ${room.slot}` : (room.active && room.mode === 'MANUAL' ? '⚡ Manual ON' : 'No class now');
  const modeBadge = room.override ? `<span class="status-badge badge-manual">MANUAL</span>` : '';

  const timelineHTML = buildTimeline(room.slots, simMinutes);

  card.innerHTML = `
    <div class="room-header">
      <div class="room-name">🏫 ${room.room}</div>
      <div style="display:flex;gap:6px;align-items:center">
        ${modeBadge}
        <span class="status-badge ${room.active ? 'badge-active' : 'badge-vacant'}">
          ${room.active ? 'ACTIVE' : 'VACANT'}
        </span>
      </div>
    </div>
    <div class="devices">
      <div class="device ${room.lights ? 'on' : ''}">
        <span class="device-icon">💡</span>
        <span class="device-label">Lights</span>
        <span class="device-state">${room.lights ? 'ON · 200W' : 'OFF'}</span>
      </div>
      <div class="device ${room.fans ? 'on' : ''}">
        <span class="device-icon">🌀</span>
        <span class="device-label">Fans</span>
        <span class="device-state">${room.fans ? 'ON · 300W' : 'OFF'}</span>
      </div>
    </div>
    ${timelineHTML}
    <div class="room-footer">
      <span class="energy-tag">⚡ ${room.energy_kwh} kWh</span>
      <span class="slot-tag">${slotText}</span>
    </div>
  `;
}

function buildTimeline(slots, currentMins) {
  if (!slots || slots.length === 0) return '';

  const pct = pos => ((pos - DAY_START) / (DAY_END - DAY_START) * 100).toFixed(2);
  const nowPct = Math.min(100, Math.max(0, pct(currentMins)));

  const slotBars = slots.map(s =>
    `<div class="timeline-slot" style="left:${pct(s.start_mins)}%;width:${pct(s.end_mins) - pct(s.start_mins)}%"></div>`
  ).join('');

  return `
    <div class="timeline-bar">
      ${slotBars}
      <div class="timeline-now" style="left:${nowPct}%"></div>
    </div>
    <div class="timeline-labels">
      <span>07:00</span><span>12:00</span><span>17:00</span><span>22:00</span>
    </div>
  `;
}

// ── Energy Chart ──────────────────────────────────────────────────────────────
const MAX_HISTORY = 20;

function recordEnergy(value, label) {
  energyHistory.push({ label, value });
  if (energyHistory.length > MAX_HISTORY) energyHistory.shift();
  drawChart();
}

function drawChart() {
  const ctx = document.getElementById('energy-chart');
  if (!ctx) return;

  const labels = energyHistory.map(e => e.label.substring(0,5));
  const values = energyHistory.map(e => e.value);

  if (!energyChart) {
    energyChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'kWh',
          data: values,
          borderColor: '#4F46E5',
          backgroundColor: 'rgba(79,70,229,0.1)',
          borderWidth: 2,
          fill: true,
          tension: 0.4,
          pointRadius: 3,
          pointBackgroundColor: '#4F46E5',
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: '#64748B', font: { size: 9 } }, grid: { color: 'rgba(99,120,160,0.08)' } },
          y: { ticks: { color: '#64748B', font: { size: 9 } }, grid: { color: 'rgba(99,120,160,0.08)' } }
        },
        animation: { duration: 300 }
      }
    });
  } else {
    energyChart.data.labels = labels;
    energyChart.data.datasets[0].data = values;
    energyChart.update('none');
  }
}

// ── Controls ──────────────────────────────────────────────────────────────────
document.querySelectorAll('.speed-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.speed-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    simSpeed = parseFloat(btn.dataset.speed);
  });
});

document.getElementById('play-btn').addEventListener('click', () => {
  simPlaying = !simPlaying;
  const btn = document.getElementById('play-btn');
  btn.textContent = simPlaying ? '▶' : '⏸';
  btn.className = `play-btn ${simPlaying ? '' : 'paused'}`;
  if (simPlaying) lastTick = Date.now();
});

document.getElementById('reset-btn').addEventListener('click', () => {
  simMinutes = getCurrentMinutes();
  lastFetch = 0;
  energyHistory = [];
  if (energyChart) { energyChart.destroy(); energyChart = null; }
  fetchStatus();
});

// ── Export CSV ────────────────────────────────────────────────────────────────
function exportCSV() {
  if (!roomsData.length) { alert('No data to export.'); return; }
  const rows = [['Room','Status','Mode','Lights','Fans','Energy (kWh)','Slot']];
  roomsData.forEach(r => {
    rows.push([
      r.room,
      r.active ? 'ACTIVE' : 'VACANT',
      r.mode,
      r.lights ? 'ON' : 'OFF',
      r.fans ? 'ON' : 'OFF',
      r.energy_kwh,
      r.slot || 'N/A'
    ]);
  });
  const csv = rows.map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `smartgrid_report_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
}

// ── Theme ─────────────────────────────────────────────────────────────────────
function toggleTheme() {
  const html = document.documentElement;
  html.dataset.theme = html.dataset.theme === 'light' ? '' : 'light';
  localStorage.setItem('sg_theme', html.dataset.theme);
}
(function() {
  const saved = localStorage.getItem('sg_theme');
  if (saved) document.documentElement.dataset.theme = saved;
})();

// ── Boot ──────────────────────────────────────────────────────────────────────
lastTick = Date.now();
rafId = requestAnimationFrame(tick);
