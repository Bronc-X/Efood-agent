const form = document.getElementById('setup-form');
const status = document.getElementById('status');
const submit = document.getElementById('submit');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const password = document.getElementById('password').value;
  const confirmation = document.getElementById('confirm-password').value;
  if (password !== confirmation) {
    status.textContent = '两次输入的密码不一致。';
    return;
  }
  submit.disabled = true;
  status.textContent = '正在准备本地服务，请稍候…';
  try {
    const result = await window.zhonghuiSetup.submitPassword(password);
    if (!result.ok) {
      status.textContent = result.message;
      submit.disabled = false;
    }
  } catch {
    status.textContent = '启动失败。请关闭应用后重试。';
    submit.disabled = false;
  }
});
