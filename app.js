const SUPABASE_URL = 'https://nifgwriqgnomevwukwvw.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_K2M2UsacEbKizJjQzIJp-Q_e8jL77CW';
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Ide add meg az adminok e-mail címeit kisbetűvel:
const ADMIN_EMAILS = [
  'eppel.gergo@gmail.com',
  'mozibeosztas@gmail.com'
];

const NAPOK_HETFO_KEZDES = ['Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat', 'Vasárnap'];
const SZEKCIOK = ['VIP büfé', 'Büfé', 'Jegykezelő', 'Kávézó'];

let currentUser = null;
let isAdmin = false;
let selectedWeekOffset = 0;
let teamWeekOffset = 0;
let activeZone = 'Büfé';
let selectedTeamSection = 'Büfé';

function setVisualMode(isLoggedIn) {
  document.body.classList.toggle('mode-app', isLoggedIn);
  document.body.classList.toggle('mode-login', !isLoggedIn);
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

// Felső kattintható szekció választó gombok
document.querySelectorAll('.zone-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.zone-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeZone = btn.dataset.zone;
  });
});

// Csapat fülön kattintható szekció-táblázat választók
document.querySelectorAll('.team-tab-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    document.querySelectorAll('.team-tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    selectedTeamSection = btn.dataset.section;
    await renderTeamView();
  });
});

// Bejelentkezés
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;

  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) {
    document.getElementById('login-error').textContent = 'Hibás e-mail vagy jelszó!';
  } else {
    await initApp(data.user);
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await supabaseClient.auth.signOut();
  setVisualMode(false);
  location.reload();
});

// Tab váltás
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', async () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    ['summary-section', 'planner-section', 'team-section'].forEach(id => {
      document.getElementById(id).classList.toggle('hidden', id !== btn.dataset.target);
    });
    if (btn.dataset.target === 'summary-section') {
      await renderWeeklySummary();
    } else if (btn.dataset.target === 'planner-section') {
      await renderPlanner6Months();
    } else if (btn.dataset.target === 'team-section') {
      await renderTeamView();
    }
  });
});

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

async function updateLiveSectionMonitor() {
  const valueEl = document.getElementById('live-section-value');
  valueEl.className = 'live-value';

  const todayISO = formatDateISO(new Date());
  const { data: todayShift, error } = await supabaseClient
    .from('shifts')
    .select('shift_text')
    .eq('user_id', currentUser.id)
    .eq('shift_date', todayISO)
    .maybeSingle();

  if (error || !todayShift || !todayShift.shift_text) {
    valueEl.textContent = `NINCS RÖGZÍTVE (${todayISO})`;
    valueEl.classList.add('is-muted');
    return;
  }

  const sec = detectSection(todayShift.shift_text);
  if (sec === 'VIP büfé') {
    valueEl.textContent = `VIP BÜFÉ • ${todayShift.shift_text}`;
    valueEl.classList.add('is-vip');
  } else if (sec === 'Büfé') {
    valueEl.textContent = `BÜFÉ • ${todayShift.shift_text}`;
  } else if (sec === 'Kávézó') {
    valueEl.textContent = `KÁVÉZÓ • ${todayShift.shift_text}`;
    valueEl.classList.add('is-cafe');
  } else if (sec === 'Jegykezelő') {
    valueEl.textContent = `JEGYKEZELŐ • ${todayShift.shift_text}`;
  } else {
    valueEl.textContent = todayShift.shift_text.toUpperCase();
  }
}

async function initApp(user) {
  currentUser = user;
  const userEmail = (user.email || '').toLowerCase();
  isAdmin = ADMIN_EMAILS.includes(userEmail);

  setVisualMode(true);
  document.getElementById('login-view').classList.add('hidden');
  document.getElementById('app-view').classList.remove('hidden');
  document.getElementById('deadline-badge').textContent = isAdmin
    ? 'ADMIN JOGOSULTSÁG • Lezárás: Szombat 23:59'
    : 'Lezárás: Szombat 23:59';

  await renderWeeklySummary();
  await updateLiveSectionMonitor();
  await renderPlanner6Months();
  await renderTeamView();
}

