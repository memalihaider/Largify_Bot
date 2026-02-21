/**
 * Largify WhatsApp Automation Bot
 * ================================
 * Runs on VPS, connects to WhatsApp via whatsapp-web.js,
 * and communicates with the Largify portal via webhooks.
 *
 * Flow:
 *   1. Bot receives WhatsApp message
 *   2. Forwards to portal webhook → /api/whatsapp/webhook
 *   3. Portal processes (question flows, lead matching, etc.)
 *   4. Portal returns botReply
 *   5. Bot sends botReply back to the WhatsApp contact
 *
 *   Portal can also send messages via → POST /api/send on this bot
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;
const PORTAL_WEBHOOK_URL = process.env.PORTAL_WEBHOOK_URL;
const API_KEY = process.env.API_KEY;

if (!PORTAL_WEBHOOK_URL || !API_KEY) {
  console.error('Missing PORTAL_WEBHOOK_URL or API_KEY in .env');
  process.exit(1);
}

// ── WhatsApp Client ──────────────────────────────────────────────

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: './wa-session' }),
  puppeteer: {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  },
});

let isReady = false;
let qrCode = null;

client.on('qr', (qr) => {
  qrCode = qr;
  console.log('\n📱 Scan this QR code with WhatsApp:\n');
  qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
  isReady = true;
  qrCode = null;
  console.log('✅ WhatsApp bot is ready!');
});

client.on('authenticated', () => {
  console.log('🔐 WhatsApp authenticated');
});

client.on('auth_failure', (msg) => {
  console.error('❌ Auth failure:', msg);
});

client.on('disconnected', (reason) => {
  isReady = false;
  console.log('🔌 Disconnected:', reason);
  // Auto-reconnect after 5s
  setTimeout(() => {
    console.log('♻️  Reconnecting...');
    client.initialize();
  }, 5000);
});

// ── Incoming Message Handler ─────────────────────────────────────

client.on('message', async (msg) => {
  // Ignore group messages, status broadcasts, and own messages
  if (msg.from.includes('@g.us') || msg.from === 'status@broadcast' || msg.fromMe) return;

  const phone = msg.from.replace('@c.us', '');
  const contact = await msg.getContact();
  const name = contact.pushname || contact.name || '';

  console.log(`📩 ${phone} (${name}): ${msg.body}`);

  try {
    // Forward to portal webhook
    const response = await fetch(PORTAL_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone,
        name,
        message: msg.body,
        messageType: msg.type || 'text',
        apiKey: API_KEY,
      }),
    });

    const result = await response.json();

    // Send bot reply if portal returned one
    if (result.botReply) {
      await client.sendMessage(msg.from, result.botReply);
      console.log(`🤖 → ${phone}: ${result.botReply.substring(0, 80)}...`);
    }
  } catch (err) {
    console.error('❌ Webhook error:', err.message);
    // Send a fallback message so the user isn't left hanging
    try {
      await client.sendMessage(
        msg.from,
        'Sorry, I\'m experiencing a temporary issue. A team member will get back to you shortly!'
      );
    } catch (_) {}
  }
});

// ── API Endpoints ────────────────────────────────────────────────

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: isReady ? 'connected' : 'disconnected',
    qrPending: !!qrCode,
    uptime: process.uptime(),
  });
});

// Get QR code (for initial setup)
app.get('/qr', (req, res) => {
  if (isReady) return res.json({ status: 'already_connected' });
  if (!qrCode) return res.json({ status: 'waiting_for_qr' });
  res.json({ status: 'qr_ready', qr: qrCode });
});

// Send message endpoint (called by portal)
app.post('/api/send', async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || authHeader !== `Bearer ${API_KEY}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (!isReady) {
    return res.status(503).json({ error: 'WhatsApp not connected' });
  }

  const { phone, message } = req.body;
  if (!phone || !message) {
    return res.status(400).json({ error: 'phone and message required' });
  }

  try {
    // Ensure phone is in WhatsApp format
    const chatId = phone.replace(/\D/g, '') + '@c.us';
    await client.sendMessage(chatId, message);
    console.log(`📤 → ${phone}: ${message.substring(0, 80)}...`);
    res.json({ success: true });
  } catch (err) {
    console.error('Send error:', err.message);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

// Restart bot (useful for re-auth)
app.post('/api/restart', async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || authHeader !== `Bearer ${API_KEY}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    isReady = false;
    await client.destroy();
    setTimeout(() => client.initialize(), 2000);
    res.json({ success: true, message: 'Bot restarting...' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Start ────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`🚀 WhatsApp bot API running on port ${PORT}`);
  console.log(`📡 Portal webhook: ${PORTAL_WEBHOOK_URL}`);
  console.log('');
  client.initialize();
});
