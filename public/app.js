// ===== STATE =====
let currentCharacter = null;
let isStreaming = false;

// ===== INIT =====
window.addEventListener('DOMContentLoaded', async () => {
  await loadPersonas();
});

async function loadPersonas() {
  try {
    const res = await fetch('/api/personas');
    const data = await res.json();
    const select = document.getElementById('characterSelect');
    select.innerHTML = '';
    data.personas.forEach(name => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      select.appendChild(opt);
    });
  } catch (err) {
    console.error('Failed to load personas:', err);
  }
}

// ===== SPLASH => START CHAT =====
async function startChat() {
  const character = document.getElementById('characterSelect').value;
  if (!character) return;

  const btn = document.getElementById('startBtn');
  btn.querySelector('.btn-text').textContent = 'Connecting…';
  btn.disabled = true;

  try {
    const res = await fetch('/api/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ character })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error);

    currentCharacter = character;
    const initial = character.charAt(0).toUpperCase();

    document.getElementById('sidebarAvatar').textContent = initial;
    document.getElementById('headerAvatar').textContent = initial;
    document.getElementById('sidebarName').textContent = character;
    document.getElementById('headerName').textContent = character;
    document.getElementById('currentCharName').textContent = character;

    document.getElementById('splash').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
    document.getElementById('msgInput').focus();

    await loadMemories();

  } catch (err) {
    alert('Error: ' + err.message);
    btn.querySelector('.btn-text').textContent = 'Start Conversation';
    btn.disabled = false;
  }
}

// ===== TAB SWITCHING =====
function switchTab(tab) {
  document.getElementById('tabChat').classList.toggle('active', tab === 'chat');
  document.getElementById('tabChat').classList.toggle('hidden', tab !== 'chat');
  document.getElementById('tabMemory').classList.toggle('active', tab === 'memory');
  document.getElementById('tabMemory').classList.toggle('hidden', tab !== 'memory');

  document.getElementById('navChat').classList.toggle('active', tab === 'chat');
  document.getElementById('navMemory').classList.toggle('active', tab === 'memory');

  if (tab === 'memory') loadMemories();
}

// ===== SIDEBAR TOGGLE (mobile) =====
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
}

// ===== GO HOME =====
function goHome() {
  currentCharacter = null;
  document.getElementById('messages').innerHTML = `
    <div class="welcome-msg" id="welcomeMsg">
      <div class="welcome-icon">✦</div>
      <p>This is the beginning of your conversation.<br/>Say something to get started.</p>
    </div>`;
  document.getElementById('app').classList.add('hidden');
  document.getElementById('splash').classList.remove('hidden');
  document.getElementById('startBtn').querySelector('.btn-text').textContent = 'Start Conversation';
  document.getElementById('startBtn').disabled = false;
  loadPersonas();
}

// ===== CLEAR SESSION =====
async function clearSession() {
  if (!currentCharacter) return;
  await fetch('/api/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ character: currentCharacter })
  });
  document.getElementById('messages').innerHTML = `
    <div class="welcome-msg" id="welcomeMsg">
      <div class="welcome-icon">✦</div>
      <p>Session cleared. Start fresh!</p>
    </div>`;
}

// ===== SEND MESSAGE =====
async function sendMessage() {
  if (isStreaming || !currentCharacter) return;
  const input = document.getElementById('msgInput');
  const text = input.value.trim();
  if (!text) return;

  input.value = '';
  autoResize(input);
  removeWelcome();

  appendMessage('user', text);
  const aiBubble = appendStreamingMessage();
  setStreaming(true);

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ character: currentCharacter, message: text })
    });

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        try {
          const payload = JSON.parse(line.slice(6));
          if (payload.token) {
            fullText += payload.token;
            aiBubble.innerHTML = escapeHtml(fullText) + '<span class="cursor"></span>';
            scrollToBottom();
          }
          if (payload.done) {
            aiBubble.innerHTML = escapeHtml(fullText);
          }
          if (payload.error) {
            aiBubble.innerHTML = `<span style="color:#f87171">Error: ${payload.error}</span>`;
          }
        } catch {}
      }
    }
    aiBubble.innerHTML = escapeHtml(fullText);
  } catch (err) {
    aiBubble.innerHTML = `<span style="color:#f87171">Connection error. Please try again.</span>`;
  }

  setStreaming(false);
  scrollToBottom();
}

// ===== HELPERS =====
function appendMessage(role, text) {
  const msgs = document.getElementById('messages');
  const div = document.createElement('div');
  div.className = `message ${role}`;
  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const label = role === 'user' ? 'You' : currentCharacter;
  div.innerHTML = `
    <div class="msg-meta">${label} · ${now}</div>
    <div class="bubble">${escapeHtml(text)}</div>
  `;
  msgs.appendChild(div);
  scrollToBottom();
  return div.querySelector('.bubble');
}

function appendStreamingMessage() {
  const msgs = document.getElementById('messages');
  const div = document.createElement('div');
  div.className = 'message ai';
  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  div.innerHTML = `
    <div class="msg-meta">${currentCharacter} · ${now}</div>
    <div class="bubble"><span class="cursor"></span></div>
  `;
  msgs.appendChild(div);
  scrollToBottom();
  return div.querySelector('.bubble');
}

function removeWelcome() {
  const w = document.getElementById('welcomeMsg');
  if (w) w.remove();
}

function scrollToBottom() {
  const msgs = document.getElementById('messages');
  msgs.scrollTop = msgs.scrollHeight;
}

function setStreaming(val) {
  isStreaming = val;
  document.getElementById('sendBtn').disabled = val;
  document.getElementById('typingIndicator').classList.toggle('hidden', !val);
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
}

function handleKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 140) + 'px';
}

// ===== MEMORIES =====
async function loadMemories() {
  if (!currentCharacter) return;
  try {
    const res = await fetch(`/api/memories/${currentCharacter}`);
    const data = await res.json();
    const list = document.getElementById('memoryList');
    if (!data.facts || data.facts.length === 0) {
      list.innerHTML = '<div class="memory-empty">No memories yet. Start chatting!</div>';
      return;
    }
    list.innerHTML = data.facts.map(f => `
      <div class="memory-item">
        <div class="memory-dot"></div>
        <div class="memory-text">${escapeHtml(f)}</div>
      </div>
    `).join('');
  } catch (err) {
    console.error('Failed to load memories:', err);
  }
}

async function addMemory() {
  const input = document.getElementById('newFactInput');
  const fact = input.value.trim();
  if (!fact || !currentCharacter) return;

  await fetch('/api/remember', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ character: currentCharacter, fact })
  });
  input.value = '';
  await loadMemories();
}