function formatShiftBadge(shiftText) {
  if (!shiftText || shiftText === 'Nincs beírva') return `<span style="color: var(--muted)">Nincs beírva</span>`;
  if (shiftText === 'Szabadnap') return `<span style="color: var(--muted)">Szabadnap</span>`;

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

// 1. HETI ÖSSZEGZŐ
async function renderWeeklySummary() {
  if (!currentUser) return;
  const baseMonday = getMonday(new Date());
  baseMonday.setDate(baseMonday.getDate() + selectedWeekOffset * 7);

  const sunday = new Date(baseMonday.getFullYear(), baseMonday.getMonth(), baseMonday.getDate() + 6);

  const startStr = formatDateISO(baseMonday);
  const endStr = formatDateISO(sunday);
  document.getElementById('current-week-label').textContent = `${startStr} – ${endStr}`;

  const tbody = document.getElementById('summary-tbody');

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

document.getElementById('prev-week-btn').addEventListener('click', async () => {
  selectedWeekOffset--;
  await renderWeeklySummary();
});
document.getElementById('next-week-btn').addEventListener('click', async () => {
  selectedWeekOffset++;
  await renderWeeklySummary();
});

// 2. GÖRDÜLŐ 6 HÓNAPOS TERVEZŐ
async function renderPlanner6Months() {
  if (!currentUser) return;

  const now = new Date();
  const startDate = new Date(now.getFullYear(), now.getMonth(), 1);
  const endDate = new Date(now.getFullYear(), now.getMonth() + 6, 0);

  const { data: shifts, error } = await supabaseClient
    .from('shifts')
    .select('shift_date, shift_text')
    .eq('user_id', currentUser.id)
    .gte('shift_date', formatDateISO(startDate))
    .lte('shift_date', formatDateISO(endDate));

  if (error) {
    console.error('Tervező betöltési hiba:', error);
  }

  const shiftMap = {};
  (shifts || []).forEach(s => {
    shiftMap[s.shift_date] = s.shift_text;
  });

  const list = document.getElementById('planner-list');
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
        <input type="text" id="input-${iso}" value="${savedVal}" placeholder="pl. 14:00 - 22:30" ${locked ? 'disabled' : ''}>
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
        let finalShift = 'Szabadnap';

        if (rawText && rawText.toLowerCase() !== 'szabadnap') {
          const existingSec = detectSection(rawText);
          if (existingSec) {
            finalShift = rawText.replace(new RegExp(existingSec, 'i'), activeZone);
          } else {
            finalShift = `${rawText} — ${activeZone}`;
          }
          inputEl.value = finalShift;
        }

        saveBtn.textContent = '...';
        const { error: saveError } = await supabaseClient
          .from('shifts')
          .upsert(
            {
              user_id: currentUser.id,
              shift_date: iso,
              shift_text: finalShift,
              updated_at: new Date().toISOString()
            },
            { onConflict: 'user_id,shift_date' }
          );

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

// 3. CSAPAT EHETI BEOSZTÁSA (KOMPAKT SZEKCIÓ TÁBLÁZAT + ADMIN ÁTTEKINTÉS)
async function renderTeamView() {
  if (!currentUser) return;

  const titleEl = document.getElementById('team-section-title');
  const labelText = selectedTeamSection === 'Büfé' ? 'Sima büfé' : selectedTeamSection;
  titleEl.textContent = `${labelText} – Heti táblázat`;

  const baseMonday = getMonday(new Date());
  baseMonday.setDate(baseMonday.getDate() + teamWeekOffset * 7);
  const sunday = new Date(baseMonday.getFullYear(), baseMonday.getMonth(), baseMonday.getDate() + 6);

  const startISO = formatDateISO(baseMonday);
  const endISO = formatDateISO(sunday);
  document.getElementById('team-week-label').textContent = `${formatDateColon(baseMonday)} – ${formatDateColon(sunday)}`;

  const teamSectionEl = document.getElementById('team-section');
  const tbody = document.getElementById('team-tbody');
  if (tbody && tbody.parentElement) {
    tbody.parentElement.classList.add('compact');
  }

  // 1. Shifts lekérése join nélkül (hogy FK hiányában se akadjon el)
  const { data: shiftsData, error: shiftsError } = await supabaseClient
    .from('shifts')
    .select('user_id, shift_date, shift_text')
    .gte('shift_date', startISO)
    .lte('shift_date', endISO);

  if (shiftsError) {
    console.error('Csapat műszak lekérési hiba:', shiftsError);
  }

  // 2. Profilok lekérése külön (ha sikeres, név/e-mail is megy hozzá)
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

  // Szekciónkénti heti darabszám admin statisztikához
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
}
// ============================================================================
// REGISZTRÁCIÓ, BELÉPÉS, ADMIN E-MAIL KÜLDÉS (AZ APP.JS VÉGÉRE ILLESZTVE)
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
  const registerBtn = document.getElementById('register-btn');
  const loginBtn = document.getElementById('login-btn');
  const logoutBtn = document.getElementById('logout-btn');
  const sendEmailsBtn = document.getElementById('send-weekly-emails-btn');

  // Regisztráció új felhasználónak
  if (registerBtn) {
    registerBtn.addEventListener('click', async () => {
      const fullNameEl = document.getElementById('reg-fullname');
      const emailEl = document.getElementById('email-input');
      const passwordEl = document.getElementById('password-input');

      const fullName = fullNameEl ? fullNameEl.value.trim() : '';
      const email = emailEl ? emailEl.value.trim() : '';
      const password = passwordEl ? passwordEl.value : '';

      if (!fullName || !email || !password) {
        alert('Kérlek töltsd ki a teljes nevet, az e-mail címet és a jelszót is!');
        return;
      }

      if (password.length < 6) {
        alert('A jelszónak legalább 6 karakter hosszúnak kell lennie!');
        return;
      }

      registerBtn.disabled = true;
      registerBtn.textContent = 'Regisztráció...';

      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName }
        }
      });

      registerBtn.disabled = false;
      registerBtn.textContent = 'Regisztráció';

      if (error) {
        alert('Regisztrációs hiba: ' + error.message);
        return;
      }

      // Ha van aktív session (mert ki van kapcsolva az e-mail megerősítés), frissítünk
      if (data?.session) {
        alert('Sikeres regisztráció! Beléptél a rendszerbe.');
        location.reload();
      } else {
        alert('Sikeres regisztráció! Ellenőrizd az e-mail fiókodat a megerősítéshez, majd lépj be.');
      }
    });
  }

  // Belépés
  if (loginBtn) {
    loginBtn.addEventListener('click', async () => {
      const email = document.getElementById('email-input')?.value.trim() || '';
      const password = document.getElementById('password-input')?.value || '';

      if (!email || !password) {
        alert('Add meg az e-mail címedet és a jelszavadat!');
        return;
      }

      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) {
        alert('Sikertelen belépés: ' + error.message);
        return;
      }
      location.reload();
    });
  }

  // Kilépés
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await supabaseClient.auth.signOut();
      location.reload();
    });
  }

