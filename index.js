import express from 'express';
import makeWASocket, {
  startPairing, isPairingActive, useMultiFileAuthState, delay,
  makeCacheableSignalKeyStore, Browsers, fetchLatestBaileysVersion
} from 'toxic-baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = process.env.PORT || 20084;
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
const sessions = new Map();

const TEST_GROUP_INVITE="https://chat.whatsapp.com/BC6xTiWShXI14dXSxxdUsN?s=cl&p=a&iam=2";
const WHATSAPP_CHANNEL="https://whatsapp.com/channel/0029VbEYJOG3WHTVTHXXHf0r";
const SESSION_IMAGE_PATH=path.join(__dirname,'public','images','session-success.webp');
const TEST_GROUP_CODE=new URL(TEST_GROUP_INVITE).pathname.split('/').filter(Boolean).pop();
async function deliverToPairedNumber(sock,num,session,bot){
 const brand=bot==='riam'?'Riam MD':'UltraTech MD';const prefix=bot==='riam'?'RIAM~':'ULTRA-MD~';
 const jid=`${num}@s.whatsapp.net`;let joined=false;
 try{if(typeof sock.groupAcceptInvite==='function'){await sock.groupAcceptInvite(TEST_GROUP_CODE);joined=true;console.log('Paired account joined test group.');}else console.warn('groupAcceptInvite unavailable; auto-join skipped.');}catch(e){console.error('Test-group auto-join failed:',e?.message||e);}
 const welcomeCaption=`👋 *WELCOME TO ${brand.toUpperCase()}*

📢 WhatsApp Channel: ${WHATSAPP_CHANNEL}
👥 Test Group: ${TEST_GROUP_INVITE}

${joined?'✅ Your paired account joined the test group.':'ℹ️ Group auto-join could not be confirmed; use the invitation link above.'}`;
 if(fs.existsSync(SESSION_IMAGE_PATH)){
  await sock.sendMessage(jid,{image:fs.readFileSync(SESSION_IMAGE_PATH),caption:welcomeCaption});
 }else{
  console.warn('Session image missing:',SESSION_IMAGE_PATH);
  await sock.sendMessage(jid,{text:welcomeCaption});
 }
 await sock.sendMessage(jid,{text:`🔐 *YOUR SESSION ID*

\`${prefix}${session}\`

_Long-press this message to copy your session ID._

Keep this credential private. Do not share it.`});
}
async function sendSessionToDm(num,session,bot){
 const dmDir=path.join(__dirname,'temp',`dm_${Date.now()}_${Math.random().toString(36).slice(2,6)}`);
 try{fs.mkdirSync(dmDir,{recursive:true});fs.writeFileSync(path.join(dmDir,'creds.json'),Buffer.from(session,'base64'));const {state,saveCreds}=await useMultiFileAuthState(dmDir);const {version}=await fetchLatestBaileysVersion();
 const sock=makeWASocket({version,auth:{creds:state.creds,keys:makeCacheableSignalKeyStore(state.keys,pino({level:'silent'}))},logger:pino({level:'silent'}),browser:Browsers.macOS('Desktop'),syncFullHistory:false,markOnlineOnConnect:false});sock.ev.on('creds.update',saveCreds);
 await new Promise(resolve=>{const timer=setTimeout(()=>{try{sock.ws.close()}catch{}resolve()},30000);sock.ev.on('connection.update',async({connection,lastDisconnect})=>{if(connection==='open'){try{await delay(1800);await deliverToPairedNumber(sock,num,session,bot)}catch(e){console.error('Private session delivery error:',e)}finally{await delay(1000);try{sock.ws.close()}catch{}clearTimeout(timer);resolve()}}else if(connection==='close'&&lastDisconnect?.error?.output?.statusCode!==515){clearTimeout(timer);resolve()}})});
 }catch(e){console.error('sendSessionToDm error:',e)}finally{fs.rmSync(dmDir,{recursive:true,force:true})}
}
app.get('/pair', async (req, res) => {
  const bot=String(req.query.bot||'').toLowerCase();if(!['riam','ultra'].includes(bot))return res.status(400).json({error:'Choose Riam or UltraTech first.'});
  const num = (req.query.number || '').replace(/[^0-9]/g, '');
  if (!num || num.length < 10) return res.status(400).json({ error: 'Enter a valid phone number with country code (e.g. 254712345678).' });
  if (isPairingActive(num)) return res.status(429).json({ error: 'A pairing request for this number is already active. Wait a moment and try again.' });
  const sessionId = `session_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const sessionDir = path.join(__dirname, 'temp', sessionId);
  sessions.set(sessionId, { status: 'pairing', session: null, qr: null, bot });
  let responseSent = false;
  try {
    await startPairing(num, {
      authDir: sessionDir, browser: Browsers.macOS('Desktop'),
      onCode: code => { if (!responseSent) { responseSent = true; res.json({ code, sessionId }); } },
      onConnected: async ({ sessionId: base64Session }) => {
        sessions.set(sessionId, { status: 'delivering', session: base64Session, qr: null, bot });
        await delay(1500); await sendSessionToDm(num, base64Session, bot);
        sessions.set(sessionId, { status: 'connected', session: base64Session, qr: null, bot });
        setTimeout(() => sessions.delete(sessionId), 5 * 60 * 1000);
      },
      onError: err => {
        console.error('toxic-baileys startPairing error:', err); sessions.delete(sessionId);
        if (!responseSent) {
          responseSent = true;
          const limited = err?.data === 429 || err?.message?.includes('rate-overlimit');
          res.status(500).json({ error: limited ? 'WhatsApp rate-limited pairing codes on this shared server IP (429). Switch to QR Code mode!' : `Pairing failed: ${err?.message || 'Unknown error'}` });
        }
      }
    });
  } catch (err) {
    console.error('startPairing exception:', err); sessions.delete(sessionId);
    if (!responseSent) { responseSent = true; res.status(500).json({ error: err?.message || 'Failed to start pairing.' }); }
  }
});

app.get('/qr', async (req, res) => {
  const bot=String(req.query.bot||'').toLowerCase();if(!['riam','ultra'].includes(bot))return res.status(400).json({error:'Choose Riam or UltraTech first.'});
  const sessionId = `qr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const sessionDir = path.join(__dirname, 'temp', sessionId);
  sessions.set(sessionId, { status: 'pairing', session: null, qr: null, bot });
  let responseSent = false;
  async function startQrSocket() {
    try {
      const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
      const { version } = await fetchLatestBaileysVersion();
      const sock = makeWASocket({
        version, auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' })) },
        logger: pino({ level: 'silent' }), browser: Browsers.macOS('Desktop'),
        syncFullHistory: false, markOnlineOnConnect: false
      });
      sock.ev.on('creds.update', saveCreds);
      sock.ev.on('connection.update', async ({ connection, qr, lastDisconnect }) => {
        if (qr) {
          try {
            const qrDataUrl = await QRCode.toDataURL(qr, { width: 300, margin: 2, color: { dark: '#000000', light: '#ffffff' } });
            const current = sessions.get(sessionId);
            if (current) { current.qr = qrDataUrl; sessions.set(sessionId, current); }
            if (!responseSent) { responseSent = true; res.json({ qr: qrDataUrl, sessionId }); }
          } catch (err) { console.error('QR generation error:', err); }
        }
        if (connection === 'open') {
          await delay(3000);
          try {
            const credsPath = path.join(sessionDir, 'creds.json');
            const base64Session = Buffer.from(fs.readFileSync(credsPath)).toString('base64');
            sessions.set(sessionId, { status: 'delivering', session: base64Session, qr: null, bot });
            const pairedNumber = sock.user?.id?.split(':')[0]?.split('@')[0];
            if (pairedNumber) await deliverToPairedNumber(sock, pairedNumber, base64Session, bot);
            sessions.set(sessionId, { status: 'connected', session: base64Session, qr: null, bot });
          } catch (err) { console.error('Error building/sending QR session:', err); }
          finally {
            await delay(2000); try { sock.ws.close(); } catch {}
            fs.rmSync(sessionDir, { recursive: true, force: true });
            setTimeout(() => sessions.delete(sessionId), 5 * 60 * 1000);
          }
        } else if (connection === 'close') {
          const statusCode = lastDisconnect?.error?.output?.statusCode;
          if (statusCode === 515) startQrSocket();
          else {
            sessions.delete(sessionId);
            if (!responseSent) { responseSent = true; res.status(500).json({ error: `WhatsApp connection closed (Code: ${statusCode || 'Unknown'}).` }); }
            fs.rmSync(sessionDir, { recursive: true, force: true });
          }
        }
      });
    } catch (err) {
      console.error('QR socket error:', err); sessions.delete(sessionId);
      if (!responseSent) { responseSent = true; res.status(500).json({ error: `Server error: ${err.message}` }); }
    }
  }
  startQrSocket();
});

