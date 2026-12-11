const SUPABASE_URL = 'https://nifgwriqgnomevwukwvw.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_K2M2UsacEbKizJjQzIJp-Q_e8jL77CW';
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const ADMIN_EMAILS = [
  'eppel.gergo@gmail.com',
  'mozibeosztas@gmail.com'
];

const NAPOK_HETFO_KEZDES = ['Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat', 'Vasárnap'];
const SZEKCIOK = ['VIP büfé', 'Büfé', 'Jegykezelő', 'Kávézó'];

const ROLE_TO_SECTION_LABEL = {
  bufe: 'Büfé',
  vip_bufe: 'VIP büfé',
  kavezo: 'Kávézó',
  jegykezelo: 'Jegykezelő'
};

const ROLE_DISPLAY_LABELS = {
  admin: 'ADMIN',
  bufe: 'BÜFÉ',
  vip_bufe: 'VIP BÜFÉ',
  kavezo: 'KÁVÉZÓ',
  jegykezelo: 'JEGYKEZELŐ'
};

let currentUser = null;
let isAdmin = false;
let currentProfileRole = 'bufe';
let selectedWeekOffset = 0;
let teamWeekOffset = 0;
let activeZone = 'Büfé';
let selectedTeamSection = 'Büfé';

function setAuthMode(mode) {
  const isRegister = mode === 'register';
  const loginPanel = document.getElementById('login-panel');
  const registerPanel = document.getElementById('register-panel');
  const headingEl = document.getElementById('auth-heading');

  if (loginPanel) loginPanel.classList.toggle('hidden', isRegister);
  if (registerPanel) registerPanel.classList.toggle('hidden', !isRegister);
  if (headingEl) {
    headingEl.textContent = isRegister ? 'Regisztráció' : 'Beosztás & Szekció Figyelő';
  }
}

function applySectionSelectionUI(sectionLabel) {
  if (!sectionLabel) return;
  activeZone = sectionLabel;
  selectedTeamSection = sectionLabel;

  document.querySelectorAll('.zone-btn, .sec-btn').forEach(btn => {
    const btnSec = btn.dataset.zone || btn.dataset.section;
    btn.classList.toggle('active', btnSec === sectionLabel);
  });

  document.querySelectorAll('.team-tab-btn, .team-sec-btn').forEach(btn => {
    const btnSec = btn.dataset.section || btn.dataset.teamSection;
    btn.classList.toggle('active', btnSec === sectionLabel);
  });
}

function setVisualMode(isLoggedIn) {
  document.body.classList.toggle('mode-app', isLoggedIn);
  document.body.classList.toggle('mode-login', !isLoggedIn);
}

function showAppShell(isLoggedIn) {
  setVisualMode(isLoggedIn);

  const authBox = document.getElementById('auth-box');
  const loginView = document.getElementById('login-view');
  const mainApp = document.getElementById('main-app');
  const appView = document.getElementById('app-view');

  if (authBox) authBox.classList.toggle('hidden', isLoggedIn);
  if (loginView) loginView.classList.toggle('hidden', isLoggedIn);
  if (mainApp) mainApp.classList.toggle('hidden', !isLoggedIn);
  if (appView) appView.classList.toggle('hidden', !isLoggedIn);

  if (!isLoggedIn) {
    setAuthMode('login');
  }
}

