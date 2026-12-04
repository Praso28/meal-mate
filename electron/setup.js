const errorBox = document.getElementById('error');
const showError = (message) => {
  errorBox.textContent = message;
  errorBox.hidden = !message;
};

const params = new URLSearchParams(window.location.search);
showError(params.get('error') || '');

window.mealmate.setup.current().then(({ databaseUrl }) => {
  if (databaseUrl) document.getElementById('databaseUrl').value = databaseUrl;
});

document.getElementById('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = document.getElementById('submit');
  button.disabled = true;
  button.textContent = 'Connecting...';
  showError('');
  const result = await window.mealmate.setup.save({
    databaseUrl: document.getElementById('databaseUrl').value.trim(),
    adminEmail: document.getElementById('adminEmail').value.trim(),
    adminPassword: document.getElementById('adminPassword').value,
  });
  if (!result.ok) {
    showError(result.error);
    button.disabled = false;
    button.textContent = 'Connect';
  }
});
