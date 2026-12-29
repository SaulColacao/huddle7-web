(() => {
  'use strict';

  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  const client = window.Huddle7Auth?.client || null;
  const auth = client?.auth || null;

  const STORAGE_DEMO = 'huddle7-campo-demo';
  const STORAGE_ORG = 'huddle7-campo-org';
  const ACCOUNT_CACHE = 'huddle7-campo-account';
  const DATA_CACHE = 'huddle7-campo-cache-';
  const PENDING_ATTENDANCE = 'huddle7-campo-pending-v1';
  const SERVICE_WORKER = './sw.js';
  const STAFF_ROLES = ['owner', 'admin', 'coach'];
  const ROLE_LABELS = { owner: 'Propietario/a', admin: 'Administrador/a', coach: 'Entrenador/a', analyst: 'Analista', viewer: 'Lector/a' };
  const TYPE_LABELS = { entrenamiento: 'Entrenamiento', partido: 'Partido', charla: 'Charla', test: 'Test', descanso: 'Descanso' };
  const STATUS_LABELS = { presente: 'Presente', ausente: 'Ausente', duda: 'Duda', lesionada: 'Lesión' };
  const STATUS_CLASSES = { presente: 'status-presente', ausente: 'status-ausente', duda: 'status-duda', lesionada: 'status-lesionada' };

  const ICONS = {
    today: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17"/></svg>',
    sessions: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5h14v15H5z"/><path d="M8 8.5h8M8 12.5h8M8 16.5h5"/></svg>',
    team: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3.5 20c.5-4 2.4-6 5.5-6s5 2 5.5 6"/><circle cx="17" cy="9" r="2.2"/><path d="M15.5 14.5c2.5-.3 4 1.3 4.5 4"/></svg>',
    account: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.2"/><path d="M5 20c.5-4 2.8-6.2 7-6.2s6.5 2.2 7 6.2"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.5-4M4 5v5h5M4 13a8 8 0 0 0 14.5 4M20 19v-5h-5"/></svg>'
  };

  const state = {
    ready: false,
    loading: true,
    error: '',
    offline: false,
    lastSync: 0,
    demo: false,
    authMode: 'welcome',
    authBusy: false,
    authError: '',
    session: null,
    user: null,
    profile: null,
    orgs: [],
    orgId: '',
    role: '',
    teams: [],
    players: [],
    sessions: [],
    exercises: [],
    attendance: [],
    attendanceMap: {},
    attendanceBaseline: {},
    view: 'today',
    selectedSessionId: '',
    detailTab: 'plan',
    range: 'upcoming',
    teamFilter: '',
    sessionQuery: '',
    saving: false,
    installPrompt: null,
    toastTimer: 0
  };

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  }

  function normalizeText(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    return (parts.slice(0, 2).map(part => part[0]).join('') || 'H7').toUpperCase();
  }

  function safeGet(key) {
    try { return window.localStorage.getItem(key); } catch (_) { return null; }
  }

  function safeSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (_) { /* almacenamiento no disponible */ }
  }

  function safeRemove(key) {
    try { window.localStorage.removeItem(key); } catch (_) { /* almacenamiento no disponible */ }
  }

  function clearCachedClubData() {
    try {
      const keys = [];
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (key && (key === ACCOUNT_CACHE || key.startsWith(DATA_CACHE))) keys.push(key);
      }
      keys.forEach(key => window.localStorage.removeItem(key));
      window.localStorage.removeItem(STORAGE_ORG);
      window.localStorage.removeItem(PENDING_ATTENDANCE);
    } catch (_) { /* almacenamiento no disponible */ }
  }

  function readPendingQueue() {
    try {
      const parsed = JSON.parse(safeGet(PENDING_ATTENDANCE) || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writePendingQueue(queue) {
    try {
      const clean = {};
      for (const [orgId, sessions] of Object.entries(queue || {})) {
        if (sessions && typeof sessions === 'object' && Object.keys(sessions).length) clean[orgId] = sessions;
      }
      if (Object.keys(clean).length) safeSet(PENDING_ATTENDANCE, JSON.stringify(clean));
      else safeRemove(PENDING_ATTENDANCE);
    } catch (_) { /* almacenamiento no disponible */ }
  }

  function pendingForOrg(orgId = state.orgId) {
    if (!orgId) return {};
    const sessions = readPendingQueue()[orgId];
    return sessions && typeof sessions === 'object' ? sessions : {};
  }

  function pendingSessionCount(orgId = state.orgId) {
    return Object.keys(pendingForOrg(orgId)).length;
  }

  function clearPendingSession(orgId, sessionLocalId) {
    const queue = readPendingQueue();
    const sessions = queue[orgId];
    if (!sessions || !sessions[sessionLocalId]) return;
    delete sessions[sessionLocalId];
    if (Object.keys(sessions).length) queue[orgId] = sessions;
    else delete queue[orgId];
    writePendingQueue(queue);
  }

  function applyPendingOverlay(orgId) {
    const sessions = pendingForOrg(orgId);
    for (const [sessionLocalId, entry] of Object.entries(sessions)) {
      const desired = entry?.desired || {};
      for (const [playerKey, status] of Object.entries(desired)) {
        const key = attendanceKey(sessionLocalId, playerKey);
        if (status) state.attendanceMap[key] = status;
        else delete state.attendanceMap[key];
      }
    }
  }

  function todayIso() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  function parseIso(value) {
    if (!value) return new Date(NaN);
    return new Date(`${String(value).slice(0, 10)}T12:00:00`);
  }

  function addDays(value, days) {
    const date = parseIso(value);
    if (Number.isNaN(date.getTime())) return value;
    date.setDate(date.getDate() + days);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function dateParts(value) {
    const date = parseIso(value);
    if (Number.isNaN(date.getTime())) return { day: '--', month: '---', weekday: '', long: 'Sin fecha', iso: '' };
    return {
      day: String(date.getDate()).padStart(2, '0'),
      month: new Intl.DateTimeFormat('es-ES', { month: 'short' }).format(date).replace('.', '').slice(0, 3).toUpperCase(),
      weekday: new Intl.DateTimeFormat('es-ES', { weekday: 'short' }).format(date).replace('.', ''),
      weekdayLong: new Intl.DateTimeFormat('es-ES', { weekday: 'long' }).format(date),
      long: new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(date),
      iso: value
    };
  }

  function formatShortDate(value) {
    const date = parseIso(value);
    if (Number.isNaN(date.getTime())) return 'Sin fecha';
    return new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).format(date).replace('.', '');
  }

  function capitalize(value) {
    const text = String(value || '');
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
  }

  function sessionTypeLabel(type) {
    return TYPE_LABELS[type] || 'Sesión';
  }

  function roleLabel(role) {
    return ROLE_LABELS[role] || 'Miembro';
  }

  function teamName(teamId) {
    return state.teams.find(team => team.local_id === teamId)?.name || '';
  }

  function playerName(player) {
    return [player.name, player.surname].filter(Boolean).join(' ') || player.nickname || 'Jugadora';
  }

  function attendanceKey(sessionId, playerKey) {
    return `${sessionId}|${playerKey}`;
  }

  function getRoster(session) {
    const roster = state.players.filter(player => player.team_local_id === session.team_id);
    return (roster.length ? roster : state.players).slice().sort((a, b) => (Number(a.num) || 0) - (Number(b.num) || 0));
  }

  function getSessionExercises(sessionId) {
    return state.exercises
      .filter(exercise => exercise.session_local_id === sessionId)
      .sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0));
  }

  function getSessionReport(session) {
    const report = { present: 0, absent: 0, doubt: 0, injured: 0 };
    for (const player of getRoster(session)) {
      const status = state.attendanceMap[attendanceKey(session.local_id, player.player_key)];
      if (status === 'presente') report.present += 1;
      else if (status === 'ausente') report.absent += 1;
      else if (status === 'duda') report.doubt += 1;
      else if (status === 'lesionada') report.injured += 1;
    }
    return report;
  }

  function attendanceDirty(session) {
    let changed = 0;
    for (const player of getRoster(session)) {
      const key = attendanceKey(session.local_id, player.player_key);
      if (state.attendanceMap[key] !== state.attendanceBaseline[key]) changed += 1;
    }
    return changed;
  }

  function canEditAttendance() {
    return STAFF_ROLES.includes(state.role);
  }

  function showToast(message, error = false) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.toggle('is-error', Boolean(error));
    toastEl.classList.add('is-visible');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => toastEl.classList.remove('is-visible'), 3200);
  }

  function rebuildAttendance(rows) {
    const map = {};
    for (const row of rows || []) {
      if (row?.session_local_id && row?.player_key && row?.status) {
        map[attendanceKey(row.session_local_id, row.player_key)] = row.status;
      }
    }
    state.attendanceMap = map;
    state.attendanceBaseline = { ...map };
  }

  function applyOrgData(data) {
    state.teams = Array.isArray(data.teams) ? data.teams : [];
    state.players = Array.isArray(data.players) ? data.players : [];
    state.sessions = Array.isArray(data.sessions) ? data.sessions : [];
    state.exercises = Array.isArray(data.exercises) ? data.exercises : [];
    rebuildAttendance(data.attendance);
    state.lastSync = Number(data.savedAt) || Date.now();
  }

  function readDataCache(orgId) {
    if (!orgId) return null;
    try {
      const raw = safeGet(`${DATA_CACHE}${orgId}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function writeDataCache(orgId) {
    if (!orgId) return;
    try {
      safeSet(`${DATA_CACHE}${orgId}`, JSON.stringify({
        savedAt: Date.now(),
        teams: state.teams,
        players: state.players,
        sessions: state.sessions,
        exercises: state.exercises,
        attendance: Object.entries(state.attendanceMap).map(([key, status]) => {
          const separator = key.indexOf('|');
          return { session_local_id: key.slice(0, separator), player_key: key.slice(separator + 1), status };
        }).filter(row => row.session_local_id && row.player_key)
      }));
    } catch (_) { /* caché local no disponible */ }
  }

  function writeAccountCache() {
    safeSet(ACCOUNT_CACHE, JSON.stringify({
      userId: state.user?.id || '',
      profile: state.profile,
      orgs: state.orgs,
      orgId: state.orgId,
      role: state.role
    }));
  }

  function readAccountCache() {
    try {
      const raw = safeGet(ACCOUNT_CACHE);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  async function fetchAllRows(table, select, apply, order) {
    const rows = [];
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      let query = client.from(table).select(select).range(from, from + pageSize - 1);
      if (apply) query = apply(query);
      if (order) query = order(query);
      const { data, error } = await query;
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }
    return rows;
  }

  async function flushPendingAttendance(orgId = state.orgId) {
    if (!client || !orgId || state.demo) return false;
    const queue = readPendingQueue();
    const sessions = queue[orgId];
    if (!sessions || !Object.keys(sessions).length) return true;
    const upserts = [];
    const deletes = [];
    for (const [sessionLocalId, entry] of Object.entries(sessions)) {
      const base = entry?.base || {};
      const desired = entry?.desired || {};
      const keys = new Set([...Object.keys(base), ...Object.keys(desired)]);
      for (const playerKey of keys) {
        const before = base[playerKey] || null;
        const after = desired[playerKey] || null;
        if (before === after) continue;
        if (after) upserts.push({ sessionLocalId, playerKey, status: after });
        else deletes.push({ sessionLocalId, playerKey });
      }
    }
    if (upserts.length || deletes.length) {
      const { error } = await client.rpc('apply_session_changes', {
        target_org: orgId,
        session_upserts: [],
        exercise_upserts: [],
        attendance_upserts: upserts,
        session_deletes: [],
        exercise_deletes: [],
        attendance_deletes: deletes
      });
      if (error) throw error;
    }
    delete queue[orgId];
    writePendingQueue(queue);
    return true;
  }

  async function loadOrgData(orgId) {
    if (!client) throw new Error('No se pudo conectar con la cuenta.');
    state.loading = true;
    state.error = '';
    state.ready = true;
    render();
    try {
      const [teams, players, sessions, exercises, attendance] = await Promise.all([
        fetchAllRows('teams', '*', query => query.eq('organization_id', orgId), query => query.order('name', { ascending: true })),
        fetchAllRows('players', '*', query => query.eq('organization_id', orgId), query => query.order('num', { ascending: true })),
        fetchAllRows('sessions', '*', query => query.eq('organization_id', orgId), query => query.order('session_date', { ascending: true })),
        fetchAllRows('session_exercises', '*', query => query.eq('organization_id', orgId), query => query.order('position', { ascending: true })),
        fetchAllRows('session_attendance', '*', query => query.eq('organization_id', orgId))
      ]);
      applyOrgData({ teams, players, sessions, exercises, attendance });
      const pendingBefore = pendingSessionCount(orgId);
      if (pendingBefore) {
        applyPendingOverlay(orgId);
        try {
          await flushPendingAttendance(orgId);
          state.attendanceBaseline = { ...state.attendanceMap };
          showToast('Asistencia pendiente sincronizada.');
        } catch (error) {
          showToast('No se pudo sincronizar la asistencia pendiente: ' + (error?.message || 'inténtalo de nuevo'), true);
        }
      }
      state.offline = false;
      state.loading = false;
      writeDataCache(orgId);
      render();
    } catch (error) {
      const cached = readDataCache(orgId);
      if (cached) {
        applyOrgData(cached);
        state.offline = true;
        state.loading = false;
        state.error = '';
        render();
        showToast('Sin conexión. Mostrando los últimos datos guardados.');
        return;
      }
      state.loading = false;
      state.error = error?.message || 'No se pudieron cargar los datos del club.';
      render();
    }
  }

  async function loadAccount() {
    state.loading = true;
    state.error = '';
    state.ready = true;
    state.demo = false;
    safeRemove(STORAGE_DEMO);
    render();
    try {
      if (!auth || !state.user) throw new Error('No hay sesión.');
      const cachedAccount = readAccountCache();
      if (navigator.onLine === false && cachedAccount && cachedAccount.userId === state.user.id && cachedAccount.orgs?.length) {
        state.profile = cachedAccount.profile;
        state.orgs = cachedAccount.orgs;
        state.orgId = cachedAccount.orgId || cachedAccount.orgs[0].id;
        state.role = cachedAccount.role || cachedAccount.orgs[0].role || 'viewer';
        const cachedData = readDataCache(state.orgId);
        if (cachedData) {
          applyOrgData(cachedData);
          state.offline = true;
          state.loading = false;
          render();
          showToast('Sin conexión. Usando los últimos datos guardados.');
          return;
        }
      }
      const [{ data: profile, error: profileError }, { data: memberships, error: membershipError }] = await Promise.all([
        client.from('profiles').select('id,email,full_name,club_name').eq('id', state.user.id).maybeSingle(),
        client.from('memberships').select('role,organizations(id,name)').eq('user_id', state.user.id)
      ]);
      if (profileError) throw profileError;
      if (membershipError) throw membershipError;
      const orgs = (memberships || []).flatMap(row => {
        const organization = Array.isArray(row.organizations) ? row.organizations[0] : row.organizations;
        if (!organization?.id) return [];
        return [{ id: organization.id, name: organization.name || 'Mi club', role: row.role || 'viewer' }];
      });
      state.profile = profile || { full_name: state.user.user_metadata?.full_name || '', email: state.user.email || '', club_name: '' };
      state.orgs = orgs;
      const savedOrg = safeGet(STORAGE_ORG) || '';
      const selected = orgs.find(org => org.id === savedOrg) || orgs[0] || null;
      state.orgId = selected?.id || '';
      state.role = selected?.role || '';
      if (state.orgId) safeSet(STORAGE_ORG, state.orgId);
      writeAccountCache();
      if (!selected) {
        state.loading = false;
        render();
        return;
      }
      await loadOrgData(selected.id);
    } catch (error) {
      const cachedAccount = readAccountCache();
      if (cachedAccount && cachedAccount.userId === state.user?.id && cachedAccount.orgs?.length) {
        state.profile = cachedAccount.profile;
        state.orgs = cachedAccount.orgs;
        state.orgId = cachedAccount.orgId || cachedAccount.orgs[0].id;
        state.role = cachedAccount.role || cachedAccount.orgs[0].role || 'viewer';
        const cachedData = readDataCache(state.orgId);
        if (cachedData) {
          applyOrgData(cachedData);
          state.offline = true;
          state.loading = false;
          render();
          showToast('Sin conexión. Usando los datos guardados del club.');
          return;
        }
      }
      state.loading = false;
      state.error = error?.message || 'No se pudo cargar la cuenta.';
      render();
    }
  }

  async function signIn(email, password) {
    if (!auth) {
      state.authError = 'La conexión con la cuenta no está disponible en este momento.';
      return;
    }
    state.authBusy = true;
    state.authError = '';
    render();
    try {
      const { data, error } = await auth.signInWithPassword({ email, password });
      if (error) throw error;
      state.session = data.session;
      state.user = data.session?.user || null;
      state.authBusy = false;
      state.authMode = 'welcome';
      await loadAccount();
    } catch (error) {
      state.authBusy = false;
      state.authError = authErrorMessage(error?.message || error);
      render();
    }
  }

  function authErrorMessage(message) {
    const text = String(message || '');
    if (/Invalid login credentials/i.test(text)) return 'Email o contraseña incorrectos.';
    if (/Email not confirmed/i.test(text)) return 'Confirma tu email antes de iniciar sesión.';
    if (/rate limit|too many|over_email_send_rate_limit/i.test(text)) return 'Demasiados intentos. Espera unos minutos y vuelve a probar.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(text)) return 'No se pudo conectar. Comprueba tu conexión.';
    return text || 'No se pudo iniciar sesión.';
  }

  async function signOut() {
    if (auth) {
      try { await auth.signOut(); } catch (_) { /* salir en local igualmente */ }
    }
    state.session = null;
    state.user = null;
    state.profile = null;
    state.orgs = [];
    state.orgId = '';
    state.role = '';
    state.teams = [];
    state.players = [];
    state.sessions = [];
    state.exercises = [];
    state.attendance = [];
    state.attendanceMap = {};
    state.attendanceBaseline = {};
    state.demo = false;
    state.authMode = 'welcome';
    state.authError = '';
    state.error = '';
    state.loading = false;
    state.ready = true;
    state.selectedSessionId = '';
    state.sessionQuery = '';
    state.view = 'today';
    clearCachedClubData();
    safeRemove(STORAGE_DEMO);
    render();
  }

  function enterDemo() {
    const demo = buildDemoData();
    state.demo = true;
    state.session = null;
    state.user = null;
    state.profile = { full_name: 'Saúl', email: 'demo@huddle7.app', club_name: 'Club Huddle7' };
    state.orgs = [{ id: 'demo', name: 'Club Huddle7 Demo', role: 'coach' }];
    state.orgId = 'demo';
    state.role = 'coach';
    state.teams = demo.teams;
    state.players = demo.players;
    state.sessions = demo.sessions;
    state.exercises = demo.exercises;
    state.attendance = demo.attendance;
    rebuildAttendance(demo.attendance);
    state.offline = false;
    state.loading = false;
    state.error = '';
    state.ready = true;
    state.view = 'today';
    state.selectedSessionId = '';
    state.sessionQuery = '';
    state.lastSync = Date.now();
    safeSet(STORAGE_DEMO, '1');
    render();
  }

  function exitDemo() {
    state.demo = false;
    state.profile = null;
    state.orgs = [];
    state.orgId = '';
    state.role = '';
    state.teams = [];
    state.players = [];
    state.sessions = [];
    state.exercises = [];
    state.attendance = [];
    state.attendanceMap = {};
    state.attendanceBaseline = {};
    state.view = 'today';
    state.selectedSessionId = '';
    state.error = '';
    state.ready = true;
    state.loading = false;
    state.authMode = 'welcome';
    safeRemove(STORAGE_DEMO);
    render();
  }

  async function refreshData() {
    if (state.demo) {
      showToast('La demo se reinicia desde la cuenta.');
      return;
    }
    if (!state.session || !state.orgId) {
      await loadAccount();
      return;
    }
    await loadOrgData(state.orgId);
  }

  function toggleAttendance(playerKey, status) {
    if (!canEditAttendance() || !state.selectedSessionId) return;
    const key = attendanceKey(state.selectedSessionId, playerKey);
    if (state.attendanceMap[key] === status) delete state.attendanceMap[key];
    else state.attendanceMap[key] = status;
    render();
  }

  function queueOfflineAttendance(session, roster) {
    const queue = readPendingQueue();
    const sessions = queue[state.orgId] || {};
    const desired = {};
    for (const player of roster) {
      desired[player.player_key] = state.attendanceMap[attendanceKey(session.local_id, player.player_key)] || null;
    }
    const existing = sessions[session.local_id];
    const base = existing?.base ? { ...existing.base } : {};
    if (!existing) {
      for (const player of roster) {
        base[player.player_key] = state.attendanceBaseline[attendanceKey(session.local_id, player.player_key)] || null;
      }
    }
    const keys = new Set([...Object.keys(base), ...Object.keys(desired)]);
    let changed = false;
    for (const playerKey of keys) {
      if ((base[playerKey] || null) !== (desired[playerKey] || null)) {
        changed = true;
        break;
      }
    }
    if (changed) sessions[session.local_id] = { base, desired, savedAt: Date.now() };
    else delete sessions[session.local_id];
    if (Object.keys(sessions).length) queue[state.orgId] = sessions;
    else delete queue[state.orgId];
    writePendingQueue(queue);
    state.attendanceBaseline = { ...state.attendanceMap };
    state.saving = false;
    writeDataCache(state.orgId);
    render();
    showToast(changed ? 'Asistencia guardada en este dispositivo. Se sincronizará al recuperar conexión.' : 'No hay cambios pendientes.');
  }

  function bulkAttendance(mode) {
    if (!canEditAttendance() || !state.selectedSessionId) return;
    const session = state.sessions.find(item => item.local_id === state.selectedSessionId);
    if (!session) return;
    for (const player of getRoster(session)) {
      const key = attendanceKey(session.local_id, player.player_key);
      if (mode === 'present') state.attendanceMap[key] = 'presente';
      else delete state.attendanceMap[key];
    }
    render();
  }

  async function saveAttendance(session) {
    if (!session || state.saving || !canEditAttendance()) return;
    const roster = getRoster(session);
    const upserts = [];
    const deletes = [];
    for (const player of roster) {
      const key = attendanceKey(session.local_id, player.player_key);
      const before = state.attendanceBaseline[key];
      const after = state.attendanceMap[key];
      if (before === after) continue;
      if (after) upserts.push({ sessionLocalId: session.local_id, playerKey: player.player_key, status: after });
      else deletes.push({ sessionLocalId: session.local_id, playerKey: player.player_key });
    }
    if (!upserts.length && !deletes.length) return;
    if (!state.demo && (state.offline || navigator.onLine === false)) {
      queueOfflineAttendance(session, roster);
      return;
    }
    state.saving = true;
    render();
    try {
      if (!state.demo) {
        const { error } = await client.rpc('apply_session_changes', {
          target_org: state.orgId,
          session_upserts: [],
          exercise_upserts: [],
          attendance_upserts: upserts,
          session_deletes: [],
          exercise_deletes: [],
          attendance_deletes: deletes
        });
        if (error) throw error;
      }
      if (!state.demo) clearPendingSession(state.orgId, session.local_id);
      state.attendanceBaseline = { ...state.attendanceMap };
      state.saving = false;
      showToast('Asistencia guardada.');
      render();
    } catch (error) {
      state.saving = false;
      if (!state.demo && navigator.onLine === false) {
        queueOfflineAttendance(session, roster);
        return;
      }
      render();
      showToast(error?.message || 'No se pudo guardar la asistencia.', true);
    }
  }

  function sessionsForRange(range, teamFilter) {
    const today = todayIso();
    const filtered = state.sessions
      .filter(session => !teamFilter || session.team_id === teamFilter)
      .filter(session => Boolean(session.session_date))
      .slice()
      .sort((a, b) => String(a.session_date).localeCompare(String(b.session_date)) || String(a.start_time || '').localeCompare(String(b.start_time || '')));
    const upcoming = filtered.filter(session => session.session_date >= today);
    const past = filtered.filter(session => session.session_date < today).reverse();
    if (range === 'past') return past;
    if (range === 'all') return [...upcoming, ...past];
    return upcoming;
  }

  function openSession(sessionId, tab = 'plan') {
    const session = state.sessions.find(item => item.local_id === sessionId);
    if (!session) return;
    state.selectedSessionId = sessionId;
    state.detailTab = tab === 'attendance' ? 'attendance' : 'plan';
    state.view = 'sessions';
    render();
    window.scrollTo(0, 0);
  }

  function closeSession() {
    state.selectedSessionId = '';
    state.view = 'sessions';
    render();
    window.scrollTo(0, 0);
  }

  function navigate(view) {
    state.view = ['today', 'sessions', 'team', 'account'].includes(view) ? view : 'today';
    state.selectedSessionId = '';
    render();
    window.scrollTo(0, 0);
  }

  function setOrg(orgId) {
    const selected = state.orgs.find(org => org.id === orgId);
    if (!selected) return;
    state.orgId = selected.id;
    state.role = selected.role;
    safeSet(STORAGE_ORG, selected.id);
    writeAccountCache();
    void loadOrgData(selected.id);
  }

  function buildDemoData() {
    const today = todayIso();
    const teams = [
      { organization_id: 'demo', local_id: 't_cadete', name: 'Cadete A', category: 'Cadete', gender: 'Femenino' },
      { organization_id: 'demo', local_id: 't_juvenil', name: 'Juvenil', category: 'Juvenil', gender: 'Femenino' }
    ];
    const players = [
      { organization_id: 'demo', team_local_id: 't_cadete', player_key: 'p1', num: 1, name: 'Lucía', surname: 'Martín', availability: 'disponible' },
      { organization_id: 'demo', team_local_id: 't_cadete', player_key: 'p2', num: 4, name: 'Marta', surname: 'Sanz', availability: 'disponible' },
      { organization_id: 'demo', team_local_id: 't_cadete', player_key: 'p3', num: 7, name: 'Clara', surname: 'Ruiz', availability: 'duda' },
      { organization_id: 'demo', team_local_id: 't_cadete', player_key: 'p4', num: 9, name: 'Inés', surname: 'López', availability: 'disponible' },
      { organization_id: 'demo', team_local_id: 't_cadete', player_key: 'p5', num: 11, name: 'Aitana', surname: 'García', availability: 'disponible' },
      { organization_id: 'demo', team_local_id: 't_cadete', player_key: 'p6', num: 13, name: 'Nerea', surname: 'Santos', availability: 'duda' },
      { organization_id: 'demo', team_local_id: 't_cadete', player_key: 'p7', num: 17, name: 'Paula', surname: 'Vega', availability: 'disponible' },
      { organization_id: 'demo', team_local_id: 't_cadete', player_key: 'p8', num: 23, name: 'Sofía', surname: 'Molina', availability: 'lesionada' },
      { organization_id: 'demo', team_local_id: 't_juvenil', player_key: 'j1', num: 3, name: 'Alba', surname: 'Torres', availability: 'disponible' },
      { organization_id: 'demo', team_local_id: 't_juvenil', player_key: 'j2', num: 8, name: 'Celia', surname: 'Navarro', availability: 'disponible' }
    ];
    const sessions = [
      {
        organization_id: 'demo', local_id: 'demo_today', team_id: 't_cadete', title: 'Salida de balón · 6x6',
        session_date: today, start_time: '18:30', end_time: '20:00', type: 'entrenamiento',
        location: 'Pabellón Municipal', summary: 'Construir la primera ventaja desde la portería y fijar la atención en la continuidad.',
        objectives: 'Salida limpia por el centro, apoyo del pivote y lectura de la defensa adelantada.',
        corrections: 'Cuidar el espacio entre central y lateral. Después de pase, movimiento inmediato.',
        hidden_sections: [], section_titles: { summary: 'Resumen', objectives: 'Objetivos', corrections: 'Correcciones', exercises: 'Parte principal' }
      },
      {
        organization_id: 'demo', local_id: 'demo_tomorrow', team_id: 't_cadete', title: 'Defensa 6-0 · Ajustes',
        session_date: addDays(today, 1), start_time: '18:30', end_time: '20:00', type: 'entrenamiento',
        location: 'Pabellón Municipal', summary: 'Trabajo de bloque defensivo y ayudas desde el lado débil.',
        objectives: 'Mantener la línea de 6, cerrar el centro y reconstruir después de ayuda.',
        corrections: 'No salir al extremo sin cobertura. Atención al pivote cuando sale el centro.',
        hidden_sections: [], section_titles: {}
      },
      {
        organization_id: 'demo', local_id: 'demo_match', team_id: 't_cadete', title: 'Amistoso · Cleba',
        session_date: addDays(today, 3), start_time: '17:00', end_time: '18:30', type: 'partido',
        location: 'Casa', summary: 'Partido de preparación.', objectives: 'Aplicar la defensa 6-0 y la salida de balón trabajadas.',
        corrections: '', hidden_sections: [], section_titles: {}
      },
      {
        organization_id: 'demo', local_id: 'demo_past', team_id: 't_cadete', title: 'Activación y movilidad',
        session_date: addDays(today, -2), start_time: '18:30', end_time: '19:30', type: 'entrenamiento',
        location: 'Pabellón Municipal', summary: 'Sesión corta de vuelta a la carga.', objectives: 'Activar y recuperar sensaciones.',
        corrections: '', hidden_sections: [], section_titles: {}
      },
      {
        organization_id: 'demo', local_id: 'demo_juvenil', team_id: 't_juvenil', title: 'Transición defensa-ataque',
        session_date: addDays(today, 2), start_time: '17:30', end_time: '19:00', type: 'entrenamiento',
        location: 'Pista 2', summary: 'Circuito de transición con salida rápida.', objectives: 'Recuperar y atacar en el menor tiempo posible.',
        corrections: 'Primer pase tras recuperación. Ocupar carriles exteriores.', hidden_sections: [], section_titles: {}
      }
    ];
    const exercises = [
      { organization_id: 'demo', session_local_id: 'demo_today', local_id: 'de1', position: 1, name: 'Calentamiento de portería y desplazamientos', duration_min: 15, explanation: 'Movimiento de portera y primeras recepciones.', variants: 'Con balón medicinal suave.', notes: 'Trabajar ambos perfiles.' },
      { organization_id: 'demo', session_local_id: 'demo_today', local_id: 'de2', position: 2, name: 'Salida de balón 6x6', duration_min: 25, explanation: 'Juego de posición con regla de pase al pivote antes de finalizar.', variants: 'Defensa semiflotante.', notes: 'Corregir apoyo del lateral.', attachment_name: 'Pizarra 6x6', attachment_type: 'image/svg+xml', attachment_data: './assets/ejercicio.svg' },
      { organization_id: 'demo', session_local_id: 'demo_today', local_id: 'de3', position: 3, name: 'Continuidad 3x3', duration_min: 20, explanation: 'Situación reducida para trabajar la segunda ventaja.', variants: 'Dos toques libres.', notes: 'Cambiar de lado sin bote.' },
      { organization_id: 'demo', session_local_id: 'demo_today', local_id: 'de4', position: 4, name: 'Finalización con pivote', duration_min: 15, explanation: 'Finalizaciones desde 6 metros y fijación del pivote.', variants: 'Paso a lateral.', notes: 'Ritmo y lectura.' },
      { organization_id: 'demo', session_local_id: 'demo_tomorrow', local_id: 'de5', position: 1, name: 'Bloque defensivo 6-0', duration_min: 20, explanation: 'Ajustes de línea y cierre del centro.', variants: 'Atacante con balón en central.', notes: 'Ayuda y reconstrucción.' },
      { organization_id: 'demo', session_local_id: 'demo_tomorrow', local_id: 'de6', position: 2, name: 'Contacto y ayudas', duration_min: 20, explanation: 'Trabajo de contacto desde el lado débil.', variants: 'Pasar a 5-1.', notes: 'Comunicación.' },
      { organization_id: 'demo', session_local_id: 'demo_tomorrow', local_id: 'de7', position: 3, name: 'Partido reducido', duration_min: 30, explanation: 'Aplicación de los conceptos en 4x4.', variants: '', notes: 'Premiar la defensa compacta.' },
      { organization_id: 'demo', session_local_id: 'demo_match', local_id: 'de8', position: 1, name: 'Calentamiento', duration_min: 15, explanation: 'Activación y tiro.', variants: '', notes: '' }
    ];
    const attendance = [
      { organization_id: 'demo', session_local_id: 'demo_today', player_key: 'p1', status: 'presente' },
      { organization_id: 'demo', session_local_id: 'demo_today', player_key: 'p2', status: 'presente' },
      { organization_id: 'demo', session_local_id: 'demo_today', player_key: 'p3', status: 'duda' },
      { organization_id: 'demo', session_local_id: 'demo_today', player_key: 'p4', status: 'presente' },
      { organization_id: 'demo', session_local_id: 'demo_today', player_key: 'p5', status: 'ausente' },
      { organization_id: 'demo', session_local_id: 'demo_today', player_key: 'p8', status: 'lesionada' }
    ];
    return { teams, players, sessions, exercises, attendance };
  }

  function brandMark() {
    return '<span class="campo-brand-mark">H7</span>';
  }

  function renderBoot() {
    return `<div class="campo-boot"><img class="campo-boot-mark" src="./icons/icon-192.png" alt="" /><p class="campo-boot-note">Cargando Huddle7 Campo…</p></div>`;
  }

  function renderWelcome() {
    const authForm = state.authMode === 'signin';
    if (authForm) {
      return `<div class="welcome signin-view">
        <div class="signin-top">
          <span class="campo-brand">${brandMark()}<span class="campo-brand-word"><strong>Huddle7</strong><small>Campo</small></span></span>
          <button class="signin-back" type="button" data-action="show-welcome">Volver</button>
        </div>
        <main class="signin-main">
          <p class="welcome-kicker">Acceso del club</p>
          <h1>Entra en tu <span>campo.</span></h1>
          <p class="welcome-copy">Usa tu cuenta de Huddle7. La asistencia que marques se sincroniza con el equipo.</p>
          <form class="auth-form" data-form="signin" novalidate>
            <label class="field">Email<input name="email" type="email" autocomplete="email" inputmode="email" placeholder="entrenador@club.com" required /></label>
            <label class="field">Contraseña<input name="password" type="password" autocomplete="current-password" placeholder="Tu contraseña" required /></label>
            ${state.authError ? `<p class="form-error" role="alert">${esc(state.authError)}</p>` : ''}
            <button class="cta" type="submit" ${state.authBusy ? 'disabled' : ''}>${state.authBusy ? 'Entrando…' : 'Entrar en Campo'}</button>
          </form>
          <p class="auth-switch">¿Todavía no tienes cuenta? <a href="../entrar.html?modo=crear#cuenta-web">Crear cuenta</a></p>
          <p class="auth-note">Si no recuerdas la contraseña, puedes recuperarla desde la <a class="text-link" href="../entrar.html">página de cuenta</a>.</p>
          <p class="auth-note">Huddle7 Campo usa Supabase Auth y solo guarda en este dispositivo la sesión y los últimos datos del club.</p>
        </main>
        <footer class="welcome-footer"><a href="../privacidad.html">Privacidad</a><a href="../terminos.html">Términos</a><a href="../entrar.html">Mi cuenta</a></footer>
      </div>`;
    }
    return `<div class="welcome">
      <div class="welcome-top">
        <span class="campo-brand">${brandMark()}<span class="campo-brand-word"><strong>Huddle7</strong><small>Campo</small></span></span>
        <span class="welcome-edition">Móvil de campo</span>
      </div>
      <main class="welcome-main">
        <p class="welcome-kicker">Huddle7 · para la pista</p>
        <h1>El plan sale del despacho.<br><span>Se juega en la pista.</span></h1>
        <p class="welcome-copy">Consulta la sesión, repasa cada ejercicio y pasa lista desde el móvil. Lo que preparas en Huddle7 te acompaña hasta el entrenamiento.</p>
        <div class="welcome-actions">
          <button class="cta" type="button" data-action="show-signin" ${auth ? '' : 'disabled'}>Entrar con mi cuenta</button>
          <button class="ghost" type="button" data-action="demo">Ver demo sin cuenta</button>
        </div>
        <div class="welcome-proof">
          <div><strong>Plan</strong><span>Objetivos y ejercicios</span></div>
          <div><strong>Lista</strong><span>Asistencia en un toque</span></div>
          <div><strong>Club</strong><span>Datos compartidos</span></div>
        </div>
      </main>
      <footer class="welcome-footer"><a href="../privacidad.html">Privacidad</a><a href="../terminos.html">Términos</a><a href="../entrar.html">Mi cuenta</a><a href="../">Huddle7</a></footer>
    </div>`;
  }

  function topbar() {
    const org = state.orgs.find(item => item.id === state.orgId);
    const context = state.demo ? 'Modo demo' : (org ? roleLabel(state.role) : 'Sin club');
    return `<header class="campo-topbar">
      <button class="campo-brand" type="button" data-action="nav" data-view="today" aria-label="Inicio de Huddle7 Campo">
        ${brandMark()}<span class="campo-brand-word"><strong>Huddle7</strong><small>Campo</small></span>
      </button>
      <button class="topbar-context" type="button" data-action="nav" data-view="account" aria-label="Abrir cuenta y club">
        <small>${esc(context)}</small><strong>${esc(org?.name || 'Huddle7 Campo')}</strong>
      </button>
      <div class="topbar-actions">
        ${state.offline && !state.demo ? '<span class="offline-chip">Sin red</span>' : ''}
        <button class="icon-btn" type="button" data-action="refresh" aria-label="Actualizar datos" ${state.loading ? 'disabled' : ''}>${ICONS.refresh}</button>
        <button class="avatar" type="button" data-action="nav" data-view="account" aria-label="Cuenta">${esc(initials(state.profile?.full_name || state.profile?.email || 'H7'))}</button>
      </div>
    </header>`;
  }

  function nav() {
    const items = [
      ['today', 'Hoy', ICONS.today],
      ['sessions', 'Sesiones', ICONS.sessions],
      ['team', 'Equipo', ICONS.team],
      ['account', 'Cuenta', ICONS.account]
    ];
    return `<nav class="campo-nav" aria-label="Navegación principal"><div class="campo-nav-inner">${items.map(([view, label, icon]) => `<button class="nav-item ${state.view === view && !state.selectedSessionId ? 'is-active' : ''}" type="button" data-action="nav" data-view="${view}" aria-current="${state.view === view && !state.selectedSessionId ? 'page' : 'false'}">${icon}<span>${label}</span></button>`).join('')}</div></nav>`;
  }

  function weekStrip() {
    const today = todayIso();
    const date = parseIso(today);
    return `<div class="week-strip" aria-label="Próximos siete días">${Array.from({ length: 7 }, (_, index) => {
      const iso = addDays(today, index);
      const parts = dateParts(iso);
      const hasSession = state.sessions.some(session => session.session_date === iso);
      return `<div class="week-day ${iso === today ? 'is-today' : ''} ${hasSession ? 'has-session' : ''}"><small>${esc(parts.weekday)}</small><b>${esc(parts.day)}</b><i></i></div>`;
    }).join('')}</div>`;
  }

  function upcomingForHome() {
    const today = todayIso();
    return state.sessions
      .filter(session => session.session_date >= today)
      .slice()
      .sort((a, b) => String(a.session_date).localeCompare(String(b.session_date)) || String(a.start_time || '').localeCompare(String(b.start_time || '')));
  }

  function nextCard() {
    const today = todayIso();
    const upcoming = upcomingForHome();
    if (!upcoming.length) {
      return '<div class="empty-panel"><strong>Sin entrenamientos próximos.</strong>Cuando planifiques una sesión, aparecerá aquí.</div>';
    }
    const next = upcoming[0];
    const parts = dateParts(next.session_date);
    const team = teamName(next.team_id);
    const exerciseCount = getSessionExercises(next.local_id).length;
    return `<button class="next-card" type="button" data-action="open-session" data-id="${esc(next.local_id)}">
      <div class="next-top"><span class="eyebrow">Próximo entrenamiento</span><span class="next-type">${esc(next.location || 'Campo')}</span></div>
      <div class="next-main">
        <span class="next-date"><b>${esc(parts.day)}</b><small>${esc(parts.month)}</small></span>
        <span class="next-copy"><strong>${esc(next.title || 'Entrenamiento')}</strong><span>${esc(parts.weekday)} · ${esc(next.start_time || '—')}${next.end_time ? `–${esc(next.end_time)}` : ''}${team ? ` · ${esc(team)}` : ''}</span></span>
      </div>
      <div class="next-foot"><span>${exerciseCount} ${exerciseCount === 1 ? 'ejercicio' : 'ejercicios'}${next.session_date === today ? ' · Hoy' : ''}</span><span class="next-arrow">Ver plan</span></div>
    </button>`;
  }

  function nextAttendanceAction() {
    if (!canEditAttendance()) return '';
    const next = upcomingForHome()[0];
    if (!next) return '';
    const roster = getRoster(next);
    if (!roster.length) return '';
    const parts = dateParts(next.session_date);
    return `<button class="next-quick" type="button" data-action="open-session" data-id="${esc(next.local_id)}" data-tab="attendance">
      <span><b>Pasar lista</b><small>${esc(parts.weekday)} · ${esc(next.start_time || '—')}${next.end_time ? `–${esc(next.end_time)}` : ''} · ${roster.length} ${roster.length === 1 ? 'jugadora' : 'jugadoras'}</small></span>
      <span class="next-quick-arrow">Abrir</span>
    </button>`;
  }

  function sessionCard(session, hidden = false) {
    const parts = dateParts(session.session_date);
    const team = teamName(session.team_id);
    return `<button class="session-card" type="button" data-action="open-session" data-id="${esc(session.local_id)}" ${hidden ? 'hidden' : ''}>
      <span class="session-date"><b>${esc(parts.day)}</b><small>${esc(parts.month)}</small></span>
      <span class="session-card-main"><span class="session-type type-${esc(session.type || 'entrenamiento')}">${esc(sessionTypeLabel(session.type))}</span><strong>${esc(session.title || 'Sesión sin título')}</strong><small>${esc(formatShortDate(session.session_date))} · ${esc(session.start_time || '—')}${team ? ` · ${esc(team)}` : ''}</small></span>
      <span class="session-chevron" aria-hidden="true"></span>
    </button>`;
  }

  function viewToday() {
    const today = todayIso();
    const todaySessions = sessionsForRange('all', state.teamFilter).filter(session => session.session_date === today);
    const upcoming = sessionsForRange('upcoming', state.teamFilter);
    const rest = upcoming.filter(session => session.session_date !== today).slice(0, 4);
    const totalPlayers = state.players.length;
    return `<section class="view">
      <div class="page-head">
        <div><p class="eyebrow">${esc(dateParts(today).long)}</p><h1 class="page-title">Hoy, <span>${esc(dateParts(today).weekdayLong)}.</span></h1><p class="page-subtitle">${state.sessions.length} sesiones en el club · ${totalPlayers} jugadoras</p></div>
        <div class="head-actions"></div>
      </div>
      ${weekStrip()}
      <div class="next-wrap">${nextCard()}${nextAttendanceAction()}</div>
      <section class="section">
        <div class="section-head"><h2>Hoy</h2><span>${todaySessions.length} ${todaySessions.length === 1 ? 'sesión' : 'sesiones'}</span></div>
        <div class="session-stack">${todaySessions.length ? todaySessions.map(session => sessionCard(session)).join('') : '<div class="empty-panel">Hoy no hay sesiones planificadas.</div>'}</div>
      </section>
      ${rest.length ? `<section class="section"><div class="section-head"><h2>Lo que viene</h2><span>${rest.length} próximas</span></div><div class="session-stack">${rest.map(session => sessionCard(session)).join('')}</div></section>` : ''}
    </section>`;
  }

  function viewSessions() {
    const query = normalizeText(state.sessionQuery);
    const matchesQuery = session => !query || normalizeText([session.title, session.session_type, teamName(session.team_id), session.location, session.session_date].join(' ')).includes(query);
    const all = sessionsForRange(state.range, state.teamFilter);
    const visible = all.filter(matchesQuery);
    const ranges = [['upcoming', 'Próximas'], ['past', 'Pasadas'], ['all', 'Todas']];
    return `<section class="view">
      <div class="page-head"><div><p class="eyebrow">Planificación</p><h1 class="page-title">Sesiones <span>del club.</span></h1><p class="page-subtitle">${state.sessions.length} ${state.sessions.length === 1 ? 'sesión' : 'sesiones'} en total</p></div><div class="head-actions"></div></div>
      <input class="session-search" type="search" placeholder="Buscar sesión, equipo o lugar" aria-label="Buscar sesiones" value="${esc(state.sessionQuery)}" data-input="session-query" autocomplete="off" />
      <div class="segmented" role="group" aria-label="Rango de sesiones">${ranges.map(([value, label]) => `<button class="${state.range === value ? 'is-active' : ''}" type="button" aria-pressed="${state.range === value}" data-action="range" data-range="${value}">${label}</button>`).join('')}</div>
      ${state.teams.length ? `<div class="select-row"><label>Equipo<select data-change="team-filter"><option value="">Todos los equipos</option>${state.teams.map(team => `<option value="${esc(team.local_id)}" ${state.teamFilter === team.local_id ? 'selected' : ''}>${esc(team.name)}</option>`).join('')}</select></label></div>` : ''}
      ${all.length ? `<div class="session-stack">${all.map(session => sessionCard(session, !matchesQuery(session))).join('')}</div>` : `<div class="empty-panel"><strong>${query ? 'No hay sesiones que coincidan.' : 'No hay sesiones en este rango.'}</strong>${query ? 'Prueba con otras palabras o cambia el filtro.' : 'Prueba con otro filtro o vuelve a Próximas.'}</div>`}
      <div class="empty-panel" data-session-search-empty ${all.length && visible.length === 0 ? '' : 'hidden'}><strong>No hay sesiones que coincidan.</strong>Prueba con otras palabras o cambia el filtro.</div>
    </section>`;
  }

  function exerciseImage(exercise) {
    const type = String(exercise.attachment_type || '');
    const data = String(exercise.attachment_data || '');
    if (!data) return '';
    if (type.startsWith('image/')) {
      return `<img class="exercise-image" src="${esc(data)}" alt="${esc(exercise.attachment_name || 'Material del ejercicio')}" loading="lazy" />`;
    }
    return `<p><a class="attachment-link" href="${esc(data)}" download="${esc(exercise.attachment_name || 'adjunto')}" target="_blank" rel="noopener">Abrir ${esc(exercise.attachment_name || 'adjunto')}</a></p>`;
  }

  function detailPlan(session) {
    const hidden = new Set(Array.isArray(session.hidden_sections) ? session.hidden_sections : []);
    const titles = session.section_titles || {};
    const sections = [
      ['summary', titles.summary || 'Resumen', session.summary],
      ['objectives', titles.objectives || 'Objetivos', session.objectives],
      ['corrections', titles.corrections || 'Correcciones', session.corrections],
      ['notes', 'Notas', session.notes]
    ].filter(([key, title, text]) => text && !hidden.has(key));
    const exercises = getSessionExercises(session.local_id);
    return `<div class="plan-block">
      ${sections.map(([, title, text]) => `<section class="plan-text"><h2>${esc(title)}</h2><p>${esc(text)}</p></section>`).join('')}
      ${sections.length ? '<div class="plan-divider"></div>' : ''}
      ${exercises.length && !hidden.has('exercises') ? `<section class="plan-block"><h2>${esc(titles.exercises || 'Ejercicios')} · ${exercises.length}</h2><div class="exercise-list">${exercises.map((exercise, index) => `<article class="exercise-card">
        <span class="exercise-index">${index + 1}</span>
        <div class="exercise-body">
          <div class="exercise-head"><strong>${esc(exercise.name || 'Ejercicio')}</strong><small>${Number(exercise.duration_min) || 0} min</small></div>
          ${exercise.explanation ? `<p>${esc(exercise.explanation)}</p>` : ''}
          ${exercise.variants ? `<p><b>Variantes:</b> ${esc(exercise.variants)}</p>` : ''}
          ${exercise.notes ? `<p>${esc(exercise.notes)}</p>` : ''}
          ${exerciseImage(exercise)}
        </div>
      </article>`).join('')}</div></section>` : ''}
      ${!sections.length && !exercises.length ? '<div class="empty-panel"><strong>Esta sesión no tiene plan escrito.</strong>El entrenador todavía no ha añadido objetivos ni ejercicios.</div>' : ''}
    </div>`;
  }

  function availabilityLabel(player) {
    const value = String(player.availability || '').trim();
    if (!value) return 'Disponible';
    if (value === 'disponible') return 'Disponible';
    if (value === 'duda') return 'Duda';
    if (value === 'lesionada' || value === 'lesion') return 'Lesión';
    return value;
  }

  function detailAttendance(session) {
    const roster = getRoster(session);
    const report = getSessionReport(session);
    const canEdit = canEditAttendance();
    const dirty = attendanceDirty(session);
    const stats = [['present', 'Presente', report.present], ['absent', 'Ausente', report.absent], ['doubt', 'Duda', report.doubt], ['injured', 'Lesión', report.injured]];
    if (!roster.length) return '<div class="empty-panel"><strong>Sin jugadoras en la convocatoria.</strong>Añade la plantilla del equipo en Huddle7 para poder pasar lista.</div>';
    return `<div class="attendance-panel">
      <div class="att-stats">${stats.map(([key, label, value]) => `<div class="att-stat is-${key}"><b>${value}</b><span>${label}</span></div>`).join('')}</div>
      ${state.offline ? '<p class="att-note">Sin conexión: los cambios se guardan en este dispositivo y se sincronizarán al volver la red.</p>' : ''}
      ${!canEdit ? '<p class="att-note">Tu rol es de solo lectura. Solo entrenadores, administradores y propietarios pueden modificar la asistencia.</p>' : ''}
      ${canEdit ? `<div class="att-bulk"><button class="bulk-action" type="button" data-action="attendance-bulk" data-mode="present">Todos presentes</button><button class="bulk-action" type="button" data-action="attendance-bulk" data-mode="clear">Limpiar</button></div>` : ''}
      <div class="roster">${roster.map(player => {
        const status = state.attendanceMap[attendanceKey(session.local_id, player.player_key)];
        return `<div class="player-row">
          <div class="player-head"><span class="player-num">${esc(player.num)}</span><span class="player-name">${esc(playerName(player))}</span><span class="player-availability ${player.availability === 'disponible' ? 'is-available' : 'is-out'}">${esc(availabilityLabel(player))}</span></div>
          <div class="status-row">${Object.entries(STATUS_LABELS).map(([value, label]) => `<button class="status-chip ${STATUS_CLASSES[value]} ${status === value ? 'is-active' : ''}" type="button" data-action="attendance-status" data-player="${esc(player.player_key)}" data-status="${value}" aria-pressed="${status === value}" ${canEdit ? '' : 'disabled'}>${label}</button>`).join('')}</div>
        </div>`;
      }).join('')}</div>
      ${canEdit && dirty > 0 ? `<div class="savebar"><span>${dirty} ${dirty === 1 ? 'cambio' : 'cambios'} sin guardar</span><button class="cta" type="button" data-action="save-attendance" ${state.saving ? 'disabled' : ''}>${state.saving ? 'Guardando…' : state.offline ? 'Guardar en dispositivo' : 'Guardar asistencia'}</button></div>` : ''}
    </div>`;
  }

  function viewSession(session) {
    const parts = dateParts(session.session_date);
    const team = teamName(session.team_id);
    const roster = getRoster(session);
    const teams = team ? ` · ${team}` : '';
    return `<section class="view detail-view">
      <div class="detail-top"><button class="back-btn" type="button" data-action="close-session"><span class="back-arrow" aria-hidden="true"></span>Sesiones</button><span class="detail-top-meta">${esc(sessionTypeLabel(session.type))} · ${esc(parts.long)}</span></div>
      <header class="detail-hero">
        <p class="eyebrow">${esc(team || 'Huddle7 Campo')} · ${esc(session.location || 'Sin lugar')}</p>
        <h1>${esc(session.title || 'Sesión sin título')}</h1>
        <div class="detail-facts"><span>${esc(parts.long)}</span><span>${esc(session.start_time || '—')}${session.end_time ? `–${esc(session.end_time)}` : ''}</span>${session.location ? `<span>${esc(session.location)}</span>` : ''}</div>
      </header>
      <div class="detail-tabs"><button class="${state.detailTab === 'plan' ? 'is-active' : ''}" type="button" aria-pressed="${state.detailTab === 'plan'}" data-action="session-tab" data-tab="plan">Plan</button><button class="${state.detailTab === 'attendance' ? 'is-active' : ''}" type="button" aria-pressed="${state.detailTab === 'attendance'}" data-action="session-tab" data-tab="attendance">Asistencia<small>${roster.length}</small></button></div>
      ${state.detailTab === 'attendance' ? detailAttendance(session) : detailPlan(session)}
    </section>`;
  }

  function viewTeam() {
    if (!state.teams.length) return '<section class="view"><div class="empty-panel"><strong>Sin equipos.</strong>Añade equipos y jugadoras desde Huddle7.</div></section>';
    return `<section class="view"><div class="page-head"><div><p class="eyebrow">Plantillas</p><h1 class="page-title">Tu <span>equipo.</span></h1><p class="page-subtitle">${state.teams.length} equipos · ${state.players.length} jugadoras</p></div></div>
      ${state.teams.map(team => {
        const players = state.players.filter(player => player.team_local_id === team.local_id).slice().sort((a, b) => (Number(a.num) || 0) - (Number(b.num) || 0));
        return `<section class="team-block"><div class="team-block-head"><h2>${esc(team.name)}</h2><span>${players.length} jugadoras</span></div>${players.length ? `<div class="team-list">${players.map(player => `<div class="team-player"><span class="player-num">${esc(player.num)}</span><b>${esc(playerName(player))}</b><small>${esc(availabilityLabel(player))}</small></div>`).join('')}</div>` : '<div class="empty-panel">Sin jugadoras en este equipo.</div>'}</section>`;
      }).join('')}
    </section>`;
  }

  function viewAccount() {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    return `<section class="view">
      <div class="page-head"><div><p class="eyebrow">Cuenta</p><h1 class="page-title">Tu <span>club.</span></h1></div></div>
      <div class="account-card"><span class="account-avatar">${esc(initials(state.profile?.full_name || state.profile?.email || 'H7'))}</span><div><h2>${esc(state.profile?.full_name || 'Entrenador/a')}</h2><p>${esc(state.profile?.email || '')}</p><span class="account-badge">${state.demo ? 'Modo demo' : esc(roleLabel(state.role))}</span></div></div>
      ${state.orgs.length > 1 ? `<div class="select-row"><label>Club<select data-change="org">${state.orgs.map(org => `<option value="${esc(org.id)}" ${org.id === state.orgId ? 'selected' : ''}>${esc(org.name)}</option>`).join('')}</select></label></div>` : ''}
      <div class="settings">
        <button class="setting-row" type="button" data-action="refresh"><span>Actualizar datos</span><strong>${state.offline ? 'Sin red' : 'Ahora'}</strong></button>
        <a class="setting-row" href="../entrar.html"><span>Mi cuenta en la web</span><small>Abrir</small></a>
        <a class="setting-row" href="../"><span>Volver a Huddle7</span><small>Web</small></a>
        ${!standalone ? `<button class="setting-row" type="button" data-action="install"><span>Instalar Huddle7 Campo</span><small>${state.installPrompt ? 'Instalar' : 'Menú del navegador'}</small></button>` : '<div class="setting-row"><span>Huddle7 Campo instalada</span><small>App</small></div>'}
        ${state.demo ? '<button class="setting-row" type="button" data-action="exit-demo"><span>Salir de la demo</span><strong>Iniciar sesión</strong></button>' : '<button class="setting-row" type="button" data-action="signout"><span>Cerrar sesión</span><strong>Salir</strong></button>'}
      </div>
      ${state.demo ? '<div class="demo-card"><h2>Estás explorando la demo.</h2><p>Los datos son de ejemplo. Inicia sesión con tu cuenta para ver los entrenamientos y la plantilla de tu club.</p><button class="cta" type="button" data-action="exit-demo">Iniciar sesión</button></div>' : `<p class="att-note">Última actualización: ${esc(new Date(state.lastSync || Date.now()).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }))} · Los datos se guardan en este dispositivo para consultarlos sin red.</p>`}
    </section>`;
  }

  function renderShell() {
    const pending = !state.demo ? pendingSessionCount(state.orgId) : 0;
    const pendingLabel = pending === 1 ? '1 sesión pendiente' : `${pending} sesiones pendientes`;
    return `<div class="campo-shell">${topbar()}<main class="campo-main">${state.offline && !state.demo ? `<div class="offline-banner">${pending ? `Sin conexión. ${pendingLabel} de asistencia por sincronizar.` : 'Estás viendo los últimos datos guardados. Revisa tu conexión para sincronizar la asistencia.'}</div>` : ''}${pending && !state.offline ? `<div class="pending-banner"><span>${pendingLabel} de asistencia.</span><button class="text-link" type="button" data-action="sync-pending">Sincronizar</button></div>` : ''}${renderMain()}</main>${nav()}</div>`;
  }

  function renderMain() {
    if (state.loading && !state.sessions.length) return '<section class="view"><div class="empty-panel"><strong>Cargando tu club…</strong>Estamos trayendo las sesiones y la plantilla.</div></section>';
    if (state.error && !state.sessions.length) return `<section class="view"><div class="empty-panel"><strong>No se pudieron cargar los datos.</strong>${esc(state.error)}<br><br><button class="text-link" type="button" data-action="refresh">Volver a intentar</button></div></section>`;
    if (!state.orgId) return '<section class="view"><div class="empty-panel"><strong>Tu cuenta todavía no tiene club.</strong>Crea tu club o pide acceso desde la página de cuenta de Huddle7.<br><br><a class="text-link" href="../entrar.html#cuenta-web">Abrir cuenta web</a></div></section>';
    if (state.selectedSessionId) {
      const session = state.sessions.find(item => item.local_id === state.selectedSessionId);
      if (session) return viewSession(session);
      state.selectedSessionId = '';
    }
    if (state.view === 'sessions') return viewSessions();
    if (state.view === 'team') return viewTeam();
    if (state.view === 'account') return viewAccount();
    return viewToday();
  }

  function render() {
    if (!state.ready) {
      app.innerHTML = renderBoot();
      return;
    }
    if (!state.session && !state.demo) {
      app.innerHTML = renderWelcome();
      return;
    }
    app.innerHTML = renderShell();
  }

  async function installApp() {
    if (!state.installPrompt) {
      showToast('Abre el menú del navegador y elige «Instalar app» o «Añadir a pantalla de inicio».');
      return;
    }
    try {
      state.installPrompt.prompt();
      await state.installPrompt.userChoice;
    } catch (_) { /* el navegador puede cancelar */ }
    state.installPrompt = null;
    render();
  }

  async function clickAction(event) {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    if (action === 'show-signin') {
      state.authMode = 'signin';
      state.authError = '';
      render();
      return;
    }
    if (action === 'show-welcome') {
      state.authMode = 'welcome';
      state.authError = '';
      render();
      return;
    }
    if (action === 'demo') {
      enterDemo();
      return;
    }
    if (action === 'exit-demo') {
      exitDemo();
      return;
    }
    if (action === 'nav') {
      navigate(target.dataset.view || 'today');
      return;
    }
    if (action === 'open-session') {
      openSession(target.dataset.id || '', target.dataset.tab || 'plan');
      return;
    }
    if (action === 'attendance-bulk') {
      bulkAttendance(target.dataset.mode || '');
      return;
    }
    if (action === 'close-session') {
      closeSession();
      return;
    }
    if (action === 'session-tab') {
      state.detailTab = target.dataset.tab === 'attendance' ? 'attendance' : 'plan';
      render();
      window.scrollTo(0, 0);
      return;
    }
    if (action === 'range') {
      state.range = ['upcoming', 'past', 'all'].includes(target.dataset.range) ? target.dataset.range : 'upcoming';
      render();
      return;
    }
    if (action === 'refresh') {
      void refreshData();
      return;
    }
    if (action === 'attendance-status') {
      toggleAttendance(target.dataset.player || '', target.dataset.status || '');
      return;
    }
    if (action === 'save-attendance') {
      const session = state.sessions.find(item => item.local_id === state.selectedSessionId);
      if (session) void saveAttendance(session);
      return;
    }
    if (action === 'sync-pending') {
      if (navigator.onLine === false) {
        showToast('Necesitas conexión para sincronizar.', true);
        return;
      }
      void refreshData();
      return;
    }
    if (action === 'signout') {
      if (pendingSessionCount(state.orgId) && !window.confirm('Tienes cambios de asistencia pendientes de sincronizar. Si cierras sesión se perderán en este dispositivo. ¿Continuar?')) return;
      void signOut();
      return;
    }
    if (action === 'install') {
      void installApp();
    }
  }

  function handleSubmit(event) {
    const form = event.target.closest('form[data-form="signin"]');
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form);
    const email = String(data.get('email') || '').trim().toLowerCase();
    const password = String(data.get('password') || '');
    if (!email || !password) {
      state.authError = 'Escribe tu email y tu contraseña.';
      render();
      return;
    }
    void signIn(email, password);
  }

  function handleChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.matches('[data-change="team-filter"]')) {
      state.teamFilter = target.value;
      render();
      return;
    }
    if (target.matches('[data-change="org"]')) {
      setOrg(target.value);
    }
  }

  function applySessionSearch() {
    const query = normalizeText(state.sessionQuery);
    const cards = Array.from(app.querySelectorAll('.session-stack .session-card'));
    let visible = 0;
    for (const card of cards) {
      const hide = Boolean(query) && !normalizeText(card.textContent).includes(query);
      card.hidden = hide;
      if (!hide) visible += 1;
    }
    const empty = app.querySelector('[data-session-search-empty]');
    if (empty) empty.hidden = !query || visible > 0 || !cards.length;
  }

  function handleInput(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.matches('[data-input="session-query"]')) {
      state.sessionQuery = target.value;
      applySessionSearch();
    }
  }

  function bindEvents() {
    app.addEventListener('click', event => { void clickAction(event); });
    app.addEventListener('submit', handleSubmit);
    app.addEventListener('change', handleChange);
    app.addEventListener('input', handleInput);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && state.selectedSessionId) closeSession();
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(SERVICE_WORKER).catch(() => { /* la PWA sigue funcionando online */ });
    });
  }

  function setupInstallPrompt() {
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      state.installPrompt = event;
      render();
    });
    window.addEventListener('appinstalled', () => {
      state.installPrompt = null;
      showToast('Huddle7 Campo instalada.');
      render();
    });
    window.addEventListener('offline', () => {
      if (!state.demo) {
        state.offline = true;
        render();
      }
    });
    window.addEventListener('online', () => {
      if (!state.demo && state.offline) {
        state.offline = false;
        render();
        if (state.user) void refreshData();
      }
    });
  }

  async function boot() {
    bindEvents();
    registerServiceWorker();
    setupInstallPrompt();
    const params = new URLSearchParams(window.location.search);
    const requestedView = params.get('view');
    if (['today', 'sessions', 'team', 'account'].includes(requestedView)) state.view = requestedView;
    if (auth) {
      try {
        const { data } = await auth.getSession();
        if (data?.session?.user) {
          state.session = data.session;
          state.user = data.session.user;
          await loadAccount();
          return;
        }
      } catch (_) {
        // Si no se puede leer la sesión, la pantalla de acceso sigue disponible.
      }
    }
    if (navigator.onLine === false) {
      const cachedAccount = readAccountCache();
      if (cachedAccount && cachedAccount.orgs?.length) {
        state.session = { user: { id: cachedAccount.userId, email: cachedAccount.profile?.email || '' } };
        state.user = state.session.user;
        await loadAccount();
        return;
      }
    }
    if (params.get('demo') === '1' || safeGet(STORAGE_DEMO) === '1') {
      enterDemo();
      return;
    }
    state.ready = true;
    state.loading = false;
    render();
  }

  render();
  void boot();
})();
