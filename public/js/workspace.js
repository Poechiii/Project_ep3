const form = document.querySelector('[data-create-form]');
const submit = form.querySelector('button[type="submit"]');
const statusMessage = form.querySelector('[role="status"]');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  submit.disabled = true;
  statusMessage.textContent = '';

  try {
    const values = new FormData(form);
    const body = Object.fromEntries([...values].filter(([, value]) => value !== ''));
    const response = await fetch(form.action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (response.status === 401) {
      window.location.assign('/auth/login');
      return;
    }
    if (response.ok) {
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
