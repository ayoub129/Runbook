const steps = [
  { image: '01-active-users.svg', instruction: 'From Active users, select Add a user.', alt: 'Illustrated admin portal with an Add a user button' },
  { image: '02-add-user.svg', instruction: "Enter the fictional user's display name and username, then select Create user.", alt: 'Illustrated add-user form with fictional account details' },
  { image: '03-confirmation.svg', instruction: 'Confirm that the new test user appears in the success message.', alt: 'Illustrated portal confirming that the fictional user was created' }
];
const buttons = document.querySelectorAll('[data-step]');
const instruction = document.querySelector('#demo-instruction');
const image = document.querySelector('#demo-image');
for (const button of buttons) {
  button.addEventListener('click', () => {
    const index = Number(button.dataset.step);
    const step = steps[index];
    instruction.textContent = step.instruction;
    image.src = 'images/' + step.image;
    image.alt = step.alt;
    document.querySelector('#step-number').textContent = String(index + 1).padStart(2, '0');
    for (const control of buttons) control.setAttribute('aria-pressed', String(control === button));
  });
}
const installLink = document.querySelector('#install-link');
const storeUrl = installLink?.dataset.chromeStoreUrl || '';
if (storeUrl.startsWith('https://chromewebstore.google.com/detail/')) {
  installLink.href = storeUrl;
  installLink.textContent = 'Add to Chrome ↗';
  document.querySelector('#launch-status').hidden = true;
}