function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateColon(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}:${m}:${d}`;
}

function getMonday(d) {
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  date.setDate(diff);
  return date;
}

function isDateLocked(targetDateStr) {
  const todayStr = formatDateISO(new Date());
  return targetDateStr < todayStr;
}

function detectSection(shiftText) {
  if (!shiftText) return null;
  if (/vip\s*b[üu]f[eé]/i.test(shiftText)) return 'VIP büfé';
  if (/b[üu]f[eé]/i.test(shiftText)) return 'Büfé';
  if (/jegykezel[őo]/i.test(shiftText)) return 'Jegykezelő';
  if (/k[áa]v[ée]z[óo]/i.test(shiftText)) return 'Kávézó';
  return null;
}

function extractTimeRange(shiftText, sectionName) {
  if (!shiftText) return '';
  let cleaned = shiftText;
  if (sectionName) {
    cleaned = cleaned.replace(new RegExp(sectionName, 'ig'), '');
  }
  cleaned = cleaned
    .replace(/vip\s*b[üu]f[eé]/ig, '')
    .replace(/b[üu]f[eé]/ig, '')
    .replace(/jegykezel[őo]/ig, '')
    .replace(/k[áa]v[ée]z[óo]/ig, '')
    .replace(/[()—]/g, '')
    .replace(/\s*-\s*$/, '')
    .trim();
  return cleaned || shiftText.trim();
}

function formatShiftBadge(shiftText) {
  if (!shiftText || shiftText === 'Nincs beírva') {
    return `<span style="color: var(--muted)">Nincs beírva</span>`;
  }
  if (shiftText === 'Szabadnap') {
    return `<span style="color: var(--muted)">Szabadnap</span>`;
  }

  const sec = detectSection(shiftText);
  if (sec) {
    let pillClass = 'section-pill';
    if (sec === 'VIP büfé') pillClass += ' vip';
    else if (sec === 'Kávézó') pillClass += ' cafe';
    const cleanTime = extractTimeRange(shiftText, sec);
    return cleanTime && cleanTime !== sec
      ? `${cleanTime} <span class="${pillClass}">${sec}</span>`
      : `<span class="${pillClass}">${sec}</span>`;
  }

  return shiftText;
}

async function updateLiveSectionMonitor() {
  if (!currentUser) return;
  const valueEl = document.getElementById('live-section-value');
  const badgeEl = document.getElementById('today-section-badge');
  const todayISO = formatDateISO(new Date());

  const { data: todayShift, error } = await supabaseClient
    .from('shifts')
    .select('shift_text')
    .eq('user_id', currentUser.id)
    .eq('shift_date', todayISO)
    .maybeSingle();

  let displayText = `NINCS RÖGZÍTVE (${todayISO})`;
  let extraClass = 'is-muted';

  if (!error && todayShift && todayShift.shift_text) {
    extraClass = '';
    const sec = detectSection(todayShift.shift_text);
    if (sec === 'VIP büfé') {
      displayText = `VIP BÜFÉ • ${todayShift.shift_text}`;
      extraClass = 'is-vip';
    } else if (sec === 'Büfé') {
      displayText = `BÜFÉ • ${todayShift.shift_text}`;
    } else if (sec === 'Kávézó') {
      displayText = `KÁVÉZÓ • ${todayShift.shift_text}`;
      extraClass = 'is-cafe';
    } else if (sec === 'Jegykezelő') {
      displayText = `JEGYKEZELŐ • ${todayShift.shift_text}`;
    } else {
      displayText = todayShift.shift_text.toUpperCase();
    }
  }

  if (valueEl) {
    valueEl.className = 'live-value';
    if (extraClass) valueEl.classList.add(extraClass);
    valueEl.textContent = displayText;
  }
  if (badgeEl) {
    badgeEl.textContent = `MAI SZEKCIÓ: ${displayText}`;
  }
}

async function renderWeeklySummary() {
  if (!currentUser) return;
  const baseMonday = getMonday(new Date());
  baseMonday.setDate(baseMonday.getDate() + selectedWeekOffset * 7);

  const sunday = new Date(baseMonday.getFullYear(), baseMonday.getMonth(), baseMonday.getDate() + 6);
  const startStr = formatDateISO(baseMonday);
  const endStr = formatDateISO(sunday);

  const weekLabelEl = document.getElementById('current-week-label') || document.getElementById('week-range-label');
  if (weekLabelEl) weekLabelEl.textContent = `${startStr} – ${endStr}`;

  const tbody = document.getElementById('summary-tbody') || document.getElementById('my-weekly-tbody');
  if (!tbody) return;

  const { data: shifts, error } = await supabaseClient
    .from('shifts')
    .select('shift_date, shift_text')
    .eq('user_id', currentUser.id)
    .gte('shift_date', startStr)
    .lte('shift_date', endStr);

  if (error) {
    console.error('Heti összegző olvasási hiba:', error);
  }

  const shiftMap = {};
  (shifts || []).forEach(s => {
    shiftMap[s.shift_date] = s.shift_text;
  });

  let rowsHtml = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(baseMonday.getFullYear(), baseMonday.getMonth(), baseMonday.getDate() + i);
    const iso = formatDateISO(d);
    const dayName = NAPOK_HETFO_KEZDES[i];
    const shiftVal = shiftMap[iso] || 'Nincs beírva';

    rowsHtml += `
      <tr>
        <td><strong>${dayName}</strong></td>
        <td>${iso}</td>
        <td>${formatShiftBadge(shiftVal)}</td>
      </tr>
    `;
  }
  tbody.innerHTML = rowsHtml;
}

async function renderPlanner6Months() {
  if (!currentUser) return;

  const now = new Date();
  const startDate = new Date(now.getFullYear(), now.getMonth(), 1);
  const endDate = new Date(now.getFullYear(), now.getMonth() + 6, 0);

  const { data: shifts, error } = await supabaseClient
    .from('shifts')
    .select('shift_date, requested_text, shift_text, status')
    .eq('user_id', currentUser.id)
    .gte('shift_date', formatDateISO(startDate))
    .lte('shift_date', formatDateISO(endDate));

  if (error) {
    console.error('Tervező betöltési hiba:', error);
  }

  const shiftMap = {};
  (shifts || []).forEach(s => {
    shiftMap[s.shift_date] = s.requested_text || s.shift_text || '';
  });

  const list = document.getElementById('planner-list') || document.getElementById('planner-container');
  if (!list) return;
  list.innerHTML = '';

  for (let mOffset = 0; mOffset < 6; mOffset++) {
    const year = now.getFullYear();
    const monthIndex = now.getMonth() + mOffset;
    const monthFirst = new Date(year, monthIndex, 1);
    const monthLast = new Date(year, monthIndex + 1, 0);

    const monthTitle = monthFirst.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long' });
    const divider = document.createElement('div');
    divider.className = 'month-divider';
    divider.textContent = monthTitle.charAt(0).toUpperCase() + monthTitle.slice(1);
    list.appendChild(divider);

    for (let day = 1; day <= monthLast.getDate(); day++) {
      const d = new Date(monthFirst.getFullYear(), monthFirst.getMonth(), day);
      const iso = formatDateISO(d);
      const dayIndexMondayBased = (d.getDay() + 6) % 7;
      const dayName = NAPOK_HETFO_KEZDES[dayIndexMondayBased];
      const locked = isDateLocked(iso);
      const savedVal = shiftMap[iso] || '';
      const isSaved = Boolean(savedVal) && !locked;

      const row = document.createElement('div');
      row.className = `planner-row ${locked ? 'locked' : ''}`;
      row.innerHTML = `
        <div><strong>${iso}</strong><br><small>${dayName} ${locked ? '🔒' : ''}</small></div>
        <input type="text" id="input-${iso}" value="${savedVal.replace(/"/g, '&quot;')}" placeholder="pl. 14:00 - 22:30" ${locked ? 'disabled' : ''}>
        <button type="button" class="save-btn ${isSaved ? 'is-saved' : ''}" data-date="${iso}" ${locked ? 'disabled' : ''}>${isSaved ? 'Mentve ✓' : 'Mentés'}</button>
      `;
      list.appendChild(row);

      const inputEl = row.querySelector(`#input-${iso}`);
      const saveBtn = row.querySelector('.save-btn');

      inputEl.addEventListener('input', () => {
        saveBtn.classList.remove('is-saved');
        saveBtn.textContent = 'Mentés';
      });

      saveBtn.addEventListener('click', async () => {
        const rawText = inputEl.value.trim();
        saveBtn.textContent = '...';

        // Ha üresre törölted a mezőt, töröljük a nap bejegyzését (ne írjon be automatikusan szabadnapot)
        if (!rawText) {
          const { error: delError } = await supabaseClient
            .from('shifts')
            .delete()
            .eq('user_id', currentUser.id)
            .eq('shift_date', iso);

          if (delError) {
            console.error('Supabase törlési hiba:', delError);
            saveBtn.classList.remove('is-saved');
            saveBtn.textContent = 'Hiba!';
            alert('Nem sikerült törölni: ' + delError.message);
            setTimeout(() => {
              saveBtn.textContent = 'Mentés';
            }, 1800);
            return;
          }

          inputEl.value = '';
          saveBtn.classList.remove('is-saved');
          saveBtn.textContent = 'Mentés';

          await updateLiveSectionMonitor();
          await renderWeeklySummary();
          await renderTeamView();
          return;
        }

        let finalShift = rawText;
        if (rawText.toLowerCase() === 'szabadnap') {
          finalShift = 'Szabadnap';
        } else {
          const existingSec = detectSection(rawText);
          if (existingSec) {
            finalShift = rawText.replace(new RegExp(existingSec, 'i'), activeZone);
          } else {
            finalShift = `${rawText} — ${activeZone}`;
          }
        }
        inputEl.value = finalShift;

        const payload = isAdmin
          ? {
              user_id: currentUser.id,
              shift_date: iso,
              shift_text: finalShift,
              status: 'approved',
              updated_by: currentUser.id,
              updated_at: new Date().toISOString()
            }
          : {
              user_id: currentUser.id,
              shift_date: iso,
              requested_text: finalShift,
              shift_text: finalShift,
              status: 'pending',
              updated_at: new Date().toISOString()
            };

        const { error: saveError } = await supabaseClient
          .from('shifts')
          .upsert(payload, { onConflict: 'user_id,shift_date' });

        if (saveError) {
          console.error('Supabase mentési hiba:', saveError);
          saveBtn.classList.remove('is-saved');
          saveBtn.textContent = 'Hiba!';
          alert('Nem sikerült elmenteni: ' + saveError.message);
          setTimeout(() => {
            saveBtn.textContent = 'Mentés';
          }, 1800);
          return;
        }

        saveBtn.classList.add('is-saved');
        saveBtn.textContent = 'Mentve ✓';

        await updateLiveSectionMonitor();
        await renderWeeklySummary();
        await renderTeamView();
      });
    }
  }
}

