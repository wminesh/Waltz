# Waltz — PM Second Brain

Local-first Next.js + SQLite workspace for Projects, Thin Slices, Meetings, Decisions, Stakeholders, and Tasks.

## One-Command Setup on a New Mac (Auto-Starts on Login)

After cloning from GitHub on another Mac:

```bash
git clone https://github.com/wminesh/Waltz.git
cd Waltz
./scripts/setup-mac.sh
```

This installs dependencies, builds the production app, and registers a macOS `launchd` service (`~/Library/LaunchAgents/com.waltz.app.plist`) so `http://localhost:3000` is always running after every reboot.

To install it as a standalone Dock/app window:
- **Chrome / Edge**: Menu → **Save and Share** → **Install page as app…**
- **Safari**: **File** → **Add to Dock…**

## Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).
