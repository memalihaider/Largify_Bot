# Largify WhatsApp Automation Bot

A standalone WhatsApp bot service that runs on your VPS and connects to the Largify portal.

## How It Works

```
[WhatsApp User] → [This Bot on VPS] → [Portal Webhook] → [Portal processes & returns reply] → [Bot sends reply]
[Portal UI] → [POST /api/send on this Bot] → [Bot sends message to WhatsApp]
```

## Setup

### 1. Install on your VPS

```bash
# Clone or upload the whatsapp-bot/ folder to your VPS
cd whatsapp-bot
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
nano .env
```

Fill in:
- `PORTAL_WEBHOOK_URL` — Your Largify portal URL + `/api/whatsapp/webhook`  
  Example: `https://largifysolutions.com/api/whatsapp/webhook`
- `API_KEY` — A random secret string. Must match the API Key in portal's Marketing → Settings → WhatsApp Bot
- `PORT` — Port to run on (default: 3001)

### 3. Start the bot

```bash
npm start
```

On first run, a **QR code** will appear in the terminal. Scan it with WhatsApp on your phone:
1. Open WhatsApp → Settings → Linked Devices → Link a Device
2. Scan the QR code in terminal

The session is persisted in `./wa-session/`, so you won't need to re-scan unless you log out.

### 4. Configure the portal

In your Largify portal, go to **Marketing → Settings → WhatsApp Bot**:
- **VPS Bot URL**: `http://YOUR_VPS_IP:3001` (or your domain)
- **API Key**: Same key you set in `.env`
- Toggle **Bot Active** to on

## API Endpoints

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/health` | GET | None | Bot connection status |
| `/qr` | GET | None | Get QR code for initial scan |
| `/api/send` | POST | Bearer API_KEY | Send message to a WhatsApp number |
| `/api/restart` | POST | Bearer API_KEY | Restart the bot |

### Send Message Example

```bash
curl -X POST http://localhost:3001/api/send \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -d '{"phone": "+1234567890", "message": "Hello from Largify!"}'
```

## Running with PM2 (Production)

```bash
# Install PM2
npm install -g pm2

# Start with PM2
pm2 start index.js --name largify-whatsapp

# Auto-start on reboot
pm2 startup
pm2 save

# View logs
pm2 logs largify-whatsapp
```

## Running with systemd

Create `/etc/systemd/system/largify-whatsapp.service`:

```ini
[Unit]
Description=Largify WhatsApp Bot
After=network.target

[Service]
Type=simple
User=your-user
WorkingDirectory=/path/to/whatsapp-bot
ExecStart=/usr/bin/node index.js
Restart=on-failure
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable largify-whatsapp
sudo systemctl start largify-whatsapp
```

## Firewall

Open the bot port only for your portal's IP:

```bash
# UFW example
sudo ufw allow from YOUR_PORTAL_IP to any port 3001
```

## Troubleshooting

- **QR not appearing**: Delete `./wa-session/` and restart
- **Session expired**: Delete `./wa-session/` and re-scan QR
- **Webhook errors**: Check `PORTAL_WEBHOOK_URL` is correct and portal is accessible from VPS
- **Puppeteer issues on VPS**: Install Chrome dependencies:
  ```bash
  sudo apt-get install -y libgbm-dev gconf-service libxext6 libxfixes3 libxi6 \
    libxrandr2 libxrender1 libcairo2 libcups2 libdbus-1-3 libexpat1 \
    libfontconfig1 libgcc1 libgconf-2-4 libgdk-pixbuf2.0-0 libglib2.0-0 \
    libgtk-3-0 libnspr4 libpango-1.0-0 libpangocairo-1.0-0 libstdc++6 \
    libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxcursor1 libxdamage1 \
    libxss1 libxtst6 libappindicator1 libnss3 lsb-release xdg-utils wget
  ```
