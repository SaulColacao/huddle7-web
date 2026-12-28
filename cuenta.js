(() => {
  const client = window.Huddle7Auth?.client;
  const auth = client?.auth;
  const authView = document.querySelector('#auth-view');
  const accountView = document.querySelector('#account-view');
  const authGlobal = document.querySelector('#auth-global-message');
  const accountGlobal = document.querySelector('#account-global-message');
  const headerLogin = document.querySelector('.header-login');
  const tabs = Array.from(document.querySelectorAll('[data-auth-tab]'));
  const panels = {
    signin: document.querySelector('#panel-signin'),
    signup: document.querySelector('#panel-signup')
  };
  const signinForm = document.querySelector('#signin-form');
  const signupForm = document.querySelector('#signup-form');
  const profileForm = document.querySelector('#profile-form');
  const passwordForm = document.querySelector('#password-form');
  const signinMessage = document.querySelector('[data-signin-message]');
  const signupMessage = document.querySelector('[data-signup-message]');
  const profileMessage = document.querySelector('[data-profile-message]');
  const passwordMessage = document.querySelector('[data-password-message]');
  const recoverButton = document.querySelector('#recover-btn');
  const logoutButton = document.querySelector('#logout-btn');
  const accountName = document.querySelector('#account-name');
  const accountEmail = document.querySelector('#account-email');
  const currentUrl = `${window.location.origin}${window.location.pathname}`;
  let currentSession = null;

  const isEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

  const setMessage = (element, text, type = 'info') => {
    if (!element) return;
    element.textContent = text || '';
    element.hidden = !text;
    element.classList.toggle('is-error', type === 'error');
    element.classList.toggle('is-success', type === 'success');
  };

  const setBusy = (button, busy, label) => {
    if (!button) return;
    if (busy) {
      if (!button.dataset.originalLabel) button.dataset.originalLabel = button.textContent;
      button.textContent = label;
      button.disabled = true;
    } else {
      button.textContent = button.dataset.originalLabel || button.textContent;
      button.disabled = false;
    }
  };

  const errorText = message => {
    const text = String(message || '');
    if (/Invalid login credentials/i.test(text)) return 'Email o contraseña incorrectos.';
    if (/Email not confirmed/i.test(text)) return 'Confirma tu email antes de iniciar sesión.';
    if (/User already registered/i.test(text)) return 'Ya existe una cuenta con ese email. Prueba a entrar o recupera la contraseña.';
    if (/Password should be at least|Password is too short|Password.*characters/i.test(text)) return 'La contraseña debe tener al menos 8 caracteres.';
    if (/rate limit|too many|over_email_send_rate_limit/i.test(text)) return 'Demasiados intentos. Espera unos minutos y vuelve a probar.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(text)) return 'No se pudo conectar con Supabase. Comprueba tu conexión.';
    return text || 'No se pudo completar la operación.';
  };

  const syncHeader = session => {
    if (headerLogin) headerLogin.textContent = session ? 'Mi cuenta' : 'Iniciar sesión';
  };

  const showAuth = () => {
    if (authView) authView.hidden = false;
    if (accountView) accountView.hidden = true;
  };

  const showAccount = () => {
    if (authView) authView.hidden = true;
    if (accountView) accountView.hidden = false;
  };

  const selectTab = name => {
    tabs.forEach(tab => {
      const active = tab.dataset.authTab === name;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    Object.entries(panels).forEach(([key, panel]) => {
      if (panel) panel.hidden = key !== name;
    });
    const target = name === 'signup' ? signupMessage : signinMessage;
    if (target) target.hidden = true;
  };

  const loadProfile = async user => {
    if (!user) return;
    try {
      const { data, error } = await client
        .from('profiles')
        .select('id,email,full_name,club_name,created_at,updated_at')
        .eq('id', user.id)
        .maybeSingle();
      if (error) {
        setMessage(accountGlobal, errorText(error.message), 'error');
        return;
      }
      accountName.textContent = data?.full_name || 'Tu cuenta';
      accountEmail.textContent = data?.email || user.email || '';
      profileForm.elements.full_name.value = data?.full_name || '';
      profileForm.elements.club_name.value = data?.club_name || '';
      profileForm.elements.email.value = data?.email || user.email || '';
    } catch (error) {
      setMessage(accountGlobal, errorText(error?.message), 'error');
    }
  };

  const applySession = async (session, eventName) => {
    currentSession = session || null;

    if (!currentSession) {
      showAuth();
      syncHeader(null);
      return;
    }

    showAccount();
    syncHeader(currentSession);
    setMessage(accountGlobal, '', 'info');

    if (eventName === 'PASSWORD_RECOVERY') {
      setMessage(accountGlobal, 'Enlace de recuperación validado. Define una contraseña nueva abajo.', 'success');
    }

    await loadProfile(currentSession.user);
  };

  if (!client || !auth) {
    setMessage(authGlobal, 'No se pudo cargar la conexión con Supabase. Recarga la página o abre Huddle7.', 'error');
    document.querySelectorAll('.web-form button, .account-tab').forEach(element => { element.disabled = true; });
    return;
  }

  tabs.forEach(tab => {
    tab.addEventListener('click', () => selectTab(tab.dataset.authTab));
  });

  if (new URLSearchParams(window.location.search).get('modo') === 'crear') {
    selectTab('signup');
  }

  auth.onAuthStateChange((event, session) => {
    // No hacer llamadas a Supabase dentro del callback de auth.
    setTimeout(() => { void applySession(session, event); }, 0);
  });

  signinForm?.addEventListener('submit', async event => {
    event.preventDefault();
    setMessage(signinMessage, '', 'info');
    const email = String(signinForm.elements.email.value || '').trim().toLowerCase();
    const password = String(signinForm.elements.password.value || '');
    if (!isEmail(email)) {
      setMessage(signinMessage, 'Escribe un email válido.', 'error');
      signinForm.elements.email.focus();
      return;
    }
    if (!password) {
      setMessage(signinMessage, 'Escribe tu contraseña.', 'error');
      signinForm.elements.password.focus();
      return;
    }
    const button = signinForm.querySelector('button[type="submit"]');
    setBusy(button, true, 'Entrando…');
    try {
      const { error } = await auth.signInWithPassword({ email, password });
      if (error) {
        setMessage(signinMessage, errorText(error.message), 'error');
        return;
      }
      signinForm.reset();
    } catch (error) {
      setMessage(signinMessage, errorText(error?.message), 'error');
    } finally {
      setBusy(button, false);
    }
  });

  signupForm?.addEventListener('submit', async event => {
    event.preventDefault();
    setMessage(signupMessage, '', 'info');
    const fullName = String(signupForm.elements.full_name.value || '').trim();
    const clubName = String(signupForm.elements.club_name.value || '').trim();
    const email = String(signupForm.elements.email.value || '').trim().toLowerCase();
    const password = String(signupForm.elements.password.value || '');
    const passwordConfirm = String(signupForm.elements.password_confirm.value || '');

    if (!fullName) {
      setMessage(signupMessage, 'Escribe tu nombre.', 'error');
      signupForm.elements.full_name.focus();
      return;
    }
    if (!isEmail(email)) {
      setMessage(signupMessage, 'Escribe un email válido.', 'error');
      signupForm.elements.email.focus();
      return;
    }
    if (password.length < 8) {
      setMessage(signupMessage, 'La contraseña debe tener al menos 8 caracteres.', 'error');
      signupForm.elements.password.focus();
      return;
    }
    if (password !== passwordConfirm) {
      setMessage(signupMessage, 'Las contraseñas no coinciden.', 'error');
      signupForm.elements.password_confirm.focus();
      return;
    }
    if (!signupForm.elements.privacy.checked) {
      setMessage(signupMessage, 'Acepta la política de privacidad y los términos para crear la cuenta.', 'error');
      signupForm.elements.privacy.focus();
      return;
    }

    const button = signupForm.querySelector('button[type="submit"]');
    setBusy(button, true, 'Creando cuenta…');
    try {
      const { data, error } = await auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName, club_name: clubName },
          emailRedirectTo: currentUrl
        }
      });
      if (error) {
        setMessage(signupMessage, errorText(error.message), 'error');
        return;
      }
      signupForm.reset();
      if (data?.session) {
        await applySession(data.session, 'SIGNUP');
      } else {
        setMessage(signupMessage, 'Cuenta creada. Revisa tu email para confirmarla y después entra.', 'success');
      }
    } catch (error) {
      setMessage(signupMessage, errorText(error?.message), 'error');
    } finally {
      setBusy(button, false);
    }
  });

  recoverButton?.addEventListener('click', async () => {
    const emailField = signinForm?.elements.email;
    const email = String(emailField?.value || '').trim().toLowerCase();
    if (!isEmail(email)) {
      setMessage(signinMessage, 'Escribe tu email para recuperar la contraseña.', 'error');
      emailField?.focus();
      return;
    }
    setBusy(recoverButton, true, 'Enviando…');
    try {
      const { error } = await auth.resetPasswordForEmail(email, { redirectTo: currentUrl });
      if (error) {
        setMessage(signinMessage, errorText(error.message), 'error');
        return;
      }
      setMessage(signinMessage, 'Si ese email tiene una cuenta, te llegará un enlace para elegir una contraseña nueva.', 'success');
    } catch (error) {
      setMessage(signinMessage, errorText(error?.message), 'error');
    } finally {
      setBusy(recoverButton, false);
    }
  });

  profileForm?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!currentSession?.user) return;
    setMessage(profileMessage, '', 'info');
    const fullName = String(profileForm.elements.full_name.value || '').trim();
    const clubName = String(profileForm.elements.club_name.value || '').trim();
    if (!fullName) {
      setMessage(profileMessage, 'El nombre no puede quedar vacío.', 'error');
      profileForm.elements.full_name.focus();
      return;
    }
    const button = profileForm.querySelector('button[type="submit"]');
    setBusy(button, true, 'Guardando…');
    try {
      const { data, error } = await client
        .from('profiles')
        .update({ full_name: fullName, club_name: clubName })
        .eq('id', currentSession.user.id)
        .select('id,email,full_name,club_name,created_at,updated_at')
        .maybeSingle();
      if (error) {
        setMessage(profileMessage, errorText(error.message), 'error');
        return;
      }
      if (!data) {
        setMessage(profileMessage, 'No se encontró tu perfil de Huddle7.', 'error');
        return;
      }
      accountName.textContent = data.full_name || fullName;
      accountEmail.textContent = data.email || currentSession.user.email || '';
      profileForm.elements.email.value = data.email || currentSession.user.email || '';
      setMessage(profileMessage, 'Cambios guardados.', 'success');
    } catch (error) {
      setMessage(profileMessage, errorText(error?.message), 'error');
    } finally {
      setBusy(button, false);
    }
  });

  passwordForm?.addEventListener('submit', async event => {
    event.preventDefault();
    setMessage(passwordMessage, '', 'info');
    const password = String(passwordForm.elements.password.value || '');
    const passwordConfirm = String(passwordForm.elements.password_confirm.value || '');
    if (password.length < 8) {
      setMessage(passwordMessage, 'La contraseña debe tener al menos 8 caracteres.', 'error');
      passwordForm.elements.password.focus();
      return;
    }
    if (password !== passwordConfirm) {
      setMessage(passwordMessage, 'Las contraseñas no coinciden.', 'error');
      passwordForm.elements.password_confirm.focus();
      return;
    }
    const button = passwordForm.querySelector('button[type="submit"]');
    setBusy(button, true, 'Actualizando…');
    try {
      const { error } = await auth.updateUser({ password });
      if (error) {
        setMessage(passwordMessage, errorText(error.message), 'error');
        return;
      }
      passwordForm.reset();
      setMessage(passwordMessage, 'Contraseña actualizada.', 'success');
    } catch (error) {
      setMessage(passwordMessage, errorText(error?.message), 'error');
    } finally {
      setBusy(button, false);
    }
  });

  logoutButton?.addEventListener('click', async () => {
    setBusy(logoutButton, true, 'Saliendo…');
    try {
      const { error } = await auth.signOut();
      if (error) {
        setMessage(accountGlobal, errorText(error.message), 'error');
        return;
      }
      setMessage(authGlobal, 'Sesión cerrada.', 'success');
      showAuth();
      syncHeader(null);
    } catch (error) {
      setMessage(accountGlobal, errorText(error?.message), 'error');
    } finally {
      setBusy(logoutButton, false);
    }
  });

  (async () => {
    try {
      const { data, error } = await auth.getSession();
      if (error) {
        setMessage(authGlobal, errorText(error.message), 'error');
        return;
      }
      await applySession(data.session, 'INITIAL_SESSION');
    } catch (error) {
      setMessage(authGlobal, errorText(error?.message), 'error');
    }
  })();
})();