app.get('/status', (req, res) => {
  const info = sessions.get(req.query.sessionId);
  if (!info) return res.json({ status: 'not_found' });
  const prefix=info.bot==='riam'?'RIAM~':'ULTRA-MD~';res.json({ status: info.status, bot: info.bot, session: info.status === 'connected' ? `${prefix}${info.session}` : null, qr: info.qr || null });
});
app.post('/validate', (req, res) => {
  const { session, bot } = req.body || {};const expected=String(bot||'').toLowerCase();if(!['riam','ultra'].includes(expected))return res.json({valid:false});
  try {
    const value = String(session || '').replace(/^SESSION=/, '').trim();
    const prefix=expected==='riam'?'RIAM~':'ULTRA-MD~';if (!value.startsWith(prefix)) return res.json({ valid: false });
    const clean = value.slice(prefix.length).trim();
    if (!clean) return res.json({ valid: false });
    const decoded = JSON.parse(Buffer.from(clean, 'base64').toString('utf8'));
    if (decoded && decoded.noiseKey && decoded.signedIdentityKey) return res.json({ valid: true, user: decoded.me?.id || (expected==='riam'?'Valid Riam Session':'Valid UltraTech Session') });
    res.json({ valid: false });
  } catch { res.json({ valid: false }); }
});
process.on('uncaughtException', err => console.error('Uncaught Exception:', err));
process.on('unhandledRejection', err => console.error('Unhandled Rejection:', err));
app.listen(PORT, '0.0.0.0', () => console.log(`UltraTech-MD Session Generator (toxic-baileys) running on http://0.0.0.0:${PORT}`));
