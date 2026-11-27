// Simula N tavoli (telefoni) collegati a QuizLive: si iscrivono e rispondono in modo casuale quando la regia apre le risposte.
//
// Uso (dalla cartella frontend, dopo "npm install"):
//   node tools/simulate-players.mjs --users=50
//
// Opzioni (tutte facoltative):
//   --url=http://localhost:8080   indirizzo del sito (o l'URL pubblico di Tailscale Funnel)
//   --users=50                    numero di tavoli simulati (max 60 con la configurazione di default)
//   --prefix=Bot                  prefisso dei nickname: Bot01, Bot02, ...
//   --min=500 --max=8000          ritardo casuale della risposta, in millisecondi
//   --ramp=150                    pausa tra un'iscrizione e la successiva, in millisecondi
//   --double=true                 ogni bot invia la risposta due volte (prova della protezione dal doppio invio)
//   --chaos=true                  ogni 8 secondi un bot a caso si disconnette e si riconnette (prova della riconnessione)
//
// I token di sessione si salvano in .sim-sessions.json: rilanciando lo script i bot riprendono gli stessi tavoli.
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? 'true']; }),
);
const N = Number(args.users ?? 50);
const BASE = String(args.url ?? 'http://localhost:8080').replace(/\/$/, '');
const PREFIX = String(args.prefix ?? 'Bot');
const MIN = Number(args.min ?? 500);
const MAX = Number(args.max ?? 8000);
const RAMP = Number(args.ramp ?? 150);
const DOUBLE = args.double === 'true';
const CHAOS = args.chaos === 'true';
const SESSION_FILE = '.sim-sessions.json';

const FIRST = ['Mario', 'Luca', 'Giulia', 'Sara', 'Paolo', 'Anna', 'Marco', 'Elena', 'Franco', 'Chiara'];
const LAST = ['Rossi', 'Bianchi', 'Verdi', 'Neri', 'Ferrari', 'Esposito', 'Romano', 'Gallo', 'Costa', 'Fontana'];

const sessions = existsSync(SESSION_FILE) ? JSON.parse(readFileSync(SESSION_FILE, 'utf8')) : {};
const saveSessions = () => writeFileSync(SESSION_FILE, JSON.stringify(sessions, null, 1));
const rand = (a, b) => a + Math.random() * (b - a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = {};
const count = (k) => { stats[k] = (stats[k] ?? 0) + 1; };
const bots = [];

function onState(bot, s) {
  bot.phase = s.phase;
  if (s.phase !== 'AnswersOpen') { bot.scheduled = null; return; }
  if (s.questionId && s.myAnswer == null && bot.scheduled !== s.questionId) {
    bot.scheduled = s.questionId;
    setTimeout(() => answer(bot, s.questionId), rand(MIN, MAX));
  }
}

async function answer(bot, questionId) {
  if (bot.scheduled !== questionId || bot.dead) return;   // domanda chiusa nel frattempo: come un telefono con i pulsanti spenti
  const label = 'ABCD'[Math.floor(Math.random() * 4)];
  const send = () => bot.conn.invoke('SubmitAnswer', { questionId, label, clientRequestId: randomUUID() });
  try {
    count((await send()).status);
    if (DOUBLE) count('doppio invio -> ' + (await send()).status);
  } catch (e) {
    count('errore'); console.error(`${bot.nick}: invio fallito - ${e.message}`);
  }
}

async function join(bot) {
  const token = sessions[bot.nick];
  let r;
  if (token) {
    try { r = await bot.conn.invoke('Rejoin', { nickname: bot.nick, sessionToken: token }); } catch { /* ripiega sulla registrazione */ }
  }
  r ??= await bot.conn.invoke('RegisterTeam', { nickname: bot.nick, spokespersonName: bot.spokes, tableNumber: bot.table });
  sessions[bot.nick] = r.sessionToken;
  bot.token = r.sessionToken;
  onState(bot, r.state);
}

async function startBot(i) {
  const bot = {
    nick: `${PREFIX}${String(i).padStart(2, '0')}`, table: i, dead: false, scheduled: null,
    spokes: `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) % LAST.length]}`,
  };
  bot.conn = new HubConnectionBuilder()
    .withUrl(`${BASE}/hub/quiz`)
    .withAutomaticReconnect([0, 1000, 2000, 5000, 10000])
    .configureLogging(LogLevel.Error)
    .build();
  bot.conn.on('PlayerStateUpdated', (s) => onState(bot, s));
  bot.conn.on('SessionInvalidated', (why) => { bot.dead = true; console.log(`${bot.nick}: sessione invalidata (${why})`); });
  bot.conn.onreconnected(() => join(bot).catch((e) => console.error(`${bot.nick}: rejoin fallito - ${e.message}`)));
  await bot.conn.start();
  await join(bot);
  bots.push(bot);
}

console.log(`Simulo ${N} tavoli su ${BASE}  (risposte tra ${MIN} e ${MAX} ms${DOUBLE ? ', doppio invio' : ''}${CHAOS ? ', disconnessioni casuali' : ''})`);
for (let i = 1; i <= N; i++) {
  try { await startBot(i); }
  catch (e) {
    count('iscrizione fallita');
    console.error(`${PREFIX}${String(i).padStart(2, '0')}: ${e.message}`);
    if (/NICKNAME_TAKEN|TABLE_TAKEN/.test(e.message))
      console.error('  -> esistono già tavoli con questo nome/numero: azzera la serata dall\'admin oppure usa --prefix=Altro');
  }
  await sleep(RAMP);
}
saveSessions();
if (bots.length === 0) { console.error('Nessun tavolo connesso: controlla che il sito sia avviato e che --url sia corretto.'); process.exit(1); }
console.log(`Connessi ${bots.length}/${N} tavoli. Ora guida la serata dall'admin. Ctrl+C per uscire.`);

setInterval(() => console.log(`[${new Date().toLocaleTimeString()}] connessi=${bots.filter((b) => !b.dead).length}  ${JSON.stringify(stats)}`), 5000);

if (CHAOS) {
  setInterval(async () => {
    const live = bots.filter((b) => !b.dead);
    if (!live.length) return;
    const bot = live[Math.floor(Math.random() * live.length)];
    try {
      await bot.conn.stop(); await sleep(rand(300, 2500)); await bot.conn.start(); await join(bot);
      count('riconnessioni');
    } catch (e) { console.error(`${bot.nick}: riconnessione fallita - ${e.message}`); }
  }, 8000);
}

process.on('SIGINT', async () => {
  saveSessions();
  await Promise.allSettled(bots.map((b) => b.conn.stop()));
  process.exit(0);
});