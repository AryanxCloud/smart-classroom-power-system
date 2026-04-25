// ── SmartGrid Admin JS ───────────────────────────────────────────────────────

let currentOverrides = {};

function showToast(msg, color = 'var(--green)') {
  const t = document.getElementById('toast');
  t.innerHTML = `<span style="color:${color}">●</span> ${msg}`;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3000);
}

async function loadRooms() {
  try {
    const [statusRes, overridesRes] = await Promise.all([
      fetch('/api/status'),
      fetch('/api/overrides')
    ]);
    const status = await statusRes.json();
    currentOverrides = await overridesRes.json();
    renderAdminGrid(status.rooms);
  } catch (e) {
    console.error('Failed to load rooms', e);
  }
}

function renderAdminGrid(rooms) {
  const grid = document.getElementById('admin-grid');
  grid.innerHTML = '';

  rooms.forEach(room => {
    const override = currentOverrides[room.room];
    const mode = override ? override.mode : 'AUTO';
    const state = override ? override.state : null;

    let cardClass = 'room-control';
    if (mode === 'MANUAL') {
      cardClass += state ? ' manual-on' : ' manual-off';
    }

    const card = document.createElement('div');
    card.className = cardClass;
    card.id = `admin-${room.room}`;

    const statusDotColor = room.active ? 'var(--green)' : 'var(--red)';
    const statusText = room.active ? 'Currently ON' : 'Currently OFF';

    card.innerHTML = `
      <div class="rc-header">
        <div class="rc-name">🏫 ${room.room}</div>
        <span class="override-badge ${mode === 'AUTO' ? 'badge-auto' : 'badge-manual'}">
          ${mode}
        </span>
      </div>

      <div class="mode-selector">
        <button class="mode-btn ${mode === 'AUTO' ? 'active-auto' : ''}"
          onclick="setMode('${room.room}', 'AUTO')">
          🔄 AUTO
        </button>
        <button class="mode-btn ${mode === 'MANUAL' && state ? 'active-on' : ''}"
          onclick="setMode('${room.room}', 'MANUAL', true)">
          💡 Force ON
        </button>
        <button class="mode-btn ${mode === 'MANUAL' && !state ? 'active-off' : ''}"
          onclick="setMode('${room.room}', 'MANUAL', false)">
          🚫 Force OFF
        </button>
      </div>

      <div class="rc-status">
        <span class="status-dot" style="background:${statusDotColor}"></span>
        ${statusText} · Mode: ${mode}${mode === 'MANUAL' ? ` (${state ? 'Forced ON' : 'Forced OFF'})` : ' (Timetable)'}
        · ${room.energy_kwh} kWh
      </div>
    `;

    grid.appendChild(card);
  });
}

async function setMode(room, mode, state = false) {
  try {
    const res = await fetch('/api/override', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room, mode, state })
    });
    if (res.ok) {
      const label = mode === 'AUTO' ? 'AUTO mode' : `Manual ${state ? 'ON' : 'OFF'}`;
      showToast(`${room}: switched to ${label}`, mode === 'AUTO' ? 'var(--indigo-light)' : state ? 'var(--green)' : 'var(--red)');
      await loadRooms();
    } else if (res.status === 401) {
      showToast('Session expired. Please log in again.', 'var(--red)');
      setTimeout(() => window.location.href = '/admin', 1500);
    }
  } catch (e) {
    showToast('Connection error', 'var(--red)');
  }
}

// Auto-refresh every 5 seconds
loadRooms();
setInterval(loadRooms, 5000);