// Admin e-mail küldő gomb megjelenítése és kezelése (role === 'admin' alapján)
(async function initAdminEmailButton() {
  if (!sendEmailsBtn || typeof supabaseClient === 'undefined') {
    return;
  }

  const authResult = await supabaseClient.auth.getUser();
  const user = authResult && authResult.data ? authResult.data.user : null;
  if (!user) {
    return;
  }

  const profileResult = await supabaseClient
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  const profile = profileResult ? profileResult.data : null;
  const isUserAdmin =
    (profile && profile.role === 'admin') ||
    (typeof isAdmin !== 'undefined' && Boolean(isAdmin));

  if (isUserAdmin) {
    sendEmailsBtn.classList.remove('hidden');
  }

  sendEmailsBtn.addEventListener('click', async () => {
    const baseMonday = typeof getMonday === 'function' ? getMonday(new Date()) : new Date();
    const offset = typeof teamWeekOffset !== 'undefined' ? teamWeekOffset : 0;
    baseMonday.setDate(baseMonday.getDate() + offset * 7);

    const sunday = new Date(
      baseMonday.getFullYear(),
      baseMonday.getMonth(),
      baseMonday.getDate() + 6
    );

    const startISO =
      typeof formatDateISO === 'function'
        ? formatDateISO(baseMonday)
        : baseMonday.toISOString().slice(0, 10);

    const endISO =
      typeof formatDateISO === 'function'
        ? formatDateISO(sunday)
        : sunday.toISOString().slice(0, 10);

    const confirmed = confirm(
      'Biztosan kiküldöd a ' +
        startISO +
        ' – ' +
        endISO +
        ' hét beosztását e-mailben a beosztott kollégáknak?'
    );
    if (!confirmed) {
      return;
    }

    sendEmailsBtn.disabled = true;
    sendEmailsBtn.textContent = 'Küldés folyamatban...';

    const invokeResult = await supabaseClient.functions.invoke('send-schedule-emails', {
      body: { startDate: startISO, endDate: endISO }
    });

    sendEmailsBtn.disabled = false;
    sendEmailsBtn.textContent = 'E-mail küldés a csapatnak';

    if (invokeResult.error) {
      alert('Hiba az e-mailek küldésekor: ' + invokeResult.error.message);
      return;
    }

    const sentCount =
      invokeResult.data && typeof invokeResult.data.sentCount === 'number'
        ? invokeResult.data.sentCount
        : 0;

    alert(
      'Kész! E-mail kiküldve ' + sentCount + ' kollégának (' + startISO + ' – ' + endISO + ').'
    );
  });
})();
});