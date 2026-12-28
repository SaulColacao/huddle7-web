(() => {
  const navToggle = document.querySelector('.nav-toggle');
  const nav = document.querySelector('#site-nav');

  if (navToggle && nav) {
    const setNav = open => {
      nav.classList.toggle('is-open', open);
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    };

    navToggle.addEventListener('click', () => {
      setNav(navToggle.getAttribute('aria-expanded') !== 'true');
    });

    nav.addEventListener('click', event => {
      if (event.target.closest('a')) setNav(false);
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') setNav(false);
    });
  }

  const tabs = Array.from(document.querySelectorAll('[data-goal-tab]'));
  const panels = Array.from(document.querySelectorAll('[data-goal-panel]'));

  if (tabs.length && panels.length) {
    const selectTab = tab => {
      const target = tab.getAttribute('aria-controls');
      tabs.forEach(item => {
        const active = item === tab;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      panels.forEach(panel => {
        panel.hidden = panel.id !== target;
      });
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => selectTab(tab));
      tab.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        let next = index;
        if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
        if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = tabs.length - 1;
        tabs[next].focus();
        selectTab(tabs[next]);
      });
    });
  }

  const goalRows = Array.from(document.querySelectorAll('.goal-row'));
  goalRows.forEach(row => {
    row.addEventListener('click', () => {
      const panel = row.closest('[data-goal-panel]');
      if (!panel) return;
      const rows = Array.from(panel.querySelectorAll('.goal-row'));
      rows.forEach(item => {
        const active = item === row;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      const detail = panel.querySelector('[data-goal-detail]');
      const text = panel.querySelector('[data-goal-detail-text]');
      const link = panel.querySelector('[data-goal-detail-link]');
      const title = row.dataset.goalTitle || '';
      if (text) text.textContent = row.dataset.goalText || '';
      if (link) {
        link.href = row.dataset.goalHref || 'producto.html';
        link.textContent = `Ver más sobre ${title}`;
      }
      if (detail) detail.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  });

  const form = document.querySelector('#contact-form');
  if (form) {
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }

      const data = new FormData(form);
      const name = String(data.get('name') || '').trim();
      const email = String(data.get('email') || '').trim();
      const club = String(data.get('club') || '').trim();
      const message = String(data.get('message') || '').trim();
      const subject = `Acceso a la beta de Huddle7 · ${club || name}`;
      const body = [
        `Nombre: ${name}`,
        `Email: ${email}`,
        club ? `Club o equipo: ${club}` : '',
        '',
        message
      ].filter((line, index, lines) => line || index === 3).join('\n');

      const note = form.querySelector('.form-note');
      if (note) note.textContent = 'Se abrirá tu aplicación de correo para completar el envío.';
      window.location.href = `mailto:soporte@huddle7.app?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    });
  }
})();
