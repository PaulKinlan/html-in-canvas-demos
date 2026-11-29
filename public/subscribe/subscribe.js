// Double opt-in signup form, ideas submission form, email copy button and
// sample digest card hydrated from /shared/digest.json.

const subForm = document.getElementById('subscribe-form');
const emailInput = document.getElementById('sub-email');
const subStatus = document.getElementById('sub-status');
const subBtn = document.getElementById('sub-submit');
const devBox = document.getElementById('dev-confirm-box');

const ideaForm = document.getElementById('idea-form');
const ideaStatus = document.getElementById('idea-status');
const ideaBtn = document.getElementById('idea-submit');

const copyBtn = document.getElementById('copy-ideas-addr');
const copyStatus = document.getElementById('copy-status');

function setStatus(el, msg, kind) {
  el.textContent = msg;
  el.className = 'form-status' + (kind ? ` is-${kind}` : '');
}

function syncValidity(input) {
  if (!input) return;
  const touched = input.matches(':user-invalid') || input.dataset.touched === '1';
  if (touched && !input.checkValidity()) {
    input.setAttribute('aria-invalid', 'true');
  } else {
    input.removeAttribute('aria-invalid');
  }
}

if (emailInput) {
  emailInput.addEventListener('blur', () => {
    emailInput.dataset.touched = '1';
    syncValidity(emailInput);
  });
  emailInput.addEventListener('input', () => syncValidity(emailInput));
}

if (subForm) {
  subForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    emailInput.dataset.touched = '1';
    syncValidity(emailInput);
    if (!emailInput.checkValidity()) {
      setStatus(subStatus, 'Enter a valid email address first.', 'error');
      emailInput.focus();
      return;
    }

    const honeypot = subForm.querySelector('input[name="website"]')?.value || '';
    subBtn.disabled = true;
    devBox.hidden = true;
    setStatus(subStatus, 'Sending confirmation link...', '');

    try {
      const res = await fetch('/api/newsletter/subscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: emailInput.value.trim(),
          website: honeypot,
          source: location.pathname,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        setStatus(subStatus, data.error || 'Could not send confirmation link.', 'error');
        return;
      }
      setStatus(subStatus, data.message || 'Check your inbox for the confirmation link.', 'ok');
      if (data.devConfirmUrl) {
        devBox.hidden = false;
        const link = devBox.querySelector('a');
        if (link) link.href = data.devConfirmUrl;
      }
    } catch {
      setStatus(subStatus, 'Network error while subscribing. Try again or use the RSS feed.', 'error');
    } finally {
      subBtn.disabled = false;
    }
  });
}

if (ideaForm) {
  const ideaEmail = document.getElementById('idea-email');
  if (ideaEmail) {
    ideaEmail.addEventListener('blur', () => {
      ideaEmail.dataset.touched = '1';
      syncValidity(ideaEmail);
    });
  }

  ideaForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const subject = document.getElementById('idea-subject')?.value.trim() || '';
    const url = document.getElementById('idea-url')?.value.trim() || '';
    const body = document.getElementById('idea-body')?.value.trim() || '';
    const name = document.getElementById('idea-name')?.value.trim() || '';
    const email = ideaEmail?.value.trim() || '';
    const website = ideaForm.querySelector('input[name="website"]')?.value || '';

    if (ideaEmail && email && !ideaEmail.checkValidity()) {
      ideaEmail.dataset.touched = '1';
      syncValidity(ideaEmail);
      setStatus(ideaStatus, 'That optional email address does not look valid.', 'error');
      ideaEmail.focus();
      return;
    }
    if (!body && !url) {
      setStatus(ideaStatus, 'Add a short note or a link so I know what to look at.', 'error');
      document.getElementById('idea-body')?.focus();
      return;
    }

    ideaBtn.disabled = true;
    setStatus(ideaStatus, 'Saving your idea...', '');

    try {
      const res = await fetch('/api/ideas', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, email, subject, url, body, website }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        setStatus(ideaStatus, data.error || 'Could not submit that right now.', 'error');
        return;
      }
      setStatus(ideaStatus, data.message || 'Saved. Thanks for sending an idea.', 'ok');
      ideaForm.reset();
    } catch {
      setStatus(ideaStatus, 'Could not reach the server. Email ideas@html-in-canvas.page directly.', 'error');
    } finally {
      ideaBtn.disabled = false;
    }
  });
}

if (copyBtn) {
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText('ideas@html-in-canvas.page');
      copyStatus.textContent = 'Copied ideas@html-in-canvas.page';
      setTimeout(() => {
        copyStatus.textContent = '';
      }, 2500);
    } catch {
      copyStatus.textContent = 'Copy manually: ideas@html-in-canvas.page';
    }
  });
}

// Populate the sample digest preview without shifting layout outside the fixed preview card.
(async function loadSampleCards() {
  const host = document.getElementById('sample-cards');
  if (!host) return;
  try {
    const res = await fetch('/shared/digest.json');
    if (!res.ok) return;
    const data = await res.json();
    const picks = (data.pages || []).slice(0, 2);
    if (!picks.length) return;
    host.textContent = '';
    for (const item of picks) {
      const card = document.createElement('a');
      card.className = 'sample-item';
      card.href = item.href;

      const img = document.createElement('img');
      img.src = item.image || '/social.jpg';
      img.alt = item.title;
      img.width = 600;
      img.height = 315;
      img.loading = 'lazy';

      const body = document.createElement('div');
      body.className = 'sample-body';

      const meta = document.createElement('div');
      meta.className = 'sample-meta';
      meta.textContent = `${item.added || 'Recent'} · ${item.groupTitle || item.group || 'Experiment'}`;

      const h3 = document.createElement('h3');
      h3.textContent = item.title;

      const p = document.createElement('p');
      p.textContent = item.blurb || item.question || '';

      body.append(meta, h3, p);
      card.append(img, body);
      host.appendChild(card);
    }
  } catch {
    // Keep static placeholder text intact if offline.
  }
})();
