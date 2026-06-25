import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const BOT_TOKEN    = Deno.env.get('TELEGRAM_BOT_TOKEN')!;
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const ALLOWED_USERS = [150223910, 677813959];
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

async function sendMessage(chatId: number, text: string) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
  });
  const json = await res.json();
  console.log('Telegram response:', JSON.stringify(json));
  return json;
}

function todayStr() { return new Date().toISOString().split('T')[0]; }
function daysInMonth(y: number, m: number) { return new Date(y, m + 1, 0).getDate(); }
function galDays(y: number, m: number) {
  let n = 0;
  for (let d = 1; d <= daysInMonth(y, m); d++) {
    const dow = new Date(y, m, d).getDay();
    if (dow === 1 || dow === 3 || dow === 5) n++;
  }
  return n;
}
function pad(n: number) { return String(n).padStart(2, '0'); }

async function handleMessage(userId: number, chatId: number, text: string) {
  const msg = text.trim().toLowerCase();

  if (msg === '/start' || msg === '/help' || msg === 'help') {
    return sendMessage(chatId,
      `<b>Staff Tracker Bot</b>\n\n` +
      `Log today's exceptions:\n` +
      `  <code>abel 2x</code> — Abel walked twice (+€10)\n` +
      `  <code>abel sick</code> — Abel didn't come (−€15)\n` +
      `  <code>abel buy 12.50 dog food</code> — Abel bought something\n` +
      `  <code>galina sick</code> — Galina skipped (−€20)\n` +
      `  <code>galina extra 1h</code> — Galina extra hours (+€10/h)\n` +
      `  <code>galina buy 8 washing powder</code> — Galina bought something\n\n` +
      `Other commands:\n` +
      `  <code>report</code> — current month summary\n` +
      `  <code>undo</code> — remove last entry\n` +
      `  <code>list</code> — show this month's exceptions`
    );
  }

  if (msg === 'abel sick') {
    const { error } = await sb.from('exceptions').insert({ date: todayStr(), type: 'abel-sick' });
    if (error) return sendMessage(chatId, `❌ Error: ${error.message}`);
    return sendMessage(chatId, `✅ Logged: <b>Abel sick</b> today (−€15)\nDate: ${todayStr()}`);
  }

  if (msg === 'abel 2x' || msg === 'abel 2') {
    const { error } = await sb.from('exceptions').insert({ date: todayStr(), type: 'abel-double' });
    if (error) return sendMessage(chatId, `❌ Error: ${error.message}`);
    return sendMessage(chatId, `✅ Logged: <b>Abel 2x walk</b> today (+€10)\nDate: ${todayStr()}`);
  }

  if (msg === 'galina sick') {
    const { error } = await sb.from('exceptions').insert({ date: todayStr(), type: 'galina-sick' });
    if (error) return sendMessage(chatId, `❌ Error: ${error.message}`);
    return sendMessage(chatId, `✅ Logged: <b>Galina skipped</b> today (−€20)\nDate: ${todayStr()}`);
  }

  const extraMatch = msg.match(/^galina extra\s+([\d.]+)\s*h?$/);
  if (extraMatch) {
    const hours = parseFloat(extraMatch[1]);
    if (isNaN(hours) || hours <= 0) return sendMessage(chatId, `❌ Invalid. Example: <code>galina extra 1.5h</code>`);
    const { error } = await sb.from('exceptions').insert({ date: todayStr(), type: 'galina-extra', hours });
    if (error) return sendMessage(chatId, `❌ Error: ${error.message}`);
    return sendMessage(chatId, `✅ Logged: <b>Galina extra ${hours}h</b> today (+€${Math.round(hours * 10)})\nDate: ${todayStr()}`);
  }

  const abelBuyMatch = text.trim().match(/^abel buy\s+([\d.]+)\s+(.+)$/i);
  if (abelBuyMatch) {
    const amount = parseFloat(abelBuyMatch[1]);
    const description = abelBuyMatch[2].trim();
    if (isNaN(amount) || amount <= 0) return sendMessage(chatId, `❌ Invalid. Example: <code>abel buy 12.50 dog food</code>`);
    const { error } = await sb.from('exceptions').insert({ date: todayStr(), type: 'abel-buy', amount, description });
    if (error) return sendMessage(chatId, `❌ Error: ${error.message}`);
    return sendMessage(chatId, `✅ Logged: <b>Abel bought</b> ${description} — €${amount.toFixed(2)}\nDate: ${todayStr()}`);
  }

  const galinaBuyMatch = text.trim().match(/^galina buy\s+([\d.]+)\s+(.+)$/i);
  if (galinaBuyMatch) {
    const amount = parseFloat(galinaBuyMatch[1]);
    const description = galinaBuyMatch[2].trim();
    if (isNaN(amount) || amount <= 0) return sendMessage(chatId, `❌ Invalid. Example: <code>galina buy 8 washing powder</code>`);
    const { error } = await sb.from('exceptions').insert({ date: todayStr(), type: 'galina-buy', amount, description });
    if (error) return sendMessage(chatId, `❌ Error: ${error.message}`);
    return sendMessage(chatId, `✅ Logged: <b>Galina bought</b> ${description} — €${amount.toFixed(2)}\nDate: ${todayStr()}`);
  }

  if (msg === 'undo') {
    const { data, error } = await sb.from('exceptions')
      .select('*').order('created_at', { ascending: false }).limit(1);
    if (error || !data?.length) return sendMessage(chatId, `❌ Nothing to undo.`);
    const last = data[0];
    const labels: Record<string, string> = {
      'abel-sick':    'Abel sick',
      'abel-double':  'Abel 2x walk',
      'abel-buy':     `Abel bought ${last.description} €${last.amount}`,
      'galina-sick':  'Galina skipped',
      'galina-extra': `Galina extra ${last.hours}h`,
      'galina-buy':   `Galina bought ${last.description} €${last.amount}`,
    };
    await sb.from('exceptions').delete().eq('id', last.id);
    return sendMessage(chatId, `↩️ Removed: <b>${labels[last.type] || last.type}</b> on ${last.date}`);
  }

  if (msg === 'list') {
    const now = new Date(); const y = now.getFullYear(), m = now.getMonth();
    const { data } = await sb.from('exceptions').select('*')
      .gte('date', `${y}-${pad(m+1)}-01`).lte('date', `${y}-${pad(m+1)}-${pad(daysInMonth(y,m))}`).order('date');
    if (!data?.length) return sendMessage(chatId, `📋 No exceptions logged this month.`);
    const lines = data.map((e: any) => {
      if (e.type==='abel-sick')    return `• ${e.date}  Abel sick −€15`;
      if (e.type==='abel-double')  return `• ${e.date}  Abel 2x +€10`;
      if (e.type==='abel-buy')     return `• ${e.date}  Abel bought: ${e.description} +€${parseFloat(e.amount).toFixed(2)}`;
      if (e.type==='galina-sick')  return `• ${e.date}  Galina skipped −€20`;
      if (e.type==='galina-extra') return `• ${e.date}  Galina extra ${e.hours}h +€${Math.round((e.hours||1)*10)}`;
      if (e.type==='galina-buy')   return `• ${e.date}  Galina bought: ${e.description} +€${parseFloat(e.amount).toFixed(2)}`;
      return `• ${e.date}  ${e.type}`;
    });
    return sendMessage(chatId, `<b>${MONTHS[m]} exceptions:</b>\n\n${lines.join('\n')}`);
  }

  if (msg === 'report') {
    const now = new Date(); const y = now.getFullYear(), m = now.getMonth();
    const { data } = await sb.from('exceptions').select('*')
      .gte('date', `${y}-${pad(m+1)}-01`).lte('date', `${y}-${pad(m+1)}-${pad(daysInMonth(y,m))}`);
    const days = daysInMonth(y,m), gd = galDays(y,m), ab = days*15, gb = gd*20;
    let aa=0, ga=0, aSick=0, aDbl=0, gSick=0, gExH=0;
    const abelPurchases: {desc:string, amt:number}[] = [];
    const galinaPurchases: {desc:string, amt:number}[] = [];

    (data||[]).forEach((e: any) => {
      if      (e.type==='abel-sick')    { aa-=15; aSick++; }
      else if (e.type==='abel-double')  { aa+=10; aDbl++; }
      else if (e.type==='abel-buy')     { const a=parseFloat(e.amount)||0; aa+=a; abelPurchases.push({desc:e.description, amt:a}); }
      else if (e.type==='galina-sick')  { ga-=20; gSick++; }
      else if (e.type==='galina-extra') { const a=Math.round((parseFloat(e.hours)||1)*10); ga+=a; gExH+=parseFloat(e.hours)||1; }
      else if (e.type==='galina-buy')   { const a=parseFloat(e.amount)||0; ga+=a; galinaPurchases.push({desc:e.description, amt:a}); }
    });

    const at=ab+aa, gt=gb+ga;
    let r = `<b>📊 ${MONTHS[m]} ${y}</b>\n\n`;

    r += `<b>Abel</b>\n${days} days × €15 = €${ab}`;
    if (aSick) r += `\nSick (${aSick} × −€15) = −€${aSick*15}`;
    if (aDbl)  r += `\nDouble walks (${aDbl} × +€10) = +€${aDbl*10}`;
    if (abelPurchases.length) {
      const total = abelPurchases.reduce((s,p)=>s+p.amt, 0);
      r += `\nPurchases (+€${total.toFixed(2)}):\n` + abelPurchases.map(p=>`  · ${p.desc} €${p.amt.toFixed(2)}`).join('\n');
    }
    r += `\n<b>Total: €${at.toFixed(2)}</b>\n\n`;

    r += `<b>Galina</b>\n${gd} visits × €20 = €${gb}`;
    if (gSick) r += `\nSkipped (${gSick} × −€20) = −€${gSick*20}`;
    if (gExH)  r += `\nExtra hours (${gExH}h × €10) = +€${Math.round(gExH*10)}`;
    if (galinaPurchases.length) {
      const total = galinaPurchases.reduce((s,p)=>s+p.amt, 0);
      r += `\nPurchases (+€${total.toFixed(2)}):\n` + galinaPurchases.map(p=>`  · ${p.desc} €${p.amt.toFixed(2)}`).join('\n');
    }
    r += `\n<b>Total: €${gt.toFixed(2)}</b>\n\n`;
    r += `💰 <b>Grand total: €${(at+gt).toFixed(2)}</b>`;

    return sendMessage(chatId, r);
  }

  return sendMessage(chatId, `🤔 Didn't understand that. Send <code>help</code> to see all commands.`);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('OK');
  try {
    const body = await req.json();
    const message = body?.message;
    if (!message) return new Response('OK');
    const userId = message.from?.id;
    const chatId = message.chat?.id;
    const text   = message.text || '';
    if (!ALLOWED_USERS.includes(userId)) {
      await sendMessage(chatId, `⛔ You are not authorized.`);
      return new Response('OK');
    }
    await handleMessage(userId, chatId, text);
  } catch(e) {
    console.error('Error:', e);
  }
  return new Response('OK');
});
