// Comunicação com a API (back-end)
const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000';

export function getToken() {
  return localStorage.getItem('telemed_token');
}

export function salvarSessao(token, usuario) {
  localStorage.setItem('telemed_token', token);
  localStorage.setItem('telemed_usuario', JSON.stringify(usuario));
}

export function lerUsuario() {
  try {
    return JSON.parse(localStorage.getItem('telemed_usuario'));
  } catch {
    return null;
  }
}

export function limparSessao() {
  localStorage.removeItem('telemed_token');
  localStorage.removeItem('telemed_usuario');
}

// api('/triagens', { method: 'POST', body: {...} })
export async function api(caminho, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let resp;
  try {
    resp = await fetch(BASE + caminho, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Não foi possível falar com o servidor. A API está rodando?');
  }

  const dados = await resp.json().catch(() => ({}));
  if (resp.status === 401 && token) {
    limparSessao();
    window.dispatchEvent(new Event('telemed:sair'));
  }
  if (!resp.ok) throw new Error(dados.erro || `Erro ${resp.status}`);
  return dados;
}

// ---------- utilidades de data ----------
export function hojeISO(somarDias = 0) {
  const d = new Date();
  d.setDate(d.getDate() + somarDias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatarData(texto, comHora = true) {
  if (!texto) return '-';
  const d = new Date(String(texto).replace(' ', 'T'));
  const data = d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
  if (!comHora) return data;
  return `${data} · ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

export function moeda(v) {
  return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
