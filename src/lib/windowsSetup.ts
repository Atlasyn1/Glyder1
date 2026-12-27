function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

/**
 * Generates a single-file Windows setup script (`Glyder-IDE-Setup.bat`) that uses
 * Windows' built-in .NET C# compiler (csc.exe) to compile a real native Windows
 * executable (`%LOCALAPPDATA%\GlyderIDE\GlyderIDE.exe`), creates a Desktop shortcut,
 * and launches Glyder IDE immediately in its own standalone window. No zip required.
 */
export function buildWindowsExeSetupScript(ideUrl: string): string {
  const safeUrl = ideUrl.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

  const csharpLauncher = `using System;
using System.Diagnostics;
using System.IO;

internal static class GlyderLauncher {
  [STAThread]
  private static void Main() {
    string url = "${safeUrl}";
    string[] candidates = new string[] {
      Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "Edge", "Application", "msedge.exe"),
      Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "Edge", "Application", "msedge.exe"),
      Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Google", "Chrome", "Application", "chrome.exe"),
      Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Google", "Chrome", "Application", "chrome.exe"),
      Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Google", "Chrome", "Application", "chrome.exe")
    };

    foreach (string exe in candidates) {
      if (File.Exists(exe)) {
        try {
          Process.Start(new ProcessStartInfo {
            FileName = exe,
            Arguments = "--app=\\"" + url + "\\" --new-window",
            UseShellExecute = false
          });
          return;
        } catch {
          // try next browser
        }
      }
    }

    try {
      Process.Start(new ProcessStartInfo {
        FileName = url,
        UseShellExecute = true
      });
    } catch {
      // ignore launch failure
    }
  }
}
`;

  const csB64 = toBase64Utf8(csharpLauncher);

  return [
    '@echo off',
    'setlocal EnableExtensions',
    'title Glyder IDE Setup (Native .exe Installer)',
    `set "APP_URL=${ideUrl}"`,
    'set "INSTALL_DIR=%LOCALAPPDATA%\\GlyderIDE"',
    'set "EXE_PATH=%INSTALL_DIR%\\GlyderIDE.exe"',
    'set "CS_PATH=%INSTALL_DIR%\\GlyderLauncher.cs"',
    '',
    'echo.',
    'echo ===============================================',
    'echo   Glyder IDE - Native Windows Executable Setup',
    'echo ===============================================',
    'echo.',
    '',
    'if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"',
    '',
    'set "CSC="',
    'if exist "%SystemRoot%\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe" set "CSC=%SystemRoot%\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe"',
    'if not defined CSC if exist "%SystemRoot%\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe" set "CSC=%SystemRoot%\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe"',
    '',
    'if not defined CSC (',
    '  echo [Info] .NET C# compiler not found on this PC.',
    '  echo Launching Glyder IDE in standalone app window mode...',
    '  where msedge >nul 2>nul && (start "" msedge --app="%APP_URL%" --new-window & exit /b 0)',
    '  where chrome >nul 2>nul && (start "" chrome --app="%APP_URL%" --new-window & exit /b 0)',
    '  start "" "%APP_URL%"',
    '  exit /b 0',
    ')',
    '',
    'echo [1/3] Preparing native launcher source...',
    `powershell -NoProfile -Command "[IO.File]::WriteAllBytes('%CS_PATH%', [Convert]::FromBase64String('${csB64}'))"`,
    'if not exist "%CS_PATH%" (',
    '  echo [Fallback] Could not write launcher source. Opening app directly...',
    '  start "" "%APP_URL%"',
    '  exit /b 0',
    ')',
    '',
    'echo [2/3] Compiling real native GlyderIDE.exe...',
    '"%CSC%" /nologo /target:winexe /optimize+ /out:"%EXE_PATH%" "%CS_PATH%"',
    'del /q "%CS_PATH%" >nul 2>nul',
    '',
    'if not exist "%EXE_PATH%" (',
    '  echo [Fallback] Compile did not complete. Opening app window directly...',
    '  where msedge >nul 2>nul && (start "" msedge --app="%APP_URL%" --new-window & exit /b 0)',
    '  where chrome >nul 2>nul && (start "" chrome --app="%APP_URL%" --new-window & exit /b 0)',
    '  start "" "%APP_URL%"',
    '  exit /b 0',
    ')',
    '',
    'echo [3/3] Creating Desktop shortcut and launching GlyderIDE.exe...',
    'powershell -NoProfile -Command "$s=(New-Object -COM WScript.Shell).CreateShortcut([Environment]::GetFolderPath(\'Desktop\') + \'\\Glyder IDE.lnk\'); $s.TargetPath=\'%EXE_PATH%\'; $s.WorkingDirectory=\'%INSTALL_DIR%\'; $s.Description=\'Glyder IDE\'; $s.Save()"',
    '',
    'echo.',
    'echo Installed: %EXE_PATH%',
    'echo Desktop shortcut created: Glyder IDE',
    'start "" "%EXE_PATH%"',
    'exit /b 0',
    '',
  ].join('\r\n');
}
