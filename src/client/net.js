// 서버 통신 (같은 주소의 /api)
const RKEY = 'pdc_receipt';
export let online = false;
export async function detect() {
  if (!/^https?:$/.test(location.protocol)) return (online = false);
  try { const r = await api('state'); return (online = !r.error) } catch { return (online = false) }
}
export async function api(op, data = {}) {
  let receipt = null;
  try { receipt = localStorage.getItem(RKEY) } catch { }
  const res = await fetch('api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ op, receipt, ...data }) });
  const out = await res.json();
  if (out.receipt) try { localStorage.setItem(RKEY, out.receipt) } catch { }
  return out;
}
