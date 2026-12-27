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

function buildIdeUrl(originUrl?: string): string {
  return `${safeAppUrl(originUrl)}/?mode=ide`;
}

function buildElectronMain(ideUrl: string): string {
  return `const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { app, BrowserWindow, Menu, shell } = require('electron');

const FALLBACK_URL = process.env.GLYDER_URL || process.env.CHORDCODE_URL || ${JSON.stringify(ideUrl)};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function startOfflineIdeServer(appDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      if (reqPath === '/api/health') {
        res.writeHead(404);
        res.end();
        return;
      }
      let filePath = path.join(appDir, reqPath === '/' ? 'index.html' : reqPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(appDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: 'http://127.0.0.1:' + addr.port + '/?mode=ide' });
    });
  });
}

let activeServer = null;

async function createWindow() {
  const appDir = path.join(__dirname, 'app');
  const localIndex = path.join(appDir, 'index.html');
  const iconPath = path.join(appDir, 'assets', 'glyder-logo.png');

  let targetUrl = process.env.GLYDER_URL || process.env.CHORDCODE_URL;
  if (!targetUrl && fs.existsSync(localIndex)) {
    const srv = await startOfflineIdeServer(appDir);
    activeServer = srv.server;
    targetUrl = srv.url;
  }

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    title: 'Glyder IDE',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#0b1412',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.loadURL(targetUrl || FALLBACK_URL);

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
  void createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});

app.on('window-all-closed', () => {
  if (activeServer) activeServer.close();
  if (process.platform !== 'darwin') app.quit();
});
`;
}