async function renderAdminShiftEditor(startISO, endISO, profileMap) {
  const editorBox = document.getElementById('admin-shift-editor');
  const tbody = document.getElementById('admin-requests-tbody');
  if (!editorBox || !tbody) return;

  if (!isAdmin) {
    editorBox.classList.add('hidden');
    tbody.innerHTML = '';
    return;
  }

  editorBox.classList.remove('hidden');

  const { data: rows, error } = await supabaseClient
    .from('shifts')
    .select('id, user_id, shift_date, requested_text, shift_text, status')
    .gte('shift_date', startISO)
    .lte('shift_date', endISO)
    .order('shift_date', { ascending: true });

  if (error) {
    console.error('Admin igények lekérési hiba:', error);
    tbody.innerHTML = `<tr><td colspan="5">Hiba a kérések betöltésekor.</td></tr>`;
    return;
  }

  if (!rows || rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="color: var(--muted);">Erre a hétre még nincs leadott igény vagy műszak.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map((r, idx) => {
    const personName = profileMap[r.user_id] || r.user_id;
    const reqText = r.requested_text || r.shift_text || '—';
    const finalText = r.shift_text || r.requested_text || '';
    const statusLabel = r.status === 'approved' ? 'VÉGLEGES' : 'FÜGGŐBEN';

    return `
      <tr>
        <td><strong>${r.shift_date}</strong><br><small style="color: var(--muted);">${statusLabel}</small></td>
        <td>${personName}</td>
        <td><span style="color: var(--cyan-hud);">${reqText}</span></td>
        <td>
          <input
            type="text"
            id="admin-final-input-${idx}"
            value="${finalText.replace(/"/g, '&quot;')}"
            placeholder="pl. 14:00 - 22:00 — Büfé"
            style="margin-bottom: 0;"
          />
        </td>
        <td>
          <button
            type="button"
            class="save-btn admin-approve-btn"
            data-user-id="${r.user_id}"
            data-date="${r.shift_date}"
            data-input-id="admin-final-input-${idx}"
          >
            Véglegesít
          </button>
        </td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll('.admin-approve-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const targetUserId = btn.dataset.userId;
      const targetDate = btn.dataset.date;
      const inputEl = document.getElementById(btn.dataset.inputId);
      const approvedText = (inputEl?.value || '').trim();

      btn.disabled = true;
      btn.textContent = '...';

      if (!approvedText) {
        const { error: delErr } = await supabaseClient
          .from('shifts')
          .delete()
          .eq('user_id', targetUserId)
          .eq('shift_date', targetDate);

        btn.disabled = false;
        if (delErr) {
          alert('Hiba a törlésnél: ' + delErr.message);
          btn.textContent = 'Véglegesít';
          return;
        }
        btn.textContent = 'Mentve ✓';
        await renderTeamView();
        await updateLiveSectionMonitor();
        await renderWeeklySummary();
        return;
      }

      const { error: upErr } = await supabaseClient
        .from('shifts')
        .upsert(
          {
            user_id: targetUserId,
            shift_date: targetDate,
            shift_text: approvedText,
            status: 'approved',
            updated_by: currentUser.id,
            updated_at: new Date().toISOString()
          },
          { onConflict: 'user_id,shift_date' }
        );

      btn.disabled = false;

      if (upErr) {
        alert('Hiba a véglegesítésnél: ' + upErr.message);
        btn.textContent = 'Véglegesít';
        return;
      }

      btn.classList.add('is-saved');
      btn.textContent = 'Mentve ✓';
      await renderTeamView();
      await updateLiveSectionMonitor();
      await renderWeeklySummary();
    });
  });
}

async function renderTeamView() {
  if (!currentUser) return;

  const titleEl = document.getElementById('team-section-title');
  const labelText = selectedTeamSection === 'Büfé' ? 'Sima büfé' : selectedTeamSection;
  if (titleEl) titleEl.textContent = `${labelText} – Heti táblázat`;

  const baseMonday = getMonday(new Date());
  baseMonday.setDate(baseMonday.getDate() + teamWeekOffset * 7);
  const sunday = new Date(baseMonday.getFullYear(), baseMonday.getMonth(), baseMonday.getDate() + 6);

  const startISO = formatDateISO(baseMonday);
  const endISO = formatDateISO(sunday);

  const teamWeekLabelEl = document.getElementById('team-week-label');
  if (teamWeekLabelEl) {
    teamWeekLabelEl.textContent = `${formatDateColon(baseMonday)} – ${formatDateColon(sunday)}`;
  }

  const teamSectionEl = document.getElementById('team-section');
  const tbody = document.getElementById('team-tbody');
  if (!tbody) return;

  if (tbody.parentElement) {
    tbody.parentElement.classList.add('compact');
  }

  const { data: shiftsData, error: shiftsError } = await supabaseClient
    .from('shifts')
    .select('user_id, shift_date, shift_text')
    .gte('shift_date', startISO)
    .lte('shift_date', endISO);

  if (shiftsError) {
    console.error('Csapat műszak lekérési hiba:', shiftsError);
  }

  const profileMap = {};
  const userIds = [...new Set((shiftsData || []).map(s => s.user_id).filter(Boolean))];
  if (userIds.length > 0) {
    const { data: profilesData, error: profilesError } = await supabaseClient
      .from('profiles')
      .select('id, full_name, email')
      .in('id', userIds);

    if (!profilesError && profilesData) {
      profilesData.forEach(p => {
        profileMap[p.id] = p.full_name || p.email || 'Kolléga';
      });
    }
  }

  const sectionCounts = { 'Büfé': 0, 'VIP büfé': 0, 'Jegykezelő': 0, 'Kávézó': 0 };
  const dayEntriesMap = {};

  (shiftsData || []).forEach(row => {
    if (!row.shift_text || row.shift_text === 'Szabadnap') return;
    const rowSec = detectSection(row.shift_text);
    if (!rowSec) return;

    sectionCounts[rowSec] = (sectionCounts[rowSec] || 0) + 1;
    if (rowSec !== selectedTeamSection) return;

    const personName =
      profileMap[row.user_id] ||
      (row.user_id === currentUser.id ? (currentUser.email || 'Én') : 'Kolléga');
    const timePart = extractTimeRange(row.shift_text, rowSec);
    const displayLine = timePart ? `${timePart} (${personName})` : personName;

    if (!dayEntriesMap[row.shift_date]) {
      dayEntriesMap[row.shift_date] = [];
    }
    dayEntriesMap[row.shift_date].push(displayLine);
  });

  let adminBannerEl = document.getElementById('admin-overview-banner');
  if (isAdmin) {
    if (!adminBannerEl) {
      adminBannerEl = document.createElement('div');
      adminBannerEl.id = 'admin-overview-banner';
      adminBannerEl.className = 'admin-banner';
      const tabsEl = document.getElementById('team-table-tabs');
      if (teamSectionEl && tabsEl) {
        teamSectionEl.insertBefore(adminBannerEl, tabsEl);
      }
    }
    if (adminBannerEl) {
      adminBannerEl.innerHTML = `
        <span class="admin-badge">★ ADMIN MÓD AKTÍV // TELJES RÁLÁTÁS</span>
        <span class="admin-stats">
          Sima büfé: <strong>${sectionCounts['Büfé']}</strong> •
          VIP: <strong>${sectionCounts['VIP büfé']}</strong> •
          Jegykezelő: <strong>${sectionCounts['Jegykezelő']}</strong> •
          Kávézó: <strong>${sectionCounts['Kávézó']}</strong>
        </span>
      `;
    }
  } else if (adminBannerEl) {
    adminBannerEl.remove();
  }

  let rowsHtml = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(baseMonday.getFullYear(), baseMonday.getMonth(), baseMonday.getDate() + i);
    const iso = formatDateISO(d);
    const colonDate = formatDateColon(d);
    const dayName = NAPOK_HETFO_KEZDES[i];
    const entries = dayEntriesMap[iso] || [];

    const scheduleCell = entries.length > 0
      ? `<div class="team-entries-wrap">${entries.map(item => `<span class="team-shift-chip">${item}</span>`).join('')}</div>`
      : `<span style="color: var(--muted);">Nincs beosztva</span>`;

    rowsHtml += `
      <tr>
        <td><strong>${dayName}</strong></td>
        <td>${colonDate}</td>
        <td>${scheduleCell}</td>
      </tr>
    `;
  }

  tbody.innerHTML = rowsHtml;

  await renderAdminShiftEditor(startISO, endISO, profileMap);
}

async function initApp(user) {
  if (!user) {
    currentUser = null;
    isAdmin = false;
    currentProfileRole = 'bufe';
    showAppShell(false);
    return;
  }

  currentUser = user;
  const userEmail = (user.email || '').toLowerCase();
  let dbRole = null;

  try {
    const { data: profile } = await supabaseClient
      .from('profiles')
      .select('role, full_name')
      .eq('id', user.id)
      .maybeSingle();
    dbRole = profile && profile.role ? String(profile.role).toLowerCase() : null;
  } catch (err) {
    console.warn('Profil role lekérdezés sikertelen:', err);
  }

  isAdmin = ADMIN_EMAILS.includes(userEmail) || dbRole === 'admin';
  currentProfileRole = isAdmin ? 'admin' : (dbRole && ROLE_TO_SECTION_LABEL[dbRole] ? dbRole : 'bufe');

  if (!isAdmin && dbRole && ROLE_TO_SECTION_LABEL[dbRole]) {
    applySectionSelectionUI(ROLE_TO_SECTION_LABEL[dbRole]);
  }

  showAppShell(true);

  const roleLabel = ROLE_DISPLAY_LABELS[currentProfileRole] || currentProfileRole.toUpperCase();

  const deadlineBadge = document.getElementById('deadline-badge');
  if (deadlineBadge) {
    deadlineBadge.textContent = isAdmin
      ? 'ADMIN JOGOSULTSÁG • Lezárás: Szombat 23:59'
      : `${roleLabel} • Lezárás: Szombat 23:59`;
  }

  const roleBadge = document.getElementById('role-badge');
  if (roleBadge) {
    roleBadge.textContent = roleLabel;
  }

  const userEmailDisplay = document.getElementById('user-email-display');
  if (userEmailDisplay) {
    userEmailDisplay.textContent = user.email || '';
  }

  const sendEmailsBtn = document.getElementById('send-weekly-emails-btn');
  if (sendEmailsBtn) {
    sendEmailsBtn.classList.toggle('hidden', !isAdmin);
  }

  await renderWeeklySummary();
  await updateLiveSectionMonitor();
  await renderPlanner6Months();
  await renderTeamView();
}

document.addEventListener('DOMContentLoaded', async () => {
  setAuthMode('login');

  // Nézetváltás: Belépés <-> Regisztráció
  const showRegisterBtn = document.getElementById('show-register-btn');
  const showLoginBtn = document.getElementById('show-login-btn');

  if (showRegisterBtn) {
    showRegisterBtn.addEventListener('click', (e) => {
      e.preventDefault();
      setAuthMode('register');
    });
  }

  if (showLoginBtn) {
    showLoginBtn.addEventListener('click', (e) => {
      e.preventDefault();
      setAuthMode('login');
    });
  }

  // Szekció választó gombok (.zone-btn és .sec-btn támogatással)
  document.querySelectorAll('.zone-btn, .sec-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.zone-btn, .sec-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeZone = btn.dataset.zone || btn.dataset.section || 'Büfé';
    });
  });

  // Csapat fülön szekció-táblázat választók (.team-tab-btn és .team-sec-btn)
  document.querySelectorAll('.team-tab-btn, .team-sec-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      document.querySelectorAll('.team-tab-btn, .team-sec-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedTeamSection = btn.dataset.section || btn.dataset.teamSection || 'Büfé';
      await renderTeamView();
    });
  });

  // Fő tab váltás (.tab és .tab-btn)
  document.querySelectorAll('.tab, .tab-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      document.querySelectorAll('.tab, .tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const targetId =
        btn.dataset.target ||
        (btn.dataset.tab === 'weekly'
          ? 'tab-weekly'
          : btn.dataset.tab === 'planner'
          ? 'tab-planner'
          : 'team-section');

      ['summary-section', 'planner-section', 'team-section', 'tab-weekly', 'tab-planner'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('hidden', id !== targetId);
      });

      if (targetId === 'summary-section' || targetId === 'tab-weekly') {
        await renderWeeklySummary();
      } else if (targetId === 'planner-section' || targetId === 'tab-planner') {
        await renderPlanner6Months();
      } else if (targetId === 'team-section') {
        await renderTeamView();
      }
    });
  });

  // Hét léptetés (saját + csapat)
  const prevWeekBtn = document.getElementById('prev-week-btn');
  const nextWeekBtn = document.getElementById('next-week-btn');
  const teamPrevWeekBtn = document.getElementById('team-prev-week-btn');
  const teamNextWeekBtn = document.getElementById('team-next-week-btn');

  if (prevWeekBtn) {
    prevWeekBtn.addEventListener('click', async () => {
      selectedWeekOffset--;
      await renderWeeklySummary();
    });
  }
  if (nextWeekBtn) {
    nextWeekBtn.addEventListener('click', async () => {
      selectedWeekOffset++;
      await renderWeeklySummary();
    });
  }
  if (teamPrevWeekBtn) {
    teamPrevWeekBtn.addEventListener('click', async () => {
      teamWeekOffset--;
      await renderTeamView();
    });
  }
  if (teamNextWeekBtn) {
    teamNextWeekBtn.addEventListener('click', async () => {
      teamWeekOffset++;
      await renderTeamView();
    });
  }

  // Belépés gomb (#login-btn)
  const loginBtn = document.getElementById('login-btn');
  if (loginBtn) {
    loginBtn.addEventListener('click', async () => {
      const email = (
        document.getElementById('email-input')?.value ||
        document.getElementById('email')?.value ||
        ''
      ).trim();
      const password =
        document.getElementById('password-input')?.value ??
        document.getElementById('password')?.value ??
        '';

      if (!email || !password) {
        alert('Add meg az email címedet és a jelszavadat!');
        return;
      }

      loginBtn.disabled = true;
      loginBtn.textContent = 'BELÉPÉS...';

      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });

      loginBtn.disabled = false;
      loginBtn.textContent = 'BELÉPÉS';

      if (error) {
        alert('Sikertelen belépés: ' + error.message);
        return;
      }

      await initApp(data.user);
    });
  }

  // Regisztráció gomb (#register-btn)
  const registerBtn = document.getElementById('register-btn');
  if (registerBtn) {
    registerBtn.addEventListener('click', async () => {
      const fullName = (document.getElementById('reg-fullname')?.value || '').trim();
      const email = (
        document.getElementById('reg-email-input')?.value ||
        document.getElementById('email-input')?.value ||
        ''
      ).trim();
      const password = document.getElementById('reg-password-input')?.value ?? '';
      const passwordConfirm = document.getElementById('reg-password-confirm')?.value ?? '';
      const selectedRole = (document.getElementById('reg-role')?.value || 'bufe').trim().toLowerCase();

      if (!fullName || !email || !password || !passwordConfirm) {
        alert('Kérlek töltsd ki a teljes nevet, az email címet, a jelszót és a jelszó megerősítését is!');
        return;
      }

      if (password.length < 6) {
        alert('A jelszónak legalább 6 karakter hosszúnak kell lennie!');
        return;
      }

      if (password !== passwordConfirm) {
        alert('A két jelszó nem egyezik!');
        return;
      }

      registerBtn.disabled = true;
      registerBtn.textContent = 'REGISZTRÁCIÓ...';

      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            role: selectedRole
          }
        }
      });

      registerBtn.disabled = false;
      registerBtn.textContent = 'REGISZTRÁCIÓ';

      if (error) {
        alert('Regisztrációs hiba: ' + error.message);
        return;
      }

      if (data?.session && data?.user) {
        await supabaseClient
          .from('profiles')
          .upsert(
            {
              id: data.user.id,
              email,
              full_name: fullName,
              role: selectedRole
            },
            { onConflict: 'id' }
          );

        alert('Sikeres regisztráció! Beléptél a rendszerbe.');
        await initApp(data.user);
      } else {
        alert('Sikeres regisztráció! Ellenőrizd az email fiókodat a megerősítéshez, majd lépj be.');
        setAuthMode('login');
      }
    });
  }

  // Kilépés gomb (#logout-btn)
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await supabaseClient.auth.signOut();
      currentUser = null;
      isAdmin = false;
      currentProfileRole = 'bufe';
      showAppShell(false);
    });
  }

  // Admin heti e-mail küldő gomb (#send-weekly-emails-btn)
  const sendEmailsBtn = document.getElementById('send-weekly-emails-btn');
  if (sendEmailsBtn) {
    sendEmailsBtn.addEventListener('click', async () => {
      const baseMonday = getMonday(new Date());
      baseMonday.setDate(baseMonday.getDate() + teamWeekOffset * 7);
      const sunday = new Date(
        baseMonday.getFullYear(),
        baseMonday.getMonth(),
        baseMonday.getDate() + 6
      );

      const startISO = formatDateISO(baseMonday);
      const endISO = formatDateISO(sunday);

      const confirmed = confirm(
        `Biztosan kiküldöd a ${startISO} – ${endISO} hét véglegesített beosztását emailben a beosztott kollégáknak?`
      );
      if (!confirmed) return;

      sendEmailsBtn.disabled = true;
      sendEmailsBtn.textContent = 'Küldés folyamatban...';

      const { data, error } = await supabaseClient.functions.invoke('send-schedule-emails', {
        body: { startDate: startISO, endDate: endISO }
      });

      sendEmailsBtn.disabled = false;
      sendEmailsBtn.textContent = 'E-mail küldés a csapatnak';

      if (error) {
        alert('Hiba az emailek küldésekor: ' + error.message);
        return;
      }

      const sentCount = data && typeof data.sentCount === 'number' ? data.sentCount : 0;
      alert(`Kész! Email kiküldve ${sentCount} kollégának (${startISO} – ${endISO}).`);
    });
  }

  // Meglévő session betöltése oldalfrissítéskor
  const { data: sessionData } = await supabaseClient.auth.getSession();
  if (sessionData?.session?.user) {
    await initApp(sessionData.session.user);
  } else {
    showAppShell(false);
  }

  // Auth állapot figyelése
  supabaseClient.auth.onAuthStateChange(async (_event, session) => {
    if (session?.user) {
      await initApp(session.user);
    } else {
      showAppShell(false);
    }
  });
});