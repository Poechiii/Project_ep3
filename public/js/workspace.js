const menuButton = document.getElementById('workspace-menu');
const sidebar = document.getElementById('workspace-sidebar');

if (menuButton && sidebar) {
  function setMenuOpen(open) {
    sidebar.classList.toggle('is-open', open);
    menuButton.setAttribute('aria-expanded', String(open));
  }

  document.body.classList.add('menu-ready');
  menuButton.hidden = false;
  menuButton.addEventListener('click', () => setMenuOpen(menuButton.getAttribute('aria-expanded') === 'false'));
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || menuButton.getAttribute('aria-expanded') !== 'true') return;
    setMenuOpen(false);
    if (menuButton.offsetParent) menuButton.focus();
  });
}

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.matches('[data-create-form]')) return;
  const submit = form.querySelector('button[type="submit"]');
  const statusMessage = form.querySelector('[role="status"]');
  event.preventDefault();
  submit.disabled = true;
  statusMessage.textContent = '';

  try {
    const values = new FormData(form);
    const body = Object.fromEntries([...values].filter(([, value]) => value !== ''));
    for (const field of form.querySelectorAll('[data-number]')) {
      if (Object.hasOwn(body, field.name)) body[field.name] = Number(body[field.name]);
    }
    const response = await fetch(form.action, {
      method: form.dataset.method || 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (response.status === 401) {
      window.location.assign('/auth/login');
      return;
    }
    if (response.ok) {
      if (form.hasAttribute('data-reload-on-success')) {
        window.location.reload();
        return;
      }
      form.reset();
      statusMessage.textContent = form.dataset.success;
      return;
    }
    const { message } = await response.json().catch(() => ({}));
    statusMessage.textContent = typeof message === 'string' && response.status < 500
      ? message
      : 'บันทึกไม่สำเร็จ กรุณาตรวจข้อมูลแล้วลองใหม่';
  } catch {
    statusMessage.textContent = 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่';
  } finally {
    submit.disabled = false;
  }
});
