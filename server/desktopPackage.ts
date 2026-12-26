import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export type TargetOs = 'windows' | 'macos' | 'linux';

function safeAppUrl(raw?: string): string {
  const fallback = process.env.APP_URL || 'http://localhost:3000';
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // ignore invalid URL
  }
  return fallback;
}

function buildElectronMain(appUrl: string): string {
  return `const { app, BrowserWindow, Menu, shell } = require('electron');

const CHORDCODE_URL = process.env.CHORDCODE_URL || ${JSON.stringify(appUrl)};

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    title: 'Glyder — Unified Developer Workspace',
    backgroundColor: '#f7faf8',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.loadURL(CHORDCODE_URL);

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const menu = Menu.buildFromTemplate([
    {
      label: 'Glyder',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
`;
}

export function buildDesktopArchive(targetOs: TargetOs, originUrl?: string): { buffer: Buffer; filename: string } {
  const appUrl = safeAppUrl(originUrl);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'glyder-desktop-'));
  const bundleDir = path.join(tmpDir, 'glyder-desktop');
  fs.mkdirSync(bundleDir, { recursive: true });

  const pkg = {
    name: 'glyder-desktop',
    productName: 'Glyder',
    version: '1.0.0',
    description: 'Glyder — Your entire development world. One workspace.',
    main: 'electron-main.cjs',
    scripts: {
      start: 'electron .',
      'build:win': 'electron-builder --win',
      'build:mac': 'electron-builder --mac',
      'build:linux': 'electron-builder --linux',
    },
    devDependencies: {
      electron: '^33.0.0',
      'electron-builder': '^25.0.0',
    },
    build: {
      appId: 'dev.chord.glyder',
      productName: 'Glyder',
      files: ['electron-main.cjs', 'package.json'],
      win: { target: 'nsis' },
      mac: { target: 'dmg' },
      linux: { target: ['AppImage', 'deb'] },
    },
  };

  fs.writeFileSync(path.join(bundleDir, 'package.json'), JSON.stringify(pkg, null, 2), 'utf-8');
  fs.writeFileSync(path.join(bundleDir, 'electron-main.cjs'), buildElectronMain(appUrl), 'utf-8');

  const winBat = `@echo off\r\ntitle Glyder Desktop\r\necho Starting Glyder Desktop...\r\nif not exist node_modules call npm install\r\ncall npm start\r\n`;
  const macCmd = `#!/usr/bin/env bash\nset -e\ncd "$(dirname "$0")"\n[ -d node_modules ] || npm install\nnpm start\n`;
  const linuxSh = `#!/usr/bin/env bash\nset -e\ncd "$(dirname "$0")"\n[ -d node_modules ] || npm install\nnpm start\n`;

  fs.writeFileSync(path.join(bundleDir, 'launch-windows.bat'), winBat, 'utf-8');
  fs.writeFileSync(path.join(bundleDir, 'launch-macos.command'), macCmd, { mode: 0o755 });
  fs.writeFileSync(path.join(bundleDir, 'launch-linux.sh'), linuxSh, { mode: 0o755 });

  const readme = `# Glyder Desktop (${targetOs})

Your entire development world. One workspace.

## Quick Launch
1. Extract this archive.
2. Make sure Node.js 18+ is installed.
3. Run the launcher for your system:
   - **Windows**: Double-click \`launch-windows.bat\`
   - **macOS**: Double-click \`launch-macos.command\` (or run \`chmod +x launch-macos.command && ./launch-macos.command\`)
   - **Linux**: Run \`chmod +x launch-linux.sh && ./launch-linux.sh\`

## Build Native Installers (.exe / .dmg / .AppImage)
\`\`\`bash
npm install
npm run build:win    # Windows installer
npm run build:mac    # macOS .dmg
npm run build:linux  # Linux AppImage & .deb
\`\`\`

Default workspace URL: ${appUrl}
Override anytime with \`GLYDER_URL=http://localhost:3000 npm start\`.
`;
  fs.writeFileSync(path.join(bundleDir, 'README.md'), readme, 'utf-8');

  const archiveName = `glyder-desktop-${targetOs}.tar.gz`;
  const archivePath = path.join(tmpDir, archiveName);

  try {
    execFileSync('tar', ['-czf', archivePath, '-C', tmpDir, 'glyder-desktop']);
    const buffer = fs.readFileSync(archivePath);
    return { buffer, filename: archiveName };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function buildQuickLauncher(targetOs: TargetOs, originUrl?: string): { content: string; filename: string; mime: string } {
  const appUrl = safeAppUrl(originUrl);
  if (targetOs === 'windows') {
    return {
      filename: 'Glyder-Launcher.bat',
      mime: 'application/octet-stream',
      content: `@echo off\r\ntitle Glyder Launcher\r\nwhere msedge >nul 2>nul && (start "" msedge --app=${appUrl} & exit /b 0)\r\nwhere chrome >nul 2>nul && (start "" chrome --app=${appUrl} & exit /b 0)\r\nstart "" "${appUrl}"\r\n`,
    };
  }
  if (targetOs === 'macos') {
    return {
      filename: 'Glyder-Launcher.command',
      mime: 'application/octet-stream',
      content: `#!/usr/bin/env bash\nif [ -d "/Applications/Google Chrome.app" ]; then\n  open -na "Google Chrome" --args --app="${appUrl}"\nelse\n  open "${appUrl}"\nfi\n`,
    };
  }
  return {
    filename: 'glyder.desktop',
    mime: 'application/x-desktop',
    content: `[Desktop Entry]\nName=Glyder\nComment=Your entire development world. One workspace.\nExec=xdg-open ${appUrl}\nType=Application\nCategories=Development;IDE;\nTerminal=false\n`,
  };
}