export function buildDesktopArchive(targetOs: TargetOs, originUrl?: string): { buffer: Buffer; filename: string; mime: string } {
  const ideUrl = buildIdeUrl(originUrl);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'glyder-desktop-'));
  const bundleDir = path.join(tmpDir, 'glyder-ide');
  fs.mkdirSync(bundleDir, { recursive: true });

  // Bundle compiled IDE dist/ if available so the desktop app runs 100% offline.
  const distDir = path.resolve(process.cwd(), 'dist');
  const hasOfflineDist = fs.existsSync(path.join(distDir, 'index.html'));
  if (hasOfflineDist) {
    fs.cpSync(distDir, path.join(bundleDir, 'app'), { recursive: true });
  }

  const pkg = {
    name: 'glyder-ide',
    productName: 'Glyder IDE',
    version: '1.0.0',
    description: 'Glyder IDE — Standalone Developer Code Editor',
    main: 'electron-main.cjs',
    scripts: {
      start: 'electron .',
      'build:win': 'electron-builder --win nsis portable',
      'build:mac': 'electron-builder --mac dmg',
      'build:linux': 'electron-builder --linux AppImage deb',
    },
    devDependencies: {
      electron: '^33.0.0',
      'electron-builder': '^25.0.0',
    },
    build: {
      appId: 'dev.chord.glyder',
      productName: 'Glyder IDE',
      directories: { output: 'dist-exe' },
      files: ['electron-main.cjs', 'app/**/*', 'package.json'],
      win: {
        target: [
          { target: 'nsis', arch: ['x64'] },
          { target: 'portable', arch: ['x64'] },
        ],
        artifactName: 'Glyder-${version}-${target}.${ext}',
      },
      nsis: {
        oneClick: false,
        allowToChangeInstallationDirectory: true,
        createDesktopShortcut: true,
        shortcutName: 'Glyder IDE',
      },
      mac: {
        target: ['dmg'],
        category: 'public.app-category.developer-tools',
        identity: null,
      },
      linux: {
        target: ['AppImage', 'deb'],
        category: 'Development',
      },
    },
  };

  fs.writeFileSync(path.join(bundleDir, 'package.json'), JSON.stringify(pkg, null, 2), 'utf-8');
  fs.writeFileSync(path.join(bundleDir, 'electron-main.cjs'), buildElectronMain(ideUrl), 'utf-8');

  const winBat = [
    '@echo off',
    'title Glyder IDE',
    'cd /d "%~dp0"',
    'if exist "dist-exe\\win-unpacked\\Glyder IDE.exe" (start "" "dist-exe\\win-unpacked\\Glyder IDE.exe" & exit /b 0)',
    'if exist "dist-exe\\Glyder-1.0.0-portable.exe" (start "" "dist-exe\\Glyder-1.0.0-portable.exe" & exit /b 0)',
    'if exist "node_modules\\.bin\\electron.cmd" (start "" "node_modules\\.bin\\electron.cmd" . & exit /b 0)',
    `where msedge >nul 2>nul && (start "" msedge --app="${ideUrl}" & exit /b 0)`,
    `where chrome >nul 2>nul && (start "" chrome --app="${ideUrl}" & exit /b 0)`,
    `start "" "${ideUrl}"`,
    '',
  ].join('\r\n');

  const winVbs = [
    'Set WshShell = CreateObject("WScript.Shell")',
    'strPath = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)',
    'WshShell.Run """" & strPath & "\\Glyder.bat""", 0, False',
    '',
  ].join('\r\n');

  const buildExeBat = [
    '@echo off',
    'title Build Glyder Windows EXE',
    'cd /d "%~dp0"',
    'call npm install --no-audit --no-fund',
    'call npm run build:win',
    'if exist "dist-exe" start "" "dist-exe"',
    'pause',
    '',
  ].join('\r\n');

  const macLaunch = `#!/usr/bin/env bash\ncd "$(dirname "$0")"\nif [ -x "node_modules/.bin/electron" ]; then\n  exec "node_modules/.bin/electron" .\nelif [ -d "/Applications/Google Chrome.app" ]; then\n  open -na "Google Chrome" --args --app="${ideUrl}"\nelse\n  open "${ideUrl}"\nfi\n`;
  const macBuildDmg = `#!/usr/bin/env bash\nset -e\ncd "$(dirname "$0")"\nnpm install --no-audit --no-fund\nnpm run build:mac\nopen dist-exe\n`;
  const linuxLaunch = `#!/usr/bin/env bash\ncd "$(dirname "$0")"\nif [ -x "node_modules/.bin/electron" ]; then\n  exec "node_modules/.bin/electron" .\nelif command -v google-chrome >/dev/null 2>&1; then\n  exec google-chrome --app="${ideUrl}"\nelif command -v chromium >/dev/null 2>&1; then\n  exec chromium --app="${ideUrl}"\nelse\n  exec xdg-open "${ideUrl}"\nfi\n`;
  const linuxBuildApp = `#!/usr/bin/env bash\nset -e\ncd "$(dirname "$0")"\nnpm install --no-audit --no-fund\nnpm run build:linux\necho "Installers saved inside dist-exe/"\n`;

  fs.writeFileSync(path.join(bundleDir, 'Glyder.bat'), winBat, 'utf-8');
  fs.writeFileSync(path.join(bundleDir, 'Glyder.vbs'), winVbs, 'utf-8');
  fs.writeFileSync(path.join(bundleDir, 'build-windows-exe.bat'), buildExeBat, 'utf-8');
  fs.writeFileSync(path.join(bundleDir, 'launch-macos.command'), macLaunch, { mode: 0o755 });
  fs.writeFileSync(path.join(bundleDir, 'build-macos-dmg.command'), macBuildDmg, { mode: 0o755 });
  fs.writeFileSync(path.join(bundleDir, 'launch-linux.sh'), linuxLaunch, { mode: 0o755 });
  fs.writeFileSync(path.join(bundleDir, 'build-linux-appimage.sh'), linuxBuildApp, { mode: 0o755 });

  const readme = `Glyder IDE Desktop (${targetOs})
================================

Opens straight into Glyder IDE (no marketing website).

1. Windows
   - Instant launch: Double-click "Glyder.vbs" (no console flash) or "Glyder.bat".
   - Native .exe installer & portable .exe: Double-click "build-windows-exe.bat" (Node.js 18+).

2. macOS
   - Instant launch: Right-click "launch-macos.command" -> Open (or run chmod +x launch-macos.command && ./launch-macos.command).
   - Native .dmg app: Run ./build-macos-dmg.command (Node.js 18+).

3. Linux
   - Instant launch: Run chmod +x launch-linux.sh && ./launch-linux.sh.
   - Native .AppImage & .deb: Run ./build-linux-appimage.sh (Node.js 18+).

${hasOfflineDist ? 'Offline IDE bundle is included inside app/.' : `Online IDE URL: ${ideUrl}`}
`;
  fs.writeFileSync(path.join(bundleDir, 'README.txt'), readme, 'utf-8');

  try {
    const archiveName = `glyder-ide-${targetOs}.zip`;
    const archivePath = path.join(tmpDir, archiveName);
    execFileSync('python3', [
      '-c',
      'import os, sys, zipfile\nroot, out = sys.argv[1], sys.argv[2]\nwith zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:\n  for dp, _, fns in os.walk(root):\n    for fn in fns:\n      fp = os.path.join(dp, fn)\n      arc = os.path.relpath(fp, os.path.dirname(root))\n      zi = zipfile.ZipInfo.from_file(fp, arc)\n      zi.compress_type = zipfile.ZIP_DEFLATED\n      if fn.endswith((".sh", ".command")):\n        zi.external_attr = (0o755 << 16)\n      with open(fp, "rb") as f:\n        z.writestr(zi, f.read())\n',
      bundleDir,
      archivePath,
    ]);
    const buffer = fs.readFileSync(archivePath);
    return { buffer, filename: archiveName, mime: 'application/zip' };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function buildQuickLauncher(targetOs: TargetOs, originUrl?: string): { content: string; filename: string; mime: string } {
  const ideUrl = buildIdeUrl(originUrl);
  if (targetOs === 'windows') {
    return {
      filename: 'Glyder-IDE.bat',
      mime: 'application/octet-stream',
      content: `@echo off\r\ntitle Glyder IDE\r\nwhere msedge >nul 2>nul && (start "" msedge --app="${ideUrl}" & exit /b 0)\r\nwhere chrome >nul 2>nul && (start "" chrome --app="${ideUrl}" & exit /b 0)\r\nstart "" "${ideUrl}"\r\n`,
    };
  }
  if (targetOs === 'macos') {
    return {
      filename: 'Glyder-IDE.command',
      mime: 'application/octet-stream',
      content: `#!/usr/bin/env bash\nif [ -d "/Applications/Google Chrome.app" ]; then\n  open -na "Google Chrome" --args --app="${ideUrl}"\nelse\n  open "${ideUrl}"\nfi\n`,
    };
  }
  return {
    filename: 'glyder-ide.desktop',
    mime: 'application/x-desktop',
    content: `[Desktop Entry]\nName=Glyder IDE\nComment=Standalone Glyder Code Editor\nExec=xdg-open "${ideUrl}"\nType=Application\nCategories=Development;IDE;\nTerminal=false\n`,
  };
}
